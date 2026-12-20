import {catalogCategories,recipeCatalogClass,recipeCategoryRoles} from '../../web/recipe-categories.js';
import {lockHouseholdInventory} from './ingredient-stock.mjs';
const idPattern=/^[a-z][a-z0-9_-]{0,63}$/;
const validId=value=>typeof value==='string'&&idPattern.test(value);
const typeValid=value=>typeof value==='string'&&(Object.hasOwn(recipeCategoryRoles,value)||/^custom-[a-z0-9_-]{1,33}$/.test(value));
const labelValid=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=60;
export function validateCatalogClassification(value){
 if(value==null)return null;
 if(!value||typeof value!=='object'||Array.isArray(value)||!validId(value.categoryId)||(value.subcategoryId!=null&&!validId(value.subcategoryId)))return false;
 return {categoryId:value.categoryId,subcategoryId:value.subcategoryId??null};
}
export function validateRecipeCategories(input){
 if(!Array.isArray(input)||!input.length||input.length>100)return {error:'invalid-recipe-categories'};
 const ids=new Set(),subs=new Set(),labels=new Set(),data=[];
 for(const c of input){
  if(!c||!validId(c.id)||ids.has(c.id)||!labelValid(c.label)||labels.has(c.label.trim().toLowerCase())||!typeValid(c.recipeType)||!Array.isArray(c.subcategories)||c.subcategories.length>100)return {error:'invalid-recipe-categories'};
  ids.add(c.id);labels.add(c.label.trim().toLowerCase());const sublabels=new Set(),subcategories=[];
  for(const s of c.subcategories){
   if(!s||!validId(s.id)||subs.has(s.id)||!labelValid(s.label)||sublabels.has(s.label.trim().toLowerCase()))return {error:'invalid-recipe-categories'};
   subs.add(s.id);sublabels.add(s.label.trim().toLowerCase());subcategories.push({id:s.id,label:s.label.trim()});
  }
  data.push({id:c.id,label:c.label.trim(),recipeType:c.recipeType,subcategories});
 }
 return {data};
}
async function catalogContext(pool,householdId){
 const result=await pool.query('SELECT recipe_catalog_categories,meal_additions FROM households WHERE id=$1',[householdId]);
 if(!result.rows.length)return null;
 const h=result.rows[0];
 const {rows}=await pool.query('SELECT DISTINCT recipe_type FROM recipes WHERE household_id=$1 AND parent_recipe_id IS NULL AND NOT recipe_archived AND NOT choice_instance',[householdId]);
 return catalogCategories(h.recipe_catalog_categories,h.meal_additions??[],rows.map(r=>r.recipe_type));
}
export async function readRecipeCategories(pool,householdId){
 const categories=await catalogContext(pool,householdId);
 return categories?{categories}:null;
}
export async function assertRecipeClassification(pool,data){
 if(!data.catalogClassification)return;
 const categories=await catalogContext(pool,data.householdId);
 const selected=categories?.find(c=>c.id===data.catalogClassification.categoryId);
 if(!selected||selected.recipeType!==data.recipeType||(data.catalogClassification.subcategoryId&&!selected.subcategories.some(s=>s.id===data.catalogClassification.subcategoryId)))throw Error('invalid-recipe-classification');
}
export async function saveRecipeCategories(pool,householdId,input){
 const checked=validateRecipeCategories(input);if(checked.error)return checked;
 const client=await pool.connect();
 try{
  await client.query('BEGIN');await lockHouseholdInventory(client,householdId);
  const old=await catalogContext(client,householdId);
  if(!old){await client.query('ROLLBACK');return {error:'household-not-found'};}
  const {rows}=await client.query('SELECT id,name,recipe_type,catalog_classification FROM recipes WHERE household_id=$1 AND parent_recipe_id IS NULL AND NOT recipe_archived AND NOT choice_instance',[householdId]);
  for(const r of rows){
   const recipe={name:r.name,recipeType:r.recipe_type,catalogClassification:r.catalog_classification};
   const previous=recipeCatalogClass(recipe,old);
   const target=previous.subcategoryId?checked.data.find(c=>c.subcategories.some(s=>s.id===previous.subcategoryId)):checked.data.find(c=>c.id===previous.categoryId);
   if(!target||target.recipeType!==recipe.recipeType){await client.query('ROLLBACK');return {error:'recipe-category-in-use',recipeName:r.name};}
   // Persist inferred classifications when settings change, so renames and moves
   // cannot subsequently reclassify recipes based on title heuristics.
   const classification={categoryId:target.id,subcategoryId:previous.subcategoryId};
   if(JSON.stringify(r.catalog_classification)!==JSON.stringify(classification))await client.query('UPDATE recipes SET catalog_classification=$2::jsonb WHERE id=$1',[r.id,JSON.stringify(classification)]);
  }
  await client.query('UPDATE households SET recipe_catalog_categories=$2::jsonb WHERE id=$1',[householdId,JSON.stringify(checked.data)]);
  await client.query('COMMIT');return {categories:checked.data};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
