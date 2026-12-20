import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
const start=source.indexOf('function plannedItemRoleOptions(');
const end=source.indexOf('\nfunction renderPlannedItems(',start);
assert.ok(start>=0&&end>start,'meal addition selector helpers are present');
const recipes=[
  {id:'breakfast-dessert',name:'Dessert du matin',recipeType:'dessert',mealMoments:['breakfast','snack']},
  {id:'lunch-dessert',name:'Dessert du déjeuner',recipeType:'dessert',mealMoments:['lunch']},
  {id:'breakfast-dish',name:'Plat du matin',recipeType:'dish',mealMoments:['breakfast']},
  {id:'breakfast-drink',name:'Boisson du matin',recipeType:'beverage',mealMoments:['breakfast']},
  {id:'salad',name:'Salade',recipeType:'salad',mealMoments:['lunch','dinner']},
  {id:'sauce',name:'Sauce',recipeType:'sauce',mealMoments:['lunch','dinner']},
  {id:'custom-pastry',name:'Pâtisserie maison',recipeType:'custom-patisserie',mealMoments:['breakfast']},
  {id:'everything-seasoning',name:'Assaisonnement Everything Bagel',recipeType:'custom-assaisonnement',mealMoments:['lunch','dinner']},
];
const categories=[
  {id:'accompaniment',label:'Accompagnement',recipeType:'accompaniment',slots:['lunch','dinner']},
  {id:'beverage',label:'Boisson',recipeType:'beverage',slots:['breakfast','lunch','snack','dinner','evening_snack']},
  {id:'dessert',label:'Dessert',recipeType:'dessert',slots:['lunch','dinner']},
  {id:'patisserie',label:'Pâtisserie',recipeType:'custom-patisserie',role:'dessert',slots:['breakfast','snack']},
  {id:'sauce',label:'Sauce',recipeType:'sauce',slots:['lunch','dinner']},
  {id:'assaisonnement',label:'Assaisonnement',recipeType:'custom-assaisonnement',role:'sauce',slots:['breakfast','lunch','snack','dinner','evening_snack']},
];
const context={state:{mealAdditions:categories},mealAdditionById:id=>categories.find(item=>item.id===id)??null,mealAdditionLabel:id=>categories.find(item=>item.id===id)?.label??id,roleForRecipeType:type=>type==='salad'?'accompaniment':type,allPlanningRecipes:()=>recipes,isIndividualRole:role=>role!=='main'};
runInNewContext(source.slice(start,end)+'\nglobalThis.selectRecipes=recipesForPlanning;globalThis.options=plannedItemRoleOptions;',context);
const quantityStart=source.indexOf('function isIndividualRole(');
const quantityEnd=source.indexOf('\nfunction currentFormAmounts(',quantityStart);
assert.ok(quantityStart>=0&&quantityEnd>quantityStart,'individual serving defaults are present');
context.sauceDefaultQuantity=recipe=>['g','ml'].includes(recipe?.yield?.unitId)?30:1;
runInNewContext(source.slice(quantityStart,quantityEnd)+'\nglobalThis.defaultQuantity=individualDefaultQuantity;globalThis.sauceDefault=sauceDefaultQuantity;',context);
const linkedStart=source.indexOf('function linkedParentRecipeId(');
const linkedEnd=source.indexOf('\nfunction sauceDefaultQuantity(',linkedStart);
assert.ok(linkedStart>=0&&linkedEnd>linkedStart,'linked recipe group helpers are present');
runInNewContext(source.slice(linkedStart,linkedEnd)+'\nglobalThis.removeLinkedGroup=removeLinkedRecipeGroup;',context);

test('the configured pastry category makes breakfast desserts selectable as individual choices',()=>{
  assert.deepEqual(Array.from(context.selectRecipes('breakfast','dessert',[],'dessert'),recipe=>recipe.id),['breakfast-dessert']);
  assert.deepEqual(Array.from(context.selectRecipes('breakfast','dessert',[],'custom-patisserie'),recipe=>recipe.id),['custom-pastry']);
  assert.deepEqual(Array.from(context.selectRecipes('lunch','dessert',[],'dessert'),recipe=>recipe.id),['lunch-dessert']);
  assert.deepEqual(Array.from(context.options('patisserie','breakfast'),([id])=>id),['main','beverage','patisserie','assaisonnement']);
});
test('pastry can be common at breakfast and individual at snack without a second recipe type',()=>{
  const pastry={...categories.find(category=>category.id==='patisserie'),sharedSlots:['breakfast']};
  context.state.mealAdditions=[...categories.filter(category=>category.id!=='patisserie'),pastry];
  assert.deepEqual(Array.from(context.options('patisserie','breakfast'),([id,label])=>[id,label]).find(([id])=>id==='patisserie'),['patisserie','Pâtisserie · commun']);
  assert.deepEqual(Array.from(context.options('patisserie','snack'),([id,label])=>[id,label]).find(([id])=>id==='patisserie'),['patisserie','Pâtisserie · choix individuel']);
  context.state.mealAdditions=categories;
});

