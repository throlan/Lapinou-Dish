const roundingSteps = Object.freeze({
  meat: { g: 10 },
  fish: { g: 10 },
  tofu: { g: 10 },
  starch: { g: 10 },
  vegetable: { g: 10 },
  frozenVegetable: { g: 10 },
  fruit: { g: 10 },
  egg: { piece: 1 },
  avocado: { piece: 0.5 },
  cucumber: { piece: 0.25 },
  culturedDairy: { g: 5 },
  cheese: { g: 5 },
  stock: { ml: 10 },
  coulis: { ml: 5 },
  cream: { ml: 5 },
  milk: { ml: 5 },
  lemonJuice: { ml: 5 },
  oil: { ml: 1 },
  flour: { g: 5 },
  whey: { g: 1 },
  yeast: { g: 0.5 },
  spice: { g: 0.1 },
});

export function resolvePortionRule({ ingredientKind, unitId, food, ingredient, profile }) {
  return {
    roundingStep: roundingSteps[ingredientKind]?.[unitId] ?? null,
    ...food,
    ...ingredient,
    ...profile,
  };
}

// Quantities and bounds use the preparation unit. Convert cooked constraints
// before calling this function and compute cooked weight from its result.
export function roundPortionQuantity({ target, minimum = 0, maximum = Infinity, roundingStep = null }) {
  if (!Number.isFinite(target) || !Number.isFinite(minimum) || minimum < 0 ||
      !(maximum >= 0) || (roundingStep !== null && (!Number.isFinite(roundingStep) || roundingStep <= 0))) {
    throw new RangeError('Invalid portion quantity rule');
  }
  if (minimum > maximum) return { quantity: null, conflict: 'incompatible-bounds' };
  if (roundingStep === null) return { quantity: Math.min(maximum, Math.max(minimum, target)), conflict: null };
  const lower = Math.ceil(minimum / roundingStep - 1e-10);
  const upper = Math.floor(maximum / roundingStep + 1e-10);
  if (lower > upper) return { quantity: null, conflict: 'rounding-step-outside-bounds' };
  const steps = Math.min(upper, Math.max(lower, Math.round(target / roundingStep)));
  return { quantity: Number((steps * roundingStep).toPrecision(15)), conflict: null };
}

export function validatePortionRule(rule) {
  if (rule == null) return {};
  if (typeof rule !== 'object' || Array.isArray(rule)) return null;
  const behaviors = ['target', 'fixed-per-person', 'fixed-per-preparation', 'adjust-calories', 'adjust-weight', 'proportional'];
  for (const [key, value] of Object.entries(rule)) {
    if (key === 'behavior' && behaviors.includes(value)) continue;
    if (key === 'ingredientKind' && Object.hasOwn(roundingSteps, value)) continue;
    if (key === 'primaryProtein' && typeof value === 'boolean') continue;
    if (key === 'referenceIndex' && Number.isInteger(value) && value >= 0 && value < 300) continue;
    if (key === 'roundingStep' && (value === null || Number.isFinite(value) && value > 0 && value <= 100000)) continue;
    if (['target','minimum','maximum','ratio','retainedWaterGPerUnit'].includes(key) &&
        Number.isFinite(value) && value >= 0 && value <= 100000) continue;
    return null;
  }
  if (rule.minimum > rule.maximum) return null;
  if (rule.behavior?.startsWith('fixed-') && rule.target == null) return null;
  if (rule.behavior === 'proportional' && (rule.referenceIndex == null || rule.ratio == null)) return null;
  return { ...rule };
}
