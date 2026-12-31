import { randomUUID } from 'node:crypto';

const ACTIVITY_LEVELS = new Set(['sedentary', 'light', 'moderate', 'active', 'very_active']);
const ENERGY_ORIGINS = new Set(['manual', 'clinician', 'estimate']);

export function validatePersonInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid-body' };
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  if (!displayName || displayName.length > 80) return { error: 'invalid-display-name' };
  const birthDate = input.birthDate == null || input.birthDate === '' ? null : input.birthDate;
  if (birthDate != null && !isDate(birthDate)) return { error: 'invalid-birth-date' };
  return { data: { displayName, birthDate } };
}

export function validateWeightInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid-body' };
  if (!isDate(input.measuredOn)) return { error: 'invalid-measured-on' };
  const weightKg = Number(input.weightKg);
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 500) return { error: 'invalid-weight' };
  return { data: { measuredOn: input.measuredOn, weightKg } };
}

export function validateProfileHistoryInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid-body' };
  if (!isDate(input.effectiveFrom)) return { error: 'invalid-effective-date' };
  const heightCm = input.heightCm === '' || input.heightCm == null ? null : Number(input.heightCm);
  if (heightCm != null && (!Number.isFinite(heightCm) || heightCm < 50 || heightCm > 260)) return { error: 'invalid-height' };
  const activityLevel = input.activityLevel || null;
  if (activityLevel != null && !ACTIVITY_LEVELS.has(activityLevel)) return { error: 'invalid-activity-level' };
  const dailyEnergyKcal = input.dailyEnergyKcal === '' || input.dailyEnergyKcal == null ? null : Number(input.dailyEnergyKcal);
  if (dailyEnergyKcal != null && (!Number.isInteger(dailyEnergyKcal) || dailyEnergyKcal < 500 || dailyEnergyKcal > 10000)) return { error: 'invalid-daily-energy' };
  const dailyEnergyOrigin = dailyEnergyKcal == null ? null : input.dailyEnergyOrigin;
  if (dailyEnergyKcal != null && !ENERGY_ORIGINS.has(dailyEnergyOrigin)) return { error: 'invalid-daily-energy-origin' };
  const dailyEnergyMethod = dailyEnergyKcal == null ? null : String(input.dailyEnergyMethod ?? '').trim().slice(0, 500);
  return { data: { effectiveFrom: input.effectiveFrom, heightCm, activityLevel, dailyEnergyKcal, dailyEnergyOrigin, dailyEnergyMethod } };
}

export function validateWeightGoalInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid-body' };
  if (!isDate(input.effectiveFrom)) return { error: 'invalid-effective-date' };
  const comfortableWeightKg = Number(input.comfortableWeightKg);
  if (!Number.isFinite(comfortableWeightKg) || comfortableWeightKg <= 0 || comfortableWeightKg > 500) return { error: 'invalid-comfortable-weight' };
  const interimTargetKg = input.interimTargetKg == null || input.interimTargetKg === '' ? null : Number(input.interimTargetKg);
  if (interimTargetKg != null && (!Number.isFinite(interimTargetKg) || interimTargetKg <= 0 || interimTargetKg > 500)) return { error: 'invalid-interim-target' };
  return { data: { effectiveFrom: input.effectiveFrom, comfortableWeightKg, interimTargetKg } };
}