test('all configured additions are optional per-person categories while the main remains shared',()=>{
  assert.equal(context.isIndividualRole('main'),false);
  for(const role of ['accompaniment','beverage','dessert','sauce'])assert.equal(context.isIndividualRole(role),true);
  assert.deepEqual(Array.from(context.options('main','dinner'),([id])=>id),['main','accompaniment','beverage','dessert','sauce','assaisonnement']);
});

test('calendar refresh loads the household addition categories before opening meal editors',()=>{
  const calendarStart=source.indexOf('async function refreshCalendar()');
  const calendarEnd=source.indexOf('\nfunction renderCalendarDay(',calendarStart);
  assert.ok(calendarStart>=0&&calendarEnd>calendarStart,'calendar refresh function is present');
  const calendarSource=source.slice(calendarStart,calendarEnd);
  assert.ok(calendarSource.includes('api(`/api/meal-additions?householdId=${encodeURIComponent(state.household.id)}`)'));
  assert.ok(calendarSource.includes('state.mealAdditions=mealAdditionsResult.additions??[]'));
});

test('recipe moment tags filter each configurable category and salad can be its own category',()=>{
  assert.deepEqual(Array.from(context.selectRecipes('dinner','accompaniment',[],'salad'),recipe=>recipe.id),['salad']);
  assert.deepEqual(Array.from(context.selectRecipes('breakfast','sauce',[],'sauce'),recipe=>recipe.id),[]);
  assert.deepEqual(Array.from(context.selectRecipes('breakfast','main'),recipe=>recipe.id),['breakfast-dessert','breakfast-dish','custom-pastry']);
  assert.deepEqual(Array.from(context.selectRecipes('lunch','main'),recipe=>recipe.id),['salad']);
});

test('custom recipe types appear in the configured role even when the type differs from that role',()=>{
  assert.deepEqual(Array.from(context.selectRecipes('dinner','sauce',[],'custom-assaisonnement'),recipe=>recipe.id),['everything-seasoning']);
});

test('custom category roles do not impose built-in sauce or dessert batch quantities',()=>{
  assert.equal(context.defaultQuantity({recipeType:'custom-assaisonnement',yield:{amount:160,unitId:'g'}},'sauce'),1);
  assert.equal(context.defaultQuantity({recipeType:'sauce',yield:{amount:160,unitId:'g'}},'sauce'),30);
  assert.equal(context.defaultQuantity({recipeType:'custom-patisserie',yield:{amount:12,unitId:'piece'}},'dessert'),1);
});

test('split recipe parts stay linked and are not offered as independent recipes',()=>{
  const parent={id:'split-parent',name:'Poulet et légumes avec riz',servingParts:[
    {id:'split-main',parentRecipeId:'split-parent',parentRecipeName:'Poulet et légumes avec riz',servingPart:'main',recipeType:'dish',yield:{amount:1000,unitId:'g'},name:'Poulet et légumes avec riz — Protéines / plat'},
    {id:'split-rice',parentRecipeId:'split-parent',parentRecipeName:'Poulet et légumes avec riz',servingPart:'starch',recipeType:'accompaniment',yield:{amount:750,unitId:'g'},name:'Poulet et légumes avec riz — Féculents'},
  ]};
  context.state.mealAdditions=categories;
  context.allPlanningRecipes=()=>[parent,...parent.servingParts];
  const unselected=Array.from(context.selectRecipes('dinner','accompaniment'),recipe=>recipe.id);
  assert.ok(!unselected.includes('split-rice'));
  assert.ok(Array.from(context.selectRecipes('dinner','accompaniment',['split-rice']),recipe=>recipe.id).includes('split-rice'));
});

test('removing one linked component removes that whole recipe from the planned meal',()=>{
  context.allPlanningRecipes=()=>[
    {id:'split-main',parentRecipeId:'split-parent'},
    {id:'split-rice',parentRecipeId:'split-parent'},
    {id:'extra-salad'},
    {id:'salad'},
  ];
  const items={
    main:{recipeId:'split-main',role:'main',amounts:{a:'200'}},
    starch:{recipeId:'',role:'accompaniment',assignments:{a:{recipeId:'split-rice',quantity:'100'}}},
    extra:{recipeId:'extra-salad',role:'accompaniment',assignments:{a:{recipeId:'salad',quantity:'50'}}},
  };
  context.removeLinkedGroup(items,'split-parent');
  assert.deepEqual(Object.keys(items),['extra']);
});

