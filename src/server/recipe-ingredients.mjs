import {applyCookingAdjustments} from '../../web/cooking-quantities.js';
import {resolveIngredientCookingFactor} from '../../web/recipe-directory.js';
import {loadStockBuckets,takeStock,addPlannedStock} from './stock-reservations.mjs';
import {loadPreparationStockIdentity,sumPreparationStock} from './preparation-stock-identity.mjs';
import {purchaseProductRequirements} from './shopping-products.mjs';
import {randomUUID} from 'node:crypto';
import {toGrams} from '../domain/foods.ts';

export const componentErrors = ['recipe-ingredient-cycle','recipe-ingredient-not-found','recipe-ingredient-unit-missing','recipe-output-in-use'];
const fail = code => {throw new Error(code);};

export function recipeMinimumInYield(recipe){
  const minimum=Number(recipe.minimumProductionAmount??0);
  if(!(minimum>0))return 0;
  const output=recipe.minimumProductionUnitId===recipe.yield.unitId?recipe.yield.amount:Number(recipe.outputUnits?.[recipe.minimumProductionUnitId]);
  return output>0?recipe.yield.amount*minimum/output:0;
}

// One household snapshot shared by nutrition, cooked weights, planning and stock.
// References stay live: no copied nutrition or duplicated catalogue food.
export async function loadRecipeGraph(client,householdId) {
  const recipes=await client.query(`SELECT id,name,yield_amount,yield_unit_id,output_units,production_type,minimum_production_amount,minimum_production_unit_id,
    parent_recipe_id,separate_starch,cooking_factors,serving_part_active,choice_origin FROM recipes WHERE household_id=$1`,[householdId]);
  const lines=await client.query(`SELECT l.recipe_id,l.food_id,l.ingredient_recipe_id,l.quantity,l.unit_id,l.serving_part,l.cooking_factor,l.cooking_state,
    f.canonical_name,f.grams_per_millilitre,f.food_category,f.portion_rules,f.cooking_factor AS food_cooking_factor,
    COALESCE((SELECT jsonb_object_agg(c.unit_id,c.grams_per_unit) FROM food_unit_conversions c WHERE c.food_id=f.id),'{}'::jsonb) AS grams_per_unit
    FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id LEFT JOIN foods f ON f.id=l.food_id
    WHERE r.household_id=$1 ORDER BY l.sort_order,l.id`,[householdId]);
  const graph=new Map(recipes.rows.map(r=>[r.id,{id:r.id,name:r.name,yield:{amount:Number(r.yield_amount),unitId:r.yield_unit_id},
    outputUnits:r.output_units??{},productionType:r.production_type,minimumProductionAmount:Number(r.minimum_production_amount??0),minimumProductionUnitId:r.minimum_production_unit_id??r.yield_unit_id,parentRecipeId:r.parent_recipe_id,servingPartActive:r.serving_part_active,choiceOrigin:r.choice_origin,
    separateStarch:r.separate_starch,cookingFactors:r.cooking_factors??{},lines:[],parts:[]}]));
  for(const r of graph.values())if(r.parentRecipeId&&r.servingPartActive!==false)graph.get(r.parentRecipeId)?.parts.push(r);
  for(const l of lines.rows)graph.get(l.recipe_id).lines.push({foodId:l.food_id,recipeId:l.ingredient_recipe_id,
    quantity:Number(l.quantity),unitId:l.unit_id,servingPart:l.serving_part??'main',cookingFactor:l.cooking_factor==null?null:Number(l.cooking_factor),cookingState:l.cooking_state??'legacy',foodCookingFactor:l.food_cooking_factor==null?null:Number(l.food_cooking_factor),
    name:l.canonical_name,foodCategory:l.food_category,foodPortionRule:l.portion_rules?.[l.unit_id],gramsPerMillilitre:l.grams_per_millilitre==null?null:Number(l.grams_per_millilitre),
    gramsPerUnit:Object.fromEntries(Object.entries(l.grams_per_unit).map(([k,v])=>[k,Number(v)]))});
  return graph;
}

