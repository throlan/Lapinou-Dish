import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {runInNewContext} from 'node:vm';
import {createRecipe,readRecipe,validateRecipeInput} from '../src/server/recipes.mjs';
import {savePlannedMeal,listPlannedMeals,validatePlannedMeal} from '../src/server/planning.mjs';
import {rawShoppingRequirements} from '../src/server/shopping-requirements.mjs';
import {listPreparationsToMake} from '../src/server/household-planning.mjs';
import {recipePlanningLabel} from '../web/recipe-directory.js';

import * as units from '../web/serving-quantities.js';
import {handleRequest} from '../src/server/app.mjs';

test('the browser can load the shared serving conversion module with JavaScript content type',async()=>{
  const response={status:200,headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(code){this.status=code;},end(body){this.body=String(body);}};
  await handleRequest({method:'GET',url:'/serving-quantities.js',headers:{}},response,{});
  assert.equal(response.status,200);assert.match(response.headers['Content-Type'],/^text\/javascript/);
  assert.match(response.body,/export function servingInputValue/);
});

test('split eggs, soup and homemade bread expose pieces/grams/slices while menus and shopping retain exact grams',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const dir=new URL('../db/migrations/',import.meta.url);
  for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,dir),'utf8'));
  const pool={async query(sql,args=[]){const r=await db.query(sql,args);return {...r,rowCount:r.rows.length||r.affectedRows||0};},async connect(){return {...this,release(){}};}};
  const householdId=randomUUID(),personId=randomUUID(),eggs=randomUUID(),flour=randomUUID(),veg=randomUUID();
  await pool.query("INSERT INTO households(id,name) VALUES($1,'Synthetic mixed units')",[householdId]);
  await pool.query("INSERT INTO people(id,household_id,display_name) VALUES($1,$2,'Test')",[personId,householdId]);
  for(const [foodId,name] of [[eggs,'Synthetic egg'],[flour,'Synthetic flour'],[veg,'Synthetic vegetables']]){
    await pool.query("INSERT INTO foods(id,canonical_name,source) VALUES($1,$2,'manual')",[foodId,name]);
    for(const [key,value] of Object.entries({energy_kcal:100,protein_g:10,carbohydrate_g:10,fat_g:1,fibre_g:1}))await pool.query('INSERT INTO food_nutrients(food_id,nutrient_id,value_per_100g) VALUES($1,$2,$3)',[foodId,key,value]);
  }
  await pool.query("INSERT INTO food_unit_conversions(food_id,unit_id,grams_per_unit,source_note) VALUES($1,'piece',50,'Synthetic fixture')",[eggs]);
  const create=async input=>{const checked=validateRecipeInput({householdId,name:'Synthetic recipe',yield:{amount:4,unitId:'portion'},...input});assert.equal(checked.error,undefined);const r=await createRecipe(pool,checked.data);assert.equal(r.error,undefined);return r;};
  const bread=await create({yield:{amount:20,unitId:'slice'},outputUnits:{g:700},productionType:'bread',lines:[{foodId:flour,quantity:700,unitId:'g'}]});
  const input={separateStarch:true,servingMode:'three',productionType:'batch_cooking',lines:[
    {foodId:eggs,quantity:8,unitId:'piece',servingPart:'main'},
    {foodId:veg,quantity:1300,unitId:'g',servingPart:'vegetables'},
    {recipeId:bread.id,quantity:8,unitId:'slice',servingPart:'starch'}]};
  const recipe=await create(input),main=recipe.servingParts.find(r=>r.servingPart==='main'),soup=recipe.servingParts.find(r=>r.servingPart==='vegetables'),toast=recipe.servingParts.find(r=>r.servingPart==='starch');
  assert.equal(main.yield.unitId,'g');assert.equal(main.servingDisplay.unitId,'piece');assert.equal(main.servingDisplay.gramsPerUnit,50);
  assert.equal(toast.servingDisplay.unitId,'slice');assert.equal(toast.servingDisplay.gramsPerUnit,35);
  assert.equal(soup.servingDisplay,null);
  assert.equal((await readRecipe(pool,main.id)).servingDisplay.unitId,'piece','direct reads and parent reads agree');
  assert.match(recipePlanningLabel(main),/50 kcal\/pièce.*8 pièces/);assert.match(recipePlanningLabel(toast),/35 kcal\/tranche.*8 tranches/);
  const quantity=units.canonicalServingQuantity(main,2),breadQuantity=units.canonicalServingQuantity(toast,2);
  const meal=await savePlannedMeal(pool,null,{householdId,mealDate:'2026-10-20',slot:'dinner',notes:'',attendeeIds:[personId],items:[
    {recipeId:main.id,role:'main',amounts:[{personId,quantity}]},
    {recipeId:soup.id,role:'accompaniment',amounts:[{personId,quantity:350}]},
    {recipeId:toast.id,role:'accompaniment',amounts:[{personId,quantity:breadQuantity}]}]});
  assert.equal(meal.items[0].amounts[0].quantity,100);assert.equal(meal.items[2].amounts[0].quantity,70);
  const [saved]=await listPlannedMeals(pool,householdId,'2026-10-19');
  assert.equal(units.displayServingQuantity(saved.items[0].recipe,saved.items[0].amounts[0].quantity),2);
  const shopping=await rawShoppingRequirements(pool,householdId,'2026-10-19','2026-10-25');
  assert.equal(shopping.find(r=>r.foodId===eggs).quantity,2);assert.equal(shopping.find(r=>r.foodId===flour).quantity,70);assert.equal(shopping.find(r=>r.foodId===veg).quantity,350);
  assert.equal((await listPreparationsToMake(pool,householdId,'2026-10-19','2026-10-25')).find(r=>r.recipeId===bread.id).toMakeQuantity,2);

  const otherPeople = [randomUUID(), randomUUID(), randomUUID()];
  for (const [i,id] of otherPeople.entries()) {
    await pool.query('INSERT INTO people(id,household_id,display_name) VALUES($1,$2,$3)',[id,householdId,`Test ${i+2}`]);
  }
  const attendeeIds = [personId, ...otherPeople];
  const first = await create({name:'Synthetic flatbreads',yield:{amount:12,unitId:'piece'},lines:[{foodId:flour,quantity:120,unitId:'g'}]});
  const second = await create({name:'Synthetic rolls',yield:{amount:10,unitId:'piece'},lines:[{foodId:flour,quantity:100,unitId:'g'}]});
  const amounts = quantities => quantities.map((quantity,i) => ({ personId:attendeeIds[i], quantity }));
  const selection = validatePlannedMeal({householdId,mealDate:'2026-10-27',slot:'dinner',attendeeIds,items:[
    {recipeId:first.id,amounts:amounts([1,0,2,0])},
    {recipeId:second.id,amounts:amounts([0,1,0,1])},
  ]});
  assert.equal(selection.error, undefined);
  await savePlannedMeal(pool,null,selection.data);
  const [shared] = await listPlannedMeals(pool,householdId,'2026-10-26');
  assert.deepEqual(new Set(shared.attendees.map(person=>person.id)),new Set(attendeeIds));
  const quantitiesByRecipe = Object.fromEntries(shared.items.map(item=>[item.recipeId,item.amounts]));
  assert.deepEqual(quantitiesByRecipe[first.id].map(({personId,quantity})=>[personId,quantity]).sort(),[[attendeeIds[0],1],[attendeeIds[2],2]].sort());
  assert.deepEqual(quantitiesByRecipe[second.id].map(({personId,quantity})=>[personId,quantity]).sort(),[[attendeeIds[1],1],[attendeeIds[3],1]].sort());
  const sharedShopping = await rawShoppingRequirements(pool,householdId,'2026-10-26','2026-11-01');
  assert.equal(sharedShopping.find(item=>item.foodId===flour).quantity,50);

  const mixed=await create({...input,lines:[...input.lines,{foodId:veg,quantity:50,unitId:'g',servingPart:'main'}]});
  assert.equal(mixed.servingParts.find(r=>r.servingPart==='main').servingDisplay,null,'a mixed preparation is not guessed to be an egg');
  const cake=await create({separateStarch:true,servingMode:'whole',lines:[{foodId:eggs,quantity:8,unitId:'piece'}]});
  assert.equal(cake.servingParts[0].servingDisplay,null,'a whole preparation keeps its gram serving mode');
  const curry=await create({name:'Synthetic curry',separateStarch:true,servingMode:'whole',lines:[{foodId:veg,quantity:1341.24,unitId:'g'}]});
  await pool.query('UPDATE foods SET cooking_factor=2.5 WHERE id=$1',[flour]);
  const pasta=await create({name:'Synthetic pasta',recipeType:'accompaniment',separateStarch:true,servingMode:'whole',
    lines:[{foodId:flour,quantity:367,unitId:'g',cookingState:'cooked_from_raw',cookingFactor:2.5}]});
  const curryInput={dataset:{personId},value:''},pastaInput={dataset:{personId},value:''};
  units.setServingInput(curryInput,curry,'');
  units.setServingInput(pastaInput,pasta,'1');
  assert.equal(units.servingUnit(curry),'g');
  assert.equal(units.servingUnit(pasta),'g');
  assert.equal(curry.nutrition.perYieldUnit.energyKcal,335.31);
  assert.match(recipePlanningLabel(curry),/100 kcal\/100 g/);
  assert.equal(pastaInput.step,'any');
  curryInput.value='150';
  pastaInput.value='100';

  const source=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
  const mainRow={dataset:{role:'main'}},sideRow={dataset:{role:'accompaniment'}},personRow={dataset:{personId}};
  const mealForm={reportValidity:()=>true,elements:{isOccasion:{checked:false},mealDate:{value:'2026-11-03'},slot:{value:'dinner'},notes:{value:''},occasionTitle:{value:''}}};
  const controls={'#meal-form':mealForm,'#save-meal':{},'#meal-dialog':{close(){}}};
  let payload;
  const context={...units,state:{household:{id:householdId}},isIndividualRole:role=>role!=='main',
    $(selector,scope){
      if(selector==='select[name="role"]')return {value:scope.dataset.role};
      if(selector==='select[name="recipeId"]')return {value:curry.id};
      if(selector==='select[data-person-recipe]')return {value:pasta.id};
      if(selector==='input[data-person-id]')return pastaInput;
      return controls[selector];
    },
    $$(selector,scope){
      if(selector==='.planned-item-editor')return [mainRow,sideRow];
      if(selector==='#meal-attendees input:checked')return [{value:personId}];
      if(selector==='.beverage-person')return scope===sideRow?[personRow]:[];
      if(selector==='input[data-person-id]')return [curryInput];
      return [];
    },
    api:async(_url,options)=>{payload=JSON.parse(options.body);},refreshCalendar(){},refreshDashboard(){},
    allPlanningRecipes:()=>[curry,...curry.servingParts,pasta,...pasta.servingParts]};
  const slice=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  runInNewContext([
    slice('function currentFormAmounts(', 'function renderOccasionEnergy('),
    slice('function isIndividualMealItem(', 'function individualDefaultQuantity('),
    slice('function linkedPlanningRecipe(', 'function removeLinkedRecipeGroup('),
    slice('async function saveMeal(', "\n$('#meal-form').addEventListener('submit', saveMeal)"),
    'globalThis.collect=currentFormAmounts; globalThis.save=saveMeal; globalThis.individual=isIndividualMealItem;',
  ].join('\n'),context);
  const preview=context.collect();
  assert.ok(Math.abs(Number(preview[0].amounts[personId])*curry.nutrition.perYieldUnit.energyKcal-150)<1e-8);
  assert.ok(Math.abs(Number(preview[1].assignments[personId].quantity)*pasta.nutrition.perYieldUnit.energyKcal-40)<1e-8);
  await context.save({preventDefault(){}});
  const validation=validatePlannedMeal(payload);
  assert.equal(validation.error,undefined);
  const savedGrams=await savePlannedMeal(pool,null,validation.data);
  assert.deepEqual(savedGrams.items.map(item=>[item.role,item.recipe.yield.unitId,item.amounts[0].quantity]),
    [['main','g',150],['accompaniment','g',100]]);
  assert.equal(context.individual(savedGrams.items[1]),true,'the stored accompaniment can reopen as an individual choice');
});

