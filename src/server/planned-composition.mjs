import {createHash} from 'node:crypto';
import {adaptIngredients, distributeMixedPreparation} from '../domain/adapted-ingredients.mjs';
import {partitionIndividualServices} from '../domain/individual-partition.mjs';
import {toGrams} from '../domain/foods.ts';
import {effectiveServingCaps, DEFAULT_PLATE_RATIOS, validPlateRatios} from '../../web/meal-config.js';
import {nestedPool} from './accounts.mjs';
import {isAdultOn} from './daily-rebalance.mjs';
import {readMealSettings, readPlateSettings} from './meal-settings.mjs';
import {ingredientKind, partitionIngredientClassification} from './serving-limits.mjs';
import {supportsIndividualServices} from '../../web/individual-services.js';
import {readServingCaps} from './serving-cap-settings.mjs';
import {createRecipe, readRecipe, validateRecipeInput} from './recipes.mjs';
import {loadRecipeGraph, recipeFraction, recipeWeight} from './recipe-ingredients.mjs';

export async function adaptPlannedItems(client, data) {
  if (!['lunch','dinner'].includes(data.slot)) return {items:data.items};
  const items = [];
  const warnings = [];
  const handled = new Set();
  const mains = data.items.filter(item=>item.role==='main');
  const processedMains=new Set();
  for (const originalItem of mains) {
    if(processedMains.has(originalItem))continue;
    let item=originalItem;
    const selected = await readRecipe(client,item.recipeId);
    const parentId = selected?.parentRecipeId ?? selected?.choiceOrigin?.adaptedFrom;
    const source = parentId ? await readRecipe(client,parentId) : selected;
    const individual=supportsIndividualServices(source);
    if (!source || source.recipeArchived || ['piece','slice'].includes(source.yield.unitId) || source.outputUnits.piece>0 || source.outputUnits.slice>0 ||
        source.choiceGroups.length || !individual && !source.lines.some(line=>Object.keys(line.portionRule??{}).length||line.foodPortionRule)) {
      items.push(item);
      continue;
    }
    const group=[originalItem];
    if(individual){
      for(const other of mains.filter(other=>other!==originalItem&&!processedMains.has(other))){
        const recipe=await readRecipe(client,other.recipeId);
        if((recipe?.parentRecipeId??recipe?.choiceOrigin?.adaptedFrom??recipe?.id)===source.id)group.push(other);
      }
      item={...originalItem,amounts:group.flatMap(other=>other.amounts)};
      if(new Set(item.amounts.map(amount=>amount.personId)).size!==item.amounts.length)
        return {error:'incompatible-portion-rules',warnings:[{code:'duplicate-service-attendees'}],recipeName:source.name};
      group.forEach(other=>processedMains.add(other));
    }
    const sourceParts = new Set(source.servingParts.map(part=>part.id));
    const possibleSides = data.items.filter(other=>other.role==='accompaniment');
    const linkedItems = [];
    for (const side of possibleSides) {
      if (sourceParts.has(side.recipeId) ||
          selected.choiceOrigin?.adaptedFrom && (await readRecipe(client,side.recipeId))?.choiceOrigin?.adaptedFrom===source.id) linkedItems.push(side);
    }
    const sides = ['starch','vegetables'].filter(part=>source.lines.some(line=>line.servingPart===part));
    if (selected.parentRecipeId && !data.adaptWholeServingGroup && linkedItems.length!==sides.length ||
        mains.some(other=>!group.includes(other)&&other.amounts.some(amount=>item.amounts.some(main=>main.personId===amount.personId)))) {
      warnings.push({code:'multiple-main-items-or-missing-service',recipeName:source.name});
      items.push(...group);
      continue;
    }
    if (selected.parentRecipeId && !data.adaptWholeServingGroup && linkedItems.some(other=>other.amounts.length!==item.amounts.length ||
        other.amounts.some(amount=>!item.amounts.some(main=>main.personId===amount.personId)))) {
      warnings.push({code:'different-service-attendees',recipeName:source.name});
      items.push(...group);
      continue;
    }
    const profiles = await profilesForItem(client,data,item,[...linkedItems,...group],individual);
    if (!profiles) {
      warnings.push({code:'profile-protected-or-target-missing',recipeName:source.name});
      items.push(...group);
      continue;
    }
    const graph = await loadRecipeGraph(client,data.householdId);
    const lines = await ingredientInputs(client,source,graph,individual);
    const originalServings = source.yield.unitId==='portion'?source.yield.amount:profiles.length;
    const plateSettings=individual&&sides.includes('vegetables')?await readPlateSettings(client,data.householdId):null;
    const plateRatios=validPlateRatios(plateSettings?.ratios)?plateSettings.ratios:DEFAULT_PLATE_RATIOS;
    const result = individual ? partitionIndividualServices(lines,profiles,originalServings,sides.includes('vegetables')?plateRatios.three:null) : sides.length
      ? planSeparateServices(source,lines,profiles,originalServings,sides)
      : planCommonService(source,lines,profiles,originalServings);
    if (result.error) return {...result,recipeName:source.name};
    for (const entry of result.preparations) {
      warnings.push(...entry.preparation.warnings.map(warning=>({...warning,recipeName:source.name})));
      const snapshot = await compositionRecipe(client,data.householdId,source,entry.preparation,entry.part);
      if (snapshot.error) return snapshot;
      const role = entry.part ? 'accompaniment' : item.role;
      const previous = items.find(row=>row.recipeId===snapshot.id&&row.role===role);
      if (previous) previous.amounts.push(...entry.amounts);
      else items.push({...item,role,categoryId:entry.part?role:item.categoryId,recipeId:snapshot.id,amounts:entry.amounts});
    }
    for (const {id,targetKcal} of profiles) {
      const kcal = result.preparations.reduce((sum,{preparation,amounts})=>sum+
        (amounts.find(amount=>amount.personId===id)?.quantity??0)*preparation.kcal/preparation.cookedG,0);
      if (targetKcal-kcal>1) warnings.push({code:'individual-energy-deficit',recipeName:source.name,personId:id,kcal:targetKcal-kcal});
    }
    linkedItems.forEach(other=>handled.add(other));
  }
  items.push(...data.items.filter(item=>item.role!=='main'&&!handled.has(item)));
  return {items,warnings};
}