export function recipeWeight(graph,recipeId,path=[]) {
  if(path.includes(recipeId))return fail('recipe-ingredient-cycle');
  const recipe=graph.get(recipeId);if(!recipe)return fail('recipe-ingredient-not-found');
  if(recipe.yield.unitId==='g')return recipe.yield.amount;
  if(recipe.outputUnits.g)return Number(recipe.outputUnits.g);
  let total=0;
  for(const line of recipe.lines){
    let grams;
    if(line.recipeId){
      const fraction=recipeFraction(graph,line.recipeId,line.quantity,line.unitId,[...path,recipeId]);
      const weight=recipeWeight(graph,line.recipeId,[...path,recipeId]);
      if(weight==null)return null;
      grams=weight*fraction;
    }else grams=toGrams(line.quantity,line.unitId,line);
    if(grams==null && !line.recipeId && line.unitId==='pinch')continue;
    if(grams==null || !Number.isFinite(grams))return null;
    // Components are already prepared; never reapply a rice/pasta cooking factor.
    const factor=resolveIngredientCookingFactor(line,recipe.separateStarch?recipe.cookingFactors?.[line.servingPart]:null,"stored");
    if(factor===null)return null;
    total+=grams*factor;
  }
  return total>0?total:null;
}

export function recipeFraction(graph,recipeId,quantity,unitId,path=[]) {
  const recipe=graph.get(recipeId);if(!recipe)return fail('recipe-ingredient-not-found');
  if(path.includes(recipeId))return fail('recipe-ingredient-cycle');
  if(unitId==='kg'){quantity*=1000;unitId='g';}
  if(unitId==='l'){quantity*=1000;unitId='ml';}
  const amount=unitId===recipe.yield.unitId?recipe.yield.amount:Number(recipe.outputUnits[unitId])||
    (unitId==='g'?recipeWeight(graph,recipeId,path):null);
  if(!(amount>0))return fail('recipe-ingredient-unit-missing');
  return quantity/amount;
}

export function validateRecipeGraph(graph) {
  const done=new Set();
  function visit(recipe,path=[]){
    if(path.includes(recipe.id))return fail('recipe-ingredient-cycle');
    if(done.has(recipe.id))return;
    for(const line of recipe.lines.filter(l=>l.recipeId)){
      const child=graph.get(line.recipeId);
      if(!child || child.parentRecipeId)return fail('recipe-ingredient-not-found');
      visit(child,[...path,recipe.id]);
      recipeFraction(graph,child.id,line.quantity,line.unitId);
    }
    done.add(recipe.id);
  }
  for(const recipe of graph.values())visit(recipe);
}

export async function availableRecipeStock(client,householdId,identity=null) {
  const result=await client.query(`WITH produced AS (
    SELECT recipe_id,sum(quantity) AS quantity FROM stock_lots WHERE household_id=$1 AND cancelled_at IS NULL AND NOT is_serving_bundle GROUP BY recipe_id
  ), prepared AS (
    SELECT i.recipe_id,sum(a.quantity)-COALESCE((SELECT sum(u.quantity) FROM recipe_stock_uses u WHERE u.household_id=$1 AND u.recipe_id=i.recipe_id AND u.automatic AND u.cancelled_at IS NULL AND u.meal_id IN (SELECT id FROM planned_meals WHERE household_id=$1 AND prepared_at IS NOT NULL)),0) AS quantity FROM planned_meals m JOIN planned_meal_items i ON i.meal_id=m.id
    JOIN planned_amounts a ON a.planned_item_id=i.id JOIN recipes r ON r.id=i.recipe_id
    WHERE m.household_id=$1 AND m.prepared_at IS NOT NULL AND r.production_type<>'none' GROUP BY i.recipe_id
  ), used AS (SELECT recipe_id,sum(quantity) AS quantity FROM recipe_stock_uses WHERE household_id=$1 AND cancelled_at IS NULL GROUP BY recipe_id)
  SELECT r.id,COALESCE(p.quantity,0)-COALESCE(b.quantity,0)-COALESCE(u.quantity,0)
    +COALESCE((SELECT sum(c.delta) FROM preparation_stock_counts c WHERE c.household_id=$1 AND c.recipe_id=r.id),0) AS quantity
  FROM recipes r LEFT JOIN produced p ON p.recipe_id=r.id LEFT JOIN prepared b ON b.recipe_id=r.id LEFT JOIN used u ON u.recipe_id=r.id
  WHERE r.household_id=$1`,[householdId]);
  const quantities=new Map(result.rows.map(r=>[r.id,Number(r.quantity)]));
  return identity?sumPreparationStock(quantities,identity):quantities;
}