test('editing a displayed count preserves an untouched fractional menu exactly and converts an explicit change once',()=>{
  const recipe={yield:{unitId:'g'},servingDisplay:{unitId:'piece',gramsPerUnit:50}};
  const input={dataset:{},value:''};units.setServingInput(input,recipe,'82.62713');
  assert.equal(input.value,'1.652543');assert.equal(units.servingInputValue(input),'82.62713');assert.equal(input.step,'any');
  input.value='2';assert.equal(units.servingInputValue(input),'100');
  input.value='0';assert.equal(input.min,'0');assert.equal(units.servingInputValue(input),'0');
  input.value='';assert.equal(units.servingInputValue(input),'');
  const plain={dataset:{},value:'462.85712'};units.setServingInput(plain,{yield:{unitId:'g'}},plain.value);assert.equal(units.servingInputValue(plain),'462.85712');
  assert.equal(units.servingUnit({yield:{unitId:'g'},servingDisplay:{unitId:'slice',gramsPerUnit:1}}),'slice');
  assert.equal(units.servingScale({yield:{unitId:'g'},servingDisplay:{unitId:'piece',gramsPerUnit:0}}),1);
});

test('dashboard/print presentation uses counts while nutrition still uses canonical grams',async()=>{
  const source=await readFile(new URL('../web/app.js',import.meta.url),'utf8'),a=source.indexOf('function mealNutritionForPerson('),b=source.indexOf('async function refreshDashboard(',a);
  const context={...units};runInNewContext(source.slice(a,b)+'\nglobalThis.calculate=mealNutritionForPerson;',context);
  const meal={items:[{recipe:{name:'Synthetic egg service',yield:{unitId:'g'},servingDisplay:{unitId:'piece',gramsPerUnit:50},nutrition:{complete:true,perYieldUnit:{energyKcal:2,proteinG:0.1}}},amounts:[{personId:'p',quantity:100}]}]};
  const result=context.calculate(meal,'p');assert.equal(result.items[0].quantity,2);assert.equal(result.items[0].unit,'pièce');assert.equal(result.kcal,200);assert.equal(result.protein,10);
});

