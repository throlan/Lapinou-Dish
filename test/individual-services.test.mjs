import test from 'node:test';
import assert from 'node:assert/strict';
import {supportsIndividualServices,usesIndividualServicePreview} from '../web/individual-services.js';
import {ingredientKind,partitionIngredientClassification,servingIngredientLoad} from '../src/server/serving-limits.mjs';

const root={id:'bowl',yield:{unitId:'portion',amount:2},outputUnits:{},separateStarch:true,choiceGroups:[],
  lines:[{servingPart:'main',cookingState:'served_raw'},{servingPart:'main',cookingState:'cooked_from_raw'},
    {servingPart:'starch',cookingState:'cooked_from_raw'},{servingPart:'vegetables',cookingState:'served_raw'}],
  servingParts:[{id:'fish-and-egg',parentRecipeId:'bowl'},{id:'rice',parentRecipeId:'bowl'}]};
test('calendar recalculation routes explicit separate services, including saved child and adapted snapshot, to the server',()=>{
  const snapshot={id:'adapted',choiceOrigin:{adaptedFrom:'bowl'}};
  for(const id of ['bowl','fish-and-egg','adapted']){
    const items=[{role:'main',recipeId:id}];
    assert.equal(usesIndividualServicePreview(items,[root,snapshot],'lunch'),true);
    assert.equal(usesIndividualServicePreview(items,[root,snapshot],'dinner'),true);
    assert.equal(usesIndividualServicePreview(items,[root,snapshot],'snack'),false);
  }
  assert.equal(usesIndividualServicePreview([{role:'accompaniment',recipeId:'rice'}],[root],'lunch'),false);
  assert.equal(supportsIndividualServices({...root,lines:[...root.lines,{cookingState:'legacy'}]}),false);
  assert.equal(supportsIndividualServices({...root,recipeArchived:true}),false);
  assert.equal(supportsIndividualServices({...root,choiceGroups:[{}]}),false);
  assert.equal(supportsIndividualServices({...root,outputUnits:{piece:2}}),false);
});
test('only actual principal protein classes can count toward the common protein limit',()=>{
  const food=(name,category=null)=>({name,category,gramsPerUnit:{}});
  for(const [name,kind] of [['Saumon fumé','fish'],['Œuf cru','egg'],['Poulet','meat'],['Tofu ferme','tofu'],['Steak veggie','tofu'],['Tempeh','tofu'],['Seitan','tofu']]){
    assert.deepEqual(partitionIngredientClassification(food(name),'main'),{ingredientKind:kind,primaryProtein:true},name);
  }
  for(const name of ['Skyr nature','Fromage blanc','Yaourt nature','Jus de citron','Sauce citronnée']){
    const f=food(name,'Poissons'); // even a stale category or recipe override must not promote it
    assert.deepEqual(partitionIngredientClassification(f,'vegetables',{primaryProtein:true,ingredientKind:'fish'}),
      {ingredientKind:null,primaryProtein:false},name);
    assert.deepEqual(servingIngredientLoad({quantity:100,unitId:'g'},f,{},'vegetables'),{});
  }
  assert.equal(ingredientKind(food('Skyr nature'),'vegetables'),null);
  assert.equal(partitionIngredientClassification(food('Riz basmati'),'starch',{primaryProtein:true}).primaryProtein,false);
  assert.equal(partitionIngredientClassification(food('Saumon fumé'),'main',{primaryProtein:false}).primaryProtein,false);
});
