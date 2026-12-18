export function groupPreparations(items) {
  const groups = new Map();
  for (const item of items) {
    const id = item.adaptedFrom ?? item.parentRecipeId ?? item.recipeId;
    const key = item.adaptedFrom ? id+':adapted' : id;
    if (!groups.has(key)) groups.set(key, { recipeId: id, parts: [], ...(item.adaptedFrom?{adapted:true}:{}) });
    groups.get(key).parts.push(item);
  }
  return [...groups.values()];
}

// A preparation served together has one gram yield, even when the source
// recipe was entered as four portions or 24 pieces. Cook and stock that same
// gram preparation instead of rounding back to whole source portions.
export function productionRecipe(recipe) {
  const parts = recipe?.servingParts ?? [];
  return parts.length === 1 && ['g', 'ml'].includes(parts[0].yield?.unitId)
    ? parts[0] : recipe;
}

export function cookingYield(recipe) {
  return (recipe?.cookingAdapted || recipe?.servingParts?.length > 1)
    ? {amount:recipe.servingParts.reduce((sum,part)=>sum+Number(part.yield.amount),0),unitId:'g'}
    : productionRecipe(recipe)?.yield;
}

const stockPrecision = quantity => Math.round(quantity * 100000) / 100000;

export function suggestedServingQuantities(group, recipe) {
  return (recipe.servingParts ?? []).map(part=>({recipeId:part.id,servingPart:part.servingPart,
    quantity:stockPrecision(Math.max(0,group?.parts.find(item=>item.recipeId===part.id)?.toMakeQuantity ?? 0))}));
}

export function suggestedProductionQuantity(group, recipe) {
  const target = cookingYield(recipe);
  if (!target?.amount) return 0;
  if (recipe.cookingAdapted || recipe.servingParts?.length > 1) return stockPrecision(suggestedServingQuantities(group,recipe).reduce((sum,part)=>sum+part.quantity,0));
  const needed = Math.max(0, ...group.parts.map(part =>
    Number(part.yieldAmount) > 0
      ? Number(part.toMakeQuantity) / Number(part.yieldAmount) * Number(target.amount)
      : 0));
  if (needed <= 0) return 0;
  return stockPrecision(needed);
}

export function scaledIngredients(recipe, quantity, servingQuantities) {
  if(recipe.cookingAdapted){
    const lines=new Map();
    for(const part of recipe.servingParts){
      const amount=servingQuantities?.find(item=>item.recipeId===part.id)?.quantity??0;
      const factor=Number(amount)/Number(part.yield.amount);
      for(const line of part.lines){
        const key=JSON.stringify([part.servingPart,line.foodId,line.recipeId,line.unitId]);
        const entry=lines.get(key)??{...line,servingPart:part.servingPart,scaledQuantity:0};
        entry.scaledQuantity+=Number(line.quantity)*factor;lines.set(key,entry);
      }
    }
    return [...lines.values()].sort((a,b)=>Object.keys(adaptedServiceLabels).indexOf(a.servingPart)-Object.keys(adaptedServiceLabels).indexOf(b.servingPart));
  }
  const factor = Number(quantity) / Number(cookingYield(recipe).amount);
  return (recipe.lines ?? []).map(line => {
    const part=servingQuantities && recipe.servingParts?.find(part=>part.servingPart===(line.servingPart??'main'));
    const partFactor=servingQuantities ? Number(servingQuantities.find(item=>item.recipeId===part?.id)?.quantity??0)/Number(part?.yield.amount??1) : factor;
    return {...line,scaledQuantity:Number(line.quantity)*partFactor};
  });
}

export function scaledSourceIngredients(recipe, quantity) {
  const factor=Number(quantity)/Number(recipe.yield.amount);
  return (recipe.lines??[]).map(line=>({...line,scaledQuantity:Number(line.quantity)*factor}));
}

export const adaptedServiceLabels={main:'Plat principal',starch:'Féculents',vegetables:'Garniture'};
export function adaptedCookingRecipe(source,group) {
  if(!group?.adapted)return source;
  return {...source,cookingAdapted:true,servingParts:group.parts.map(p=>({id:p.recipeId,servingPart:p.adaptedPart,yield:{amount:p.yieldAmount,unitId:p.unitId},lines:p.adaptedLines}))};
}
export function adaptedServiceTotals(group,field='toMakeQuantity') {
  const sums=new Map();
  for(const p of group.parts)sums.set(p.adaptedPart,(sums.get(p.adaptedPart)??0)+Number(p[field]??0));
  return [...sums].sort(([a],[b])=>Object.keys(adaptedServiceLabels).indexOf(a)-Object.keys(adaptedServiceLabels).indexOf(b));
}
export function adaptedPersonPortions(group) {
  const people=new Map();
  for(const part of group.parts)for(const [personId,quantity] of Object.entries(part.plannedByPerson??{})){
    if(!people.has(personId))people.set(personId,[]);
    const factor=Number(quantity)/Number(part.yieldAmount);
    people.get(personId).push({part:part.adaptedPart,quantity,lines:part.adaptedLines.map(line=>({...line,scaledQuantity:line.quantity*factor}))});
  }
  return people;
}