export async function listPeople(pool, householdId) {
  const people = (await pool.query(
    'SELECT id, display_name, birth_date::text AS birth_date, active, breakfast_drink_recipe_id FROM people WHERE household_id = $1 ORDER BY display_name',
    [householdId],
  )).rows;
  if (!people.length) return [];
  const ids = people.map((person) => person.id);
  const [weights, profiles, goals, targets] = await Promise.all([
    pool.query('SELECT id, person_id, measured_on::text AS measured_on, weight_kg FROM person_weight_entries WHERE person_id = ANY($1::uuid[]) ORDER BY measured_on DESC', [ids]),
    pool.query('SELECT id, person_id, effective_from::text AS effective_from, revision_order, height_cm, activity_level, daily_energy_kcal, daily_energy_origin, daily_energy_method FROM person_profile_history WHERE person_id = ANY($1::uuid[]) ORDER BY effective_from DESC, revision_order DESC', [ids]),
    pool.query('SELECT id, person_id, effective_from::text AS effective_from, revision_order, comfortable_weight_kg, interim_target_kg FROM person_weight_goals WHERE person_id = ANY($1::uuid[]) ORDER BY effective_from DESC, revision_order DESC', [ids]),
    pool.query('SELECT * ,effective_from::text AS date FROM person_nutrition_goals WHERE person_id=ANY($1::uuid[]) ORDER BY effective_from DESC,revision_order DESC',[ids]),
  ]);
  return people.map((person) => ({
    id: person.id, displayName: person.display_name, birthDate: person.birth_date, active: person.active,
    breakfastDrinkRecipeId: person.breakfast_drink_recipe_id ?? null,
    nutritionTargetHistory:targets.rows.filter(row=>row.person_id===person.id).map(row=>({id:row.id,effectiveFrom:row.date,revisionOrder:Number(row.revision_order),dailyEnergyKcal:Number(row.daily_energy_kcal),dailyProteinG:row.daily_protein_g==null?null:Number(row.daily_protein_g),dailyFatG:row.daily_fat_g==null?null:Number(row.daily_fat_g),dailyCarbohydrateG:row.daily_carbohydrate_g==null?null:Number(row.daily_carbohydrate_g),dailyFibreG:row.daily_fibre_g==null?null:Number(row.daily_fibre_g),questionnaire:row.questionnaire??null,origin:row.origin,method:row.method,referenceWeightKg:row.reference_weight_kg==null?null:Number(row.reference_weight_kg),confirmedAt:row.confirmed_at})),
    weightHistory: weights.rows.filter((entry) => entry.person_id === person.id).map((entry) => ({ id: entry.id, measuredOn: entry.measured_on, weightKg: Number(entry.weight_kg) })),
    weightGoalHistory: goals.rows.filter((entry) => entry.person_id === person.id).map((entry) => ({
      id: entry.id, effectiveFrom: entry.effective_from, revisionOrder: Number(entry.revision_order),
      comfortableWeightKg: Number(entry.comfortable_weight_kg), interimTargetKg: entry.interim_target_kg == null ? null : Number(entry.interim_target_kg),
    })),
    profileHistory: profiles.rows.filter((entry) => entry.person_id === person.id).map((entry) => ({
      id: entry.id, effectiveFrom: entry.effective_from, revisionOrder: Number(entry.revision_order), heightCm: entry.height_cm == null ? null : Number(entry.height_cm),
      activityLevel: entry.activity_level, dailyEnergyKcal: entry.daily_energy_kcal == null ? null : Number(entry.daily_energy_kcal),
      dailyEnergyOrigin: entry.daily_energy_origin, dailyEnergyMethod: entry.daily_energy_method,
    })),
  }));
}

const breakfastDrinkCriteria = `r.recipe_type='beverage' AND r.parent_recipe_id IS NULL
  AND NOT r.recipe_archived AND NOT r.choice_instance AND NOT r.separate_starch
  AND (cardinality(r.meal_moments)=0 OR 'breakfast'=ANY(r.meal_moments))`;

export async function listBreakfastDrinks(pool,householdId) {
  const {rows}=await pool.query(`SELECT r.id,r.name FROM recipes r
    WHERE r.household_id=$1 AND ${breakfastDrinkCriteria} ORDER BY lower(r.name),r.id`,[householdId]);
  return rows;
}

export async function saveBreakfastDrink(pool,householdId,personId,recipeId) {
  const {rows}=await pool.query(`UPDATE people SET breakfast_drink_recipe_id=$3
    WHERE household_id=$1 AND id=$2 AND ($3::uuid IS NULL OR EXISTS(
      SELECT 1 FROM recipes r WHERE r.household_id=$1 AND r.id=$3 AND ${breakfastDrinkCriteria}
    )) RETURNING breakfast_drink_recipe_id AS "breakfastDrinkRecipeId"`,[householdId,personId,recipeId]);
  if(rows.length)return rows[0];
  const person=await pool.query('SELECT 1 FROM people WHERE household_id=$1 AND id=$2',[householdId,personId]);
  return person.rows.length?{error:'breakfast-drink-unavailable'}:null;
}

export async function createPerson(pool, householdId, data) {
  const result = await pool.query(
    'INSERT INTO people (id, household_id, display_name, birth_date) VALUES ($1,$2,$3,$4) RETURNING id, display_name, birth_date::text AS birth_date, active',
    [randomUUID(), householdId, data.displayName, data.birthDate],
  );
  const row = result.rows[0];
  return { id: row.id, displayName: row.display_name, birthDate: row.birth_date, active: row.active, weightHistory: [], weightGoalHistory: [], profileHistory: [] };
}