// Expand missing quantities only, sharing the same finished-stock pool for direct
// menus and nested uses. Earlier menus reserve first, exactly as before.
export async function recipeRequirements(client,householdId,startDate,endDate,{mealId=null,includeUntracked=false,includeMenuRecipes=false,includeMealIds=false,stockOn=null,excludeMealId=null}={}) {
  const [graph,identity,rawStock]=await Promise.all([
    loadRecipeGraph(client,householdId),loadPreparationStockIdentity(client,householdId),availableRecipeStock(client,householdId),
  ]);
  const initialStock=sumPreparationStock(rawStock,identity);
  for(const recipe of graph.values()){
    recipe.minimumProductionQuantity=recipeMinimumInYield(recipe);
  }
  const buckets=await loadStockBuckets(client,householdId,initialStock,identity);
  const events=await client.query(`SELECT m.id,m.meal_date::text AS date,i.recipe_id,i.role,
    jsonb_agg(jsonb_build_object('personId',a.person_id,'quantity',a.quantity)) AS amounts,
    sum(a.quantity)-COALESCE((SELECT sum(u.quantity) FROM recipe_stock_uses u WHERE u.planned_item_id=i.id AND u.automatic AND u.cancelled_at IS NULL),0) AS quantity
    FROM planned_meals m JOIN planned_meal_items i ON i.meal_id=m.id JOIN planned_amounts a ON a.planned_item_id=i.id
    WHERE m.household_id=$1 AND m.prepared_at IS NULL AND m.meal_date<=$2::date
    GROUP BY m.id,m.meal_date,m.slot,m.created_at,i.id,i.recipe_id,i.sort_order
    ORDER BY m.meal_date,CASE m.slot WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'snack' THEN 3 WHEN 'dinner' THEN 4 ELSE 5 END,m.created_at,m.id,i.sort_order,i.id`,[householdId,endDate]);
  const extra=await client.query(`SELECT p.id,p.planned_on::text AS date,p.recipe_id,p.quantity::float8 AS quantity
    FROM planned_extra_productions p WHERE p.household_id=$1 AND p.stock_lot_id IS NULL AND p.planned_on<=$2::date
    ORDER BY p.planned_on,p.created_at,p.id`,[householdId,endDate]);
  const preparations=new Map(),foods=new Map(),reservations=new Map();
  function demand(recipeId,quantity,event,path=[]){
    if(!(quantity>0))return;
    if(path.includes(recipeId))return fail('recipe-ingredient-cycle');
    const r=graph.get(recipeId);if(!r)return fail('recipe-ingredient-not-found');
    if(r.separateStarch && r.parts.length){
      for(const part of r.parts)demand(part.id,quantity/r.yield.amount*part.yield.amount,event,[...path,recipeId]);
      return;
    }
    const stockKey=identity.key(recipeId);
    const covered=event.extra||r.productionType==='none'?0:takeStock(buckets,stockKey,quantity,event.date,event.id).quantity;
    const missing=quantity-covered;
    const inRange=event.date>=startDate&&(!mealId||event.id===mealId);
    const produceQuantity=r.productionType!=='none'&&missing>0
      ?Math.max(missing,inRange?r.minimumProductionQuantity??0:0):0;
    if(r.productionType!=='none'){
      addPlannedStock(buckets,stockKey,event.extra?produceQuantity:produceQuantity-missing,event.date);
      if(!event.extra)reservations.set(stockKey,(reservations.get(stockKey)??0)+quantity);
    }
    const adaptedFrom=!path.length&&r.choiceOrigin?.adaptedFrom&&graph.get(r.choiceOrigin.adaptedFrom)?.separateStarch?r.choiceOrigin.adaptedFrom:null;
    const untrackedMenuRecipe=includeMenuRecipes&&!path.length&&(['main','dessert'].includes(event.role)||r.parentRecipeId||adaptedFrom);
    if(inRange && (r.productionType!=='none'||includeUntracked||untrackedMenuRecipe)&&!event.extra){
      const p=preparations.get(recipeId)??{recipeId,parentRecipeId:r.parentRecipeId,name:r.name,productionType:r.productionType,
        ...(adaptedFrom?{adaptedFrom,adaptedPart:r.choiceOrigin.part??'main',adaptedLines:r.lines.map(line=>({...line,foodName:line.name??graph.get(line.recipeId)?.name})),plannedByPerson:{}}:{}),
        unitId:r.yield.unitId,yieldAmount:r.yield.amount,plannedQuantity:0,coveredQuantity:0,toMakeQuantity:0,
        minimumProductionQuantity:r.minimumProductionQuantity??0,minimumProductionAmount:r.minimumProductionAmount??0,
        minimumProductionUnitId:r.minimumProductionUnitId??r.yield.unitId,stockQuantity:initialStock.get(stockKey)??0,firstDate:event.date,lastDate:event.date,meals:new Set()};
      if(adaptedFrom)for(const amount of event.amounts??[])p.plannedByPerson[amount.personId]=(p.plannedByPerson[amount.personId]??0)+Number(amount.quantity);
      p.plannedQuantity+=quantity;p.coveredQuantity+=covered;p.toMakeQuantity+=r.productionType==='none'?missing:produceQuantity;p.lastDate=event.date;p.meals.add(event.id);preparations.set(recipeId,p);
    }
    const ingredientQuantity=r.productionType==='none'?missing:produceQuantity;
    for(const line of r.lines){
      const scaled=line.quantity*ingredientQuantity/r.yield.amount;if(!(scaled>0))continue;
      if(line.recipeId){
        const child=graph.get(line.recipeId);
        demand(child.id,recipeFraction(graph,child.id,scaled,line.unitId)*child.yield.amount,event.extra?{...event,extra:false}:event,[...path,recipeId]);
      }else if(inRange){
        const key=`${line.foodId}:${line.unitId}`,f=foods.get(key)??{foodId:line.foodId,name:line.name,unitId:line.unitId,quantity:0,
          gramsPerMillilitre:line.gramsPerMillilitre,gramsPerUnit:line.gramsPerUnit,sources:new Map()};
        f.quantity+=scaled;
        const source=f.sources.get(r.id)??{id:r.id,name:r.name,quantity:0,unitId:line.unitId};source.quantity+=scaled;f.sources.set(r.id,source);foods.set(key,f);
      }
    }
  }
  const ordered=[...events.rows.map((event,index)=>({...event,order:index,extra:false})),
    ...extra.rows.map((event,index)=>({...event,order:index,extra:true}))]
    .sort((a,b)=>a.date.localeCompare(b.date)||Number(b.extra)-Number(a.extra)||a.order-b.order);
  for(const event of ordered)if(event.extra||event.id!==excludeMealId)demand(event.recipe_id,Number(event.quantity),event);
  const availableStock = stockOn == null ? null : [...buckets].flatMap(([recipeId, entries]) => {
    const quantity = clean(entries.filter(entry => !entry.virtual && (!entry.start || entry.start <= stockOn) &&
      (!entry.mealId || entry.mealId === excludeMealId || entry.end < stockOn))
      .reduce((sum, entry) => sum + Math.max(0, entry.quantity), 0));
    return quantity > 0 ? identity.members(recipeId).map(id=>({recipeId:id,quantity,unitId:graph.get(id).yield.unitId})) : [];
  });
  return {graph,identity,initialStock,reservations,availableStock,
    preparations:[...preparations.values()].map(({meals,...p})=>({...p,plannedQuantity:clean(p.plannedQuantity),coveredQuantity:clean(p.coveredQuantity),toMakeQuantity:clean(p.toMakeQuantity),mealCount:meals.size,...(includeMealIds?{mealIds:[...meals]}:{})})).sort((a,b)=>a.firstDate.localeCompare(b.firstDate)||a.name.localeCompare(b.name,'fr')),
    foods:[...foods.values()].map(({sources,...f})=>({...f,quantity:clean(f.quantity),recipes:[...sources.values()].map(r=>({...r,quantity:clean(r.quantity)})).sort((a,b)=>a.name.localeCompare(b.name,'fr'))})).sort((a,b)=>a.name.localeCompare(b.name,'fr')||a.unitId.localeCompare(b.unitId))};
}

