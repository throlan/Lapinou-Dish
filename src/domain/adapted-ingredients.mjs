import {resolveIngredientCookingFactor} from '../../web/recipe-directory.js';
import { resolvePortionRule, roundPortionQuantity } from './portion-quantity.mjs';

// Each input line supplies mass and energy per unit in the state weighed for
// preparation. Only served weight uses the cooking yield.
export function adaptIngredients(lines, { servings, maximumCookedG, targetKcal, originalServings = servings, measuredOriginalCookedG = null }) {
  if (!Number.isInteger(servings) || servings <= 0 || !Number.isFinite(originalServings) || originalServings <= 0 ||
      !Number.isFinite(maximumCookedG) || maximumCookedG <= 0 ||
      !Number.isFinite(targetKcal) || targetKcal < 0 ||
      (measuredOriginalCookedG !== null && (!Number.isFinite(measuredOriginalCookedG) || measuredOriginalCookedG <= 0))) {
    throw new RangeError('Invalid preparation constraints');
  }
  const warnings = [];
  const proteins = lines.filter(line => line.primaryProtein === true);
  const result = lines.map(line => {
    const rule = resolvePortionRule(line);
    if (!Number.isFinite(line.gramsPerUnit) || line.gramsPerUnit <= 0 ||
        !Number.isFinite(line.kcalPerUnit) || line.kcalPerUnit < 0) {
      warnings.push({ code: 'missing-conversion-or-energy', lineId: line.id });
      return null;
    }
    const cookedWithoutConversion = ['served_raw', 'already_cooked'].includes(line.cookingState);
    const cookingFactor = resolveIngredientCookingFactor({...line,cookingFactor:line.ingredientCookingFactor},line.legacyCookingFactor,"adapted");
    if(cookingFactor===null){
      warnings.push({code:'missing-cooking-factor',lineId:line.id});
      return null;
    }
    if (!cookedWithoutConversion && (line.cookingState??'legacy')==='legacy' && line.ingredientCookingFactor != null && line.foodCookingFactor != null &&
        line.ingredientCookingFactor !== line.foodCookingFactor) {
      warnings.push({ code: 'cooking-factor-conflict', lineId: line.id });
    }
    if (!Number.isFinite(cookingFactor) || cookingFactor <= 0) {
      warnings.push({ code: 'invalid-cooking-factor', lineId: line.id });
      return null;
    }
    const waterRetained = rule.retainedWaterGPerUnit ?? 0;
    const cookedGPerUnit = line.gramsPerUnit * cookingFactor + waterRetained;
    if (!Number.isFinite(waterRetained) || waterRetained < 0 ||
        waterRetained > Math.max(0, line.gramsPerUnit * (1 - cookingFactor)) + 1e-8) {
      warnings.push({ code: 'invalid-retained-water', lineId: line.id });
      return null;
    }
    const fallbackMinimum = line.ingredientKind === 'starch' && rule.behavior === 'adjust-calories'
      ? 80 * servings / cookedGPerUnit : 0;
    const minimum = rule.minimum ?? fallbackMinimum;
    const maximum = rule.maximum ?? Infinity;
    const proteinReference = proteins.length === 1 && proteins[0] === line && ['meat', 'fish'].includes(line.ingredientKind)
      ? 150 * servings / cookedGPerUnit : null;
    const adjustable = ['adjust-calories', 'adjust-weight'].includes(rule.behavior);
    const originalTarget = line.originalQuantity == null ? minimum : line.originalQuantity * servings / originalServings;
    const target = rule.behavior === 'fixed-per-person' ? rule.target * servings
      : rule.target ?? proteinReference ?? (adjustable ? minimum : originalTarget);
    const fixed = rule.behavior === 'fixed-per-person' || rule.behavior === 'fixed-per-preparation';
    const rounding = { target, minimum: fixed ? Math.max(minimum,target) : minimum,
      maximum: fixed ? Math.min(maximum,target) : maximum, roundingStep: rule.roundingStep };
    const rounded = roundPortionQuantity(rounding);
    if (rounded.conflict) {
      warnings.push({ code: rounded.conflict, lineId: line.id });
      return null;
    }
    return { id: line.id, unitId: line.unitId, quantity: rounded.quantity,
      cookedGPerUnit, kcalPerUnit: line.kcalPerUnit, behavior: rule.behavior,
      referenceId: rule.referenceId, ratio: rule.ratio, originalQuantity: line.originalQuantity, rounding };
  });
  const blocked = () => ({ lines: null, cookedG: null, kcal: null, deficitKcal: null, warnings });
  if (result.some(line => line === null)) return blocked();

  const byId = new Map(result.map(line => [line.id, line]));
  if (byId.size !== result.length) {
    warnings.push({ code: 'duplicate-ingredient-id' });
    return blocked();
  }
  const pending = new Set(result.filter(line => line.behavior === 'proportional'));
  const dependencies = [];
  while (pending.size) {
    const ready = [...pending].filter(line => byId.has(line.referenceId) && !pending.has(byId.get(line.referenceId)));
    if (!ready.length) {
      warnings.push({ code: 'invalid-ingredient-dependencies', lineIds: [...pending].map(line => line.id) });
      return blocked();
    }
    for (const line of ready) {
      if (!Number.isFinite(line.ratio) || line.ratio < 0) {
        warnings.push({ code: 'invalid-ingredient-ratio', lineId: line.id });
        return blocked();
      }
      pending.delete(line);
      dependencies.push(line);
    }
  }
  const syncDependencies = () => {
    for (const line of dependencies) {
      const target = byId.get(line.referenceId).quantity * line.ratio;
      line.quantity = roundPortionQuantity({ ...line.rounding, target }).quantity;
    }
  };
  syncDependencies();
  let originalYield = 0;
  if (measuredOriginalCookedG !== null) {
    if (result.some(line => !Number.isFinite(line.originalQuantity) || line.originalQuantity < 0)) {
      warnings.push({ code: 'missing-original-quantity-for-measured-yield' });
      return blocked();
    }
    originalYield = result.reduce((sum, line) => sum + line.originalQuantity * line.cookedGPerUnit, 0);
    if (!(originalYield > 0)) {
      warnings.push({ code: 'missing-original-quantity-for-measured-yield' });
      return blocked();
    }
  }
  const yieldRatio = measuredOriginalCookedG === null ? 1 : measuredOriginalCookedG / originalYield;
  const cookedWeight = () => result.reduce((sum, line) => sum + line.quantity * line.cookedGPerUnit * yieldRatio, 0);
  const energy = () => result.reduce((sum, line) => sum + line.quantity * line.kcalPerUnit, 0);
  if (cookedWeight() > maximumCookedG + 1e-8) {
    warnings.push({ code: 'preparation-exceeds-cooked-weight' });
    return blocked();
  }
  for (const behavior of ['adjust-calories', 'adjust-weight']) {
    for (const line of result.filter(item => item.behavior === behavior)) {
      const energyLimit = behavior === 'adjust-calories' ? Math.max(targetKcal, energy()) : Infinity;
      const initial = line.quantity;
      const remainingWeight = Math.max(0, maximumCookedG - cookedWeight());
      const limitByWeight = initial + remainingWeight / (line.cookedGPerUnit * yieldRatio);
      let high = Math.min(line.rounding.maximum, limitByWeight);
      let low = initial;
      const tryQuantity = maximum => {
        line.quantity = roundPortionQuantity({ ...line.rounding, target: maximum, maximum }).quantity ?? initial;
        syncDependencies();
        return cookedWeight() <= maximumCookedG + 1e-8 && energy() <= energyLimit + 1e-8;
      };
      if (tryQuantity(high)) continue;
      for (let iteration = 0; iteration < 48 && high - low > 1e-9; iteration++) {
        const middle = (low + high) / 2;
        if (tryQuantity(middle)) low = middle;
        else high = middle;
      }
      tryQuantity(low);
    }
  }
  const kcal = energy();
  const deficitKcal = Math.max(0, targetKcal - kcal);
  if (deficitKcal > 1e-8) warnings.push({ code: 'energy-deficit' });
  if (kcal > targetKcal + 1e-8) warnings.push({ code: 'energy-target-exceeded' });
  return { lines: result.map(line => ({
    id: line.id, unitId: line.unitId, quantity: line.quantity,
    cookedG: line.quantity * line.cookedGPerUnit * yieldRatio, kcal: line.quantity * line.kcalPerUnit,
  })), cookedG: cookedWeight(), kcal, deficitKcal, warnings };
}

