import {adaptPlannedItems} from './planned-composition.mjs';
import {mealStockReadiness} from './meal-stock-readiness.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { readRecipe } from './recipes.mjs';
import { lockHouseholdInventory } from './ingredient-stock.mjs';
import { parisToday } from './automatic-profile.mjs';

const slots = new Set(['breakfast', 'lunch', 'dinner', 'snack', 'evening_snack']);

export function validatePlannedMeal(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid-body' };
  if (!isUuid(input.householdId)) return { error: 'invalid-household-id' };
  if (input.compositionToken!=null && (typeof input.compositionToken!=='string' || !/^[a-f0-9]{64}$/.test(input.compositionToken))) {
    return {error:'invalid-composition-token'};
  }
  if (!isDate(input.mealDate)) return { error: 'invalid-meal-date' };
  if (!slots.has(input.slot)) return { error: 'invalid-meal-slot' };
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  if (notes.length > 1000) return { error: 'notes-too-long' };
  const isOccasion = input.isOccasion === true;
  const occasionTitle = typeof input.occasionTitle === 'string' ? input.occasionTitle.trim() : '';
  if (isOccasion && (!occasionTitle || occasionTitle.length > 200)) return { error: 'occasion-title-required' };
  if (!Array.isArray(input.attendeeIds) || input.attendeeIds.length < 1 || input.attendeeIds.length > 30) return { error: 'attendees-required' };
  const attendeeIds = [...new Set(input.attendeeIds)];
  if (attendeeIds.length !== input.attendeeIds.length || attendeeIds.some((id) => !isUuid(id))) return { error: 'invalid-attendee-ids' };
  if (!Array.isArray(input.items) || input.items.length > 30 || (!isOccasion && input.items.length < 1) || (isOccasion && input.items.length)) return { error: isOccasion ? 'occasion-cannot-have-recipes' : 'planned-items-required' };
  const occasionEnergy = [];
  if (isOccasion) {
    if (!Array.isArray(input.occasionEnergy) || input.occasionEnergy.length !== attendeeIds.length) return { error: 'occasion-energy-required' };
    const seenEnergy = new Set();
    for (const entry of input.occasionEnergy) {
      const kcal = Number(entry?.kcal);
      if (!isUuid(entry?.personId) || !attendeeIds.includes(entry.personId) || seenEnergy.has(entry.personId) || !Number.isFinite(kcal) || kcal < 0 || kcal > 100000) return { error: 'invalid-occasion-energy' };
      seenEnergy.add(entry.personId); occasionEnergy.push({ personId: entry.personId, kcal });
    }
  }
  const items = [];
  for (const item of input.items) {
    if (!item || !isUuid(item.recipeId) || !Array.isArray(item.amounts)) return { error: 'invalid-planned-item' };
    const role = item.role ?? 'main';
    if (!['main', 'accompaniment', 'beverage', 'dessert', 'sauce'].includes(role)) return { error: 'invalid-planned-item-role' };
    const categoryId = item.categoryId ?? role;
    if (typeof categoryId !== 'string' || !/^[a-z][a-z0-9_-]{0,39}$/.test(categoryId)) return { error:'invalid-planned-item-category' };
    if (item.amounts.length < 1 || item.amounts.length > attendeeIds.length) return { error: `invalid-${role}-amounts` };
    const seen = new Set();
    const amounts = [];
    for (const amount of item.amounts) {
      if (!amount || !isUuid(amount.personId) || !attendeeIds.includes(amount.personId) || seen.has(amount.personId)) return { error: 'invalid-planned-amount-person' };
      const value = amount.quantity;
      const quantity = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
      if (!Number.isFinite(quantity) || quantity < 0 || quantity > 100000) return { error: 'invalid-planned-quantity' };
      seen.add(amount.personId);
      if (quantity > 0) amounts.push({ personId: amount.personId, quantity });
    }
    if (amounts.length) items.push({ recipeId: item.recipeId, role, categoryId, amounts });
  }
  if (!isOccasion && !items.length) return { error: 'planned-items-required' };
  return { data: { householdId: input.householdId, mealDate: input.mealDate, slot: input.slot, notes, attendeeIds, items, isOccasion, occasionTitle, occasionEnergy,...(input.compositionToken?{compositionToken:input.compositionToken}:{}),...(input.adaptComposition===true?{adaptComposition:true}:{}),...(input.requireEmptySlot===true?{requireEmptySlot:true}:{}) } };
}

