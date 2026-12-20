import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import * as units from '../web/serving-quantities.js';
import {scaledIngredients} from '../web/cooking-sheet.js';

test('service weights round down to multiples of 5 only for presentation',()=>{
  const recipe={yield:{amount:400,unitId:'g'}};
  for(const [quantity,expected] of [[92,90],[213.33,210],[69,65],[146.664,145],[180,180],[0,0],[4.99,0]]){
    assert.equal(units.servicePortionDisplay(recipe,quantity).quantity,expected);
    assert.equal(units.displayServingQuantity(recipe,quantity),quantity);
  }
  assert.equal(units.servicePortionDisplay(recipe,4.99).lessThanStep,true);
  assert.equal(units.servicePortionDisplay(recipe,0).lessThanStep,false);
  assert.deepEqual(units.servicePortionDisplay({...recipe,servingDisplay:{unitId:'piece',gramsPerUnit:50}},100),{quantity:2,unit:'piece',lessThanStep:false});
  assert.equal(units.servicePortionDisplay({yield:{amount:4,unitId:'portion'}},1.5).quantity,1.5);
  assert.equal(units.servicePortionDisplay({yield:{amount:100,unitId:'ml'}},22.5).quantity,22.5);
});

test('rounding a portion for serving leaves raw production and the editor values exact',()=>{
  const recipe={yield:{amount:4,unitId:'portion'},lines:[{quantity:800,servingPart:'main'}],
    servingParts:[{id:'fish',servingPart:'main',yield:{amount:1020,unitId:'g'}}]};
  const quantity=255.75,part=recipe.servingParts[0];
  const before=scaledIngredients(recipe,4*quantity,[{recipeId:'fish',quantity:4*quantity}]);
  assert.equal(units.servicePortionDisplay(part,quantity).quantity,255);
  const input={dataset:{},value:String(quantity)};
  units.setServingInput(input,part,quantity);
  assert.equal(units.servingInputValue(input),String(quantity));
  assert.deepEqual(scaledIngredients(recipe,4*quantity,[{recipeId:'fish',quantity:4*quantity}]),before);
  assert.equal(before[0].scaledQuantity,800*(4*quantity/1020));
});

test('the composition preview rounds only the service label and keeps ingredients and nutrition exact',async()=>{
  const source=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
  const get=(first,last)=>source.slice(source.indexOf(first),source.indexOf(last,source.indexOf(first)));
  const node=()=>({children:[],textContent:'',append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},scrollIntoView(){}});
  const panel=node(),context={...units,document:{createElement:node},$:()=>panel,state:{people:[{id:'p',displayName:'Test'}]},
    formatQty:String,format:String,displayPortionWarnings:()=>{}};
  runInNewContext(get('function formatServicePortion(','function mealNutritionForPerson(')+get('function renderCompositionPreview(','let lastCompositionPreview=')+'\nglobalThis.preview=renderCompositionPreview;',context);
  const meal={items:[{recipe:{name:'Example',choiceOrigin:{adaptedFrom:'root',part:'starch'},yield:{unitId:'g',amount:92},nutrition:{perYieldUnit:{energyKcal:1}},lines:[{foodName:'Riz',quantity:40,unitId:'g'}]},amounts:[{personId:'p',quantity:92}]}]};
  context.preview(meal);
  const row=panel.children[3].children[0];
  assert.equal(row.textContent,'Féculents · 90 g · 92 kcal');
  assert.equal(row.children[1].textContent,'Riz : 40 g');
  assert.equal(meal.items[0].amounts[0].quantity,92);
  assert.match(get('function openMealDetails(','function renderMealCard('),/formatServicePortion\(item.recipe,item.canonicalQuantity\)/);
  assert.match(get('function renderMealCard(','async function openMealEditor('),/formatServicePortion\(item.recipe,amount.quantity\)/);
});