test('the meal editor collects displayed counts as canonical quantities without a second conversion',async()=>{
  const source=await readFile(new URL('../web/app.js',import.meta.url),'utf8'),a=source.indexOf('function currentFormAmounts('),b=source.indexOf('function renderOccasionEnergy(',a);
  const row={},root={},input={dataset:{personId:'p'},value:''};
  const recipe={yield:{unitId:'g'},servingDisplay:{unitId:'slice',gramsPerUnit:44.75}};
  units.setServingInput(input,recipe,'84.51575');
  const context={...units,isIndividualRole:()=>false,
    $(selector){return selector==='#planned-items'?root:selector==='select[name="role"]'?{value:'accompaniment'}:{value:'bread-service'};},
    $$(selector){return selector==='.planned-item-editor'?[row]:selector==='input[data-person-id]'?[input]:[];}};
  runInNewContext(source.slice(a,b)+'\nglobalThis.collect=currentFormAmounts;',context);
  assert.equal(context.collect()[0].amounts.p,'84.51575');
  input.value='2';assert.equal(context.collect()[0].amounts.p,'89.5');
  const next={dataset:{personId:'p'},value:''};units.setServingInput(next,recipe,context.collect()[0].amounts.p);
  assert.equal(next.value,'2');assert.equal(units.servingInputValue(next),'89.5');
});