function prepareCommon(lines,profiles,originalServings,measuredOriginalCookedG=null) {
  const preparation=adaptIngredients(lines,{
    servings:profiles.length,originalServings,measuredOriginalCookedG,
    maximumCookedG:profiles.reduce((sum,profile)=>sum+profile.maximumCookedG,0),
    targetKcal:profiles.reduce((sum,profile)=>sum+profile.targetKcal,0),
  });
  const distribution=distributeMixedPreparation(preparation,profiles);
  if (!distribution || distribution.unservedCookedG>1e-5 || distribution.portions.some(portion=>!(portion.cookedG>0))) {
    return {error:'incompatible-portion-rules',warnings:preparation.warnings};
  }
  // The recipe yield and each planned amount share the database scale.
  const scale=100000;
  const total=Math.round(preparation.cookedG*scale);
  const portions=distribution.portions.map(portion=>{
    const exact=portion.cookedG*scale, units=Math.floor(exact);
    return {id:portion.id,units,fraction:exact-units};
  });
  const unitsLeft=total-portions.reduce((sum,portion)=>sum+portion.units,0);
  portions.sort((a,b)=>b.fraction-a.fraction||a.id.localeCompare(b.id));
  const amounts=portions.map((portion,index)=>({
    personId:portion.id,quantity:(portion.units+(index<unitsLeft?1:0))/scale,
  }));
  if (amounts.some(amount=>amount.quantity<=0)) return {error:'incompatible-portion-rules'};
  return {preparation,amounts};
}

function planCommonService(source,lines,profiles,originalServings) {
  const prepared=prepareCommon(lines,profiles,originalServings,
    source.outputUnits.g??(source.yield.unitId==='g'?source.yield.amount:null));
  return prepared.error?prepared:{preparations:[prepared]};
}

