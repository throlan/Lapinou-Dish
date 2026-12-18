import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRecipeDirectory, recipeCardForSource, recipeMissingData, recipePlanningLabel } from '../web/recipe-directory.js';

const recipes=[
  {name:'Soupe',recipeType:'dish',mealMoments:['dinner'],instructions:'Mixer.',imageAvailable:true,nutrition:{complete:true}},
  {name:'Skyr vanille',recipeType:'dessert',mealMoments:['breakfast'],instructions:'',imageAvailable:false,nutrition:{complete:false}},
];

test('planning choices show calories per serving rather than for the whole batch',()=>{
  const recipe={name:'Muffins',yield:{amount:12,unitId:'piece'},nutrition:{complete:true,batch:{energyKcal:2160},perYieldUnit:{energyKcal:180}}};
  assert.equal(recipePlanningLabel(recipe),'Muffins · 180 kcal/pièce · 12 pièces');
  assert.equal(recipePlanningLabel({...recipe,name:'Plat complet',yield:{amount:4,unitId:'portion'},servingParts:[{id:'rice'}]}),'Plat complet · 180 kcal/portion · portions en grammes estimés');
});

test('linked recipe parts are labeled as components of their parent, including retired history',()=>{
  const part={name:'Poulet tikka — Légumes',parentRecipeId:'parent',parentRecipeName:'Poulet tikka',servingPart:'vegetables',yield:{amount:1200,unitId:'g'},nutrition:{complete:true,perYieldUnit:{energyKcal:0.3}}};
  assert.match(recipePlanningLabel(part),/^Poulet tikka · Légumes · 30 kcal\/100 g · 1200 g$/);
  assert.match(recipePlanningLabel({...part,servingPartActive:false}),/ancienne composition/);
});

test('planning choices express weight and volume recipes per 100 units',()=>{
  const recipe={name:'Skyr',yield:{amount:1000,unitId:'g'},nutrition:{complete:true,perYieldUnit:{energyKcal:0.63}}};
  assert.equal(recipePlanningLabel(recipe),'Skyr · 63 kcal/100 g · 1000 g');
  assert.match(recipePlanningLabel({...recipe,yield:{amount:250,unitId:'ml'}}),/63 kcal\/100 ml/);
});

test('planning choices distinguish missing calories, partial calculations and genuine zero',()=>{
  const recipe={name:'Café',yield:{amount:1,unitId:'portion'},nutrition:{complete:true,perYieldUnit:{energyKcal:0}}};
  assert.match(recipePlanningLabel(recipe),/0 kcal\/portion/);
  assert.match(recipePlanningLabel({...recipe,nutrition:{perYieldUnit:{energyKcal:null}}}),/kcal à compléter/);
  assert.match(recipePlanningLabel({...recipe,nutrition:{complete:false,perYieldUnit:{energyKcal:120}}}),/120 kcal\/portion \(calcul incomplet\)/);
});

test('recipe directory filters by normalized query, type, moment and missing data',()=>{
  assert.deepEqual(filterRecipeDirectory(recipes,{query:'soupe',type:'dish'}).map(r=>r.name),['Soupe']);
  assert.deepEqual(filterRecipeDirectory(recipes,{moment:'breakfast'}).map(r=>r.name),['Skyr vanille']);
  assert.deepEqual(filterRecipeDirectory(recipes,{missing:'any'}).map(r=>r.name),['Skyr vanille']);
  assert.deepEqual(filterRecipeDirectory(recipes,{missing:'image'}).map(r=>r.name),['Skyr vanille']);
  assert.deepEqual(recipeMissingData(recipes[0]),[]);
});

test('recipes without production tracking can be found alongside the other directory filters',()=>{
  const tracked={...recipes[0],name:'Soupe en lots',productionType:'batch_cooking'};
  const untracked={...recipes[0],name:'Soupe du jour',productionType:'none'};
  const catalogue=[tracked,untracked,...recipes];
  assert.deepEqual(filterRecipeDirectory(catalogue,{stockTracking:'none',query:'soupe'}),[untracked,recipes[0]]);
  assert.deepEqual(filterRecipeDirectory(catalogue,{stockTracking:'',type:'dish'}),[tracked,untracked,recipes[0]]);
});

test('shopping sources for split preparations open their parent recipe card',()=>{
  const parent={id:'parent',name:'Bœuf, riz et légumes',servingParts:[{id:'meat'},{id:'rice'},{id:'vegetables'}]};
  assert.equal(recipeCardForSource([parent],'rice'),parent);
  assert.equal(recipeCardForSource([parent],'parent'),parent);
  assert.equal(recipeCardForSource([parent],'missing'),null);
});


