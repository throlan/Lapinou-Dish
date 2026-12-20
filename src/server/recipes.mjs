import {assertRecipeClassification,validateCatalogClassification} from './recipe-categories.mjs';
import {validatePortionRule} from '../domain/portion-quantity.mjs';
import {checkChoiceGroups} from './recipe-choice-model.mjs';
import {validateMethod,instructionSteps} from '../domain/recipe-method.mjs';
import { addServingLoad, servingIngredientLoad, suggestedIngredientService } from './serving-limits.mjs';
import {componentErrors,loadRecipeGraph,validateRecipeGraph,recipeFraction,recipeWeight} from './recipe-ingredients.mjs';
import { randomUUID } from 'node:crypto';
import { calculateRecipeNutrition } from '../domain/foods.ts';
import { restoreOriginalServingMode, syncServingParts, validateServingParts } from './serving-parts.mjs';
import { lockHouseholdInventory } from './ingredient-stock.mjs';
import { removeStoredRecipeImageFiles } from './recipe-images.mjs';
import { parisToday } from './automatic-profile.mjs';

export function validateRecipeDeletion(input) {
  if(!input || !isUuid(input.householdId))return {error:'invalid-household-id'};
  if(!Number.isSafeInteger(input.version) || input.version<0)return {error:'invalid-recipe-version'};
  return {data:{householdId:input.householdId,version:input.version}};
}

export async function deleteRecipe(pool,id,data,imageOptions) {
  const client=await pool.connect();
  let files=[];
  try{
    await client.query('BEGIN');
    await lockHouseholdInventory(client,data.householdId);
    const found=await client.query('SELECT id,version,recipe_archived FROM recipes WHERE id=$1 AND household_id=$2 AND parent_recipe_id IS NULL FOR UPDATE',[id,data.householdId]);
    if(!found.rowCount){await client.query('ROLLBACK');return null;}
    if(Number(found.rows[0].version)!==data.version){await client.query('ROLLBACK');return {error:'recipe-version-conflict'};}
    if(found.rows[0].recipe_archived){await client.query('ROLLBACK');return {archived:true};}
    const instances=await client.query(`SELECT id FROM recipes WHERE household_id=$1 AND choice_instance AND choice_origin->>'templateId'=$2 FOR UPDATE`,[data.householdId,id]);
    const roots=[id,...instances.rows.map(recipe=>recipe.id)];
    const children=await client.query('SELECT id FROM recipes WHERE parent_recipe_id=ANY($1::uuid[]) AND household_id=$2 FOR UPDATE',[roots,data.householdId]);
    const ids=[...roots,...children.rows.map(part=>part.id)];
    const {rows:[usage]}=await client.query(`SELECT
      (SELECT count(DISTINCT m.id)::int FROM planned_meal_items i JOIN planned_meals m ON m.id=i.meal_id
        WHERE i.recipe_id=ANY($1::uuid[]) AND m.meal_date >= $2::date) AS "activeMeals",
      EXISTS(SELECT 1 FROM planned_meal_items WHERE recipe_id=ANY($1::uuid[])) AS "mealHistory",
      EXISTS(SELECT 1 FROM stock_lots WHERE recipe_id=ANY($1::uuid[])) AS "stockHistory",
      (SELECT count(*)::int FROM planned_extra_productions WHERE recipe_id=ANY($1::uuid[]) AND stock_lot_id IS NULL) AS "pendingProductions",
      EXISTS(SELECT 1 FROM planned_extra_productions WHERE recipe_id=ANY($1::uuid[])) AS "productionHistory"`,[ids,parisToday()]);
    const ingredientUses=await client.query(`SELECT DISTINCT source.id,source.name,
        (source.recipe_archived OR (r.parent_recipe_id IS NOT NULL AND NOT r.serving_part_active)) AS historical
      FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id JOIN recipes source ON source.id=COALESCE(r.parent_recipe_id,r.id)
      WHERE l.ingredient_recipe_id=ANY($1::uuid[]) AND NOT (l.recipe_id=ANY($1::uuid[]))`,[ids]);
    const activeRecipes=ingredientUses.rows.filter(use=>!use.historical).map(({id,name})=>({id,name}));
    if(usage.activeMeals||usage.pendingProductions||activeRecipes.length){
      await client.query('ROLLBACK');
      return {error:'recipe-in-use',meals:usage.activeMeals,pendingProductions:usage.pendingProductions,recipes:activeRecipes};
    }
    if(usage.mealHistory||usage.stockHistory||usage.productionHistory||ingredientUses.rowCount||instances.rowCount){
      await client.query(`UPDATE recipes SET recipe_archived=true,version=version+1,updated_at=now()
        WHERE household_id=$1 AND id=ANY($2::uuid[])`,[data.householdId,ids]);
      await client.query('COMMIT');
      return {archived:true};
    }
    const images=await client.query('SELECT file_name FROM recipe_images WHERE recipe_id=ANY($1::uuid[]) FOR UPDATE',[ids]);
    files=images.rows.map(image=>image.file_name);
    await client.query('DELETE FROM recipes WHERE parent_recipe_id=$1 AND household_id=$2',[id,data.householdId]);
    await client.query('DELETE FROM recipes WHERE id=$1 AND household_id=$2',[id,data.householdId]);
    await client.query('COMMIT');
  }catch(error){
    await client.query('ROLLBACK');
    if(error.code==='23503')return {error:'recipe-in-use'};
    throw error;
  }finally{client.release();}
  return {deleted:true,...await removeStoredRecipeImageFiles(files,imageOptions)};
}

