// Kitchen quantities only: never call from the menu/portion solver.
const own=(o,k)=>Object.hasOwn(o??{},k);
const canonical=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const precision=n=>Math.round(n*100000)/100000;
const key=line=>JSON.stringify([line.foodId,line.unitId]);
const bulkCategories=new Set(['viandes','poissons','proteines vegetales','feculents','legumes','fruits','tubercules','legumineuses','fruits de mer']);
export function cookingStep(line,recipeType){
  if(!line.foodId || line.recipeId)return null;
  const explicit=line.foodPortionRule;
  if(own(explicit,'roundingStep'))return explicit.roundingStep;
  const unit=line.unitId,category=canonical(line.foodCategory??line.category),name=canonical(line.foodName??line.name);
  if(unit==='tsp'||unit==='tbsp')return .25;
  // Baking and similar preparations keep the source precision by default.
  if(!['dish','salad','accompaniment'].includes(recipeType))return null;
  if(unit==='piece'){
    if(/avocat/.test(name))return .5;
    if(/concombre/.test(name))return .25;
    if(/oeuf|œuf|^ail, cru|gousse d.ail/.test(name))return 1;
    return null;
  }
  if(unit==='ml')return category==='huiles'?1:5;
  if(unit==='g'){
    if(category==='epices'||category==='sels'||category==='herbes')return .1;
    if(bulkCategories.has(category))return 10;
    if(['fromages','laitages','skyr','farines'].includes(category))return 5;
    return 1;
  }
  return null;
}
export function roundCookingLines(lines,recipeType){
  return lines.map(line=>{
    const exactQuantity=Number(line.scaledQuantity),step=cookingStep(line,recipeType);
    if(!(exactQuantity>0)||!(Number.isFinite(step)&&step>0))return line;
    const candidate=precision(Math.round(exactQuantity/step)*step);
    // Do not erase small quantities or make a substantial change to the recipe.
    if(!(candidate>0)||Math.abs(candidate-exactQuantity)>exactQuantity*.15+1e-8||Math.abs(candidate-exactQuantity)<1e-8)return line;
    return {...line,exactQuantity,scaledQuantity:candidate};
  });
}
export function cookingAdjustments(lines){
  const groups=new Map();
  for(const line of lines){
    if(!line.foodId||line.recipeId)continue;
    const k=key(line),g=groups.get(k)??{foodId:line.foodId,unitId:line.unitId,expectedQuantity:0,quantity:0};
    g.expectedQuantity+=Number(line.exactQuantity??line.scaledQuantity);
    g.quantity+=Number(line.scaledQuantity);groups.set(k,g);
  }
  return [...groups.values()].filter(g=>Math.abs(g.quantity-g.expectedQuantity)>1e-8)
    .map(g=>({...g,expectedQuantity:precision(g.expectedQuantity),quantity:precision(g.quantity)}))
    .filter(g=>g.quantity!==g.expectedQuantity).sort((a,b)=>key(a).localeCompare(key(b)));
}
export function applyCookingAdjustments(direct,adjustments){
  if(!adjustments?.length)return direct;
  const groups=new Map();
  for(const line of direct){const k=key(line);const g=groups.get(k)??{line,total:0};g.total+=Number(line.quantity);groups.set(k,g);}
  const replacements=new Map();
  for(const adjustment of adjustments){
    const k=key(adjustment),group=groups.get(k);
    if(!group||replacements.has(k)||Math.abs(group.total-adjustment.expectedQuantity)>0.00002
      ||Math.abs(adjustment.quantity-group.total)>group.total*.15+0.00002)return null;
    replacements.set(k,{...group.line,quantity:adjustment.quantity});
  }
  const result=[];
  for(const line of direct){
    const k=key(line);
    if(!replacements.has(k))result.push(line);
    else if(replacements.get(k)){result.push(replacements.get(k));replacements.set(k,null);}
  }
  return result;
}
export function formatKitchenFraction(quantity){
  const quarters=Math.round(quantity*4);
  if(Math.abs(quantity-quarters/4)>1e-8)return null;
  const whole=Math.floor(quarters/4),fraction=['','¼','½','¾'][quarters%4];
  return (whole?String(whole)+(fraction?' ':''):'')+fraction || '0';
}
