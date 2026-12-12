import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {bulkPortioning} from '../src/server/bulk-portioning.mjs';
import {createRecipe,readRecipe,validateRecipeInput} from '../src/server/recipes.mjs';
import {savePlannedMeal} from '../src/server/planning.mjs';
import {addStockLot} from '../src/server/household-planning.mjs';

test('legacy portioning evidence migrates and a confirmed bulk change preserves recipes already planned or produced',async t=>{
  const db=new PGlite(); t.after(()=>db.close());
  const dir=new URL('../db/migrations/',import.meta.url);
  const migration='20261211_recipe_portioning_mode.sql';
  for(const name of (await readdir(dir)).filter(name=>name.endsWith('.sql')&&name!==migration).sort()){
    await db.exec(await readFile(new URL(name,dir),'utf8'));
  }
  const pool={async query(sql,args=[]){const result=await db.query(sql,args);return {...result,rowCount:result.rows.length||result.affectedRows||0};},async connect(){return {...this,release(){}};}};
  const [householdId,other,person,chicken,rice,vegetable]=Array.from({length:6},()=>randomUUID());
  await pool.query("INSERT INTO households(id,name) VALUES($1,'Foyer fictif'),($2,'Autre foyer')",[householdId,other]);
  await pool.query("INSERT INTO people(id,household_id,display_name) VALUES($1,$2,'Convive fictif')",[person,householdId]);
  await pool.query(`INSERT INTO foods(id,canonical_name,source,cooking_factor,food_category) VALUES
    ($1,'Poulet fictif','manual',.75,'Viandes'),($2,'Riz fictif','manual',3,'Féculents'),($3,'Courgette fictive','manual',.8,'Légumes')`,[chicken,rice,vegetable]);
  const legacy=[
    ['Pancakes fictifs','piece',false,{},{}],
    ['Préparation pesée','g',false,{},{}],
    ['Lasagnes ambiguës','portion',false,{},{}],
    ['Tranches déclarées','portion',false,{slice:8},{}],
    ['Deux services historiques','portion',true,{}, {main:400,starch:300}],
    ['Trois services historiques','portion',true,{}, {main:400,starch:300,vegetables:200}],
  ];
  for(const [name,unit,separate,outputs,weights] of legacy){
    await pool.query(`INSERT INTO recipes(id,household_id,name,yield_amount,yield_unit_id,separate_starch,output_units,serving_weights)
      VALUES($1,$2,$3,4,$4,$5,$6::jsonb,$7::jsonb)`,[randomUUID(),householdId,name,unit,separate,JSON.stringify(outputs),JSON.stringify(weights)]);
  }
  const beforeMigration=(await pool.query('SELECT id,name,yield_amount,yield_unit_id,serving_weights FROM recipes ORDER BY name')).rows;
  await db.exec(await readFile(new URL(migration,dir),'utf8'));
  const migrated=(await pool.query('SELECT id,name,yield_amount,yield_unit_id,serving_weights,portioning_mode FROM recipes ORDER BY name')).rows;
  assert.deepEqual(migrated.map(({portioning_mode,...row})=>row),beforeMigration);
  assert.deepEqual(Object.fromEntries(migrated.map(row=>[row.name,row.portioning_mode])),{
    'Pancakes fictifs':'piece','Préparation pesée':'whole','Lasagnes ambiguës':'ambiguous',
    'Tranches déclarées':'piece','Deux services historiques':'separate','Trois services historiques':'three',
  });

  const base={householdId,name:'Plat à répartir',productionType:'batch_cooking',yield:{unitId:'portion',amount:4},
    lines:[{foodId:chicken,quantity:500,unitId:'g',cookingFactor:.7,portionRule:{primaryProtein:true}},
      {foodId:rice,quantity:200,unitId:'g'},{foodId:vegetable,quantity:250,unitId:'g'}]};
  const recipe=await createRecipe(pool,validateRecipeInput(base).data);
  const unused=await createRecipe(pool,validateRecipeInput({...base,name:'Autre plat'}).data);
  const meal=await savePlannedMeal(pool,null,{householdId,mealDate:'2026-12-15',slot:'lunch',notes:'',attendeeIds:[person],
    items:[{recipeId:recipe.id,role:'main',amounts:[{personId:person,quantity:1}]}]});
  const lot=await addStockLot(pool,{householdId,recipeId:recipe.id,producedOn:'2026-12-14',quantity:1,storage:'fridge',note:''});
  const changes=[recipe,unused].map(entry=>({recipeId:entry.id,version:entry.version,mode:'three'}));
  const preview=await bulkPortioning(pool,{householdId,changes});
  assert.match(preview.token,/^[a-f0-9]{64}$/);
  assert.deepEqual(preview.preview[0].assignments.map(entry=>entry.part),['main','starch','vegetables']);
  assert.equal(preview.preview[0].versioned,true);
  assert.equal((await readRecipe(pool,recipe.id)).recipeArchived,false);
  const conflict=await bulkPortioning(pool,{householdId,changes:[changes[0],{...changes[1],mode:'piece'}]});
  assert.equal(conflict.token,null);
  assert.equal(conflict.preview[1].conflict,'counted-yield-required');
  assert.equal((await bulkPortioning(pool,{householdId:other,changes})).preview[0].conflict,'recipe-not-found');
  assert.equal((await bulkPortioning(pool,{householdId,changes,token:'0'.repeat(64)})).error,'bulk-portioning-preview-stale');
  assert.equal((await readRecipe(pool,recipe.id)).recipeArchived,false);
  const result=await bulkPortioning(pool,{householdId,changes,token:preview.token});
  assert.equal(result.results.length,2);
  const replacement=await readRecipe(pool,result.results[0].updatedId);
  assert.equal(replacement.portioningMode,'three');
  assert.deepEqual(replacement.lines.map(line=>line.servingPart),['main','starch','vegetables']);
  assert.equal(replacement.lines[0].cookingFactor,.7);
  assert.deepEqual(replacement.lines[0].portionRule,{primaryProtein:true});
  assert.equal((await pool.query('SELECT recipe_id FROM planned_meal_items WHERE meal_id=$1',[meal.id])).rows[0].recipe_id,recipe.id);
  assert.equal((await pool.query('SELECT recipe_id FROM stock_lots WHERE id=$1',[lot.id])).rows[0].recipe_id,recipe.id);
  assert.equal((await readRecipe(pool,recipe.id)).recipeArchived,true);
});
