import {purchaseProductRequirements,listShoppingPreferences,excludedShoppingFood,foodPurchaseMass} from './shopping-products.mjs';
import {recipeRequirements,preparationInputs,recordRecipeUses} from './recipe-ingredients.mjs';
import {loadPreparationStockIdentity,sumPreparationStock} from './preparation-stock-identity.mjs';
import { randomUUID } from 'node:crypto';
import { listFoodStores } from './food-stores.mjs';
import { rawShoppingRequirements } from './shopping-requirements.mjs';
import { purchaseDescription,suggestedPurchaseUnit,purchaseEntry } from './shopping-presentation.mjs';
import { applyPackageUnits,applyPurchaseUnits,listPurchaseUnits } from './purchase-units.mjs';
import { ingredientProjection, lockHouseholdInventory, productionDeductions, readIngredientStock } from './ingredient-stock.mjs';

const routineDefaults = [
  ['bulk_shopping', 'monthly'],
  ['fresh_shopping', 'weekly'],
  ['whey_flour_order', 'monthly'],
  ['pasta_pastry_production', 'monthly'],
  ['bread_production', 'monthly'],
  ['batch_cooking', 'weekly'],
];
const frequencies = new Set(['weekly', 'biweekly', 'monthly']);
const storageTypes = new Set(['pantry', 'fridge', 'freezer']);
const shoppingGroups = new Set(['bulk', 'fresh', 'whey_flour', 'other']);

export function validateRoutineSettings(input) {
  if (!Array.isArray(input) || input.length !== routineDefaults.length) return { error: 'invalid-routines' };
  const seen = new Set();
  const routines = [];
  for (const routine of input) {
    if (!routine || typeof routine !== 'object' || !routineDefaults.some(([id]) => id === routine.routineId)
      || seen.has(routine.routineId) || !frequencies.has(routine.frequency) || !isDate(routine.nextDate)) return { error: 'invalid-routine' };
    seen.add(routine.routineId);
    routines.push({ routineId: routine.routineId, frequency: routine.frequency, nextDate: routine.nextDate });
  }
  return { data: routines };
}

export function validateOrderLinkInput(input) {
  if (!input || typeof input !== 'object' || !isUuid(input.householdId)
    || typeof input.label !== 'string' || !input.label.trim() || input.label.trim().length > 100
    || (input.url != null && typeof input.url !== 'string') || (input.url?.length ?? 0) > 2048
    || (input.homeAssistantEntityId != null && input.homeAssistantEntityId !== ''
      && (typeof input.homeAssistantEntityId !== 'string' || !/^todo\.[a-z0-9_]+$/.test(input.homeAssistantEntityId)))) return { error: 'invalid-order-link' };
  let url = null;
  if (input.url?.trim()) {
    let parsed;
    try { parsed = new URL(input.url.trim()); } catch { return { error: 'invalid-order-link' }; }
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) return { error: 'invalid-order-link' };
    url = parsed.toString();
  }
  return { data: { id: isUuid(input.id) ? input.id : randomUUID(), householdId: input.householdId, label: input.label.trim(), url,
    homeAssistantEntityId:input.homeAssistantEntityId || null } };
}

export async function listOrderLinks(pool, householdId) {
  const result = await pool.query(
    'SELECT id, label, url, home_assistant_entity_id AS "homeAssistantEntityId" FROM household_order_links WHERE household_id=$1 ORDER BY created_at,id', [householdId]);
  return result.rows;
}

export async function saveOrderLink(pool, link) {
  const result = await pool.query(
    `INSERT INTO household_order_links(id,household_id,label,url,home_assistant_entity_id) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,url=EXCLUDED.url,
       home_assistant_entity_id=EXCLUDED.home_assistant_entity_id,updated_at=now()
     WHERE household_order_links.household_id=EXCLUDED.household_id
     RETURNING id,label,url,home_assistant_entity_id AS "homeAssistantEntityId"`,
    [link.id,link.householdId,link.label,link.url,link.homeAssistantEntityId??null]);
  return result.rows[0] ?? null;
}

export async function deleteOrderLink(pool, householdId, linkId) {
  const result = await pool.query('DELETE FROM household_order_links WHERE household_id=$1 AND id=$2', [householdId,linkId]);
  return result.rowCount > 0;
}

