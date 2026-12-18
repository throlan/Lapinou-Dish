import test from 'node:test';
import assert from 'node:assert/strict';
import {groupPreparations,adaptedCookingRecipe,adaptedServiceTotals,suggestedServingQuantities,suggestedProductionQuantity,scaledIngredients,adaptedPersonPortions} from '../web/cooking-sheet.js';

test('cooking merges several distinct snapshots of one split source without rescaling its base recipe',()=>{
 const source={id:'source',name:'Bowl fictif',yield:{amount:2,unitId:'portion'},lines:[{foodId:'not-used',quantity:123,unitId:'g'}]};
 const line=(foodId,quantity,unitId='g')=>({foodId,foodName:foodId,quantity,unitId});
 const snapshot=(recipeId,part,amount,need,lines,people)=>({recipeId,adaptedFrom:'source',adaptedPart:part,yieldAmount:amount,toMakeQuantity:need,adaptedLines:lines,plannedByPerson:people});
 const rows=[
  snapshot('m','main',180,360,[line('fish',80),line('egg',2,'piece')],{a:180,b:180}),
  snapshot('s1','starch',92,92,[line('rice',40)],{a:92}),
  snapshot('s2','starch',69,69,[line('rice',30)],{b:69}),
  snapshot('v1','vegetables',200,200,[line('cucumber',0.35,'piece'),line('yogurt',50)],{a:200}),
  snapshot('v2','vegetables',150,150,[line('cucumber',0.18,'piece'),line('yogurt',50)],{b:150}),
 ];
 const groups=groupPreparations([...rows,{recipeId:'ordinary',parentRecipeId:'source'}]);
 assert.equal(groups.length,2,'ordinary source children must remain separate from adapted snapshots');
 const group=groups[0],recipe=adaptedCookingRecipe(source,group);
 assert.equal(suggestedProductionQuantity(group,recipe),871);
 const quantities=suggestedServingQuantities(group,recipe);
 const lines=scaledIngredients(recipe,871,quantities);
 assert.equal(lines.find(l=>l.foodId==='fish').scaledQuantity,160);
 assert.equal(lines.find(l=>l.foodId==='egg').scaledQuantity,4);
 assert.equal(lines.find(l=>l.foodId==='rice').scaledQuantity,70);
 assert.equal(lines.find(l=>l.foodId==='yogurt').scaledQuantity,100);
 assert.ok(Math.abs(lines.find(l=>l.foodId==='cucumber').scaledQuantity-.53)<1e-10);
 assert.deepEqual(adaptedServiceTotals(group),[['main',360],['starch',161],['vegetables',350]]);
 const people=adaptedPersonPortions(group);
 assert.equal(people.get('a').find(p=>p.part==='main').lines.find(l=>l.foodId==='egg').scaledQuantity,2);
 const covered=groupPreparations(rows.map(p=>p.recipeId==='s1'?{...p,toMakeQuantity:0}:p))[0];
 const coveredRecipe=adaptedCookingRecipe(source,covered);
 assert.equal(scaledIngredients(coveredRecipe,779,suggestedServingQuantities(covered,coveredRecipe)).find(l=>l.foodId==='rice').scaledQuantity,30);
});

import {mealCookingRecipes} from '../web/recipe-planning.js';
test('calendar cooking selector offers one adapted source instead of its five snapshots',()=>{
 const source={id:'root',name:'Bowl fictif',separateStarch:true};
 const meal={items:['a','b','c','d','e'].map(id=>({recipeId:id,recipe:{id,name:'Adapté',choiceOrigin:{adaptedFrom:'root'}}}))};
 const recipes=mealCookingRecipes(meal,[source]);
 assert.equal(recipes.length,1);assert.equal(recipes[0].label,source.name);assert.equal(recipes[0].cookingId,'a');
});
