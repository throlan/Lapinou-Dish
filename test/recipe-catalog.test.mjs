import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogCategories,recipeCatalogClass,recipeCatalogLabel,defaultRecipeCategories} from '../web/recipe-categories.js';
import {filterRecipeDirectory} from '../web/recipe-directory.js';
import {validateCatalogClassification,validateRecipeCategories} from '../src/server/recipe-categories.mjs';
import {validateRecipeInput} from '../src/server/recipes.mjs';

test('legacy snackings are classified as dishes, not as the snack meal slot',()=>{
 const categories=catalogCategories(null,[{recipeType:'custom-starter',label:'Entrée'}],['dish','custom-starter']);
 for(const [name,subcategoryId] of [['Burrito poulet','snacking-burrito'],['Bricks au fromage','snacking-brick'],['Enchiladas maison','snacking-enchilada']]){
  const recipe={name,recipeType:'dish',mealMoments:['lunch','dinner']};
  assert.deepEqual(recipeCatalogClass(recipe,categories),{categoryId:'snacking',subcategoryId});
  assert.equal(filterRecipeDirectory([recipe],{category:'snacking',subcategory:subcategoryId,categories,moment:'dinner'}).length,1);
  assert.equal(filterRecipeDirectory([recipe],{category:'snacking',categories,moment:'snack'}).length,0);
  assert.equal(recipe.recipeType,'dish');
 }
 assert.equal(recipeCatalogClass({name:'Entrée du jour',recipeType:'custom-starter'},categories).categoryId,'custom-starter');
});
test('explicit classification overrides title inference and supports renamed or moved subcategories',()=>{
 const categories=structuredClone(defaultRecipeCategories);
 const recipe={name:'Wrap',recipeType:'dish',catalogClassification:{categoryId:'dish',subcategoryId:null}};
 assert.deepEqual(recipeCatalogClass(recipe,categories),recipe.catalogClassification);
 const sub=categories.find(c=>c.id==='snacking').subcategories.shift();
 categories.find(c=>c.id==='dish').subcategories.push(sub);
 const moved={name:'Burrito',recipeType:'dish',catalogClassification:{categoryId:'snacking',subcategoryId:sub.id}};
 assert.equal(recipeCatalogClass(moved,categories).categoryId,'dish');
 categories.find(c=>c.id==='dish').label='Repas';
 assert.match(recipeCatalogLabel(moved,categories),/^Repas/);
});
test('taxonomy validation prevents duplicate ids and invalid classification while retaining legacy type',()=>{
 const categories=structuredClone(defaultRecipeCategories);
 assert.ok(validateRecipeCategories(categories).data);
 assert.ok(validateRecipeCategories([...categories,categories[0]]).error);
 assert.equal(validateCatalogClassification({categoryId:'bad id'}),false);
 const base={name:'Wrap',householdId:'10101010-1010-4010-8010-101010101010',yield:{amount:4,unitId:'portion'},recipeType:'dish',lines:[{foodId:'20202020-2020-4020-8020-202020202020',quantity:100,unitId:'g'}]};
 assert.equal(validateRecipeInput({...base,catalogClassification:{categoryId:'invalid id'}}).error,'invalid-recipe-classification');
 const checked=validateRecipeInput({...base,catalogClassification:{categoryId:'snacking',subcategoryId:'snacking-wrap'}});
 assert.deepEqual(checked.data.catalogClassification,{categoryId:'snacking',subcategoryId:'snacking-wrap'});
 assert.equal(checked.data.recipeType,'dish');
});

test('catalogue persistence, move and deletion safety leave legacy type and recipe quantities intact',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {readFile,readdir}=await import('node:fs/promises');
 const {createRecipe,updateRecipe,readRecipe}=await import('../src/server/recipes.mjs');
 const {readRecipeCategories,saveRecipeCategories}=await import('../src/server/recipe-categories.mjs');
 const h='10101010-1010-4010-8010-101010101010',other='30303030-3030-4030-8030-303030303030',food='20202020-2020-4020-8020-202020202020';
 const db=new PGlite();
 try{
  const dir=new URL('../db/migrations/',import.meta.url);
  for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,dir),'utf8'));
  const pool={async query(sql,args=[]){const r=await db.query(sql,args);return {...r,rowCount:r.rows.length||r.affectedRows||0};},async connect(){return {...this,release(){}};}};
  await pool.query("INSERT INTO households(id,name) VALUES($1,'A'),($2,'B')",[h,other]);
  await pool.query("INSERT INTO foods(id,canonical_name,source) VALUES($1,'Test','manual')",[food]);
  const base={householdId:h,name:'Burrito test',recipeType:'dish',mealMoments:['lunch'],yield:{amount:4,unitId:'portion'},lines:[{foodId:food,quantity:100,unitId:'g'}]};
  const legacy=await createRecipe(pool,validateRecipeInput(base).data);assert.ok(legacy.id);
  const explicit=await createRecipe(pool,validateRecipeInput({...base,name:'Wrap test',catalogClassification:{categoryId:'snacking',subcategoryId:'snacking-wrap'}}).data);
  assert.equal(explicit.catalogClassification.subcategoryId,'snacking-wrap');
  const categories=(await readRecipeCategories(pool,h)).categories;
  const snack=categories.find(c=>c.id==='snacking');
  snack.label='Snacking maison';
  const sub=snack.subcategories.find(s=>s.id==='snacking-burrito');
  snack.subcategories=snack.subcategories.filter(s=>s!==sub);
  categories.find(c=>c.id==='dish').subcategories.push(sub);
  assert.ok((await saveRecipeCategories(pool,h,categories)).categories);
  const after=await readRecipe(pool,legacy.id);
  assert.equal(after.catalogClassification.categoryId,'dish');assert.equal(after.catalogClassification.subcategoryId,sub.id);
  assert.equal(after.recipeType,'dish');assert.equal(after.lines[0].quantity,100);assert.deepEqual(after.mealMoments,['lunch']);
  assert.equal((await readRecipeCategories(pool,other)).categories.find(c=>c.id==='snacking').label,'Snacking');
  const rejected=await saveRecipeCategories(pool,h,categories.filter(c=>c.id!=='snacking'));
  assert.equal(rejected.error,'recipe-category-in-use');
  assert.equal((await readRecipe(pool,explicit.id)).catalogClassification.subcategoryId,'snacking-wrap');
  const updated=await updateRecipe(pool,explicit.id,validateRecipeInput({...base,name:'Wrap renommé'}).data);
  assert.equal(updated.catalogClassification.subcategoryId,'snacking-wrap');
 }finally{await db.close();}
});
