import test from 'node:test';
import assert from 'node:assert/strict';
import {cappedMealPortions} from '../web/portion-planner.js';
import {servingIngredientLoad} from '../src/server/serving-limits.mjs';

const rows=(parts,loads,densities,steps=[])=>parts.map((servingPart,i)=>({parentRecipeId:'plate',plateParts:parts,servingPart,
  recipeUnit:'g',role:i?'accompaniment':'main',budgetFraction:1/parts.length,servingLoad:loads[i],
  recipeKcal:densities[i],countStep:steps[i]}));
const quantities=result=>result.proposals.map(row=>row.quantity);
const close=(a,b)=>assert.ok(Math.abs(a-b)<0.00005,a+' vs '+b);

test('two-part plate adjusts the mixed main and prioritizes starch while respecting the raw meat cap',()=>{
  const plate=rows(['main','starch'],[{meat:.5},{starch:1}],[1,1]);
  const ratios={whole:{main:1},separate:{main:.66,starch:.34},three:{main:.25,starch:.25,vegetables:.5}};
  assert.deepEqual(quantities(cappedMealPortions(plate,300,ratios)),[200,100]);
  assert.deepEqual(quantities(cappedMealPortions(plate,430)),[250,180]);
  assert.deepEqual(quantities(cappedMealPortions(plate,900)),[250,200]);
});

test('three-part plate reallocates to starch and vegetables, then leaves unused calories at the starch cap',()=>{
  const plate=rows(['main','starch','vegetables'],[{fish:1.25},{starch:1},{}],[1,1,1]);
  let q=quantities(cappedMealPortions(plate,500));
  close(q[0],120);close(q[1],130);close(q[2],260);
  q=quantities(cappedMealPortions(plate,900));
  close(q[0],120);close(q[1],200);close(q[2],400);
});

test('three-part plate uses the personal cooked-weight cap and recomputes energy from the served quantities',()=>{
  const plate=rows(['main','starch','vegetables'],[{fish:1.25},{starch:1},{vegetables:1}],[1.5,1.2,.3]);
  const result=cappedMealPortions(plate,550,undefined,{plateTotal:360});
  assert.deepEqual(quantities(result),[120,80,160]);
  assert.equal(result.estimatedKcal,324);
  assert.match(result.warnings.join(' '),/poids cuit total/);
  assert.ok(plate.every(row=>!Object.hasOwn(row,'quantity')));
});

test('only the actual calories of extras are reserved before sizing a plate',()=>{
  const plate=rows(['main','starch','vegetables'],[{meat:1},{starch:1},{vegetables:1}],[1,1,.5]);
  plate.forEach(row=>row.budgetFraction=.25);
  const extra={role:'sauce',assignment:{},quantity:1,recipeUnit:'portion',recipeKcal:15};
  const result=cappedMealPortions([...plate,extra],300);
  assert.deepEqual(quantities(result),[125,80,160,1]);
  const limited=cappedMealPortions(plate,300,undefined,{starch:60});
  assert.deepEqual(quantities(limited),[125,60,120]);
  assert.match(limited.warnings.join(' '),/80 g/);
});

test('keeps the 80 g minimum and the vegetable ratio even when the target is exceeded',()=>{
  const plate=rows(['main','starch','vegetables'],[{meat:1},{starch:1},{vegetables:1}],[2,1,.5]);
  const result=cappedMealPortions(plate,300);
  assert.deepEqual(quantities(result),[125,80,160]);
  assert.equal(result.estimatedKcal,410);
  assert.equal(result.withinBudget,false);
});

test('a mixed gram dish adapts to the meal and uses the configured served-weight cap',()=>{
  const plate=rows(['main'],[{meat:.1,vegetables:.8}],[.5]);
  assert.deepEqual(quantities(cappedMealPortions(plate,172)),[350]);
  assert.deepEqual(quantities(cappedMealPortions(plate,500)),[750]);
  assert.deepEqual(quantities(cappedMealPortions(plate,500,undefined,{mixed:550})),[550]);
});

test('mixed pieces use each meal target and account for explicit additions',()=>{
  const dish={recipeUnit:'piece',role:'main',recipeKcal:200,budgetFraction:1,quantity:3};
  const sauce={recipeUnit:'portion',role:'sauce',recipeKcal:100,quantity:1,assignment:{}};
  assert.deepEqual(quantities(cappedMealPortions([dish,sauce],390)),[1,1]);
  assert.deepEqual(quantities(cappedMealPortions([dish,sauce],690)),[2,1]);
});

test('the two-part soup does not scale its entire mixed main up to the meat cap',()=>{
  const plate=rows(['main','starch'],[{meat:125/1162.88437,vegetables:.8},{starch:1}],[.486,1.51]);
  const [soup,starch]=quantities(cappedMealPortions(plate,390));
  assert.ok(soup>=300&&soup<500);
  assert.ok(starch>=80);
  assert.equal(soup%10,0);
  assert.equal(starch%10,0);
});

test('fish and eggs in a single protein component share the same serving ceiling',()=>{
  const plate=rows(['main','starch','vegetables'],
    [{fish:150/396.8,eggs:3/396.8},{starch:1},{vegetables:1}],[1.5,1,.5]);
  const small=cappedMealPortions(plate,390);
  const large=cappedMealPortions(plate,650);
  assert.deepEqual(quantities(small),[198.4,80,160]);
  assert.equal(large.proposals[0].quantity,198.4);
  const personalized=cappedMealPortions(plate,390,undefined,{fish:100,eggs:2});
  assert.ok(Math.abs(personalized.proposals[0].quantity-396.8/3)<.00001);
  assert.equal(cappedMealPortions(plate,390,undefined,{fish:150,eggs:3}).proposals[0].quantity,198.4);
});