// The caller owns the transaction. Lock the profile before checking references so
// concurrent foreign-key inserts cannot race with a hard deletion.
export async function removePerson(client, householdId, personId) {
  const params = [personId, householdId];
  const person = (await client.query(
    'SELECT id FROM people WHERE id=$1 AND household_id=$2 FOR UPDATE', params
  )).rows[0];
  if (!person) return null;
  const {rows:[usage]} = await client.query(`SELECT
    EXISTS(SELECT 1 FROM household_memberships WHERE person_id=$1) AS linked,
    (EXISTS(SELECT 1 FROM planned_meal_attendees WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM planned_amounts WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM planned_occasion_energy WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM nutrition_targets WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_weight_entries WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_profile_history WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_weight_goals WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_nutrition_goals WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_automatic_profiles WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_activity_plans WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_activity_sessions WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_automatic_state WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_daily_macro_intake WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM person_daily_home_consumption WHERE person_id=$1)
    OR EXISTS(SELECT 1 FROM energy_saving_plans WHERE person_id=$1)) AS used`, [personId]);
  if (usage.linked || usage.used) {
    await client.query('UPDATE people SET active=false WHERE id=$1 AND household_id=$2', params);
    return {deleted:false, archived:true, linked:usage.linked};
  }
  await client.query('DELETE FROM people WHERE id=$1 AND household_id=$2', params);
  // Household settings are keyed by person UUID, not foreign keys.
  await client.query(`UPDATE households SET protein_targets=protein_targets-$1::text,
    serving_caps=serving_caps-$1::text WHERE id=$2`, params);
  return {deleted:true, archived:false};
}

export async function addWeightEntry(pool, personId, householdId, data) {
  const result = await pool.query(
    'INSERT INTO person_weight_entries (id, person_id, measured_on, weight_kg) SELECT $1, p.id, $3, $4 FROM people p WHERE p.id = $2 AND p.household_id = $5 RETURNING id, measured_on::text AS measured_on, weight_kg',
    [randomUUID(), personId, data.measuredOn, data.weightKg, householdId],
  );
  if (!result.rowCount) return null;
  return { id: result.rows[0].id, measuredOn: result.rows[0].measured_on, weightKg: Number(result.rows[0].weight_kg) };
}

export async function addProfileHistory(pool, personId, householdId, data) {
  const result = await pool.query(
    'INSERT INTO person_profile_history (id, person_id, effective_from, height_cm, activity_level, daily_energy_kcal, daily_energy_origin, daily_energy_method) SELECT $1, p.id, $3, $4, $5, $6, $7, $8 FROM people p WHERE p.id = $2 AND p.household_id = $9 RETURNING id, effective_from::text AS effective_from, revision_order, height_cm, activity_level, daily_energy_kcal, daily_energy_origin, daily_energy_method',
    [randomUUID(), personId, data.effectiveFrom, data.heightCm, data.activityLevel, data.dailyEnergyKcal, data.dailyEnergyOrigin, data.dailyEnergyMethod, householdId],
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  return {
    id: row.id, effectiveFrom: row.effective_from, revisionOrder: Number(row.revision_order), heightCm: row.height_cm == null ? null : Number(row.height_cm),
    activityLevel: row.activity_level, dailyEnergyKcal: row.daily_energy_kcal == null ? null : Number(row.daily_energy_kcal),
    dailyEnergyOrigin: row.daily_energy_origin, dailyEnergyMethod: row.daily_energy_method,
  };
}

export async function addWeightGoal(pool, personId, householdId, data) {
  const result = await pool.query(
    'INSERT INTO person_weight_goals (id, person_id, effective_from, comfortable_weight_kg, interim_target_kg) SELECT $1, p.id, $3, $4, $5 FROM people p WHERE p.id = $2 AND p.household_id = $6 RETURNING id, effective_from::text AS effective_from, revision_order, comfortable_weight_kg, interim_target_kg',
    [randomUUID(), personId, data.effectiveFrom, data.comfortableWeightKg, data.interimTargetKg, householdId],
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  return { id: row.id, effectiveFrom: row.effective_from, revisionOrder: Number(row.revision_order), comfortableWeightKg: Number(row.comfortable_weight_kg), interimTargetKg: row.interim_target_kg == null ? null : Number(row.interim_target_kg) };
}

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