test('nutrition planned filter shows only incomplete recipes planned this month or later',()=>{
  const planned=[
    {...recipes[1],id:'planned-incomplete'},
    {...recipes[0],id:'planned-complete'},
    {...recipes[1],id:'not-planned'},
  ];
  assert.deepEqual(filterRecipeDirectory(planned,{missing:'nutrition-planned',plannedRecipeIds:['planned-incomplete','planned-complete']}).map(r=>r.id),['planned-incomplete']);
});

test('nutrition planned filter recognizes a scheduled serving part as its parent recipe',()=>{
  const parent={...recipes[0],id:'parent',servingParts:[{id:'planned-part'}]};
  const incomplete={...recipes[1],id:'another',servingParts:[{id:'incomplete-part'}]};
  assert.deepEqual(filterRecipeDirectory([parent,incomplete],{missing:'nutrition-planned',plannedRecipeIds:['planned-part','incomplete-part']}).map(r=>r.id),['another']);
});

test('portioning filters distinguish counted recipes from ambiguous original recipes',()=>{
  const muffins={name:'Muffins',recipeType:'dessert',yield:{unitId:'piece',amount:12}};
  const lasagna={name:'Lasagnes',yield:{unitId:'portion',amount:4}};
  const mixed={...lasagna,separateStarch:true,servingParts:[{servingPart:'main'}]};
  const recipes=[muffins,lasagna,mixed];
  assert.deepEqual(filterRecipeDirectory(recipes,{service:'piece'}),[muffins]);
  assert.deepEqual(filterRecipeDirectory(recipes,{service:'ambiguous'}),[lasagna]);
  assert.deepEqual(filterRecipeDirectory(recipes,{service:'whole'}),[mixed]);
  assert.deepEqual(filterRecipeDirectory(recipes,{service:'original'}),[muffins,lasagna]);
});


test('suggests a serving mode only when the yield or explicit instructions support it',async()=>{
  const {suggestRecipePortioning}=await import('../web/recipe-directory.js');
  const input={yieldUnit:'portion',recipeType:'dish',ingredients:[{name:'Poulet'},{name:'Riz'},{name:'Courgette'}]};
  assert.equal(suggestRecipePortioning(input).mode,'ambiguous');
  assert.equal(suggestRecipePortioning({...input,yieldUnit:'piece'}).mode,'piece');
  assert.equal(suggestRecipePortioning({...input,name:'Lasagnes'}).mode,'whole');
  assert.deepEqual(suggestRecipePortioning({...input,instructions:'Servir le riz à part.'}),{mode:'separate',parts:['main','starch','main']});
  assert.deepEqual(suggestRecipePortioning({...input,instructions:'Servir chaque composant séparément.'}),{mode:'three',parts:['main','starch','vegetables']});
});

test('calendar titles group adapted snapshots without losing genuine recipe variants',async()=>{
 const {calendarMealTitle,calendarRecipeName}=await import('../web/recipe-directory.js');
 const source={id:'bowl',name:'Bowl saumon — édition maison'};
 const snapshots=['portions adaptées','féculents adaptés','légumes adaptés'].map((suffix,index)=>({role:index?'accompaniment':'main',recipe:{name:source.name+' — '+suffix,choiceOrigin:{adaptedFrom:source.id}}}));
 assert.equal(calendarMealTitle({items:snapshots},[source]),source.name);
 assert.equal(calendarMealTitle({items:snapshots}),source.name);
 assert.equal(calendarMealTitle({items:[...snapshots,{role:'accompaniment',recipe:{name:'Salade verte'}}]}),source.name+' + Salade verte');
 assert.equal(calendarRecipeName({name:'Flan — topping : sirop',choiceOrigin:{templateId:'flan'}}),'Flan — topping : sirop');
 assert.equal(calendarRecipeName({parentRecipeId:'r',parentRecipeName:'Recette classique',name:'Recette classique — viande'}),'Recette classique');
});

test('served and raw protein weights are displayed separately only when the conversion is known',async()=>{
 const {calendarRawProteinMass}=await import('../web/recipe-directory.js');
 const beef={yield:{unitId:'g'},servingPart:'main',servingLoad:{meat:500/385}};
 assert.ok(Math.abs(calendarRawProteinMass(beef,154)-200)<1e-8);
 assert.ok(Math.abs(calendarRawProteinMass(beef,200)-259.74025974026)<1e-8);
 assert.equal(calendarRawProteinMass({...beef,servingLoad:{meat:null}},154),null);
 assert.equal(calendarRawProteinMass({...beef,servingLoad:{eggs:1/50}},154),null);
 assert.equal(calendarRawProteinMass({...beef,servingPart:'starch'},154),null);
});