export function validateRecipeInput(input) {
  if(input?.choiceGroups!==undefined)return checkChoiceGroups(input,validateRecipeInput);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid-body' };
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 200) return { error: 'invalid-name' };
  if (!isUuid(input.householdId)) return { error: 'invalid-household-id' };
  const amount = input.yield?.amount;
  const unitId = input.yield?.unitId;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 100000) return { error: 'invalid-yield' };
  if (typeof unitId !== 'string' || !/^[a-z][a-z0-9_-]{0,30}$/.test(unitId)) return { error: 'invalid-yield-unit' };
  const recipeTypes = ['dish', 'salad', 'sauce', 'beverage', 'accompaniment', 'dessert'];
  const productionTypes = ['none', 'batch_cooking', 'pasta', 'pastry', 'bread'];
  const mealMoments = ['breakfast', 'lunch', 'dinner', 'snack'];
  const recipeType = input.recipeType == null ? 'dish' : input.recipeType;
  if (typeof recipeType !== 'string' || (!recipeTypes.includes(recipeType) && !/^custom-[a-z0-9_-]{1,33}$/.test(recipeType))) return { error: 'invalid-recipe-type' };
  const catalogClassification=validateCatalogClassification(input.catalogClassification);
  if(catalogClassification===false)return {error:'invalid-recipe-classification'};
  const productionType = input.productionType == null ? 'none' : input.productionType;
  if (!productionTypes.includes(productionType) && !/^custom-[a-z0-9_-]{1,33}$/.test(productionType)) return { error: 'invalid-production-type' };
  const moments = input.mealMoments == null ? [] : input.mealMoments;
  if (!Array.isArray(moments) || moments.length > mealMoments.length || moments.some((moment) => !mealMoments.includes(moment)) || new Set(moments).size !== moments.length) return { error: 'invalid-meal-moments' };
  if (!Array.isArray(input.lines) || input.lines.length === 0 || input.lines.length > 300) return { error: 'invalid-lines' };
  const serving = validateServingParts(input, recipeType);
  if (serving.error) return serving;
  const outputUnits=input.outputUnits ?? {};
  if(!outputUnits || typeof outputUnits!=='object' || Array.isArray(outputUnits) || Object.entries(outputUnits).some(([unit,value])=>!['piece','slice','portion','g','ml'].includes(unit) || !Number.isFinite(value) || value<=0 || value>100000 || (unit===unitId && value!==amount)))return {error:'invalid-output-units'};
  const minimumProductionAmount=input.minimumProductionAmount??0;
  const minimumProductionUnitId=input.minimumProductionUnitId??(['piece','slice','portion','g','ml'].includes(unitId)?unitId:'portion');
  if(!Number.isFinite(minimumProductionAmount)||minimumProductionAmount<0||minimumProductionAmount>100000||!['piece','slice','portion','g','ml'].includes(minimumProductionUnitId))return {error:'invalid-production-minimum'};
  if(minimumProductionAmount>0&&(productionType==='none'||!(minimumProductionUnitId===unitId||Number(outputUnits[minimumProductionUnitId])>0)))return {error:productionType==='none'?'production-minimum-requires-tracking':'production-minimum-unit-missing'};
  const lines = [];
  for (const line of input.lines) {
    if (!line || Boolean(line.foodId) === Boolean(line.recipeId) || !(line.foodId ? isUuid(line.foodId) : isUuid(line.recipeId))) return { error: 'invalid-food-id' };
    if (typeof line.quantity !== 'number' || !Number.isFinite(line.quantity) || line.quantity <= 0 || line.quantity > 100000) return { error: 'invalid-quantity' };
    if (typeof line.unitId !== 'string' || !/^[a-z][a-z0-9_-]{0,30}$/.test(line.unitId)) return { error: 'invalid-unit' };
    if (line.cookingFactor != null && (typeof line.cookingFactor !== 'number' || !Number.isFinite(line.cookingFactor) || line.cookingFactor <= 0 || line.cookingFactor > 10)) return {error:'invalid-cooking-factor'};
    const cookingState=line.cookingState??'legacy';
    if(!['legacy','served_raw','cooked_from_raw','already_cooked'].includes(cookingState) || (line.recipeId && cookingState!=='legacy'))return {error:'invalid-cooking-state'};
    const portionRule=validatePortionRule(line.portionRule);
    if (!portionRule) return {error:'invalid-portion-rule'};
    lines.push({ ...(line.portionRule!==undefined?{portionRule}:{}), foodId: line.foodId || null, recipeId:line.recipeId || null, quantity: line.quantity, unitId: line.unitId, componentId: null, variantId: null, servingPart: serving.data.separateStarch ? line.servingPart ?? 'main' : 'main', cookingFactor: line.foodId && cookingState==='legacy' ? line.cookingFactor ?? null : null, cookingState });
  }
  // Group yields are only a backward-compatibility fallback for historical lines.
  if(lines.every(line=>line.recipeId || line.cookingState!=='legacy'))serving.data.cookingFactors={};
  for (const [index,line] of lines.entries()) {
    const seen=new Set([index]);
    let current=line;
    while (current.portionRule?.behavior==='proportional') {
      const reference=current.portionRule.referenceIndex;
      if (!lines[reference] || seen.has(reference) || lines[reference].servingPart!==line.servingPart) {
        return {error:'invalid-portion-rule-reference'};
      }
      seen.add(reference);
      current=lines[reference];
    }
  }
  if(input.reviewValidated!==undefined&&typeof input.reviewValidated!=='boolean')return {error:'invalid-recipe-validation'};
  if(input.ratingEnabled!==undefined&&typeof input.ratingEnabled!=='boolean')return {error:'invalid-recipe-rating-setting'};
  const method=validateMethod(input);if(method.error)return method;
  return { data: { ...serving.data, name: input.name.trim(), description: typeof input.description === 'string' ? input.description.slice(0, 5000) : '', ...method.data,...(input.ratingEnabled!==undefined?{ratingEnabled:input.ratingEnabled}:{}),...(input.reviewValidated!==undefined?{reviewValidated:input.reviewValidated}:{}), sourceUrl: typeof input.sourceUrl === 'string' && /^https:\/\//i.test(input.sourceUrl) ? input.sourceUrl.slice(0, 2000) : null, recipeType, ...(input.catalogClassification!==undefined?{catalogClassification}:{}), productionType, minimumProductionAmount, minimumProductionUnitId, mealMoments: [...moments], householdId: input.householdId, outputUnits, yield: { amount, unitId }, lines } };
}

export function validateRecipeSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !isUuid(input.householdId)) return { error: 'invalid-household-id' };
  if (!Number.isSafeInteger(input.version) || input.version < 0) return { error: 'invalid-recipe-version' };
  if(input.name!==undefined && (typeof input.name!=='string' || !input.name.trim() || input.name.trim().length>200))return {error:'invalid-name'};
  const name=input.name===undefined?{}:{name:input.name.trim()};
  if(input.name!==undefined && input.productionType===undefined && input.mealMoments===undefined && input.configuration==null)return {data:{householdId:input.householdId,version:input.version,...name}};
  if (!['none', 'batch_cooking', 'pasta', 'pastry', 'bread'].includes(input.productionType)
    && !/^custom-[a-z0-9_-]{1,33}$/.test(input.productionType??'')) return { error: 'invalid-production-type' };
  const moments = input.mealMoments;
  if (!Array.isArray(moments) || moments.length > 4 || moments.some(moment => !['breakfast', 'lunch', 'dinner', 'snack'].includes(moment)) || new Set(moments).size !== moments.length) return { error: 'invalid-meal-moments' };
  const configuration=input.configuration;
  if(configuration != null){
    if(!configuration || typeof configuration!=='object' || !['original','whole','separate','three'].includes(configuration.servingMode))return {error:'invalid-serving-parts'};
    if(!configuration.yield || !Number.isFinite(configuration.yield.amount) || configuration.yield.amount<=0 || configuration.yield.amount>100000 || !['portion','piece','slice','g','ml'].includes(configuration.yield.unitId))return {error:'invalid-yield'};
    if(!Array.isArray(configuration.lineParts) || configuration.lineParts.length>300 || configuration.lineParts.some(part=>!['main','vegetables','starch'].includes(part)))return {error:'invalid-serving-parts'};
    if(configuration.lineCookingFactors!==undefined){
      if(!Array.isArray(configuration.lineCookingFactors) || configuration.lineCookingFactors.length!==configuration.lineParts.length || configuration.lineCookingFactors.some(f=>!Number.isFinite(f)||f<=0||f>10))return {error:'invalid-cooking-factor'};
    }else for(const key of ['main','starch'])if(!Number.isFinite(configuration.cookingFactors?.[key]) || configuration.cookingFactors[key]<=0 || configuration.cookingFactors[key]>10)return {error:'invalid-cooking-factor'};
  }
  return { data: { householdId: input.householdId, version: input.version, productionType: input.productionType, mealMoments: moments, ...name, ...(configuration?{configuration}:{}) } };
}