// A homogeneous preparation has one nutrient density. Allocate its actual
// yield against the profiles' caps, redistributing weight left by capped shares.
export function distributeMixedPreparation(preparation, profiles) {
  if (!preparation.lines || !(preparation.cookedG > 0) || profiles.length === 0) return null;
  if (new Set(profiles.map(profile => profile.id)).size !== profiles.length ||
      profiles.some(profile => !Number.isFinite(profile.maximumCookedG) || profile.maximumCookedG < 0 ||
        !Number.isFinite(profile.targetKcal) || profile.targetKcal < 0)) {
    throw new RangeError('Invalid individual preparation constraints');
  }
  const portions = profiles.map(profile => ({ ...profile, cookedG: 0 }));
  let remaining = preparation.cookedG;
  let candidates = portions.filter(profile => profile.maximumCookedG > 0);
  while (remaining > 1e-8 && candidates.length) {
    const totalTarget = candidates.reduce((sum, profile) => sum + profile.targetKcal, 0);
    const available = remaining;
    for (const profile of candidates) {
      const share = totalTarget > 0 ? profile.targetKcal / totalTarget : 1 / candidates.length;
      const weight = Math.min(profile.maximumCookedG - profile.cookedG, available * share);
      profile.cookedG += weight;
      remaining -= weight;
    }
    candidates = candidates.filter(profile => profile.cookedG < profile.maximumCookedG - 1e-8);
  }
  return {
    portions: portions.map(({ id, targetKcal, cookedG }) => {
      const kcal = cookedG * preparation.kcal / preparation.cookedG;
      return { id, cookedG, kcal, deficitKcal: Math.max(0, targetKcal - kcal) };
    }),
    unservedCookedG: Math.max(0, remaining),
  };
}