export async function getRoutineSettings(pool, householdId) {
  for (const [routineId, frequency] of routineDefaults) {
    await pool.query(
      `INSERT INTO household_routines (household_id, routine_id, frequency, next_date)
       VALUES ($1, $2, $3, CASE WHEN $3 = 'weekly' THEN CURRENT_DATE + ((8 - EXTRACT(ISODOW FROM CURRENT_DATE)::int) % 7) ELSE CURRENT_DATE END)
       ON CONFLICT (household_id, routine_id) DO NOTHING`,
      [householdId, routineId, frequency],
    );
  }
  const result = await pool.query(
    'SELECT routine_id AS "routineId", frequency, next_date::text AS "nextDate" FROM household_routines WHERE household_id = $1 ORDER BY routine_id',
    [householdId],
  );
  return result.rows;
}

export async function saveRoutineSettings(pool, householdId, routines) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const routine of routines) {
      await client.query(
        `INSERT INTO household_routines (household_id, routine_id, frequency, next_date)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (household_id, routine_id) DO UPDATE
           SET frequency = EXCLUDED.frequency, next_date = EXCLUDED.next_date, updated_at = now()`,
        [householdId, routine.routineId, routine.frequency, routine.nextDate],
      );
    }
    await client.query('COMMIT');
    return routines;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function completeRoutine(pool, householdId, routineId) {
  if (!routineDefaults.some(([id]) => id === routineId)) return null;
  const result = await pool.query(
    `UPDATE household_routines
        SET next_date = CASE frequency
          WHEN 'weekly' THEN next_date + 7
          WHEN 'biweekly' THEN next_date + 14
          ELSE (next_date + INTERVAL '1 month')::date
        END,
        updated_at = now()
      WHERE household_id = $1 AND routine_id = $2
      RETURNING routine_id AS "routineId", frequency, next_date::text AS "nextDate"`,
    [householdId, routineId],
  );
  return result.rows[0] ?? null;
}

export function validateProductionInput(input) {
  if(input?.plannedMealId!=null&&!isUuid(input.plannedMealId))return {error:'invalid-production-period'};
  const split = input?.servingQuantities != null;
  const adapted=input?.adaptedComposition===true;
  if(adapted&&(!split||!input.plannedStart||!input.plannedEnd||input.extraProductionId))return {error:'invalid-production-parts'};
  if (!input || typeof input !== 'object' || !isUuid(input.householdId) || !isUuid(input.recipeId)
    || !isDate(input.producedOn)
    || (!split && (!Number.isFinite(input.quantity) || input.quantity <= 0 || input.quantity > 100000))
    || !storageTypes.has(input.storage ?? 'freezer')
    || (input.note != null && (typeof input.note !== 'string' || input.note.length > 500))
    || (input.requestId != null && !isUuid(input.requestId))
    || (input.extraProductionId != null && !isUuid(input.extraProductionId))) return { error: 'invalid-production' };
  if (split && (!Array.isArray(input.servingQuantities) || input.servingQuantities.length < (adapted?1:2) || input.servingQuantities.length > (adapted?500:3)
    || input.servingQuantities.some(part => !part || !isUuid(part.recipeId) || !Number.isFinite(part.quantity)
      || part.quantity < 0 || part.quantity > 100000 || Math.abs(part.quantity * 100000 - Math.round(part.quantity * 100000)) > 0.000001)
    || new Set(input.servingQuantities.map(part => part.recipeId)).size !== input.servingQuantities.length
    || !input.servingQuantities.some(part => part.quantity > 0))) return {error:'invalid-production-parts'};
  if((input.plannedStart!=null||input.plannedEnd!=null)&&(!isDate(input.plannedStart)||!isDate(input.plannedEnd)
    ||input.plannedEnd<input.plannedStart||(Date.parse(input.plannedEnd)-Date.parse(input.plannedStart))/86400000>62))return {error:'invalid-production-period'};
  const adjustments=input.ingredientAdjustments??[];
  if(!Array.isArray(adjustments)||adjustments.length>1000||adjustments.some(a=>!a||!isUuid(a.foodId)||typeof a.unitId!=='string'||!Number.isFinite(a.quantity)||a.quantity<=0||!Number.isFinite(a.expectedQuantity)||a.expectedQuantity<=0||a.quantity>1e8||a.expectedQuantity>1e8)||new Set(adjustments.map(a=>JSON.stringify([a.foodId,a.unitId]))).size!==adjustments.length)return {error:'invalid-ingredient-adjustments'};
  return { data: {
    householdId: input.householdId, recipeId: input.recipeId,
    ...(adjustments.length?{ingredientAdjustments:adjustments.map(({foodId,unitId,quantity,expectedQuantity})=>({foodId,unitId,quantity,expectedQuantity})).sort((a,b)=>a.foodId.localeCompare(b.foodId)||a.unitId.localeCompare(b.unitId))}:{}),
    producedOn: input.producedOn, quantity: input.quantity, storage: input.storage ?? 'freezer',
    note: typeof input.note === 'string' ? input.note.trim() : '',
    requestId: input.requestId ?? null,
    extraProductionId:input.extraProductionId??null,
    plannedStart:input.plannedStart??null,plannedEnd:input.plannedEnd??null,...(input.plannedMealId?{plannedMealId:input.plannedMealId}:{}),
    ...(adapted?{adaptedComposition:true}:{}),
    ...(split ? {servingQuantities:input.servingQuantities.map(part=>({recipeId:part.recipeId,quantity:part.quantity}))} : {}),
  } };
}

