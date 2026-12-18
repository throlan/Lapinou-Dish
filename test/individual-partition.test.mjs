import test from 'node:test';
import assert from 'node:assert/strict';
import {partitionIndividualServices as partition} from '../src/domain/individual-partition.mjs';

const line=(id,kind,part,quantity,grams,kcal,extra={})=>({
  id,ingredientKind:kind,part,originalQuantity:quantity,gramsPerUnit:grams,kcalPerUnit:kcal,
  unitId:kind==='egg'?'piece':'g',cookingState:'served_raw',
  primaryProtein:['fish','egg','meat'].includes(kind),...extra,
});
const profiles=[
  {id:'a',maximumCookedG:350,targetKcal:410,servingCaps:{proteinMass:100,eggs:2,starch:120,vegetables:100}},
  {id:'b',maximumCookedG:550,targetKcal:630,servingCaps:{proteinMass:150,eggs:3,starch:210,vegetables:150}},
];
const bowl=[
  line(0,'fish','main',240,1,2,{cookingState:'already_cooked',foodCookingFactor:1}),
  line(1,'egg','main',3,50,70),
  line(2,'starch','starch',100,1,3.5,{cookingState:'cooked_from_raw',foodCookingFactor:3,ingredient:{behavior:'adjust-calories',minimum:20}}),
  line(3,'vegetable','vegetables',200,1,.25,{ingredient:{behavior:'adjust-weight',minimum:30}}),
];
const serving=(result,id,part)=>result.preparations.find(p=>p.amounts[0].personId===id&&p.part===part).preparation;

test('multiple proteins remain identical per person, eggs whole, separate energy and weight caps',()=>{
  const result=partition(bowl,profiles,2);
  assert.equal(result.error,undefined,JSON.stringify(result));
  for(const id of ['a','b']){
    const main=serving(result,id,undefined);
    assert.deepEqual(main.lines.map(l=>[l.quantity,l.unitId]),[[100,'g'],[2,'piece']]);
    const profile=profiles.find(p=>p.id===id);
    const all=result.preparations.filter(p=>p.amounts[0].personId===id);
    assert.ok(all.reduce((sum,p)=>sum+p.preparation.cookedG,0)<=profile.maximumCookedG);
    assert.ok(serving(result,id,'starch').cookedG<=profile.servingCaps.starch);
    assert.ok(serving(result,id,'vegetables').cookedG<=profile.servingCaps.vegetables);
  }
  assert.ok(serving(result,'b','starch').cookedG>serving(result,'a','starch').cookedG);
});
test('two mass protein sources share one cap instead of each receiving the full cap',()=>{
  const result=partition([line(0,'fish','main',160,1,2),line(1,'meat','main',240,1,2)],profiles,2);
  assert.equal(result.error,undefined);
  assert.deepEqual(serving(result,'a',undefined).lines.map(l=>l.quantity),[40,60]);
  assert.deepEqual(serving(result,'a',undefined),serving(result,'b',undefined));
});
test('fixed egg quantity incompatible with profile cap or piece step fails rather than silently splitting',()=>{
  for(const target of [3,1.5]){
    const result=partition([line(0,'egg','main',4,50,70,{ingredient:{behavior:'fixed-per-person',target}})],profiles,2);
    assert.equal(result.error,'incompatible-portion-rules');
  }
});
test('two services retain individually varying vegetables in the main without changing protein',()=>{
  const result=partition(bowl.map(l=>l.id===3?{...l,part:'main'}:l),profiles,2);
  assert.equal(result.error,undefined);
  assert.deepEqual(serving(result,'a',undefined).lines.slice(0,2),serving(result,'b',undefined).lines.slice(0,2));
  assert.ok(serving(result,'b',undefined).cookedG>serving(result,'a',undefined).cookedG);
});
test('proportional ingredients follow final side quantity and count toward profile caps',()=>{
  const result=partition([...bowl,line(4,null,'starch',10,1,1,{ingredient:{behavior:'proportional',referenceId:2,ratio:.1}})],profiles,2);
  assert.equal(result.error,undefined);
  for(const id of ['a','b']){
    const [rice,sauce]=serving(result,id,'starch').lines;
    assert.ok(Math.abs(sauce.quantity-rice.quantity*.1)<1e-5);
  }
});
test('unknown conversion is not silently treated as a gram or zero energy',()=>{
  assert.equal(partition([line(0,'egg','main',2,1,1,{unitId:'g'})],profiles,2).error,'incompatible-portion-rules');
  assert.equal(partition([line(0,'meat','main',100,1,1,{cookingState:'cooked_from_raw'})],profiles,2).error,'incompatible-portion-rules');
});

test('three-service partition reserves both sides according to configured served-weight proportions',()=>{
  const ratioProfiles=profiles.map(profile=>({...profile,targetKcal:900}));
  const results=partition(bowl,ratioProfiles,2,{main:.25,starch:.25,vegetables:.5});
  assert.equal(results.error,undefined,JSON.stringify(results));
  for(const id of ['a','b']){
    const main=serving(results,id,undefined),rice=serving(results,id,'starch'),veg=serving(results,id,'vegetables');
    assert.deepEqual(main.lines.map(l=>[l.quantity,l.unitId]),[[100,'g'],[2,'piece']]);
    // The carbohydrate side no longer consumes the entire remaining plate.
    assert.ok(veg.cookedG>=rice.cookedG,JSON.stringify({id,rice,veg}));
    assert.ok(main.cookedG+rice.cookedG+veg.cookedG<=profiles.find(p=>p.id===id).maximumCookedG);
  }
  const other=partition(bowl,ratioProfiles,2,{main:.25,starch:.5,vegetables:.25});
  assert.equal(other.error,undefined);
  assert.ok(serving(other,'b','starch').cookedG>=serving(results,'b','starch').cookedG);
});
test('side ingredients keep their recipe proportions when scaling at a shared rate',()=>{
  const meal=[line(0,'meat','main',100,1,1,{ingredient:{roundingStep:10}}),
    line(1,'starch','starch',60,1,1,{ingredient:{behavior:'adjust-calories',roundingStep:1}}),
    line(2,'vegetable','vegetables',100,1,1,{ingredient:{behavior:'adjust-weight',roundingStep:1}}),
    line(3,'vegetable','vegetables',50,1,1,{ingredient:{behavior:'adjust-weight',roundingStep:1}})];
  const p={id:'a',maximumCookedG:350,targetKcal:350,servingCaps:{proteinMass:150,starch:150,vegetables:250}};
  const result=partition(meal,[p],1,{starch:.25,vegetables:.5});
  assert.equal(result.error,undefined);
  const vegetables=serving(result,'a','vegetables');
  assert.ok(vegetables.lines.length===2);
  assert.ok(Math.abs(vegetables.lines[0].quantity-2*vegetables.lines[1].quantity)<=2);
});
