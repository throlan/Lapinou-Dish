import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {getFood,updateFood,validateFoodInput} from '../src/server/foods.mjs';
import {createRecipe,readRecipe,updateRecipe,validateRecipeInput} from '../src/server/recipes.mjs';
import {savePlannedMeal,listPlannedMeals,listPlannedRecipeIds,validatePlannedMeal} from '../src/server/planning.mjs';
import {addPlanningDay,previewPlanningDay} from '../src/server/planning-copy.mjs';
import {rawShoppingRequirements} from '../src/server/shopping-requirements.mjs';
import {cookingForMeal} from '../src/server/planning-cooking.mjs';
import {setMealPrepared} from '../src/server/meal-preparation.mjs';
import {addStockLot,listShoppingRequirements,listStock} from '../src/server/household-planning.mjs';
import {saveIngredientStock,listIngredientStock} from '../src/server/ingredient-stock.mjs';
import {adaptedCookingRecipe,adaptedPersonPortions,groupPreparations,scaledIngredients,scaledSourceIngredients,suggestedProductionQuantity} from '../web/cooking-sheet.js';

test('calendar persists adapted ingredients and shares their quantities with cooking, shopping and stock',async t=>{
  const db=new PGlite(); t.after(()=>db.close());
  const migrations=new URL('../db/migrations/',import.meta.url);
  for(const name of (await readdir(migrations)).filter(name=>name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(name,migrations),'utf8'));
  }
  const pool={async query(sql,args=[]){const result=await db.query(sql,args);return {...result,rowCount:result.rows.length||result.affectedRows||0};},async connect(){return {...this,release(){}};}};
  const [householdId,adult,minor,chicken,rice]=Array.from({length:5},()=>randomUUID());
  await pool.query("INSERT INTO households(id,name) VALUES($1,'Foyer fictif')",[householdId]);
  await pool.query(`INSERT INTO people(id,household_id,display_name,birth_date,main_dish_cap_g)
    VALUES($1,$3,'Adulte fictif','1990-01-01',400),($2,$3,'Mineur fictif','2015-01-01',400)`,[adult,minor,householdId]);
  for(const personId of [adult,minor]){
    await pool.query(`INSERT INTO person_nutrition_goals(id,person_id,effective_from,daily_energy_kcal,origin,method)
      VALUES($1,$2,'2026-01-01',2000,'manual','Fictif')`,[randomUUID(),personId]);
  }
  await pool.query(`INSERT INTO foods(id,canonical_name,source,cooking_factor) VALUES
    ($1,'Poulet fictif','manual',.80),($2,'Riz fictif','manual',3)`,[chicken,rice]);
  await pool.query(`INSERT INTO food_nutrients(food_id,nutrient_id,value_per_100g)
    VALUES($1,'energy_kcal',120),($2,'energy_kcal',350)`,[chicken,rice]);
  const foodSettings=validateFoodInput({portionRules:{g:{roundingStep:25}}});
  assert.equal(foodSettings.error,undefined);
  await updateFood(pool,chicken,foodSettings.data);
  assert.deepEqual((await getFood(pool,chicken)).portionRules,{g:{roundingStep:25}});
  const input={householdId,name:'Bowl fictif',yield:{unitId:'portion',amount:4},recipeType:'dish',productionType:'batch_cooking',
    lines:[
      {foodId:chicken,quantity:500,unitId:'g',cookingFactor:.75,portionRule:{ingredientKind:'meat',primaryProtein:true,roundingStep:10}},
      {foodId:rice,quantity:200,unitId:'g',portionRule:{ingredientKind:'starch',behavior:'adjust-calories'}},
    ]};
  assert.equal(validateRecipeInput({...input,lines:[{...input.lines[0],portionRule:{roundingStep:0}}]}).error,'invalid-portion-rule');
  const recipe=await createRecipe(pool,validateRecipeInput(input).data);
  assert.deepEqual((await readRecipe(pool,recipe.id)).lines.map(line=>line.portionRule),input.lines.map(line=>line.portionRule));
  const patched=await updateRecipe(pool,recipe.id,validateRecipeInput({...input,
    lines:input.lines.map(({portionRule,...line})=>line)}).data,recipe.version);
  assert.deepEqual(patched.lines.map(line=>line.portionRule),input.lines.map(line=>line.portionRule));
  assert.equal(scaledSourceIngredients(patched,1)[0].scaledQuantity,125);

  const original=await addStockLot(pool,{householdId,recipeId:recipe.id,producedOn:'2026-12-11',quantity:1,storage:'fridge',note:''});
  assert.ok(original.id,JSON.stringify(original));
  const mealInput=(personId,mealDate,adaptComposition=true)=>validatePlannedMeal({
    householdId,mealDate,slot:'lunch',attendeeIds:[personId],adaptComposition,
    items:[{recipeId:recipe.id,amounts:[{personId,quantity:1}]}],
  }).data;
  const draft=mealInput(adult,'2026-12-12');
  const preview=await savePlannedMeal(pool,null,draft,{preview:true});
  assert.match(preview.compositionToken,/^[a-f0-9]{64}$/);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM recipes WHERE choice_instance')).rows[0].count,0);
  assert.equal((await savePlannedMeal(pool,null,{...draft,compositionToken:'0'.repeat(64)})).error,'composition-preview-stale');
  const meal=await savePlannedMeal(pool,null,{...draft,compositionToken:preview.compositionToken});
  assert.ok(meal.id,JSON.stringify(meal));
  const adapted=meal.items[0].recipe;
  assert.equal(adapted.choiceOrigin.adaptedFrom,recipe.id);
  assert.deepEqual(await listPlannedRecipeIds(pool,householdId,'2026-12-12'),[recipe.id]);
  assert.equal(adapted.lines[0].quantity,200);
  assert.ok(meal.portionWarnings.some(warning=>warning.code==='cooking-factor-conflict'));
  const cooked=await cookingForMeal(pool,householdId,meal.id,adapted.id,'meal');
  const toMake=cooked.preparations[0].toMakeQuantity;
  assert.equal(toMake,adapted.yield.amount);
  assert.equal(scaledIngredients(cooked.recipe,toMake)[0].scaledQuantity,200);
  const shopping=await listShoppingRequirements(pool,householdId,'2026-12-12','2026-12-12');
  assert.equal(shopping.find(line=>line.foodId===chicken).neededQuantity,200);
  await saveIngredientStock(pool,{householdId,foodId:chicken,quantityG:1000,minimumG:0,targetG:0,leadDays:0,version:0});

  await pool.query('UPDATE people SET main_dish_cap_g=100 WHERE id=$1',[adult]);
  assert.equal((await savePlannedMeal(pool,meal.id,mealInput(adult,'2026-12-12'))).error,'incompatible-portion-rules');
  const persisted=(await listPlannedMeals(pool,householdId,'2026-12-12'))[0];
  assert.equal(persisted.items[0].recipeId,adapted.id);
  assert.deepEqual(persisted.items[0].amounts,meal.items[0].amounts);

  const lot=await addStockLot(pool,{householdId,recipeId:adapted.id,producedOn:'2026-12-12',quantity:toMake,storage:'fridge',note:''});
  assert.ok(lot.id,JSON.stringify(lot));
  assert.equal((await listIngredientStock(pool,householdId))[0].quantityG,800);
  assert.equal((await setMealPrepared(pool,householdId,meal.id,true)).error,undefined);
  assert.equal((await listIngredientStock(pool,householdId))[0].quantityG,800);
  const stock=await listStock(pool,householdId);
  assert.equal(stock.find(entry=>entry.recipeId===recipe.id).availableQuantity,1);
  assert.equal(stock.find(entry=>entry.recipeId===adapted.id).availableQuantity,0);

  const protectedMeal=await savePlannedMeal(pool,null,mealInput(minor,'2026-12-13'));
  assert.equal(protectedMeal.items[0].recipeId,recipe.id);
  const substitution=await savePlannedMeal(pool,null,mealInput(adult,'2026-12-14',false));
  assert.equal(substitution.items[0].recipeId,recipe.id);
  assert.equal(substitution.items[0].recipe.nutrition.batch.energyKcal,1300);

  await pool.query('UPDATE people SET main_dish_cap_g=400 WHERE id=$1',[adult]);
  await pool.query("UPDATE people SET birth_date='1995-01-01',main_dish_cap_g=500 WHERE id=$1",[minor]);
  await pool.query("UPDATE person_nutrition_goals SET daily_energy_kcal=1000 WHERE person_id=$1",[adult]);
  const split=await createRecipe(pool,validateRecipeInput({...input,name:'Boulettes et riz fictifs',servingMode:'separate',separateStarch:true,
    lines:input.lines.map((line,index)=>({...line,servingPart:index===0?'main':'starch'})),
  }).data);
  const splitPayload={householdId,mealDate:'2026-12-15',slot:'lunch',attendeeIds:[adult,minor],adaptComposition:true,items:[
    ...split.servingParts.map(part=>({recipeId:part.id,role:part.servingPart==='main'?'main':'accompaniment',
      amounts:[{personId:adult,quantity:100},{personId:minor,quantity:100}]})),
  ]};
  const splitMeal=await savePlannedMeal(pool,null,validatePlannedMeal(splitPayload).data);
  assert.ok(splitMeal.id,JSON.stringify(splitMeal));
  const splitBase=splitMeal.items.find(item=>item.role==='main');
  assert.equal(splitBase.recipe.lines[0].quantity,400);
  const starchByPerson=new Map(splitMeal.items.filter(item=>item.role==='accompaniment')
    .flatMap(item=>item.amounts.map(amount=>[amount.personId,amount.quantity])));
  assert.ok(starchByPerson.get(adult)>=80 && starchByPerson.get(minor)>starchByPerson.get(adult));
  for (const [id,cap] of [[adult,400],[minor,500]]) {
    assert.ok(splitBase.amounts.find(amount=>amount.personId===id).quantity+starchByPerson.get(id)<=cap);
  }
  const splitShopping=await listShoppingRequirements(pool,householdId,'2026-12-15','2026-12-15');
  assert.equal(splitShopping.find(line=>line.foodId===rice).neededQuantity,[...starchByPerson.values()].reduce((sum,grams)=>sum+grams/3,0));

  const vegetable=randomUUID();
  await pool.query("INSERT INTO foods(id,canonical_name,source) VALUES($1,'Légumes fictifs','manual')",[vegetable]);
  await pool.query("INSERT INTO food_nutrients(food_id,nutrient_id,value_per_100g) VALUES($1,'energy_kcal',30)",[vegetable]);
  const three=await createRecipe(pool,validateRecipeInput({...input,name:'Poulet, riz et légumes fictifs',
    servingMode:'three',separateStarch:true,lines:[
      ...input.lines.map((line,index)=>({...line,servingPart:index===0?'main':'starch'})),
      {foodId:vegetable,quantity:400,unitId:'g',servingPart:'vegetables',
        portionRule:{ingredientKind:'vegetable',behavior:'adjust-weight',minimum:70}},
    ],
  }).data);
  const threeMeal=await savePlannedMeal(pool,null,validatePlannedMeal({...splitPayload,mealDate:'2026-12-16',
    items:[{recipeId:three.id,amounts:[{personId:adult,quantity:1},{personId:minor,quantity:1}]}],
  }).data);
  assert.ok(threeMeal.id,JSON.stringify(threeMeal));
  assert.ok(threeMeal.items.some(item=>item.recipe.choiceOrigin.part==='vegetables'));
  for(const [id,cap] of [[adult,400],[minor,500]]){
    const served=threeMeal.items.flatMap(item=>item.amounts).filter(amount=>amount.personId===id);
    assert.equal(served.length,3);
    assert.ok(served.reduce((sum,amount)=>sum+amount.quantity,0)<=cap+1e-5);
  }



  // Explicit cooking states select the individual engine, including a gram-to-piece conversion.
  const egg=randomUUID(),skyr=randomUUID();
  await pool.query("INSERT INTO foods(id,canonical_name,source,cooking_factor) VALUES($1,'Oeuf entier fictif','manual',1)",[egg]);
  await pool.query("INSERT INTO food_nutrients(food_id,nutrient_id,value_per_100g) VALUES($1,'energy_kcal',140)",[egg]);
  await pool.query("INSERT INTO food_unit_conversions(food_id,unit_id,grams_per_unit,source_note) VALUES($1,'piece',50,'Fictif')",[egg]);
  await pool.query("INSERT INTO foods(id,canonical_name,source,cooking_factor) VALUES($1,'Skyr nature fictif','manual',1)",[skyr]);
  await pool.query("INSERT INTO food_nutrients(food_id,nutrient_id,value_per_100g) VALUES($1,'energy_kcal',60)",[skyr]);
  await pool.query("UPDATE households SET common_protein_portion_g=100 WHERE id=$1",[householdId]);
  const individual=await createRecipe(pool,validateRecipeInput({...input,name:'Bowl individuel fictif',yield:{unitId:'portion',amount:2},
    servingMode:'three',separateStarch:true,lines:[
      {foodId:chicken,quantity:240,unitId:'g',servingPart:'main',cookingState:'cooked_from_raw',
        portionRule:{ingredientKind:'meat',primaryProtein:true,roundingStep:10}},
      {foodId:egg,quantity:150,unitId:'g',servingPart:'main',cookingState:'served_raw'},
      {foodId:rice,quantity:100,unitId:'g',servingPart:'starch',cookingState:'cooked_from_raw',
        portionRule:{ingredientKind:'starch',behavior:'adjust-calories',minimum:20}},
      {foodId:vegetable,quantity:200,unitId:'g',servingPart:'vegetables',cookingState:'served_raw',
        portionRule:{ingredientKind:'vegetable',behavior:'adjust-weight',minimum:30}},
      {foodId:skyr,quantity:100,unitId:'g',servingPart:'vegetables',cookingState:'served_raw',
        portionRule:{ingredientKind:'fish',primaryProtein:true}},
    ],
  }).data);
  assert.ok(individual.id,JSON.stringify(individual));
  const individualDate='2026-12-19';
  const individualPayload=validatePlannedMeal({...splitPayload,mealDate:individualDate,
    items:individual.servingParts.map(part=>({recipeId:part.id,role:part.servingPart==='main'?'main':'accompaniment',
      amounts:[{personId:adult,quantity:100},{personId:minor,quantity:100}]})),
  }).data;
  const individualPreview=await savePlannedMeal(pool,null,individualPayload,{preview:true});
  assert.match(individualPreview.compositionToken,/^[a-f0-9]{64}$/);
  const individualMeal=await savePlannedMeal(pool,null,{...individualPayload,compositionToken:individualPreview.compositionToken});
  assert.ok(individualMeal.id,JSON.stringify(individualMeal));
  const individualMain=individualMeal.items.find(item=>item.role==='main');
  assert.equal(individualMain.recipe.lines[0].quantity,100);
  assert.equal(individualMain.recipe.lines[1].quantity,2);
  assert.equal(individualMain.recipe.lines[1].unitId,'piece');
  assert.equal(individualMain.amounts.length,2);
  assert.ok(individualMain.amounts.every(amount=>amount.quantity===individualMain.recipe.yield.amount));
  for(const personId of [adult,minor]){
    const garnish=individualMeal.items.find(item=>item.recipe.choiceOrigin.part==='vegetables'&&item.amounts.some(amount=>amount.personId===personId));
    assert.equal(garnish.recipe.lines.find(line=>line.foodId===skyr).quantity,50);
  }
  const individualShopping=await listShoppingRequirements(pool,householdId,individualDate,individualDate);
  assert.equal(individualShopping.find(line=>line.foodId===egg).neededQuantity,4);
  const individualRaw=await rawShoppingRequirements(pool,householdId,individualDate,individualDate);
  assert.equal(individualRaw.find(line=>line.foodId===chicken).quantity,200);
  const individualReplan=await savePlannedMeal(pool,individualMeal.id,validatePlannedMeal({...individualPayload,
    items:individualMeal.items.map(item=>({recipeId:item.recipeId,role:item.role,amounts:item.amounts})),
  }).data);
  assert.ok(individualReplan.id,JSON.stringify(individualReplan));
  assert.equal(individualReplan.items.find(item=>item.role==='main').recipeId,individualMain.recipeId);

  // One cooking sheet, exact adapted snapshot quantities, one atomic stock bundle.
  const cookedIndividual=await cookingForMeal(pool,householdId,individualMeal.id,individualMain.recipeId,'meal');
  assert.equal(cookedIndividual.recipe.id,individual.id);
  const groups=groupPreparations(cookedIndividual.preparations);
  assert.equal(groups.length,1);assert.equal(groups[0].adapted,true);
  const group=groups[0],view=adaptedCookingRecipe(cookedIndividual.recipe,group);
  const quantities=group.parts.map(p=>({recipeId:p.recipeId,quantity:p.toMakeQuantity}));
  const lines=scaledIngredients(view,suggestedProductionQuantity(group,view),quantities);
  for(const entry of individualRaw){
    const same=lines.filter(line=>line.foodId===entry.foodId&&line.unitId===entry.unitId);
    if(same.length)assert.ok(Math.abs(same.reduce((sum,line)=>sum+line.scaledQuantity,0)-entry.quantity)<0.0001);
  }
  assert.equal(lines.find(line=>line.foodId===egg).scaledQuantity,4);
  assert.ok(lines.some(line=>line.foodId===rice));
  assert.ok(lines.some(line=>line.foodId===vegetable));
  assert.equal(adaptedPersonPortions(group).size,2);
  assert.equal((await cookingForMeal(pool,householdId,individualMeal.id,individual.id,'meal')).preparations.length,group.parts.length);
  const produceAdapted={householdId,recipeId:individual.id,adaptedComposition:true,servingQuantities:quantities,
    producedOn:individualDate,storage:'fridge',note:'',plannedMealId:individualMeal.id,plannedStart:individualDate,plannedEnd:individualDate,requestId:randomUUID()};
  assert.equal((await addStockLot(pool,{...produceAdapted,servingQuantities:quantities.map((p,i)=>i===0?{...p,quantity:p.quantity+1}:p)})).error,'invalid-production-parts');
  const bundle=await addStockLot(pool,produceAdapted);assert.ok(bundle.id,JSON.stringify(bundle));
  assert.equal((await addStockLot(pool,produceAdapted)).replayed,true);
  const childLots=(await pool.query('SELECT recipe_id,quantity FROM stock_lots WHERE parent_lot_id=$1',[bundle.id])).rows;
  assert.equal(childLots.length,quantities.filter(p=>p.quantity>0).length);
  for(const lot of childLots)assert.equal(Number(lot.quantity),quantities.find(p=>p.recipeId===lot.recipe_id).quantity);
  assert.ok((await cookingForMeal(pool,householdId,individualMeal.id,individualMain.recipeId,'meal')).preparations.every(p=>p.toMakeQuantity===0));
  const day={householdId,date:'2026-12-17',requestId:randomUUID(),meals:[
    {slot:'breakfast',attendeeIds:[adult],items:[{recipeId:recipe.id,amounts:[{personId:adult,quantity:1}]}]},
    {slot:'lunch',attendeeIds:[adult],adaptComposition:true,items:[{recipeId:recipe.id,amounts:[{personId:adult,quantity:1}]}]},
  ]};
  const count=async()=>Number((await pool.query('SELECT count(*) FROM planned_meals WHERE meal_date=$1',[day.date])).rows[0].count);
  const dayPreview=await previewPlanningDay(pool,day);
  assert.equal(await count(),0);
  assert.match(dayPreview.meals[0].compositionToken,/^[a-f0-9]{64}$/);
  assert.match(dayPreview.meals[1].compositionToken,/^[a-f0-9]{64}$/);
  assert.equal(dayPreview.meals[1].items[0].recipe.choiceOrigin.adaptedFrom,recipe.id);
  const stale={...day,meals:[day.meals[0],{...day.meals[1],compositionToken:'0'.repeat(64)}]};
  assert.equal((await addPlanningDay(pool,stale)).error,'composition-preview-stale');
  assert.equal(await count(),0);
  assert.equal((await addPlanningDay(pool,day)).error,'composition-preview-required');
  const sealed={...day,meals:day.meals.map((entry,index)=>({...entry,compositionToken:dayPreview.meals[index].compositionToken}))};
  const accepted=await addPlanningDay(pool,sealed);
  assert.equal(accepted.mealIds.length,2);
  assert.equal((await addPlanningDay(pool,sealed)).replayed,true);
  assert.equal(await count(),2);

  const precise=892.56484;
  const exactMeal=await savePlannedMeal(pool,null,validatePlannedMeal({
    ...mealInput(adult,'2026-12-18',false),
    items:[{recipeId:adapted.id,amounts:[{personId:adult,quantity:precise}]}],
  }).data);
  const scope=await cookingForMeal(pool,householdId,exactMeal.id,adapted.id,'meal');
  const prepared=groupPreparations(scope.preparations)[0];
  const suggested=suggestedProductionQuantity(prepared,scope.recipe);
  assert.equal(suggested,precise);
  const exactLot=await addStockLot(pool,{householdId,recipeId:adapted.id,producedOn:'2026-12-18',
    quantity:suggested,storage:'fridge',note:'',plannedMealId:exactMeal.id,plannedStart:'2026-12-18',plannedEnd:'2026-12-18'});
  assert.ok(exactLot.id,JSON.stringify(exactLot));
  const exactStock=(await listStock(pool,householdId)).find(item=>item.recipeId===adapted.id);
  assert.equal(exactStock.physicalQuantity,precise);
  assert.equal(exactStock.availableQuantity,0);


});
