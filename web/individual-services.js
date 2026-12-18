// Keep the calendar and server on the same eligibility contract.
export function supportsIndividualServices(recipe){
  return Boolean(recipe&&!recipe.recipeArchived&&recipe.separateStarch&&
    recipe.yield?.unitId==='portion'&&!(recipe.outputUnits?.piece>0)&&!(recipe.outputUnits?.slice>0)&&
    !recipe.choiceGroups?.length&&Array.isArray(recipe.lines)&&
    recipe.lines.some(line=>['starch','vegetables'].includes(line.servingPart))&&
    recipe.lines.every(line=>line.recipeId||['served_raw','already_cooked','cooked_from_raw'].includes(line.cookingState)));
}

export function usesIndividualServicePreview(items,recipes,slot){
  if(!['lunch','dinner'].includes(slot))return false;
  const all=recipes.flatMap(recipe=>[recipe,...(recipe.servingParts??[]),...(recipe.archivedServingParts??[])]);
  const byId=new Map(all.map(recipe=>[recipe.id,recipe]));
  return Object.values(items).some(item=>{
    if(item.role!=='main')return false;
    const selected=byId.get(item.recipeId);
    const parentId=selected?.parentRecipeId??selected?.choiceOrigin?.adaptedFrom;
    return supportsIndividualServices(parentId?byId.get(parentId):selected);
  });
}