test('linked starch keeps its gram amounts when the meal form is read for recalculation',()=>{
  const formStart=source.indexOf('function currentFormAmounts('),formEnd=source.indexOf('\nfunction renderOccasionEnergy(',formStart);
  const inputs=[{value:'160',dataset:{personId:'bibinette'}},{value:'220',dataset:{personId:'lapinou'}}];
  const row={dataset:{linkedRecipeId:'split-rice',role:'accompaniment'}};
  const formContext={isIndividualRole:role=>role!=='main',mealAdditionById:()=>null,servingInputValue:input=>input.value,
    $:(selector)=>selector==='select[name="role"]'?{value:'accompaniment'}:{value:'split-rice'},
    $$:(selector)=>selector==='.planned-item-editor'?[row]:selector==='input[data-person-id]'?inputs:[]};
  runInNewContext(source.slice(formStart,formEnd)+'\nglobalThis.readForm=currentFormAmounts;',formContext);
  const item=formContext.readForm()[0];
  assert.equal(item.recipeId,'split-rice');
  assert.equal(item.role,'accompaniment');
  assert.deepEqual({...item.amounts},{bibinette:'160',lapinou:'220'});
});

test('opening an existing meal renders its addition actions and displays the editor without modifying saved amounts',async()=>{
  const readFunction=(name,next)=>{
    const from=source.indexOf(name),to=source.indexOf(next,from);
    assert.ok(from>=0&&to>from,name+' is defined');
    return source.slice(from,to);
  };
  const makeNode=()=>({dataset:{},children:[],classList:{toggle(){}},addEventListener(type,callback){this[type]=callback;},
    replaceChildren(...children){this.children=children;},append(...children){this.children.push(...children);}});
  const nodes=new Map();
  const get=selector=>{
    if(!nodes.has(selector))nodes.set(selector,makeNode());
    return nodes.get(selector);
  };
  const form=get('#meal-form');
  form.reset=()=>{};
  form.elements=Object.fromEntries(['mealDate','slot','notes','isOccasion','occasionTitle'].map(name=>[name,{}]));
  form.elements.slot.querySelector=()=>({});
  get('#planning-target-summary').remove=()=>{};
  let shown=false,rendered=null,added=null;
  get('#meal-dialog').showModal=()=>{shown=true;};
  const state={people:[{id:'p',displayName:'Test'}],recipes:[{id:'recipe'}],mealAdditions:[
    {id:'dessert',label:'Dessert',slots:['lunch'],role:'dessert'},
    {id:'drink',label:'Boisson',slots:['lunch'],role:'main'},
    {id:'breakfast',label:'Petit-déjeuner',slots:['breakfast'],role:'dessert'}]};
  const editorContext={state,$:get,$$:()=>[],document:{createElement:makeNode},isIndividualMealItem:()=>false,
    renderPlannedItems(items,options){if(options)rendered={items,options};else added=items;},
    currentFormAmounts:()=>({0:{recipeId:'recipe',role:'main',amounts:{p:'255'}}}),
    mealAdditionRole:id=>state.mealAdditions.find(item=>item.id===id).role,refreshMealEditorStock:async()=>{}};
  const script=readFunction('function renderPlannedAdditionActions()','async function refreshMealAdditions()')+
    readFunction('function updateMealType()','function applyAutomaticPortions(')+
    readFunction('async function openMealEditor(','let duplicationSource=')+'\nglobalThis.openEditor=openMealEditor;';
  runInNewContext(script,editorContext);
  const meal={id:'meal',mealDate:'2026-12-20',slot:'lunch',attendees:[{id:'p'}],items:[
    {recipeId:'recipe',role:'main',amounts:[{personId:'p',quantity:255}]}]};
  await editorContext.openEditor(meal.mealDate,meal.slot,meal);
  assert.equal(shown,true);
  assert.equal(rendered.options.autoSuggest,false);
  assert.equal(rendered.items[0].amounts.p,'255');
  assert.equal(meal.items[0].amounts[0].quantity,255);
  const buttons=get('#planned-addition-actions').children;
  assert.deepEqual(buttons.map(button=>button.textContent),['+ Dessert','+ Boisson']);
  buttons[0].click();
  assert.equal(added[1].categoryId,'dessert');assert.deepEqual(Object.keys(added[1].assignments),[]);
  buttons[1].click();
  assert.equal(added[1].role,'main');assert.deepEqual(Object.keys(added[1].amounts),[]);
});