test('counted eggs cannot exceed three and bread rounds down if the next slice exceeds 200 g',()=>{
  const plate=rows(['main','starch','vegetables'],[{eggs:1/50},{starch:1},{}],[1.5,2,.5],[50,45]);
  const [egg,bread,veg]=quantities(cappedMealPortions(plate,1200));
  assert.equal(egg,150);assert.equal(bread,180);assert.equal(veg,360);
});

test('mixed recipes keep their composition and competing recipes share caps',()=>{
  const plate=rows(['main'],[{meat:.5,starch:.5}],[1]);
  assert.deepEqual(quantities(cappedMealPortions(plate,900)),[250]);
  const mixed={role:'main',recipeUnit:'portion',quantity:4,recipeKcal:100,servingLoad:{meat:100,starch:75}};
  const other={role:'main',recipeUnit:'g',quantity:300,recipeKcal:1,servingLoad:{meat:.5,starch:1}};
  assert.deepEqual(quantities(cappedMealPortions([mixed,other],900)),[1,50]);
});

test('the ingredient load separates raw protein, cooked starch and counted eggs',()=>{
  const food=(category,name)=>({category,name,gramsPerUnit:{}});
  const line={quantity:100,unitId:'g',cookingState:'cooked_from_raw',foodCookingFactor:.75};
  assert.deepEqual(servingIngredientLoad(line,food('Viandes','Poulet cru'),{},'main'),{meat:100});
  assert.deepEqual(servingIngredientLoad({...line,cookingState:'already_cooked'},food('Poissons','Cabillaud cuit'),{},'main'),{fish:100/.75});
  assert.deepEqual(servingIngredientLoad({...line,foodCookingFactor:3},food('Féculents','Riz cru'),{},'starch'),{starch:300});
  assert.deepEqual(servingIngredientLoad({...line,foodCookingFactor:3,cookingState:'already_cooked'},food('Féculents','Riz cuit'),{},'starch'),{starch:100});
  assert.deepEqual(servingIngredientLoad({quantity:4,unitId:'piece'},food('Œufs','Oeuf cru'),{},'main'),{eggs:4});
  const missing={role:'main',recipeUnit:'g',quantity:100,recipeKcal:1,servingLoad:{fish:null}};
  const result=cappedMealPortions([missing],500);assert.equal(result.proposals[0].quantity,null);assert.ok(result.warnings.length);
});


test('legacy split meat service converts the configured raw grams to stored served grams exactly once',()=>{
 const line={quantity:500,unitId:'g',cookingState:'legacy',foodCookingFactor:.77};
 const load=servingIngredientLoad(line,{name:'Boeuf, steak haché 5% MG cru',category:'Viandes',gramsPerUnit:{}},{},'main');
 const plate=rows(['main','starch','vegetables'],[{meat:load.meat/385},{starch:1},{vegetables:1}],[1,1,.5]);
 const result=cappedMealPortions(plate,550,undefined,{commonProteinG:200});
 close(result.proposals[0].quantity,154);
 close(result.proposals[0].quantity*500/385,200);
 close(4*result.proposals[0].quantity*500/385,800);
});

test('two-part mixed main does not expand to the common raw protein setting or protect all its mass',()=>{
  const parts=['main','starch'];
  const plate=rows(parts,[{meat:400/2248.5,vegetables:1400/2248.5},{starch:1}],[.85,1.4]);
  for(const [budget,plateTotal] of [[420,400],[650,500],[800,600]]){
    const result=cappedMealPortions(plate,budget,undefined,{commonProteinG:200,plateTotal});
    const [main,starch]=quantities(result);
    assert.ok(main+starch<=plateTotal+1e-5);
    assert.ok(main*400/2248.5<200);
    assert.ok(starch>=80);
    assert.equal(result.incompatibleConstraints,false);
  }
  assert.ok(plate.every(row=>!Object.hasOwn(row,'quantity')));
});

test('the total volume adjustment scales both parts of a mixed two-part meal',()=>{
  const plate=rows(['main','starch'],[{meat:.2,vegetables:.6},{starch:1}],[1,1]);
  const full=cappedMealPortions(plate,650,undefined,{commonProteinG:200});
  const limited=cappedMealPortions(plate,650,undefined,{commonProteinG:200,plateTotal:500});
  const [main,starch]=quantities(limited);
  const [originalMain,originalStarch]=quantities(full);
  close(main/originalMain,starch/originalStarch);
  assert.ok(main<originalMain&&starch<originalStarch);
  assert.ok(limited.volume.afterGrams<=500);
  assert.equal(limited.incompatibleConstraints,false);
});

test('breaded fish has one principal protein when the coating egg is explicitly accessory',()=>{
  const egg={quantity:2,unitId:'piece',portionRule:{primaryProtein:false}};
  const food={name:'Oeuf cru',category:'Oeufs',gramsPerUnit:{piece:50}};
  assert.deepEqual(servingIngredientLoad(egg,food,{},'main'),{});
  assert.deepEqual(servingIngredientLoad({...egg,portionRule:{}},food,{},'main'),{eggs:2});
  const plate=rows(['main','starch','vegetables'],[{fish:800/1020},{starch:1},{vegetables:1}],[1,1,.5]);
  const result=cappedMealPortions(plate,550,undefined,{commonProteinG:200,plateTotal:400});
  close(result.proposals[0].quantity,255);
  close(4*result.proposals[0].quantity*800/1020,800);
  assert.equal(result.incompatibleConstraints,true);
});