export async function updateRecipeSettings(pool, id, data) {
  if(data.configuration){
    const ownership=await pool.query('SELECT id FROM recipes WHERE id=$1 AND household_id=$2 AND parent_recipe_id IS NULL',[id,data.householdId]);
    if(!ownership.rowCount)return null;
    const current=await readRecipe(pool,id);
    if(!current)return null;
    if(current.version!==data.version)return {error:'recipe-version-conflict'};
    const config=data.configuration;
    if(current.choiceInstance)return {error:'recipe-choice-instance-readonly'};
    if(current.choiceGroups?.length)return {error:'edit-choice-recipe-in-editor'};
    if(config.lineParts.length!==current.lines.length)return {error:'invalid-serving-parts'};
    // Reuse the complete editor's validation, stock/history protections and parent propagation.
    const outputUnits={...current.outputUnits};
    if(Object.hasOwn(outputUnits,config.yield.unitId))outputUnits[config.yield.unitId]=config.yield.amount;
    const checked=validateRecipeInput({...current,name:data.name??current.name,householdId:data.householdId,productionType:data.productionType,mealMoments:data.mealMoments,
      yield:config.yield,outputUnits,servingMode:config.servingMode,separateStarch:config.servingMode!=='original',cookingFactors:config.lineCookingFactors?{main:1,starch:1,vegetables:1}:{...config.cookingFactors,vegetables:1},
      lines:current.lines.map((line,index)=>({...line,cookingFactor:config.lineCookingFactors?(line.recipeId?1:config.lineCookingFactors[index]):line.cookingFactor,servingPart:['separate','three'].includes(config.servingMode)?config.lineParts[index]:'main'}))});
    if(checked.error)return checked;
    return updateRecipe(pool,id,checked.data,data.version);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockHouseholdInventory(client, data.householdId);
    const current = await client.query('SELECT version, production_type, recipe_archived, replaced_by_recipe_id,choice_instance FROM recipes WHERE id=$1 AND household_id=$2 AND parent_recipe_id IS NULL FOR UPDATE', [id, data.householdId]);
    if (!current.rowCount) { await client.query('ROLLBACK'); return null; }
    if(current.rows[0].choice_instance){await client.query('ROLLBACK');return {error:'recipe-choice-instance-readonly'};}
    if(current.rows[0].recipe_archived){await client.query('ROLLBACK');return {error:'recipe-replaced',replacementId:current.rows[0].replaced_by_recipe_id};}
    if (Number(current.rows[0].version) !== data.version) { await client.query('ROLLBACK'); return { error: 'recipe-version-conflict' }; }
    if(data.productionType!==undefined && current.rows[0].production_type!==data.productionType
      && await hasRecipeReferences(client,id,data.householdId)){
      const original=await readRecipe(client,id);
      const checked=validateRecipeInput({...original,...data,minimumProductionAmount:data.productionType==='none'?0:original.minimumProductionAmount});
      if(checked.error){await client.query('ROLLBACK');return checked;}
      const revised=await replaceRecipe(client,id,checked.data);
      await client.query('COMMIT');
      return revised;
    }
    await client.query(`UPDATE recipes SET production_type=COALESCE($2,production_type), meal_moments=COALESCE($3,meal_moments), version=version+1, updated_at=now()
      WHERE household_id=$4 AND (id=$1 OR parent_recipe_id=$1)`, [id, data.productionType??null, data.mealMoments??null, data.householdId]);
    if(data.name!==undefined){
      await client.query('UPDATE recipes SET name=$3 WHERE id=$1 AND household_id=$2',[id,data.householdId,data.name]);
      const parts=await client.query('SELECT serving_part FROM recipes WHERE parent_recipe_id=$1 AND household_id=$2 AND serving_part_active',[id,data.householdId]);
      const keys=new Set(parts.rows.map(row=>row.serving_part));
      const labels={main:keys.has('vegetables')?'Viande / protéines':keys.has('starch')?'Viande et légumes':'Préparation entière',vegetables:'Légumes',starch:'Féculents'};
      for(const [part,label] of Object.entries(labels))await client.query('UPDATE recipes SET name=$3 WHERE parent_recipe_id=$1 AND household_id=$2 AND serving_part=$4 AND serving_part_active',[id,data.householdId,`${data.name} — ${label}`,part]);
    }
    const recipe = await readRecipe(client, id);
    await client.query('COMMIT');
    return recipe;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function requireCatalogueCookingFactors(client,lines){
  const ids=[...new Set(lines.filter(line=>line.foodId&&line.unitId!=='pinch'&&line.cookingState==='cooked_from_raw').map(line=>line.foodId))];
  if(!ids.length)return;
  const missing=await client.query('SELECT id FROM foods WHERE id=ANY($1::uuid[]) AND cooking_factor IS NULL LIMIT 1',[ids]);
  if(missing.rowCount)throw new Error('cooking-factor-required');
}

async function saveChoiceGroups(client,id,data){
 if(data.choiceGroups===undefined)return;
 const groups=data.choiceGroups;
 const ids=[...new Set(groups.flatMap(g=>g.options.map(o=>o.foodId)))];
 if(ids.length){
  const found=await client.query('SELECT id,canonical_name AS name FROM foods WHERE id=ANY($1::uuid[])',[ids]);
  if(found.rows.length!==ids.length)throw new Error('unknown-choice-food');
  for(const group of groups)for(const option of group.options)option.foodName=found.rows.find(f=>f.id===option.foodId).name;
 }
 for(const group of groups)if(group.listId){
  if(!/^[a-f0-9-]{36}$/i.test(group.listId))throw new Error('invalid-choice-list');
  const own=await client.query('SELECT id FROM recipe_choice_lists WHERE id=$1 AND household_id=$2',[group.listId,data.householdId]);
  if(!own.rows.length)throw new Error('invalid-choice-list');
 }
 await client.query('DELETE FROM recipe_choice_food_refs WHERE recipe_id=$1',[id]);
 for(const foodId of ids)await client.query('INSERT INTO recipe_choice_food_refs(recipe_id,food_id) VALUES($1,$2)',[id,foodId]);
 await client.query('UPDATE recipes SET choice_groups=$2::jsonb WHERE id=$1',[id,JSON.stringify(groups)]);
}

async function insertRecipe(client, id, data) {
    await assertRecipeClassification(client,data);
    await client.query(
      `INSERT INTO recipes (id, household_id, name, description, yield_amount, yield_unit_id, instructions, source_url, recipe_type, production_type, meal_moments,separate_starch,cooking_factors,output_units,minimum_production_amount,minimum_production_unit_id,cooking_details,instruction_steps,review_validated,rating_enabled,catalog_classification)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,$12,$13::jsonb,$14::jsonb,$15,$16,$17::jsonb,$18::jsonb,$19,$20,$21::jsonb)`,
      [id, data.householdId, data.name, data.description, data.yield.amount, data.yield.unitId, data.instructions, data.sourceUrl, data.recipeType, data.productionType, data.mealMoments,data.separateStarch ?? false,JSON.stringify(data.lines.every(line=>line.recipeId||(line.cookingState??'legacy')!=='legacy')?{}:data.cookingFactors??{main:1,starch:3}),JSON.stringify(data.outputUnits??{}),data.minimumProductionAmount??0,data.minimumProductionUnitId??data.yield.unitId,JSON.stringify(data.cooking??{}),JSON.stringify(data.steps??instructionSteps(data.instructions)),data.reviewValidated??false,data.ratingEnabled??true,data.catalogClassification?JSON.stringify(data.catalogClassification):null],
    );
    for (const [index, line] of data.lines.entries()) {
      await client.query(
        `INSERT INTO recipe_lines (id, recipe_id, food_id, quantity, unit_id, sort_order,serving_part,cooking_factor,ingredient_recipe_id,cooking_state,portion_rule)
         VALUES ($1, $2, $3, $4, $5, $6,$7,$8,$9,$10,$11::jsonb)`,
        [randomUUID(), id, line.foodId, line.quantity, line.unitId, index,line.servingPart ?? 'main',line.foodId&&(line.cookingState??'legacy')==='legacy'?line.cookingFactor??null:null,line.recipeId??null,line.cookingState??'legacy',JSON.stringify(line.portionRule??{})],
      );
    }
    await saveChoiceGroups(client,id,data);
    await requireCatalogueCookingFactors(client,data.lines);
    validateRecipeGraph(await loadRecipeGraph(client,data.householdId));
    await syncServingParts(client,id,data);
    await syncRecipeParents(client,id,data.householdId);
}

export async function createRecipe(pool, data) {
  const client = await pool.connect();
  const id = randomUUID();
  try {
    await client.query('BEGIN');
    await lockHouseholdInventory(client,data.householdId);
    await insertRecipe(client,id,data);
    const recipe = await readRecipe(client, id);
    await client.query('COMMIT');
    return recipe;
  } catch (error) {
    await client.query('ROLLBACK');
    if ([...componentErrors,'invalid-recipe-classification','unknown-choice-food','invalid-choice-list','cooking-factor-required','serving-weight-conversion-required','invalid-serving-weight','serving-part-removal-not-supported','serving-parts-cannot-be-disabled'].includes(error.message)) return {error:error.message};
    if (error.code === '23503') return { error: 'unknown-household-food-or-unit' };
    throw error;
  } finally {
    client.release();
  }
}

export async function listRecipes(pool, householdId) {
  const result=await pool.query(`SELECT id, household_id,output_units, name, description, yield_amount, yield_unit_id, instructions, source_url, recipe_type, production_type,minimum_production_amount,minimum_production_unit_id, meal_moments,separate_starch,serving_weights,cooking_factors,parent_recipe_id,serving_part,serving_part_active,version,recipe_archived,replaced_by_recipe_id,cooking_details,instruction_steps,review_validated,rating_enabled,created_by_account_id,choice_groups,choice_instance,choice_origin,portioning_mode,catalog_classification,
            EXISTS (SELECT 1 FROM recipe_images WHERE recipe_id=recipes.id) AS image_available,
            (SELECT count(*) FROM recipes siblings WHERE siblings.parent_recipe_id=recipes.parent_recipe_id AND siblings.serving_part_active) AS sibling_count,
            (SELECT parent.name FROM recipes parent WHERE parent.id=recipes.parent_recipe_id) AS parent_recipe_name,
            (SELECT parent.cooking_factors FROM recipes parent WHERE parent.id=recipes.parent_recipe_id) AS parent_cooking_factors
       FROM recipes WHERE household_id = $1 ORDER BY name, created_at DESC`,[householdId]);
  if(!result.rows.length)return [];
  const lines=await pool.query(`SELECT l.recipe_id,l.id,l.food_id,l.ingredient_recipe_id,l.quantity,l.unit_id,l.sort_order,l.serving_part,l.cooking_factor,l.cooking_state,l.portion_rule,f.cooking_factor AS food_cooking_factor,original.cooking_factor AS original_cooking_factor
    FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id LEFT JOIN foods f ON f.id=l.food_id
    LEFT JOIN LATERAL (
      SELECT p.cooking_factor FROM (
        SELECT cooking_factor,food_id,row_number() OVER (ORDER BY sort_order,id)-1 AS position
        FROM recipe_lines WHERE recipe_id=CASE WHEN r.serving_part_active THEN r.parent_recipe_id END AND serving_part=r.serving_part
      ) p WHERE p.position=l.sort_order AND p.food_id=l.food_id
    ) original ON TRUE WHERE r.household_id=$1 ORDER BY l.sort_order,l.id`,[householdId]);
  const foodIds=[...new Set([...lines.rows.map(l=>l.food_id),...result.rows.flatMap(r=>(r.choice_groups??[]).flatMap(g=>g.options.map(o=>o.foodId)))])].filter(Boolean);
  const foods=foodIds.length?await pool.query(`SELECT f.id, f.canonical_name AS name, f.brand, f.source, f.source_reference,
            f.source_note, f.grams_per_millilitre, f.food_category,f.portion_rules,f.cooking_factor AS food_cooking_factor,
            jsonb_object_agg(n.id, fn.value_per_100g ORDER BY n.sort_order)
              FILTER (WHERE n.id IS NOT NULL) AS nutrient_values,
            COALESCE((SELECT jsonb_object_agg(c.unit_id, c.grams_per_unit)
                        FROM food_unit_conversions c WHERE c.food_id = f.id), '{}'::jsonb) AS grams_per_unit
       FROM foods f
       LEFT JOIN food_nutrients fn ON fn.food_id = f.id
       LEFT JOIN nutrients n ON n.id = fn.nutrient_id
      WHERE f.id = ANY($1::uuid[])
      GROUP BY f.id`,[foodIds]):{rows:[]};
  const context={recipes:new Map(result.rows.map(r=>[r.id,r])),lines:new Map(),foods:new Map(foods.rows.map(f=>[f.id,f])),resolved:new Map(),graph:lines.rows.some(l=>l.ingredient_recipe_id)?await loadRecipeGraph(pool,householdId):null};
  for(const line of lines.rows){if(!context.lines.has(line.recipe_id))context.lines.set(line.recipe_id,[]);context.lines.get(line.recipe_id).push(line);}
  const recipes=[];for(const row of result.rows.filter(r=>!r.parent_recipe_id))recipes.push(await readRecipe(pool,row.id,[],context));return recipes;
}

async function hasRecipeReferences(client,id,householdId){
  const result=await client.query(`WITH ids AS (
    SELECT id FROM recipes WHERE household_id=$1 AND (id=$2 OR parent_recipe_id=$2)
  ) SELECT 1 FROM stock_lots WHERE recipe_id IN (SELECT id FROM ids)
    UNION ALL SELECT 1 FROM recipe_stock_uses WHERE recipe_id IN (SELECT id FROM ids)
    UNION ALL SELECT 1 FROM planned_meal_items WHERE recipe_id IN (SELECT id FROM ids)
    UNION ALL SELECT 1 FROM recipe_lines WHERE ingredient_recipe_id IN (SELECT id FROM ids)
    LIMIT 1`,[householdId,id]);
  return result.rowCount>0;
}

async function hasAdaptedRecipeReferences(client,id,householdId) {
  const result=await client.query(`WITH RECURSIVE dependent(id) AS (
    SELECT id FROM recipes WHERE household_id=$2 AND (id=$1 OR parent_recipe_id=$1)
    UNION
    SELECT r.id FROM dependent d JOIN recipe_lines l ON l.ingredient_recipe_id=d.id
    JOIN recipes r ON r.id=l.recipe_id AND r.household_id=$2
  )
  SELECT 1 FROM dependent d JOIN recipes r ON r.id=d.id
  WHERE r.choice_origin ? 'adaptedFrom' LIMIT 1`,[id,householdId]);
  return result.rows.length>0;
}

async function replaceRecipe(client,id,data){
  if(data.ratingEnabled===undefined)data={...data,ratingEnabled:(await readRecipe(client,id)).ratingEnabled};
  const replacementId=randomUUID();
  await insertRecipe(client,replacementId,data);
  await client.query('UPDATE recipes SET created_by_account_id=(SELECT created_by_account_id FROM recipes WHERE id=$1) WHERE id=$2',[id,replacementId]);
  await client.query(`UPDATE recipes SET recipe_archived=true,replaced_by_recipe_id=$2,name=name||' (ancienne version)',rating_enabled=$3 WHERE id=$1 OR parent_recipe_id=$1`,[id,replacementId,data.ratingEnabled]);
  await client.query('UPDATE recipe_images SET recipe_id=$2 WHERE recipe_id=$1',[id,replacementId]);
  return {...await readRecipe(client,replacementId),replacesRecipeId:id};
}

export async function updateRecipe(pool, id, data, expectedVersion=null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockHouseholdInventory(client,data.householdId);
    if(expectedVersion!==null){
      const found=await client.query('SELECT version FROM recipes WHERE id=$1 AND household_id=$2 AND parent_recipe_id IS NULL FOR UPDATE',[id,data.householdId]);
      if(!found.rowCount){await client.query('ROLLBACK');return null;}
      if(Number(found.rows[0].version)!==expectedVersion){await client.query('ROLLBACK');return {error:'recipe-version-conflict'};}
    }
    if(data.lines.some(line=>line.recipeId===id))throw new Error('recipe-ingredient-cycle');
    const previous=await client.query('SELECT yield_amount,yield_unit_id,production_type,output_units,separate_starch,serving_weights,recipe_archived,replaced_by_recipe_id,choice_instance,choice_groups,recipe_type,catalog_classification FROM recipes WHERE id=$1 AND household_id=$2 AND parent_recipe_id IS NULL',[id,data.householdId]);
    const old=previous.rows[0];
    if(!old){await client.query('ROLLBACK');return null;}
    if(data.choiceGroups===undefined&&old.choice_groups?.length){await client.query('ROLLBACK');return {error:'recipe-choice-editor-required'};}
    if(old.choice_instance){await client.query('ROLLBACK');return {error:'recipe-choice-instance-readonly'};}
    if(old.recipe_archived){
      await client.query('ROLLBACK');
      return {error:'recipe-replaced',replacementId:old.replaced_by_recipe_id};
    }
    if(data.catalogClassification===undefined)data={...data,catalogClassification:old.recipe_type===data.recipeType?old.catalog_classification:null};
    await assertRecipeClassification(client,data);
    const previousLines=await client.query('SELECT food_id,ingredient_recipe_id,unit_id,portion_rule FROM recipe_lines WHERE recipe_id=$1 ORDER BY sort_order,id',[id]);
    for (const [index,line] of data.lines.entries()) {
      const previousLine=previousLines.rows[index];
      if (line.portionRule===undefined && previousLine && previousLine.food_id===line.foodId &&
          previousLine.ingredient_recipe_id===line.recipeId && previousLine.unit_id===line.unitId) line.portionRule=previousLine.portion_rule;
    }
    const keys=data.separateStarch?[...new Set(data.lines.map(line=>line.servingPart??'main'))].sort().join(','):'';
    const oldKeys=old.separate_starch?Object.keys(old.serving_weights??{}).sort().join(','):'';
    const outputUnitsChanged=Object.keys({...old.output_units,...data.outputUnits}).some(unit=>unit!==data.yield.unitId&&old.output_units?.[unit]!==data.outputUnits?.[unit]);
    if (await hasAdaptedRecipeReferences(client,id,data.householdId)) {
      const revised=await replaceRecipe(client,id,data);
      await client.query('COMMIT');
      return revised;
    }
    if(old.yield_unit_id!==data.yield.unitId || old.production_type!==data.productionType || oldKeys!==keys || outputUnitsChanged){
      if(await hasRecipeReferences(client,id,data.householdId) || (!data.separateStarch && oldKeys.includes(','))){
        const revised=await replaceRecipe(client,id,data);
        await client.query('COMMIT');
        return revised;
      }
    }
    if (!data.separateStarch) await restoreOriginalServingMode(client,id);
    const updated = await client.query(
      `UPDATE recipes SET name = $3, description = $4, yield_amount = $5,
              yield_unit_id = $6, instructions = $7, source_url = $8, recipe_type = $9, production_type = $10, meal_moments = $11,separate_starch=$12,serving_weights=CASE WHEN $12 THEN serving_weights ELSE '{}'::jsonb END,cooking_factors=$13::jsonb,output_units=$14::jsonb,minimum_production_amount=$15,minimum_production_unit_id=$16,cooking_details=COALESCE($17::jsonb,cooking_details),instruction_steps=$18::jsonb,review_validated=COALESCE($19,review_validated),rating_enabled=COALESCE($20,rating_enabled), catalog_classification=$21::jsonb, version = version + 1, updated_at = now()
        WHERE id = $1 AND household_id = $2 AND parent_recipe_id IS NULL RETURNING id`,
      [id, data.householdId, data.name, data.description, data.yield.amount, data.yield.unitId, data.instructions, data.sourceUrl, data.recipeType, data.productionType, data.mealMoments,data.separateStarch ?? false,JSON.stringify(data.lines.every(line=>line.recipeId||(line.cookingState??'legacy')!=='legacy')?{}:data.cookingFactors??{main:1,starch:3}),JSON.stringify(data.outputUnits??{}),data.minimumProductionAmount??0,data.minimumProductionUnitId??data.yield.unitId,data.cooking===undefined?null:JSON.stringify(data.cooking),JSON.stringify(data.steps??instructionSteps(data.instructions)),data.reviewValidated??null,data.ratingEnabled??null,data.catalogClassification?JSON.stringify(data.catalogClassification):null],
    );
    if (!updated.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query('DELETE FROM recipe_lines WHERE recipe_id = $1', [id]);
    for (const [index, line] of data.lines.entries()) {
      await client.query(
        `INSERT INTO recipe_lines (id, recipe_id, food_id, quantity, unit_id, sort_order,serving_part,cooking_factor,ingredient_recipe_id,cooking_state,portion_rule)
         VALUES ($1, $2, $3, $4, $5, $6,$7,$8,$9,$10,$11::jsonb)`,
        [randomUUID(), id, line.foodId, line.quantity, line.unitId, index,line.servingPart ?? 'main',line.foodId&&(line.cookingState??'legacy')==='legacy'?line.cookingFactor??null:null,line.recipeId??null,line.cookingState??'legacy',JSON.stringify(line.portionRule??{})],
      );
    }
    await saveChoiceGroups(client,id,data);
    await requireCatalogueCookingFactors(client,data.lines);
    validateRecipeGraph(await loadRecipeGraph(client,data.householdId));
    await syncServingParts(client,id,data);
    await syncRecipeParents(client,id,data.householdId);
    const recipe = await readRecipe(client, id);
    await client.query('COMMIT');
    return recipe;
  } catch (error) {
    await client.query('ROLLBACK');
    if ([...componentErrors,'invalid-recipe-classification','unknown-choice-food','invalid-choice-list','cooking-factor-required','serving-weight-conversion-required','invalid-serving-weight','serving-part-removal-not-supported','serving-parts-cannot-be-disabled'].includes(error.message)) return {error:error.message};
    if (error.code === '23503') return { error: 'unknown-household-food-or-unit' };
    throw error;
  } finally {
    client.release();
  }
}

export async function readRecipe(client, id, path=[], context=null, preview=null) {
  if(path.includes(id))throw new Error('recipe-ingredient-cycle');
  if(context?.resolved.has(id))return context.resolved.get(id);
  const recipeResult = context ? {rows:context.recipes.has(id)?[context.recipes.get(id)]:[]} : await client.query(
    `SELECT id, household_id,output_units, name, description, yield_amount, yield_unit_id, instructions, source_url, recipe_type, production_type,minimum_production_amount,minimum_production_unit_id, meal_moments,separate_starch,serving_weights,cooking_factors,parent_recipe_id,serving_part,serving_part_active,version,recipe_archived,replaced_by_recipe_id,cooking_details,instruction_steps,review_validated,rating_enabled,created_by_account_id,choice_groups,choice_instance,choice_origin,portioning_mode,catalog_classification,
            EXISTS (SELECT 1 FROM recipe_images WHERE recipe_id=recipes.id) AS image_available,
            (SELECT count(*) FROM recipes siblings WHERE siblings.parent_recipe_id=recipes.parent_recipe_id AND siblings.serving_part_active) AS sibling_count,
            (SELECT parent.name FROM recipes parent WHERE parent.id=recipes.parent_recipe_id) AS parent_recipe_name,
            (SELECT parent.cooking_factors FROM recipes parent WHERE parent.id=recipes.parent_recipe_id) AS parent_cooking_factors
       FROM recipes WHERE id = $1`, [id],
  );
  const row = preview&&recipeResult.rows[0]?{...recipeResult.rows[0],name:preview.name,choice_groups:[]}:recipeResult.rows[0];
  if (!row) return null;
  const linesResult = preview ? {rows:[]} : context ? {rows:context.lines.get(id)??[]} : await client.query(
    `SELECT l.id,l.food_id,l.ingredient_recipe_id,l.quantity,l.unit_id,l.sort_order,l.serving_part,l.cooking_factor,l.cooking_state,l.portion_rule,f.cooking_factor AS food_cooking_factor,original.cooking_factor AS original_cooking_factor
      FROM recipe_lines l LEFT JOIN foods f ON f.id=l.food_id
      LEFT JOIN LATERAL (
        SELECT p.cooking_factor FROM (
          SELECT cooking_factor,food_id,row_number() OVER (ORDER BY sort_order,id)-1 AS position
          FROM recipe_lines WHERE recipe_id=$2 AND serving_part=$3
        ) p WHERE p.position=l.sort_order AND p.food_id=l.food_id
      ) original ON TRUE
      WHERE l.recipe_id = $1 ORDER BY l.sort_order`, [id,row.serving_part_active===false?null:row.parent_recipe_id??null,row.serving_part??null],
  );
  const lines = preview ? preview.lines.map(line=>({...line})) : linesResult.rows.map((line) => ({
    id: line.id, foodId: line.food_id, recipeId:line.ingredient_recipe_id??null, quantity: Number(line.quantity), unitId: line.unit_id,
    componentId: null, variantId: null, servingPart: line.serving_part ?? 'main', cookingFactor: line.cooking_factor == null ? null : Number(line.cooking_factor),cookingState:line.cooking_state??'legacy',foodCookingFactor:line.food_cooking_factor==null?null:Number(line.food_cooking_factor),
    portionRule:line.portion_rule??{},
    originalCookingFactor:line.original_cooking_factor==null?null:Number(line.original_cooking_factor),
  }));
  const foodIds = [...new Set([...lines.map(line=>line.foodId),...(row.choice_groups??[]).flatMap(g=>g.options.map(o=>o.foodId))])].filter(Boolean);
  const foodsResult = context ? {rows:foodIds.map(id=>context.foods.get(id)).filter(Boolean)} : foodIds.length ? await client.query(
    `SELECT f.id, f.canonical_name AS name, f.brand, f.source, f.source_reference,
            f.source_note, f.grams_per_millilitre, f.food_category,f.portion_rules,f.cooking_factor AS food_cooking_factor,
            jsonb_object_agg(n.id, fn.value_per_100g ORDER BY n.sort_order)
              FILTER (WHERE n.id IS NOT NULL) AS nutrient_values,
            COALESCE((SELECT jsonb_object_agg(c.unit_id, c.grams_per_unit)
                        FROM food_unit_conversions c WHERE c.food_id = f.id), '{}'::jsonb) AS grams_per_unit
       FROM foods f
       LEFT JOIN food_nutrients fn ON fn.food_id = f.id
       LEFT JOIN nutrients n ON n.id = fn.nutrient_id
      WHERE f.id = ANY($1::uuid[])
      GROUP BY f.id`, [foodIds],
  ) : { rows: [] };
  const nutrients = {
    energy_kcal: 'energyKcal', protein_g: 'proteinG', carbohydrate_g: 'carbohydrateG',
    fat_g: 'fatG', fibre_g: 'fibreG',
  };
  const foods = foodsResult.rows.map((food) => {
    const values = food.nutrient_values ?? {};
    const nutrientsPer100g = Object.fromEntries(Object.entries(nutrients).map(([dbKey, key]) => [key, values[dbKey] == null ? null : Number(values[dbKey])]));
    return {
      id: food.id, name: food.name, aliases: [], brand: food.brand, source: food.source,
      sourceReference: food.source_reference, category:food.food_category, portionRules:food.portion_rules??{}, nutrientsPer100g,
      gramsPerUnit: Object.fromEntries(Object.entries(food.grams_per_unit ?? {}).map(([key, value]) => [key, Number(value)])),
      gramsPerMillilitre: food.grams_per_millilitre == null ? null : Number(food.grams_per_millilitre),
    };
  });
  if(preview)for(const line of lines)if(line.foodId){const food=foodsResult.rows.find(f=>f.id===line.foodId);line.foodCookingFactor=food?.food_cooking_factor==null?null:Number(food.food_cooking_factor);}
  const nutritionLines=lines.map(line=>({...line}));
  const servingLoad={};
  let containsWhey=foods.some(food=>[food.name,food.category].some(value=>{
    const name=String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    return !/\bsans\s+(?:whey|lactoserum)\b/.test(name)&&/\b(?:whey|lactoserum)\b/.test(name);
  }));
  const graph=lines.some(line=>line.recipeId)?context?.graph??await loadRecipeGraph(client,row.household_id):null;
  for(const [index,line] of lines.entries())if(line.recipeId){
    const component=await readRecipe(client,line.recipeId,[...path,id],context);
    const fraction=recipeFraction(graph,line.recipeId,line.quantity,line.unitId);
    containsWhey ||= component.containsWhey;
    if(/^(?:pains?|bagels?|baguettes?)\b/i.test(component.name)){
      addServingLoad(servingLoad,{...component.servingLoad,starch:recipeWeight(graph,line.recipeId)/component.yield.amount||null},fraction*component.yield.amount);
    }else addServingLoad(servingLoad,component.servingLoad,fraction*component.yield.amount);
    line.foodName=component.name;line.recipeName=component.name;
    foods.push({id:line.recipeId,name:component.name,nutrientsPer100g:component.nutrition.batch,gramsPerUnit:{}});
    nutritionLines[index]={...line,foodId:line.recipeId,quantity:fraction*100,unitId:'g'};
    if(!component.nutrition.complete)line.componentIncomplete=true;
    line.componentEnergyKnown=component.energyKnown;
  }
  const nutrition = calculateRecipeNutrition(nutritionLines, foods, Number(row.yield_amount));
  for(const [index,line] of lines.entries())if(line.componentIncomplete){
    nutrition.complete=false;
    if(!nutrition.lineIssues.some(issue=>issue.lineIndex===index))nutrition.lineIssues.push({lineIndex:index,reason:'component-data-missing',missingNutrients:[]});
  }
  if (row.parent_recipe_id) nutrition.perYieldUnit = Object.fromEntries(Object.entries(nutrition.batch).map(([key,value]) => [key,value == null ? null : value / Number(row.yield_amount)]));
  const foodById = new Map(foods.map((food) => [food.id, food]));
  for(const line of lines.filter(line=>line.foodId)){
    addServingLoad(servingLoad,servingIngredientLoad({...line,cookingFactor:line.cookingFactor??line.originalCookingFactor},
      foodById.get(line.foodId),row.parent_cooking_factors??row.cooking_factors,row.serving_part??line.servingPart));
  }
  if(row.serving_part==='starch'&&!Object.hasOwn(servingLoad,'starch'))servingLoad.starch=Number(row.yield_amount);
  if(row.serving_part==='vegetables')servingLoad.vegetables=Number(row.yield_amount);
  const servingParts = [], archivedServingParts=[];
  if (row.separate_starch && !preview) {
    const children = context ? {rows:[...context.recipes.values()].filter(r=>r.parent_recipe_id===id).sort((a,b)=>String(a.serving_part).localeCompare(String(b.serving_part)))} : await client.query('SELECT id,serving_part_active FROM recipes WHERE parent_recipe_id=$1 ORDER BY serving_part', [id]);
    for (const child of children.rows) (child.serving_part_active?servingParts:archivedServingParts).push(await readRecipe(client,child.id,[...path,id],context));
  }
  const counted=Number(row.sibling_count)>1 && row.yield_unit_id==='g' && lines.length===1 && ['piece','slice'].includes(lines[0].unitId) ? lines[0] : null;
  const declaredCountUnit=row.portioning_mode==='piece'&&row.yield_unit_id==='g'
    ? ['piece','slice'].find(unit=>Number(row.output_units?.[unit])>0):null;
  const servingDisplay=counted?{unitId:counted.unitId,amount:counted.quantity,gramsPerUnit:Number(row.yield_amount)/counted.quantity,
    ingredientName:counted.foodName??foodById.get(counted.foodId)?.name??null}:declaredCountUnit?{unitId:declaredCountUnit,amount:Number(row.output_units[declaredCountUnit]),
      gramsPerUnit:Number(row.yield_amount)/Number(row.output_units[declaredCountUnit]),ingredientName:null}:null;
  if(preview&&graph)graph.set(id,{...graph.get(id),lines:lines.map(line=>({gramsPerUnit:{},...foodById.get(line.foodId),...line}))});
  const servingWeightG=recipeWeight(graph??new Map([[id,{
    yield:{amount:Number(row.yield_amount),unitId:row.yield_unit_id},outputUnits:row.output_units??{},
    separateStarch:row.separate_starch,cookingFactors:row.cooking_factors??{},
    lines:lines.map(line=>({gramsPerUnit:{},...foodById.get(line.foodId),...line})),
  }]]),id);
  const energyKnown=nutrition.batch.energyKcal!=null&&!nutrition.lineIssues.some(issue=>
    issue.reason==='component-data-missing'?lines[issue.lineIndex].componentEnergyKnown!==true:
      issue.reason!=='nutrient-data-missing'||issue.missingNutrients.includes('energyKcal'));
  const resolved = {
    containsWhey,servingWeightG,energyKnown,servingDisplay,choiceGroups:(row.choice_groups??[]).map(g=>({...g,options:g.options.map(o=>({...o,foodName:foodById.get(o.foodId)?.name??o.foodName}))})),choiceInstance:row.choice_instance??false,choiceOrigin:row.choice_origin??null,
    eggServingStep:lines.length===1&&lines[0].foodId&&servingLoad.eggs>0?Number(row.yield_amount)/servingLoad.eggs:null,
    servingLoad:Object.fromEntries(Object.entries(servingLoad).map(([key,value])=>[key,value==null?null:value/Number(row.yield_amount)])),
    portioningMode:row.portioning_mode,
    separateStarch:row.separate_starch ?? false,servingWeights:row.serving_weights ?? {},cookingFactors:row.cooking_factors ?? {main:1,starch:3},parentRecipeId:row.parent_recipe_id ?? null,parentRecipeName:row.parent_recipe_name??null,servingPart:row.serving_part ?? null,servingPartActive:row.serving_part_active??true,servingParts,archivedServingParts,imageAvailable:Boolean(row.image_available),
    id: row.id,createdByAccountId:row.created_by_account_id??null, version: Number(row.version ?? 0), name: row.name, description: row.description, instructions: row.instructions ?? '',reviewValidated:Boolean(row.review_validated),ratingEnabled:row.rating_enabled!==false,steps:row.instruction_steps??instructionSteps(row.instructions),cooking:row.cooking_details??{}, sourceUrl: row.source_url ?? null,
    recipeType: row.recipe_type ?? 'dish', ...(row.catalog_classification?{catalogClassification:row.catalog_classification}:{}), productionType: row.production_type ?? 'none', mealMoments: row.meal_moments ?? [],
    recipeArchived:row.recipe_archived??false,replacedByRecipeId:row.replaced_by_recipe_id??null,outputUnits:row.output_units??{},minimumProductionAmount:Number(row.minimum_production_amount??0),minimumProductionUnitId:row.minimum_production_unit_id??row.yield_unit_id,
    yield: { amount: Number(row.yield_amount), unitId: row.yield_unit_id },
    lines: lines.map((line, index) => ({ ...line, foodName: line.foodName??foodById.get(line.foodId)?.name ?? null,
      suggestedServingPart: suggestedIngredientService(foodById.get(line.foodId)), foodCategory:foodById.get(line.foodId)?.category??null,
      ...(foodById.get(line.foodId)?.portionRules?.[line.unitId]?{foodPortionRule:foodById.get(line.foodId).portionRules[line.unitId]}:{}), resolved: !nutrition.unresolvedLineIndexes.includes(index) })),
    nutrition:row.choice_origin?.adaptedFrom?row.choice_origin.nutrition??nutrition:nutrition,
  };
  context?.resolved.set(id,resolved);return resolved;
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function syncRecipeParents(client,id,householdId,path=[]) {
  if(path.includes(id))throw new Error('recipe-ingredient-cycle');
  const parents=await client.query('SELECT DISTINCT r.id FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id WHERE l.ingredient_recipe_id=$1 AND r.household_id=$2 AND r.parent_recipe_id IS NULL',[id,householdId]);
  for(const parent of parents.rows){
    const recipe=await readRecipe(client,parent.id);
    await syncServingParts(client,parent.id,{...recipe,householdId});
    await client.query('UPDATE recipes SET version=version+1,updated_at=now() WHERE id=$1',[parent.id]);
    await syncRecipeParents(client,parent.id,householdId,[...path,id]);
  }
}