export async function listPlannedMeals(pool,householdId,weekStart){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');await lockHouseholdInventory(client,householdId);
  const result=await client.query(`SELECT id,meal_date::text AS meal_date,slot,notes,is_occasion,occasion_title,prepared_at
    FROM planned_meals WHERE household_id=$1 AND meal_date>=$2::date AND meal_date<$2::date+7
    ORDER BY meal_date,CASE slot WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 WHEN 'snack' THEN 3 WHEN 'dinner' THEN 4 ELSE 5 END,created_at`,[householdId,weekStart]);
  const meals=[];for(const row of result.rows)meals.push(await readPlannedMeal(client,row,householdId));
  const readiness=meals.some(m=>!m.preparedAt&&m.items.length)?(await mealStockReadiness(client,householdId)).meals:new Map();
  await client.query('COMMIT');return meals.map(meal=>({...meal,...(readiness.get(meal.id)??{})}));
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function listPlannedRecipeIds(pool, householdId, fromDate) {
  const result = await pool.query(
    `WITH RECURSIVE used(recipe_id) AS (
       SELECT i.recipe_id FROM planned_meals m JOIN planned_meal_items i ON i.meal_id=m.id
       WHERE m.household_id=$1 AND m.meal_date >= $2::date
       UNION
       SELECT l.ingredient_recipe_id FROM used u JOIN recipe_lines l ON l.recipe_id=u.recipe_id
       WHERE l.ingredient_recipe_id IS NOT NULL
     )
     SELECT DISTINCT COALESCE((r.choice_origin->>'adaptedFrom')::uuid,COALESCE(r.parent_recipe_id,r.id)) AS recipe_id
     FROM used u JOIN recipes r ON r.id=u.recipe_id AND r.household_id=$1
     ORDER BY recipe_id`,
    [householdId, fromDate],
  );
  return result.rows.map(row => row.recipe_id);
}

export function plannedCompositionToken(meal) {
  return createHash('sha256').update(JSON.stringify(meal.items.map(item=>[
    item.recipe.choiceOrigin?.adaptedFrom?item.recipe.choiceOrigin.key:item.recipeId,
    item.recipe.version,item.role,item.categoryId,item.amounts,
    item.recipe.nutrition.perYieldUnit,item.recipe.energyKnown,
  ]))).digest('hex');
}

export async function savePlannedMeal(pool,id,data,{preview=false}={}) {
 const client=await pool.connect();
 try {
  await client.query('BEGIN');await lockHouseholdInventory(client,data.householdId);
  const saved=await savePlannedMealInTransaction(client,id,data);
  if (saved?.items && data.adaptComposition && (preview||data.compositionToken)) {
    const seal=plannedCompositionToken(saved);
    if (!preview && seal!==data.compositionToken) {
      await client.query('ROLLBACK');
      return {error:'composition-preview-stale'};
    }
    if (preview) saved.compositionToken=seal;
  }
  await client.query(preview||saved?.error||!saved?'ROLLBACK':'COMMIT');return saved;
 }catch(error){await client.query('ROLLBACK');if(error.code==='23503')return {error:'invalid-planned-reference'};throw error;}finally{client.release();}
}

export async function savePlannedMealInTransaction(client,id,data,idOnly=false) {
 const mealId=id??randomUUID();
    if(!id&&data.requireEmptySlot){const occupied=await client.query('SELECT 1 FROM planned_meals WHERE household_id=$1 AND meal_date=$2::date AND slot=$3 LIMIT 1',[data.householdId,data.mealDate,data.slot]);if(occupied.rows.length){return {error:'planning-slot-unavailable'};}}

    const people = await client.query(
      `SELECT p.id FROM people p WHERE p.household_id=$1 AND p.id=ANY($2::uuid[])
        AND (p.active OR EXISTS(SELECT 1 FROM planned_meal_attendees a JOIN planned_meals m ON m.id=a.meal_id
          WHERE a.person_id=p.id AND m.id=$3 AND m.household_id=$1 AND m.meal_date=$4::date AND m.slot=$5))
        FOR SHARE OF p`,
      [data.householdId, data.attendeeIds, id, data.mealDate, data.slot],
    );
    if (people.rowCount !== data.attendeeIds.length) {

      return { error: 'attendee-not-in-household' };
    }
    const recipes = await client.query(
      'SELECT id,recipe_archived AND replaced_by_recipe_id IS NULL AS retired,COALESCE(choice_origin,(SELECT parent.choice_origin FROM recipes parent WHERE parent.id=recipes.parent_recipe_id)) AS choice_origin FROM recipes WHERE household_id = $1 AND id = ANY($2::uuid[])',
      [data.householdId, [...new Set(data.items.map((item) => item.recipeId))]],
    );
    if (recipes.rowCount !== new Set(data.items.map((item) => item.recipeId)).size) {

      return { error: 'recipe-not-in-household' };
    }
    if(data.mealDate>=parisToday()&&recipes.rows.some(recipe=>recipe.retired))return {error:'recipe-archived'};
    const combinations=new Map();
    for(const row of recipes.rows){const origin=row.choice_origin;if(!origin?.templateId)continue;if(combinations.has(origin.templateId)&&combinations.get(origin.templateId)!==origin.key){return {error:'one-recipe-combination-per-meal'};}combinations.set(origin.templateId,origin.key);}
    const composition = data.adaptComposition ? await adaptPlannedItems(client,data) : {items:data.items};
    if (composition.error) return composition;
    const normalizedItems = [];
    for (const item of composition.items) {
      const recipe = await client.query('SELECT id,yield_amount,separate_starch FROM recipes WHERE id=$1',[item.recipeId]);
      if (recipe.rows[0]?.separate_starch) {
        const parts = await client.query('SELECT id,serving_part,yield_amount FROM recipes WHERE parent_recipe_id=$1 AND serving_part_active',[item.recipeId]);
        if (!parts.rows.length) {  return {error:'serving-parts-missing'}; }
        for (const part of parts.rows) normalizedItems.push({recipeId:part.id,role:part.serving_part !== 'main' ? 'accompaniment' : item.role,categoryId:part.serving_part !== 'main' ? 'accompaniment' : item.categoryId,amounts:item.amounts.map(amount=>({personId:amount.personId,quantity:amount.quantity/Number(recipe.rows[0].yield_amount)*Number(part.yield_amount)}))});
      } else normalizedItems.push(item);
    }
    if (normalizedItems.some(item=>item.amounts.some(amount=>!Number.isFinite(amount.quantity) || amount.quantity > 100000))) {  return {error:'invalid-planned-quantity'}; }
    if (id) {
      const existing=await client.query('SELECT prepared_at,EXISTS(SELECT 1 FROM recipe_stock_uses u WHERE u.meal_id=planned_meals.id AND u.automatic AND u.cancelled_at IS NULL) AS stock_used FROM planned_meals WHERE id=$1 AND household_id=$2 FOR UPDATE',[id,data.householdId]);
      if(existing.rows[0]?.prepared_at||existing.rows[0]?.stock_used){return {error:'prepared-meal-locked'};}
      const updated = await client.query(
        'UPDATE planned_meals SET meal_date = $3, slot = $4, notes = $5, is_occasion=$6, occasion_title=$7, updated_at = now() WHERE id = $1 AND household_id = $2 RETURNING id',
        [id, data.householdId, data.mealDate, data.slot, data.notes, data.isOccasion ?? false, data.occasionTitle ?? ''],
      );
      if (!updated.rowCount) {  return null; }
      await client.query('DELETE FROM planned_meal_attendees WHERE meal_id = $1', [id]);
      await client.query('DELETE FROM planned_meal_items WHERE meal_id = $1', [id]);
      await client.query('DELETE FROM planned_occasion_energy WHERE meal_id=$1',[id]);
    } else {
      await client.query(
        'INSERT INTO planned_meals (id, household_id, meal_date, slot, notes, is_occasion, occasion_title) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [mealId, data.householdId, data.mealDate, data.slot, data.notes, data.isOccasion ?? false, data.occasionTitle ?? ''],
      );
    }
    for (const personId of data.attendeeIds) {
      await client.query('INSERT INTO planned_meal_attendees (meal_id, person_id) VALUES ($1,$2)', [mealId, personId]);
    }
    for (const entry of data.occasionEnergy ?? []) await client.query('INSERT INTO planned_occasion_energy(meal_id,person_id,energy_kcal) VALUES($1,$2,$3)',[mealId,entry.personId,entry.kcal]);
    for (const [index, item] of normalizedItems.entries()) {
      const itemId = randomUUID();
      await client.query('INSERT INTO planned_meal_items (id, meal_id, recipe_id, sort_order, role, category_id) VALUES ($1,$2,$3,$4,$5,$6)', [itemId, mealId, item.recipeId, index, item.role, item.categoryId ?? item.role]);
      for (const amount of item.amounts) {
        await client.query('INSERT INTO planned_amounts (planned_item_id, person_id, quantity) VALUES ($1,$2,$3)', [itemId, amount.personId, amount.quantity]);
      }
    }
    const saved = idOnly ? {id:mealId} : await readPlannedMeal(client, { id: mealId }, data.householdId);
    return composition.warnings?.length?{...saved,portionWarnings:composition.warnings}:saved;
}

export async function deletePlannedMeal(pool,id,householdId){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');await lockHouseholdInventory(client,householdId);
  const existing=await client.query(`SELECT prepared_at,EXISTS(SELECT 1 FROM recipe_stock_uses u WHERE u.meal_id=m.id AND u.automatic AND u.cancelled_at IS NULL) AS stock_used
    FROM planned_meals m WHERE m.id=$1 AND m.household_id=$2 FOR UPDATE`,[id,householdId]);
  if(!existing.rowCount){await client.query('ROLLBACK');return false;}
  if(existing.rows[0].prepared_at||existing.rows[0].stock_used){await client.query('ROLLBACK');return {error:'prepared-meal-locked'};}
  await client.query('DELETE FROM planned_meals WHERE id=$1 AND household_id=$2',[id,householdId]);await client.query('COMMIT');return true;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export function validateMealDuplication(input) {
  if (!input || !isUuid(input.householdId) || !isUuid(input.requestId)
    || !slots.has(input.slot) || !Array.isArray(input.dates) || !input.dates.length || input.dates.length > 62
    || input.dates.some(date=>!isDate(date)) || new Set(input.dates).size !== input.dates.length) return { error:'invalid-meal-duplication' };
  return {data:{householdId:input.householdId,requestId:input.requestId,slot:input.slot,dates:[...input.dates].sort()}};
}

export async function duplicatePlannedMeal(pool, sourceId, input) {
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await lockHouseholdInventory(client,input.householdId);
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['meal-copy:'+input.householdId+':'+input.requestId]);
    const previous=await client.query('SELECT source_meal_id, target_dates::text[] AS dates, slot, meal_ids FROM planned_meal_duplications WHERE household_id=$1 AND request_id=$2',[input.householdId,input.requestId]);
    if(previous.rowCount){
      const saved=previous.rows[0];await client.query('ROLLBACK');
      if(saved.source_meal_id!==sourceId || saved.slot!==input.slot || JSON.stringify(saved.dates)!==JSON.stringify(input.dates))return {error:'duplication-request-conflict'};
      return {mealIds:saved.meal_ids,replayed:true};
    }
    const source=await client.query('SELECT meal_date::text AS date, slot, notes, is_occasion, occasion_title FROM planned_meals WHERE id=$1 AND household_id=$2 FOR SHARE',[sourceId,input.householdId]);
    if(!source.rowCount){await client.query('ROLLBACK');return {error:'source-meal-not-found'};}
    if(input.slot===source.rows[0].slot && input.dates.includes(source.rows[0].date)){
      await client.query('ROLLBACK');return {error:'source-date-selected'};
    }
    const sourcePeople=await client.query(`SELECT p.active FROM planned_meal_attendees a JOIN people p ON p.id=a.person_id
      WHERE a.meal_id=$1 FOR SHARE OF p`,[sourceId]);
    if(sourcePeople.rows.some(person=>!person.active)){
      await client.query('ROLLBACK');return {error:'attendee-not-in-household'};
    }
    const items=await client.query(`SELECT i.id,i.recipe_id,i.sort_order,i.role,i.category_id,
      r.recipe_archived AND r.replaced_by_recipe_id IS NULL AS retired
      FROM planned_meal_items i JOIN recipes r ON r.id=i.recipe_id WHERE i.meal_id=$1 ORDER BY i.sort_order`,[sourceId]);
    const today=parisToday();
    if(input.dates.some(date=>date>=today)&&items.rows.some(item=>item.retired)){
      await client.query('ROLLBACK');return {error:'recipe-archived'};
    }
    const mealIds=[];
    for(const date of input.dates){
      const id=randomUUID();mealIds.push(id);
      await client.query('INSERT INTO planned_meals(id,household_id,meal_date,slot,notes,is_occasion,occasion_title) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,input.householdId,date,input.slot,source.rows[0].notes,source.rows[0].is_occasion,source.rows[0].occasion_title]);
      await client.query('INSERT INTO planned_meal_attendees(meal_id,person_id) SELECT $1,person_id FROM planned_meal_attendees WHERE meal_id=$2',[id,sourceId]);
      if(source.rows[0].is_occasion)await client.query('INSERT INTO planned_occasion_energy(meal_id,person_id,energy_kcal) SELECT $1,person_id,energy_kcal FROM planned_occasion_energy WHERE meal_id=$2',[id,sourceId]);
      for(const item of items.rows){
        const newId=randomUUID();
        await client.query('INSERT INTO planned_meal_items(id,meal_id,recipe_id,sort_order,role,category_id) VALUES($1,$2,$3,$4,$5,$6)',[newId,id,item.recipe_id,item.sort_order,item.role,item.category_id??item.role]);
        await client.query('INSERT INTO planned_amounts(planned_item_id,person_id,quantity) SELECT $1,person_id,quantity FROM planned_amounts WHERE planned_item_id=$2',[newId,item.id]);
      }
    }
    await client.query('INSERT INTO planned_meal_duplications(household_id,request_id,source_meal_id,target_dates,slot,meal_ids) VALUES($1,$2,$3,$4,$5,$6)',[input.householdId,input.requestId,sourceId,input.dates,input.slot,mealIds]);
    await client.query('COMMIT');return {mealIds};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function readPlannedMeal(client, meal, householdId) {
  let row = meal;
  if (meal.meal_date == null) {
    const result = await client.query('SELECT id, meal_date::text AS meal_date, slot, notes, is_occasion, occasion_title, prepared_at FROM planned_meals WHERE id = $1 AND household_id = $2', [meal.id, householdId]);
    row = result.rows[0];
  }
  if (!row) return null;
  const [attendeesResult, itemsResult] = await Promise.all([
    client.query(
      'SELECT p.id, p.display_name FROM planned_meal_attendees a JOIN people p ON p.id = a.person_id WHERE a.meal_id = $1 ORDER BY p.display_name',
      [row.id],
    ),
    client.query('SELECT id, recipe_id, role, category_id FROM planned_meal_items WHERE meal_id = $1 ORDER BY sort_order', [row.id]),
  ]);
  const items = [];
  for (const item of itemsResult.rows) {
    const [recipe, amounts] = await Promise.all([
      readRecipe(client, item.recipe_id),
      client.query('SELECT person_id, quantity FROM planned_amounts WHERE planned_item_id = $1 ORDER BY person_id', [item.id]),
    ]);
    items.push({
      id: item.id, recipeId: item.recipe_id, role: item.role ?? 'main', categoryId:item.category_id||item.role||'main', recipe,
      amounts: amounts.rows.map((amount) => ({ personId: amount.person_id, quantity: Number(amount.quantity) })),
    });
  }
  const occasionEnergy = row.is_occasion ? (await client.query('SELECT person_id,energy_kcal FROM planned_occasion_energy WHERE meal_id=$1',[row.id])).rows.map((entry)=>({personId:entry.person_id,kcal:Number(entry.energy_kcal)})) : [];
  return {
    id: row.id, mealDate: typeof row.meal_date === 'string' ? row.meal_date.slice(0, 10) : row.meal_date.toISOString().slice(0, 10),
    slot: row.slot, notes: row.notes, isOccasion: Boolean(row.is_occasion), occasionTitle: row.occasion_title ?? '', occasionEnergy,
    preparedAt:row.prepared_at??null,
    attendees: attendeesResult.rows.map((person) => ({ id: person.id, displayName: person.display_name })),
    items,
  };
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