// Used inside the caller's inventory transaction. Tracked components must be
// cooked first; untracked sauces are made as part of the dish from raw foods.
export async function preparationInputs(client,householdId,targets,{allowNegativeStock=false,ingredientAdjustments=[]}={}) {
  const [graph,identity,rawStock]=await Promise.all([
    loadRecipeGraph(client,householdId),loadPreparationStockIdentity(client,householdId),availableRecipeStock(client,householdId),
  ]);
  const stock=sumPreparationStock(rawStock,identity);
  const uses=new Map(),foods=[],direct=[];
  function ingredients(recipeId,factor,path=[]){
    if(path.includes(recipeId))return fail('recipe-ingredient-cycle');
    const r=graph.get(recipeId);if(!r)return fail('recipe-ingredient-not-found');
    for(const line of r.lines){
      if(!line.recipeId){const scaled={...line,quantity:line.quantity*factor};foods.push(scaled);if(!path.length)direct.push(scaled);continue;}
      const child=graph.get(line.recipeId),fraction=recipeFraction(graph,child.id,line.quantity*factor,line.unitId);
      if(child.productionType==='none')ingredients(child.id,fraction,[...path,recipeId]);
      else for(const target of child.separateStarch&&child.parts.length?child.parts:[child]){
        const key=identity.key(target.id);
        uses.set(key,(uses.get(key)??0)+fraction*target.yield.amount);
      }
    }
  }
  for(const target of targets)ingredients(target.id,target.factor);
  const shortages=[];
  for(const [recipeId,quantity] of uses){
    const available=stock.get(recipeId)??0;
    if(quantity>available)shortages.push({name:graph.get(recipeId).name,quantity:clean(available-quantity),unitId:graph.get(recipeId).yield.unitId});
    if(!allowNegativeStock&&quantity>(stock.get(recipeId)??0)+0.00000001)return {error:'prepared-component-insufficient',recipeId,name:graph.get(recipeId).name,
      requiredQuantity:quantity,availableQuantity:Math.max(0,stock.get(recipeId)??0),unitId:graph.get(recipeId).yield.unitId};
  }
  const adjusted=applyCookingAdjustments(direct,ingredientAdjustments);
  if(!adjusted)return {error:'production-ingredients-changed'};
  const purchaseFoods=await purchaseProductRequirements(client,householdId,(ingredientAdjustments?.length?[...foods.filter(line=>!direct.includes(line)),...adjusted]:foods).filter(line=>line.unitId!=='pinch'||toGrams(line.quantity,line.unitId,line)!=null));
  if(purchaseFoods.some(row=>row.mappingError))return {error:'ingredient-conversion-missing',name:purchaseFoods.find(row=>row.mappingError).name};
  const tracked=await client.query('SELECT food_id,quantity_g FROM household_ingredient_stock WHERE household_id=$1 ORDER BY food_id FOR UPDATE',[householdId]);
  const byFood=new Map(tracked.rows.map(r=>[r.food_id,Number(r.quantity_g)]));
  return {uses,shortages,identity,stock,lines:purchaseFoods.filter(l=>byFood.has(l.foodId)).map(l=>({...l,quantityG:byFood.get(l.foodId)}))};
}

export async function recordRecipeUses(client,householdId,uses,{lotId=null,mealId=null}) {
  for(const [recipeId,quantity] of uses)await client.query(`INSERT INTO recipe_stock_uses(id,household_id,recipe_id,quantity,stock_lot_id,meal_id)
    VALUES($1,$2,$3,$4,$5,$6)`,[randomUUID(),householdId,recipeId,quantity,lotId,mealId]);
}

const clean=value=>Math.round(value*1e10)/1e10;

