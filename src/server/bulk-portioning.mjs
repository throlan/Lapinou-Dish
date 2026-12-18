import {createHash} from 'node:crypto';
import {nestedPool} from './accounts.mjs';
import {lockHouseholdInventory} from './ingredient-stock.mjs';
import {readRecipe,updateRecipe,validateRecipeInput} from './recipes.mjs';
import {ingredientCookingFactor,recipePortioningMode,recipeServiceMode} from '../../web/recipe-directory.js';

const modes=new Set(['piece','whole','separate','three']);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

function proposal(recipe,mode) {
  const priorService=recipeServiceMode(recipe);
  const targetService=mode==='piece'?'original':mode;
  let yieldSpec=recipe.yield;
  const outputUnits={...recipe.outputUnits};
  if(mode==='piece'&&!['piece','slice'].includes(yieldSpec.unitId)){
    const unitId=outputUnits.piece>0?'piece':outputUnits.slice>0?'slice':null;
    if(!unitId)return {error:'counted-yield-required'};
    outputUnits[yieldSpec.unitId]=yieldSpec.amount;
    yieldSpec={unitId,amount:outputUnits[unitId]};
  }
  const lines=recipe.lines.map(line=>{
    let servingPart='main';
    if(['separate','three'].includes(mode)){
      servingPart=line.servingPart;
      if(priorService==='original'||priorService==='whole'||(priorService==='separate'&&mode==='three'&&servingPart==='main')){
        servingPart=line.suggestedServingPart??servingPart;
      }
      if(mode==='separate'&&servingPart==='vegetables')servingPart='main';
    }
    const cookingFactor=line.foodId&&(line.cookingState??'legacy')==='legacy'
      ? line.cookingFactor??(line.foodCookingFactor==null?ingredientCookingFactor(recipe,line):null)
      : null;
    return {...line,cookingFactor,servingPart};
  });
  const result=validateRecipeInput({...recipe,yield:yieldSpec,outputUnits,lines,
    servingMode:targetService,separateStarch:targetService!=='original'});
  return result.error?result:{...result,lines};
}

export async function bulkPortioning(pool,input) {
  const {householdId,changes,token}=input??{};
  if(!uuid(householdId)||!Array.isArray(changes)||!changes.length||changes.length>60||
      changes.some(row=>!uuid(row?.recipeId)||!Number.isSafeInteger(row?.version)||row.version<0||!modes.has(row.mode))||
      new Set(changes.map(row=>row.recipeId.toLowerCase())).size!==changes.length||
      (token!=null&&(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))))return {error:'invalid-bulk-portioning'};
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await lockHouseholdInventory(client,householdId);
    const preview=[],results=[];
    for(const change of changes){
      const ownership=await client.query(`SELECT 1 FROM recipes WHERE id=$1 AND household_id=$2
        AND parent_recipe_id IS NULL AND NOT choice_instance AND NOT recipe_archived`,[change.recipeId,householdId]);
      if(!ownership.rows.length){preview.push({...change,conflict:'recipe-not-found'});continue;}
      const recipe=await readRecipe(client,change.recipeId);
      const current=recipePortioningMode(recipe);
      const row={...change,name:recipe.name,current};
      if(recipe.version!==change.version){preview.push({...row,conflict:'recipe-version-conflict'});continue;}
      if(current===change.mode){preview.push({...row,unchanged:true});continue;}
      const next=proposal({...recipe,householdId},change.mode);
      if(next.error){preview.push({...row,conflict:next.error});continue;}
      const updated=await updateRecipe(nestedPool(client),recipe.id,next.data,change.version);
      if(!updated||updated.error){preview.push({...row,conflict:updated?.error??'recipe-not-found'});continue;}
      preview.push({...row,versioned:Boolean(updated.replacesRecipeId),yield:updated.yield,
        assignments:next.lines.map(line=>({name:line.foodName,part:line.servingPart,cookingFactor:line.cookingFactor})),
        servingWeights:updated.servingWeights});
      results.push({recipeId:recipe.id,updatedId:updated.id});
    }
    const fingerprint=createHash('sha256').update(JSON.stringify([householdId,preview])).digest('hex');
    const hasConflicts=preview.some(row=>row.conflict);
    if(!token||hasConflicts||token!==fingerprint){
      await client.query('ROLLBACK');
      if(token)return {error:hasConflicts?'bulk-portioning-conflict':'bulk-portioning-preview-stale',preview};
      return {preview,token:hasConflicts?null:fingerprint};
    }
    await client.query('COMMIT');
    return {results};
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
}

