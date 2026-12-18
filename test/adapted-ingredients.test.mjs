import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptIngredients, distributeMixedPreparation} from '../src/domain/adapted-ingredients.mjs';

const line = (id, ingredientKind, unitId, gramsPerUnit, kcalPerUnit, ingredient, factors = {}) =>
  ({id, ingredientKind, unitId, gramsPerUnit, kcalPerUnit, ingredient, ...factors});

test('quinoa bowl preserves the cooked chicken reference within the four fictitious weight caps',()=>{
  const profiles = [
    {id:'Bibinette',maximumCookedG:400,targetKcal:611.6},
    {id:'Lapinou',maximumCookedG:500,targetKcal:916.2},
    {id:'Bibou',maximumCookedG:600,targetKcal:1035},
    {id:'Titus',maximumCookedG:600,targetKcal:810},
  ];
  const result = adaptIngredients([
    line('quinoa','starch','g',1,3.68,{behavior:'adjust-calories'},{foodCookingFactor:3}),
    line('poulet','meat','g',1,1.2,{},{
      primaryProtein:true, ingredientCookingFactor:0.75, foodCookingFactor:0.8,
    }),
    line('endives','vegetable','g',1,.17,{behavior:'adjust-weight'},{foodCookingFactor:0.85}),
    line('courgettes','frozenVegetable','g',1,.16,{target:240},{foodCookingFactor:0.75}),
    line('tomates','vegetable','g',1,.18,{target:100}),
    line('feta','cheese','g',1,2.65,{target:100}),
    line('mozzarella','cheese','g',1,2.5,{target:50}),
    line('bouillon','stock','ml',1,.05,{target:100}),
    line('coulis','coulis','ml',1,.35,{target:100}),
  ],{servings:4,maximumCookedG:400+500+600+600,targetKcal:611.6+916.2+1035+810});
  assert.equal(result.lines.find(row=>row.id==='poulet').quantity,800);
  assert.equal(result.lines.find(row=>row.id==='poulet').cookedG,600);
  assert.ok(result.lines.find(row=>row.id==='quinoa').cookedG>=320);
  assert.ok(result.cookedG<=2100);
  assert.equal(result.kcal,result.lines.reduce((sum,row)=>sum+row.kcal,0));
  assert.ok(result.deficitKcal>0);
  const served = distributeMixedPreparation(result,profiles);
  assert.ok(served.unservedCookedG < 1e-8);
  assert.ok(served.portions.every((portion,index)=>portion.cookedG <= profiles[index].maximumCookedG));
  assert.ok(Math.abs(served.portions.reduce((sum,portion)=>sum+portion.kcal,0)-result.kcal)<1e-8);
  assert.ok(result.warnings.some(warning=>warning.code==='cooking-factor-conflict'));
});

test('salmon, eggs and skyr keep independent recipe quantities and whole eggs',()=>{
  const lines=[
    line('oufs','egg','piece',50,70,{behavior:'fixed-per-person',target:2}),
    line('saumon','fish','g',1,1.75,{behavior:'fixed-per-person',target:75,roundingStep:5}),
    line('skyr','culturedDairy','g',1,.6,{behavior:'fixed-per-person',target:100}),
    line('riz','starch','g',1,3.5,{behavior:'adjust-calories'},{foodCookingFactor:3}),
  ];
  const result=adaptIngredients(lines,{servings:2,maximumCookedG:900,targetKcal:1400});
  assert.deepEqual(result.lines.slice(0,3).map(row=>row.quantity),[4,150,200]);
  assert.ok(result.lines[3].cookedG>=160);
  const conflict=adaptIngredients(lines,{servings:2,maximumCookedG:500,targetKcal:1400});
  assert.equal(conflict.lines,null);
  assert.deepEqual(conflict.warnings,[{code:'preparation-exceeds-cooked-weight'}]);
});

test('water released by frozen vegetables can remain in the one pot',()=>{
  const vegetable=line('courgettes','frozenVegetable','g',1,.16,{retainedWaterGPerUnit:.15},
    {originalQuantity:400,foodCookingFactor:.75});
  const result=adaptIngredients([vegetable],{servings:2,originalServings:4,maximumCookedG:300,targetKcal:200});
  assert.deepEqual(result.lines,[{id:'courgettes',unitId:'g',quantity:200,cookedG:180,kcal:32}]);
});

test('calorie adjustment budgets a proportional sauce and rejects cyclic links',()=>{
  const rice=line('rice','starch','g',1,1,{behavior:'adjust-calories'});
  const sauce=line('sauce','coulis','ml',1,1,{behavior:'proportional',referenceId:'rice',ratio:.5});
  const result=adaptIngredients([sauce,rice],{servings:1,maximumCookedG:300,targetKcal:200});
  assert.deepEqual(result.lines.map(row=>row.quantity),[65,130]);
  const cycle=adaptIngredients([sauce,{...rice,ingredient:{behavior:'proportional',referenceId:'sauce',ratio:1}}],
    {servings:1,maximumCookedG:300,targetKcal:200});
  assert.equal(cycle.lines,null);
  assert.equal(cycle.warnings[0].code,'invalid-ingredient-dependencies');
});

test('measured one-pot yield calibrates weight without changing ingredient energy',()=>{
  const lines=[
    line('riz','starch','g',1,3.5,{}, {originalQuantity:200,foodCookingFactor:3}),
    line('bouillon','stock','ml',1,.05,{}, {originalQuantity:400}),
  ];
  const result=adaptIngredients(lines,{servings:4,maximumCookedG:850,targetKcal:900,measuredOriginalCookedG:800});
  assert.equal(result.cookedG,800);
  assert.equal(result.kcal,720);
  assert.deepEqual(result.lines.map(row=>row.quantity),[200,400]);
});

test('a fixed quantity is flagged when its rounding step would change the requested amount',()=>{
  const salmon=line('saumon','fish','g',1,1.75,{behavior:'fixed-per-person',target:75});
  const result=adaptIngredients([salmon],{servings:1,maximumCookedG:300,targetKcal:200});
  assert.equal(result.lines,null);
  assert.deepEqual(result.warnings,[{code:'rounding-step-outside-bounds',lineId:'saumon'}]);
});

test('explicit cooking state ignores obsolete recipe factors and retains raw weight',()=>{
  const base={id:'x',unitId:'g',gramsPerUnit:1,kcalPerUnit:1,originalQuantity:100,ingredient:{behavior:'fixed-per-preparation',target:100},foodCookingFactor:.75,ingredientCookingFactor:1};
  const options={servings:1,maximumCookedG:1000,targetKcal:100};
  assert.equal(adaptIngredients([{...base,cookingState:'cooked_from_raw'}],options).cookedG,75);
  assert.equal(adaptIngredients([{...base,cookingState:'served_raw'}],options).cookedG,100);
  assert.equal(adaptIngredients([{...base,cookingState:'already_cooked'}],options).cookedG,100);
  const missing=adaptIngredients([{...base,cookingState:'cooked_from_raw',foodCookingFactor:null}],options);
  assert.ok(missing.warnings.some(w=>w.code==='missing-cooking-factor'));
});
