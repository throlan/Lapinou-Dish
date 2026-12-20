// The editor can display quantities in a different unit from the recipe yield.
function hasCountedServing(recipe) {
  return recipe?.yield?.unitId==='g' && ['piece','slice'].includes(recipe?.servingDisplay?.unitId)
    && Number.isFinite(recipe.servingDisplay.gramsPerUnit) && recipe.servingDisplay.gramsPerUnit>0;
}
function wholeGramScale(recipe) {
  if(!recipe?.separateStarch || recipe.yield?.unitId==='g' || recipe.servingParts?.length!==1)return null;
  const [part]=recipe.servingParts;
  if(part.servingPart!=='main' || part.yield?.unitId!=='g')return null;
  const scale=recipe.yield?.amount/part.yield.amount;
  return Number.isFinite(scale)&&scale>0?scale:null;
}
export function servingScale(recipe) { return hasCountedServing(recipe)?recipe.servingDisplay.gramsPerUnit:wholeGramScale(recipe)??1; }
export function servingUnit(recipe) { return hasCountedServing(recipe)?recipe.servingDisplay.unitId:wholeGramScale(recipe)?'g':recipe?.yield?.unitId??'portion'; }
export function servingUnitLabel(unit) { return {piece:'pièce',slice:'tranche',portion:'portion'}[unit]??unit; }
export function displayServingQuantity(recipe,quantity) { return Number(quantity)/servingScale(recipe); }
// Presentation only: canonical meal quantities and production remain exact.
export function servicePortionDisplay(recipe,quantity) {
  const exact=displayServingQuantity(recipe,quantity);
  const unit=servingUnit(recipe);
  const rounded=unit==='g'&&Number.isFinite(exact)&&exact>=0?Math.floor((exact+1e-9)/5)*5:exact;
  return {quantity:rounded,unit,lessThanStep:unit==='g'&&exact>0&&rounded===0};
}
export function canonicalServingQuantity(recipe,quantity) {
  const value=Number(quantity)*servingScale(recipe);
  return wholeGramScale(recipe)?value:Math.round(value*1e5)/1e5;
}
export function setServingInput(input,recipe,quantity) {
  if(servingUnit(recipe)===recipe?.yield?.unitId)return;
  input.dataset.quantityScale=String(servingScale(recipe));
  if(wholeGramScale(recipe))input.dataset.estimatedGrams='true';
  input.dataset.canonicalQuantity=String(quantity??'');
  input.value=quantity==null||quantity===''?'':String(Number(displayServingQuantity(recipe,quantity).toFixed(6)));
  input.dataset.displayQuantity=input.value;
  input.step=input.dataset.estimatedGrams || !Number.isInteger(Number(input.value))?'any':'1';
  input.min='0';
}
export function servingInputValue(input) {
  if(!input)return '';
  const scale=Number(input.dataset?.quantityScale);
  if(!(scale>0))return input.value;
  if(input.value===input.dataset.displayQuantity)return input.dataset.canonicalQuantity;
  if(input.value==='')return '';
  const quantity=Number(input.value)*scale;
  // The server converts the parent yield to grams before rounding the stored quantity.
  return String(input.dataset.estimatedGrams?quantity:Math.round(quantity*1e5)/1e5);
}