function planSeparateServices(source,lines,profiles,originalServings,sides) {
  const byPart = Object.fromEntries(['main',...sides].map(part=>[part,lines.filter(line=>source.lines[line.id].servingPart===part)]));
  const prepareSide=(part,maximumCookedG,targetKcal,minimumOnly=false)=>adaptIngredients(
    byPart[part].map(line=>minimumOnly && line.ingredient.behavior==='adjust-weight'
      ? {...line,ingredient:{...line.ingredient,behavior:'adjust-calories',target:line.ingredient.minimum??0}} : line),
    {servings:1,originalServings,maximumCookedG,targetKcal});
  const additions=[];
  for (const profile of profiles) {
    let remainingWeight=profile.maximumCookedG;
    const minima={};
    for(const part of sides) {
      if (!(remainingWeight>0)) return {error:'incompatible-portion-rules'};
      const minimum=prepareSide(part,remainingWeight,0,true);
      if(!minimum.lines) return {error:'incompatible-portion-rules',warnings:minimum.warnings};
      remainingWeight-=minimum.cookedG;
      minima[part]=minimum.cookedG;
    }
    if (!(remainingWeight>0)) return {error:'incompatible-portion-rules'};
    additions.push({profile,minima});
  }
  const base=prepareCommon(byPart.main,additions.map(({profile,minima})=>({
    ...profile,
    maximumCookedG:profile.maximumCookedG-Object.values(minima).reduce((sum,value)=>sum+value,0),
  })),originalServings);
  if (base.error) return base;
  const preparations=[base];
  for (const {profile,minima} of additions) {
    const baseWeight=base.amounts.find(amount=>amount.personId===profile.id).quantity;
    let remainingWeight=profile.maximumCookedG-baseWeight;
    let remainingEnergy=Math.max(0,profile.targetKcal-baseWeight*base.preparation.kcal/base.preparation.cookedG);
    for(const [index,part] of sides.entries()) {
      const reserved=sides.slice(index+1).reduce((sum,side)=>sum+minima[side],0);
      const maximumCookedG=remainingWeight-reserved;
      if (!(maximumCookedG>0)) continue;
      const preparation=prepareSide(part,maximumCookedG,remainingEnergy);
      if (!preparation.lines) return {error:'incompatible-portion-rules',warnings:preparation.warnings};
      if (preparation.cookedG>0) preparations.push({part,preparation,amounts:[{personId:profile.id,quantity:preparation.cookedG}]});
      remainingWeight-=preparation.cookedG;
      remainingEnergy=Math.max(0,remainingEnergy-preparation.kcal);
    }
  }
  return {preparations};
}

async function profilesForItem(client,data,item,linkedItems,individual=false) {
  const ids=item.amounts.map(amount=>amount.personId);
  const {rows}=await client.query(`SELECT p.id,p.birth_date::text,
    (SELECT daily_energy_kcal FROM effective_energy_history WHERE person_id=p.id AND effective_from<=$2
     ORDER BY effective_from DESC,priority DESC,revision_order DESC LIMIT 1) AS energy
    FROM people p WHERE p.household_id=$1 AND p.id=ANY($3::uuid[])`,[data.householdId,data.mealDate,ids]);
  if (rows.length!==ids.length || rows.some(profile=>!isAdultOn(profile.birth_date,data.mealDate) || !(profile.energy>0))) return null;
  const {ratios}=await readMealSettings(client,data.householdId);
  if (!(ratios[data.slot]>0)) return null;
  const {caps,commonProteinG}=await readServingCaps(client,data.householdId);
  const extras = new Map();
  for (const addition of data.items.filter(other=>other!==item&&!linkedItems.includes(other))) {
    const recipe=await readRecipe(client,addition.recipeId);
    for (const amount of addition.amounts) {
      const energy=recipe?.nutrition.perYieldUnit.energyKcal;
      if (energy!=null) extras.set(amount.personId,(extras.get(amount.personId)??0)+energy*amount.quantity);
    }
  }
  return rows.sort((a,b)=>a.id.localeCompare(b.id)).map(profile=>{
    const overrides=caps[profile.id]??{};
    const cap=effectiveServingCaps(individual?{...overrides,commonProteinG}:overrides);
    // A configured individual cap remains relevant even when there is a household protein cap.
    const servingCaps={...cap};
    if(individual)for(const kind of ['meat','fish'])if(Number.isFinite(overrides[kind]))servingCaps[kind]=overrides[kind];
    return {id:profile.id,...(individual?{servingCaps}:{}),maximumCookedG:Number.isFinite(cap.plateTotal)?cap.plateTotal:cap.mixed,
      targetKcal:Math.max(0,Number(profile.energy)*ratios[data.slot]-(extras.get(profile.id)??0))};
  });
}