export async function addStockLot(pool, input) {
  if (input.servingQuantities != null || input.plannedStart != null || input.plannedEnd != null || input.plannedMealId != null || input.ingredientAdjustments!=null) {
    const validation=validateProductionInput(input);
    if(validation.error)return validation;
    input=validation.data;
  }
  const client = await pool.connect();
  const id = randomUUID();
  const requestedParts = input.servingQuantities
    ? Object.fromEntries(input.servingQuantities.map(part=>[part.recipeId,part.quantity])) : null;
  try {
    await client.query('BEGIN');
    await lockHouseholdInventory(client, input.householdId);
    if(input.plannedMealId){
      const meal=await client.query('SELECT meal_date::text AS date FROM planned_meals WHERE id=$1 AND household_id=$2',[input.plannedMealId,input.householdId]);
      if(!meal.rows.length||input.plannedStart!==meal.rows[0].date||input.plannedEnd!==meal.rows[0].date){await client.query('ROLLBACK');return {error:'invalid-production-period'};}
      const used=await client.query('SELECT 1 FROM planned_meal_items i JOIN recipes r ON r.id=i.recipe_id WHERE i.meal_id=$1 AND (r.id=$2 OR r.parent_recipe_id=$2 OR r.choice_origin->>\'adaptedFrom\'=$2::text)',[input.plannedMealId,input.recipeId]);
      if(!used.rows.length){await client.query('ROLLBACK');return {error:'recipe-not-in-meal'};}
    }

    if(input.extraProductionId){
      const plan=await client.query('SELECT recipe_id,quantity,stock_lot_id FROM planned_extra_productions WHERE id=$1 AND household_id=$2 FOR UPDATE',[input.extraProductionId,input.householdId]);
      if(!plan.rowCount){await client.query('ROLLBACK');return {error:'extra-production-not-pending'};}
      if(plan.rows[0].stock_lot_id){
        const existing=await client.query('SELECT id,request_id,cancelled_at FROM stock_lots WHERE id=$1',[plan.rows[0].stock_lot_id]);
        await client.query('ROLLBACK');
        if(existing.rows[0]?.request_id===input.requestId&&!existing.rows[0]?.cancelled_at)return {id:existing.rows[0].id,recipeId:input.recipeId,quantity:input.quantity,replayed:true};
        return {error:'extra-production-not-pending'};
      }
      if(plan.rows[0].recipe_id!==input.recipeId||Math.abs(Number(plan.rows[0].quantity)-Number(input.quantity))>0.00001){await client.query('ROLLBACK');return {error:'extra-production-mismatch'};}
    }
    if (input.requestId) {
      const previous = await client.query('SELECT *, produced_on::text AS produced_on,planned_start::text AS planned_start,planned_end::text AS planned_end FROM stock_lots WHERE household_id=$1 AND request_id=$2', [input.householdId,input.requestId]);
      if (previous.rowCount) {
        const lot = previous.rows[0];
        await client.query('ROLLBACK');
        if (lot.cancelled_at) return { error:'production-request-cancelled' };
        const savedParts=lot.serving_quantities;
        const sameParts=requestedParts && savedParts
          ? Object.keys(requestedParts).length===Object.keys(savedParts).length
            && Object.entries(requestedParts).every(([key,value])=>Number(savedParts[key])===value)
          : !requestedParts && !savedParts;
        const adjustmentKey=a=>JSON.stringify([a.foodId,a.unitId,a.expectedQuantity,a.quantity]);
        const sameAdjustments=JSON.stringify((lot.ingredient_adjustments??[]).map(adjustmentKey).sort())===JSON.stringify((input.ingredientAdjustments??[]).map(adjustmentKey).sort());
        if (!sameAdjustments || !sameParts || lot.recipe_id !== input.recipeId || (!requestedParts && Number(lot.quantity) !== input.quantity)
          || String(lot.produced_on).slice(0,10) !== input.producedOn || (lot.planned_start?String(lot.planned_start).slice(0,10):null)!==(input.plannedStart??null) || (lot.planned_end?String(lot.planned_end).slice(0,10):null)!==(input.plannedEnd??null) || (lot.planned_meal_id??null)!==(input.plannedMealId??null) || lot.storage !== input.storage || lot.note !== input.note) return { error:'production-request-conflict' };
        return { id:lot.id, recipeId:input.recipeId, quantity:Number(lot.quantity), replayed:true };
      }
    }
    const recipe = await client.query(
      'SELECT id, yield_amount, yield_unit_id, production_type,separate_starch FROM recipes WHERE id = $1 AND household_id = $2 FOR SHARE',
      [input.recipeId, input.householdId],
    );
    if (!recipe.rowCount || recipe.rows[0].production_type === 'none') {
      await client.query('ROLLBACK'); return { error: !recipe.rowCount ? 'recipe-not-found' : 'recipe-not-for-production' };
    }
    let quantity=input.quantity,parts=null;
    if (requestedParts) {
      if(input.adaptedComposition){
        const requirements=await recipeRequirements(client,input.householdId,input.plannedStart,input.plannedEnd,{mealId:input.plannedMealId??null,includeUntracked:true});
        const expected=requirements.preparations.filter(p=>p.adaptedFrom===input.recipeId);
        if(expected.length!==Object.keys(requestedParts).length||expected.some(p=>!Object.hasOwn(requestedParts,p.recipeId)||Math.abs(requestedParts[p.recipeId]-p.toMakeQuantity)>0.00001)){
          await client.query('ROLLBACK');return {error:'invalid-production-parts'};
        }
        parts=await client.query(`SELECT id,yield_amount FROM recipes WHERE household_id=$1 AND id=ANY($2::uuid[]) AND choice_instance AND choice_origin->>'adaptedFrom'=$3 AND yield_unit_id='g' AND production_type<>'none' FOR SHARE`,[input.householdId,Object.keys(requestedParts),input.recipeId]);
      }else parts=await client.query('SELECT id,yield_amount FROM recipes WHERE parent_recipe_id=$1 AND household_id=$2 AND serving_part_active FOR SHARE',[input.recipeId,input.householdId]);
      if (!recipe.rows[0].separate_starch || parts.rows.length < (input.adaptedComposition?1:2) || parts.rows.length!==Object.keys(requestedParts).length
        || parts.rows.some(part=>!Object.hasOwn(requestedParts,part.id))) {
        await client.query('ROLLBACK');return {error:'invalid-production-parts'};
      }
      // Only a bookkeeping equivalent for the hidden bundle. Physical stock
      // and ingredient deductions use each child's requested grams below.
      const total=Object.values(requestedParts).reduce((sum,value)=>sum+value,0);
      const base=parts.rows.reduce((sum,part)=>sum+Number(part.yield_amount),0);
      quantity=Math.min(100000,Math.max(0.00001,Math.round(total/base*Number(recipe.rows[0].yield_amount)*100000)/100000));
    }
    const targets=requestedParts
      ? parts.rows.filter(part=>requestedParts[part.id]>0).map(part=>({id:part.id,factor:requestedParts[part.id]/Number(part.yield_amount)}))
      : [{id:input.recipeId,factor:quantity/Number(recipe.rows[0].yield_amount)}];
    const inputs=await preparationInputs(client,input.householdId,targets,{allowNegativeStock:true,ingredientAdjustments:input.ingredientAdjustments});
    if(inputs.error){await client.query('ROLLBACK');return inputs;}
    const deductions=productionDeductions(inputs.lines,1,1,{allowNegativeStock:true});
    if (deductions.error) { await client.query('ROLLBACK'); return deductions; }
    await client.query(
      `INSERT INTO stock_lots (id, household_id, recipe_id, produced_on, quantity, storage, note, request_id,serving_quantities,planned_start,planned_end)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11)`,
      [id, input.householdId, input.recipeId, input.producedOn, quantity, input.storage, input.note,input.requestId,requestedParts?JSON.stringify(requestedParts):null,input.plannedStart??null,input.plannedEnd??null],
    );
    if(input.ingredientAdjustments?.length)await client.query('UPDATE stock_lots SET ingredient_adjustments=$2::jsonb WHERE id=$1',[id,JSON.stringify(input.ingredientAdjustments)]);
    if(input.plannedMealId)await client.query('UPDATE stock_lots SET planned_meal_id=$2 WHERE id=$1',[id,input.plannedMealId]);
    if (recipe.rows[0].separate_starch) {
      parts ??= await client.query('SELECT id,yield_amount FROM recipes WHERE parent_recipe_id=$1 AND serving_part_active FOR SHARE', [input.recipeId]);
      if (!parts.rows.length) throw new Error('serving-parts-missing');
      await client.query('UPDATE stock_lots SET is_serving_bundle=true WHERE id=$1', [id]);
      for (const part of parts.rows) {
        const grams = requestedParts ? requestedParts[part.id] : quantity / Number(recipe.rows[0].yield_amount) * Number(part.yield_amount);
        if (grams===0) continue;
        await client.query(
          'INSERT INTO stock_lots(id,household_id,recipe_id,produced_on,quantity,storage,note,parent_lot_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [randomUUID(),input.householdId,part.id,input.producedOn,grams,input.storage,input.note,id]);
      }
    }
    await recordRecipeUses(client,input.householdId,inputs.uses,{lotId:id});
    for (const item of deductions.items) {
      await client.query('UPDATE household_ingredient_stock SET quantity_g=quantity_g-$3,version=version+1,updated_at=now() WHERE household_id=$1 AND food_id=$2', [input.householdId,item.foodId,item.usedG]);
      await client.query("INSERT INTO ingredient_stock_movements(id,household_id,food_id,delta_g,reason,stock_lot_id) VALUES ($1,$2,$3,$4,'production',$5)", [randomUUID(),input.householdId,item.foodId,-item.usedG,id]);
    }
    if(input.extraProductionId)await client.query('UPDATE planned_extra_productions SET stock_lot_id=$3,updated_at=now() WHERE id=$1 AND household_id=$2',[input.extraProductionId,input.householdId,id]);
    await client.query('COMMIT');
    return { id, recipeId: input.recipeId, productionType: recipe.rows[0].production_type, producedOn: input.producedOn, quantity, unitId: recipe.rows[0].yield_unit_id, storage: input.storage, note: input.note, deductions:deductions.items,
      stockWarnings:[...deductions.items.filter(item=>item.quantityG-item.usedG<0).map(item=>({name:item.name,quantity:Math.round((item.quantityG-item.usedG)*100000)/100000,unitId:'g'})),...inputs.shortages],
      ...(requestedParts?{servingQuantities:input.servingQuantities}:{}) };
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23503') return { error: 'recipe-not-found' };
    throw error;
  } finally { client.release(); }
}

export async function cancelStockLot(pool, householdId, lotId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockHouseholdInventory(client, householdId);
    let result = await client.query('SELECT id, cancelled_at,parent_lot_id FROM stock_lots WHERE id=$1 AND household_id=$2 FOR UPDATE', [lotId,householdId]);
    if (!result.rowCount) { await client.query('ROLLBACK'); return { error:'production-lot-not-found' }; }
    if (result.rows[0].parent_lot_id) {
      lotId = result.rows[0].parent_lot_id;
      result = await client.query('SELECT id,cancelled_at FROM stock_lots WHERE id=$1 AND household_id=$2 FOR UPDATE',[lotId,householdId]);
    }
    if (result.rows[0].cancelled_at) { await client.query('ROLLBACK'); return { cancelled:true,replayed:true,restored:[] }; }
    const cancelledRecipes=await client.query(`SELECT recipe_id,sum(quantity) AS quantity FROM stock_lots
      WHERE (id=$1 OR parent_lot_id=$1) AND NOT is_serving_bundle GROUP BY recipe_id`,[lotId]);
    const identity=await loadPreparationStockIdentity(client,householdId);
    const stockKeys=new Set(cancelledRecipes.rows.map(row=>identity.key(row.recipe_id)));
    for(const key of stockKeys){
      const members=identity.members(key);
      const remaining=await client.query(`SELECT COALESCE(sum(quantity),0) AS quantity FROM stock_lots
        WHERE household_id=$1 AND recipe_id=ANY($2::uuid[]) AND cancelled_at IS NULL AND NOT is_serving_bundle
          AND id<>$3 AND parent_lot_id IS DISTINCT FROM $3`,[householdId,members,lotId]);
      const prepared=await client.query(`SELECT COALESCE(sum(a.quantity),0)-COALESCE((SELECT sum(u.quantity) FROM recipe_stock_uses u JOIN planned_meals x ON x.id=u.meal_id WHERE u.household_id=$1 AND u.recipe_id=ANY($2::uuid[]) AND u.automatic AND u.cancelled_at IS NULL AND x.prepared_at IS NOT NULL),0) AS quantity
        FROM planned_meals m JOIN planned_meal_items i ON i.meal_id=m.id JOIN planned_amounts a ON a.planned_item_id=i.id
        WHERE m.household_id=$1 AND m.prepared_at IS NOT NULL AND i.recipe_id=ANY($2::uuid[])`,[householdId,members]);
      const used=await client.query('SELECT COALESCE(sum(quantity),0) AS quantity FROM recipe_stock_uses WHERE household_id=$1 AND recipe_id=ANY($2::uuid[]) AND cancelled_at IS NULL AND stock_lot_id IS DISTINCT FROM $3',[householdId,members,lotId]);
      const correction=await client.query('SELECT COALESCE(sum(delta),0) AS quantity FROM preparation_stock_counts WHERE household_id=$1 AND recipe_id=ANY($2::uuid[])',[householdId,members]);
      if(Number(remaining.rows[0].quantity)+Number(correction.rows[0].quantity)+0.00001<Number(prepared.rows[0].quantity)+Number(used.rows[0].quantity)){
        await client.query('ROLLBACK');return {error:'production-already-used'};
      }
    }
    const movements = await client.query(
      `SELECT m.food_id AS "foodId", f.canonical_name AS name, -sum(m.delta_g) AS "quantityG"
       FROM ingredient_stock_movements m JOIN foods f ON f.id=m.food_id
       WHERE m.household_id=$1 AND m.stock_lot_id=$2 AND m.reason='production'
       GROUP BY m.food_id,f.canonical_name ORDER BY m.food_id`, [householdId,lotId]);
    for (const movement of movements.rows) {
      await client.query('UPDATE household_ingredient_stock SET quantity_g=quantity_g+$3,version=version+1,updated_at=now() WHERE household_id=$1 AND food_id=$2', [householdId,movement.foodId,movement.quantityG]);
      await client.query(
        "INSERT INTO ingredient_stock_movements(id,household_id,food_id,delta_g,reason,stock_lot_id) VALUES ($1,$2,$3,$4,'production-cancelled',$5)",
        [randomUUID(),householdId,movement.foodId,movement.quantityG,lotId]);
    }
    await client.query('UPDATE recipe_stock_uses SET cancelled_at=now() WHERE stock_lot_id=$1 AND cancelled_at IS NULL',[lotId]);
    await client.query('UPDATE stock_lots SET cancelled_at=now() WHERE id=$1 OR parent_lot_id=$1', [lotId]);
    await client.query('UPDATE planned_extra_productions SET stock_lot_id=NULL,updated_at=now() WHERE household_id=$1 AND stock_lot_id=$2',[householdId,lotId]);
    await client.query('COMMIT');
    return { cancelled:true,restored:movements.rows.map(row=>({...row,quantityG:Number(row.quantityG)})) };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function listStock(pool, householdId) {
  const result = await pool.query(
    `WITH produced AS (
       SELECT recipe_id, sum(quantity) AS quantity,
              max(produced_on) AS latest_production, array_agg(DISTINCT storage) AS storage
         FROM stock_lots WHERE household_id = $1 AND cancelled_at IS NULL AND NOT is_serving_bundle GROUP BY recipe_id
     ), planned AS (
       SELECT i.recipe_id, sum(a.quantity) AS quantity
         FROM planned_meal_items i
         JOIN planned_meals m ON m.id = i.meal_id
         JOIN planned_amounts a ON a.planned_item_id = i.id
        WHERE m.household_id = $1 GROUP BY i.recipe_id
     )
     SELECT r.id AS "recipeId", r.name, r.yield_unit_id AS "unitId", r.production_type AS "productionType",
            p.quantity AS "producedQuantity", p.latest_production::text AS "latestProduction",
            p.storage, COALESCE(pl.quantity, 0) AS "plannedQuantity",
            COALESCE(p.quantity, 0) - COALESCE(pl.quantity, 0) AS "availableQuantity"
       FROM produced p
       JOIN recipes r ON r.id = p.recipe_id
       LEFT JOIN planned pl ON pl.recipe_id = r.id
      WHERE r.household_id = $1
     UNION ALL
     SELECT r.id AS "recipeId", r.name, r.yield_unit_id AS "unitId", r.production_type AS "productionType",
            0 AS "producedQuantity", NULL::text AS "latestProduction", ARRAY[]::text[] AS storage,
            pl.quantity AS "plannedQuantity", -pl.quantity AS "availableQuantity"
       FROM planned pl JOIN recipes r ON r.id = pl.recipe_id
      WHERE r.household_id = $1 AND r.production_type <> 'none' AND NOT EXISTS (SELECT 1 FROM produced p WHERE p.recipe_id = r.id)
      ORDER BY name`,
    [householdId],
  );
  const lots = await pool.query(
    `SELECT id, recipe_id AS "recipeId", produced_on::text AS "producedOn", quantity, storage, note,parent_lot_id AS "parentLotId",COALESCE(planned_meal_id,(SELECT p.planned_meal_id FROM stock_lots p WHERE p.id=stock_lots.parent_lot_id)) AS "plannedMealId",
       COALESCE(planned_start,(SELECT p.planned_start FROM stock_lots p WHERE p.id=stock_lots.parent_lot_id))::text AS "plannedStart",
       COALESCE(planned_end,(SELECT p.planned_end FROM stock_lots p WHERE p.id=stock_lots.parent_lot_id))::text AS "plannedEnd"
     FROM stock_lots WHERE household_id=$1 AND cancelled_at IS NULL AND NOT is_serving_bundle ORDER BY produced_on DESC, created_at DESC`, [householdId]);
  const needs=await recipeRequirements(pool,householdId,'0001-01-01','9999-12-31');
  const {identity,graph,initialStock,reservations}=needs;
  const produced=sumPreparationStock(result.rows.map(row=>[row.recipeId,Number(row.producedQuantity)]),identity);
  const groupedLots=new Map();
  for(const {recipeId,...lot} of lots.rows){
    const key=identity.key(recipeId);
    if(!groupedLots.has(key))groupedLots.set(key,[]);
    groupedLots.get(key).push({...lot,recipeId,quantity:Number(lot.quantity)});
  }
  const ids=new Set([...produced.keys(),...reservations.keys(),...[...initialStock].filter(([,quantity])=>quantity!==0).map(([id])=>id)]);
  return [...ids].map(recipeId=>{
    const recipe=graph.get(recipeId),lots=groupedLots.get(recipeId)??[];
    const physicalQuantity=initialStock.get(recipeId)??0,plannedQuantity=reservations.get(recipeId)??0;
    return {recipeId,name:recipe.name,unitId:recipe.yield.unitId,productionType:recipe.productionType,
      lots,producedQuantity:produced.get(recipeId)??0,latestProduction:lots[0]?.producedOn??null,
      storage:[...new Set(lots.map(lot=>lot.storage))],physicalQuantity,plannedQuantity,
      availableQuantity:physicalQuantity-plannedQuantity};
  }).sort((a,b)=>a.name.localeCompare(b.name));
}

export async function listPreparationsToMake(pool, householdId, startDate, endDate, {includeMenuRecipes=false}={}) {
  return (await recipeRequirements(pool,householdId,startDate,endDate,{includeMenuRecipes,includeMealIds:includeMenuRecipes})).preparations;
}

export async function listShoppingRequirements(pool, householdId, startDate, endDate) {
  const [rawRequirements, stocks, settings, packages, stores, purchaseUnits] = await Promise.all([
    rawShoppingRequirements(pool,householdId,startDate,endDate),
    readIngredientStock(pool,householdId),
    pool.query(`SELECT g.food_id AS "foodId", g.unit_id AS "unitId", g.group_id AS "groupId", COALESCE(c.checked,false) AS checked
      FROM household_food_shopping_groups g LEFT JOIN household_shopping_checks c
      ON c.household_id=g.household_id AND c.food_id=g.food_id AND c.unit_id=g.unit_id AND c.period_start=$2 AND c.period_end=$3
      WHERE g.household_id=$1`, [householdId,startDate,endDate]),
    pool.query(`SELECT food_id AS "foodId", unit_id AS "unitId", package_quantity AS "packageQuantity"
      FROM household_food_purchase_packs WHERE household_id=$1`, [householdId]),
    listFoodStores(pool,householdId),
    listPurchaseUnits(pool,householdId),
  ]);
  const preferences=await listShoppingPreferences(pool,householdId);
  const requirements=await purchaseProductRequirements(pool,householdId,rawRequirements.filter(row=>!excludedShoppingFood(preferences,row.foodId,startDate,endDate)),preferences);
  const tracked = new Set(stocks.map(row => row.foodId));
  const items = requirements.filter(row => !tracked.has(row.foodId));
  for (const stock of stocks) {
    const projection = ingredientProjection(stock,requirements);
    if (!projection.complete) {
      // Keep the unresolved units visible; do not silently subtract grams from pieces.
      items.push(...requirements.filter(row => row.foodId===stock.foodId).map(row => ({...row,warning:'Conversion manquante : stock non déduit'})));
    } else if (projection.orderG > 0) {
      const recipes=[...new Map(requirements.filter(row=>row.foodId===stock.foodId).flatMap(row=>row.recipes??[]).map(recipe=>[recipe.id,recipe])).values()].sort((a,b)=>a.name.localeCompare(b.name));
      items.push({foodId:stock.foodId,name:stock.name,unitId:'g',quantity:projection.orderG,groupId:'whey_flour',recipes,
        purchaseSources:requirements.filter(row=>row.foodId===stock.foodId).flatMap(row=>row.purchaseSources??[]),
        warning:`Stock : ${stock.quantityG} g · besoin : ${projection.neededG} g · minimum : ${stock.minimumG} g`});
    }
  }
  const masses=await foodPurchaseMass(pool,[...new Set(items.map(row=>row.foodId))]);
  const eligible=items.filter(row=>!excludedShoppingFood(preferences,row.foodId,startDate,endDate)).map(row=>({...row,...masses.get(row.foodId)}));
  return applyPurchaseUnits(applyPackageUnits(eligible,packages.rows),purchaseUnits).map(row => {
    const store=stores.find(item=>item.foodId===row.foodId);
    const setting = settings.rows.find(item => item.foodId===row.foodId && item.unitId===row.unitId);
    const purchasePack = packages.rows.find(item => item.foodId===row.foodId && item.unitId===row.unitId);
    const rawQuantity = Number(row.quantity);
    const packageQuantity = purchasePack ? Number(purchasePack.packageQuantity) : null;
    const quantity = packageQuantity ? Math.ceil(rawQuantity/packageQuantity)*packageQuantity : shoppingPurchaseQuantity(rawQuantity,row.unitId);
    const presented={...row,neededQuantity:rawQuantity,quantity,packageQuantity,packageCount:packageQuantity ? Math.ceil(rawQuantity/packageQuantity) : null};
    return {...presented,purchase:purchaseDescription(presented),entry:purchaseEntry(presented),
      purchaseRule:row.purchaseRule??null,purchaseRuleApplied:row.purchaseRuleApplied??false,
      purchaseRuleSuggestion:row.purchaseRule?null:suggestedPurchaseUnit(row),
      quantityRounded:quantity!==rawQuantity,baseGroupId:setting?.groupId ?? row.groupId ?? 'bulk',
      groupId:store?'whey_flour':setting?.groupId ?? row.groupId ?? 'bulk',
      store:store?{id:store.orderLinkId,label:store.label,url:store.url,homeAssistantEntityId:store.homeAssistantEntityId}:null,
      checked:row.sourceUnitIds?.length
        ? row.sourceUnitIds.every(unitId=>settings.rows.find(item=>item.foodId===row.foodId&&item.unitId===unitId)?.checked??false)
        : setting?.checked ?? false};
  }).sort((a,b)=>a.groupId.localeCompare(b.groupId)||a.name.localeCompare(b.name));
}

export function shoppingPurchaseQuantity(quantity, unitId) {
  return unitId === 'piece' ? Math.ceil(quantity) : quantity;
}

export function validateShoppingLineState(input) {
  if (!input || typeof input !== 'object' || !isUuid(input.householdId) || !isUuid(input.foodId)
    || !isDate(input.startDate) || !isDate(input.endDate) || input.endDate < input.startDate
    || typeof input.unitId !== 'string' || !/^[a-z][a-z0-9_-]{0,30}$/.test(input.unitId)
    || !shoppingGroups.has(input.groupId) || typeof input.checked !== 'boolean'
    || (Object.hasOwn(input,'packageQuantity') && input.packageQuantity !== null
      && (typeof input.packageQuantity !== 'number' || !Number.isFinite(input.packageQuantity) || input.packageQuantity <= 0 || input.packageQuantity > 100000000))) return { error: 'invalid-shopping-line' };
  return { data: input };
}

export async function saveShoppingLineState(pool, input) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO household_food_shopping_groups (household_id, food_id, unit_id, group_id)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (household_id, food_id, unit_id) DO UPDATE
         SET group_id = EXCLUDED.group_id, updated_at = now()`,
      [input.householdId, input.foodId, input.unitId, input.groupId],
    );
    await client.query(
      `INSERT INTO household_shopping_checks (household_id, period_start, period_end, food_id, unit_id, checked)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (household_id, period_start, period_end, food_id, unit_id) DO UPDATE
         SET checked = EXCLUDED.checked, updated_at = now()`,
      [input.householdId, input.startDate, input.endDate, input.foodId, input.unitId, input.checked],
    );
    if (Object.hasOwn(input,'packageQuantity')) {
      if (input.packageQuantity === null) {
        await client.query('DELETE FROM household_food_purchase_packs WHERE household_id=$1 AND food_id=$2 AND unit_id=$3',
          [input.householdId,input.foodId,input.unitId]);
      } else {
        await client.query(`INSERT INTO household_food_purchase_packs (household_id,food_id,unit_id,package_quantity)
          VALUES ($1,$2,$3,$4) ON CONFLICT (household_id,food_id,unit_id) DO UPDATE
          SET package_quantity=EXCLUDED.package_quantity,updated_at=now()`,
          [input.householdId,input.foodId,input.unitId,input.packageQuantity]);
      }
    }
    await client.query('COMMIT');
    return { saved: true };
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23503') return { error: 'food-not-found' };
    throw error;
  } finally { client.release(); }
}

function isUuid(value) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value); }
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