async function ingredientInputs(client,source,graph,individual=false) {
  const {rows}=await client.query(`SELECT f.id,f.canonical_name AS name,f.food_category AS category,f.portion_rules,n.value_per_100g
    FROM foods f LEFT JOIN food_nutrients n ON n.food_id=f.id AND n.nutrient_id='energy_kcal'
    WHERE f.id=ANY($1::uuid[])`,[source.lines.map(line=>line.foodId).filter(Boolean)]);
  const foods=new Map(rows.map(row=>[row.id,row]));
  const result=[];
  for (const [index,line] of source.lines.entries()) {
    const conversion=graph.get(source.id).lines[index];
    const configuredRule=line.portionRule??{};
    const food=foods.get(line.foodId);
    const kind=food?ingredientKind(food,line.servingPart):null;
    const foodRule=food?.portion_rules?.[line.unitId]??{};
    let rule={
      ...(kind==='starch'?{behavior:'adjust-calories'}:kind==='vegetables'?{behavior:'adjust-weight'}:{}),
      ...foodRule,...configuredRule,
    };
    let gramsPerUnit,kcalPerUnit;
    if (line.recipeId) {
      const component=await readRecipe(client,line.recipeId);
      const fraction=recipeFraction(graph,line.recipeId,1,line.unitId);
      gramsPerUnit=recipeWeight(graph,line.recipeId)*fraction;
      kcalPerUnit=component.energyKnown ? component.nutrition.batch.energyKcal*fraction : null;
    } else {
      gramsPerUnit=toGrams(1,line.unitId,conversion);
      kcalPerUnit=food?.value_per_100g!=null && gramsPerUnit!=null?Number(food.value_per_100g)*gramsPerUnit/100:null;
    }
    let unitId=line.unitId,originalQuantity=line.quantity;
    if(individual&&kind==='eggs'&&unitId!=='piece'){
      const piece=conversion.gramsPerUnit?.piece;
      // Linked rules refer to original units; do not silently change their meaning.
      if(piece>0&&gramsPerUnit>0&&rule.behavior!=='proportional'&&
          !source.lines.some(other=>other.portionRule?.referenceIndex===index)){
        const ratio=gramsPerUnit/piece;
        for(const key of ['target','minimum','maximum','retainedWaterGPerUnit']){
          if(rule[key]!=null)rule[key]*=key==='retainedWaterGPerUnit'?1/ratio:ratio;
        }
        originalQuantity*=ratio;
        if(kcalPerUnit!=null)kcalPerUnit/=ratio;
        gramsPerUnit=piece;unitId='piece';
        rule={...food?.portion_rules?.piece,...rule,roundingStep:1};
      }
    }
    result.push({id:index,unitId,originalQuantity,gramsPerUnit,kcalPerUnit,part:line.servingPart,
      ...partitionIngredientClassification(food,line.servingPart,rule),
      ingredient:{...rule,referenceId:rule.referenceIndex},
      cookingState:line.recipeId?'already_cooked':line.cookingState,
      ingredientCookingFactor:line.cookingFactor,foodCookingFactor:line.foodCookingFactor,
      legacyCookingFactor:source.cookingFactors?.[line.servingPart]});
  }
  return result;
}

async function compositionRecipe(client,householdId,source,preparation,part) {
  const lines=preparation.lines.filter(line=>line.quantity>0).map(line=>({
    ...source.lines[line.id],quantity:line.quantity,unitId:line.unitId,portionRule:{},
  }));
  const key=createHash('sha256').update(JSON.stringify([source.id,source.version,part,preparation.cookedG,
    lines.map(line=>[line.foodId,line.recipeId,line.quantity,line.unitId]),preparation.kcal,source.nutrition.batch])).digest('hex');
  const existing=await client.query(`SELECT id FROM recipes WHERE household_id=$1 AND choice_instance
    AND NOT recipe_archived AND choice_origin->>'key'=$2`,[householdId,key]);
  if (existing.rowCount) return existing.rows[0];
  const checked=validateRecipeInput({...source,householdId,name:(source.name+' — '+({starch:'féculents adaptés',vegetables:'légumes adaptés'}[part]??'portions adaptées')).slice(0,200),
    servingMode:'original',separateStarch:false,yield:{unitId:'g',amount:preparation.cookedG},
    outputUnits:{},minimumProductionAmount:0,minimumProductionUnitId:'g',choiceGroups:[],lines});
  if (checked.error) return checked;
  const snapshot=await createRecipe(nestedPool(client),checked.data);
  if (snapshot.error) return snapshot;
  const origin={adaptedFrom:source.id,part,key,sourceVersion:source.version,nutrition:snapshot.nutrition};
  await client.query('UPDATE recipes SET choice_instance=true, choice_origin=$2::jsonb WHERE id=$1',
    [snapshot.id,JSON.stringify(origin)]);
  return snapshot;
}

