import {defaultRecipeCategories,catalogCategories,recipeCatalogClass,recipeCatalogLabel,recipeCategoryRoles} from './recipe-categories.js';
import {usesIndividualServicePreview} from './individual-services.js';
import {homeBudgetShare,plannedMacro,itemMacro,fitsDayExtra,expandDayMealPortions,consumptionParts,consumptionSelections,homeConsumptionTotals,CONSUMPTION_NUTRIENTS,preparationStockLabel,createDayRecipePicker} from './day-meals.js';
import {servedGramsPerUnit} from './main-dish-cap.js';
import {effectiveNutritionProfile,renderNutritionGoals,monthlyReview} from './nutrition-goals.js';
import {foodCorrectionField,foodMeasurePayload,foodMeasureComparisons,foodPurchaseMode,deriveFoodMeasures,foodMeasureVolumes,foodMeasureLabels} from './food-corrections.js';
import {createRecipeReplacements} from './recipe-replacements.js';
import {filterPreparationStock,preparationStockFilters} from './preparation-stock-filters.js';
import {createApiClient} from './api-client.js';
import {createRecipePlanning} from './recipe-planning.js';
import {createRecipeChoices,recipeCanBeComposed} from './recipe-choices.js';
import {createRecipeEditorDialog} from './recipe-editor-dialog.js';
import {createFoodEditorDialog} from './food-editor-dialog.js';
import {recipePermissions} from './recipe-permissions.js';
import {createRecipeMethodEditor} from './recipe-method-editor.js';
import {renderCookingMethod} from './cooking-method-view.js';
import {createRecipeReviews} from './recipe-reviews.js';
import {createAccountUI,accountMessage} from './accounts-ui.js';
import {ageAtDate,effectiveDatedEntry} from './profile-dates.js';
import { breakfastPieceQuantity, breakfastServingLimit, calculateDailyEnergy, calculatePersonEnergy, calculatePersonProtein, calculateWeeklyEnergyTarget, dailyProteinTarget, saladServingLimit, SLOT_RATIOS, suggestQuantity } from './portion-planner.js';
import {mountCookingInstagram} from './cooking-instagram.js';
import {servingUnit,servingUnitLabel,displayServingQuantity,servicePortionDisplay,setServingInput,servingInputValue} from './serving-quantities.js';
import {compensateManualServing} from './serving-compensation.js';
import {shoppingPreferenceControls,shoppingPreferencesPanel,shoppingPreferenceError} from './shopping-preferences.js';
import { MEAL_ORDER, MEAL_LABELS, validMealRatios } from './meal-config.js';
import { cappedMealPortions } from './portion-planner.js';
import { PLATE_PARTS, validPlateRatios, SERVING_CAP_FIELDS, COMMON_PROTEIN_G, effectiveServingCaps } from './meal-config.js';
import { batchCookingWindow } from './preparation-weeks.js';
import { clampFoodPageOffset } from './food-pagination.js';
import {catalogueCurrent,catalogueSame,catalogueSelectionIssue,catalogueExclusion,filterCatalogueReview,catalogueReviewCsv} from './catalogue-review.js';
import { roundCookingLines, cookingAdjustments, formatKitchenFraction } from './cooking-quantities.js';
import { groupPreparations, suggestedProductionQuantity, suggestedServingQuantities, scaledIngredients, scaledSourceIngredients, productionRecipe, cookingYield, adaptedCookingRecipe, adaptedServiceTotals, adaptedPersonPortions, adaptedServiceLabels } from './cooking-sheet.js';
import { calendarMealTitle, calendarRecipeName, recipeEnergyBadge, ingredientCookingFactor, recipeServiceChoices, recipeServiceMode, recipePortioningLabels, recipePortioningMode, suggestRecipePortioning, recipeDisplayPreferences, filterRecipeDirectory, recipeCardForSource, recipeMissingData, recipeMomentLabel, recipeTypeLabel, recipePlanningLabel } from './recipe-directory.js';

const api=createApiClient();
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = { offset: 0, limit: 50, query: '', foodCategory: '', missingField: '', onlyIncomplete: false, total: 0, household: null, selectedFoodIds:new Set(), mealAdditions:[], recipeCatalogCategories:null, recipeCatalogHouseholdId:null, productionTypes:[], productionTypesHouseholdId:null, debounce: null, editingRecipeId: null, editingFoodFromRecipe: false, editingFoodFromShopping: false, editingOrderLinkId: null, importingDraftId: null, generateImportedImage: false, people: [], recipes: [], plannedRecipeIds: [], plannedRecipeLookupError: null, preparations: [], calendarWeekStart: null, calendarMealId: null, calendarMeals: [], routines: [], ingredients: [], reserveOverview: null, calendarReserveOverview: null, proteinTargets: {}, mealOccasionEnergy: {}, openShoppingStores: new Set(), openShoppingProducts: new Set() };
const recipeEditorDialog=createRecipeEditorDialog(document);
const foodEditorDialog=createFoodEditorDialog(document);
const recipeMethodEditor=createRecipeMethodEditor(document.querySelector('#recipe-method-editor'),document.querySelector('#recipe-form'));
const accountUI=createAccountUI({api,onSession:session=>{state.account=session.account??null;},onProfilesChanged:refreshProfileViews});
const replacePlannedRecipe=createRecipeReplacements({api,getHousehold:()=>state.household,onApplied:async count=>{await Promise.all([refreshShopping(),refreshCalendar(),refreshDashboard()]);showMessage($('#extra-production-plan-message'),count+' repas actualisés. Besoins et liste de courses recalculés.',true);}});
const recipeChoices=createRecipeChoices({api,getHousehold:()=>state.household,getAccount:()=>state.account,onFood:id=>openFoodEditor(id,{fromRecipe:true})});
const recipePlanning=createRecipePlanning({api,getHousehold:()=>state.household,getAdditions:()=>state.mealAdditions,onPlan:planRecipeFromCatalogue,onCook:openScopedCooking,onCopied:async(date,count)=>{state.calendarWeekStart=mondayOf(date);calendarSelectedDate=date;showMessage($('#calendar-copy-message'),count+' repas copiés. Personnes et quantités conservées ; copies à préparer.',true);await refreshCalendar();}});
const recipeReviews=createRecipeReviews({api,getAccount:()=>state.account,onChange:()=>renderFilteredRecipes()});
recipeReviews.addFilter(document.querySelector('#recipe-advanced-controls'));
let recipeImageConfig={enabled:false}, imageRecipeId=null;
const nutrientLabels = [['energyKcal', 'kcal'], ['proteinG', 'g prot.'], ['carbohydrateG', 'g gluc.'], ['fatG', 'g lip.']];
const selectedStoreFoods=new Map();
let visibleStoreFoods=[],storeSearchSequence=0,storeSearchTimer;
let preparationsRequest=0;
let batchCookingSelection={};
let batchCookingHouseholdId=null;
let batchCookingRendered=false;


function showMessage(target, text, success = false) {
  target.textContent = text;
  target.style.color = success ? 'var(--positive, #63d7b0)' : '';
}

const appViewHistory=[];
let currentAppView='home';
function navigationKey(part) {
  return state.household && state.account?.id ? `lapinou-navigation:${state.account.id}:${state.household.id}:${part}` : null;
}
function savedNavigation(part) {
  const key=navigationKey(part);
  try { return key ? sessionStorage.getItem(key) : null; } catch { return null; }
}
function rememberNavigation(part,value) {
  const key=navigationKey(part);
  if(key)try { sessionStorage.setItem(key,value); } catch {}
}
function setView(name, { recordHistory=true, refresh=true }={}) {
  if(name === 'profiles')name='admin';
  if(recordHistory&&name!==currentAppView)appViewHistory.push(currentAppView);
  currentAppView=name;
  $('#app-back').disabled=appViewHistory.length===0;
  rememberNavigation('view',name);
  $('#home-view').classList.toggle('hidden', name !== 'home');
  $('#foods-view').classList.toggle('hidden', name !== 'foods');
  $('#recipes-view').classList.toggle('hidden', name !== 'recipes');
  $('#import-view').classList.toggle('hidden', name !== 'import');
  $('#calendar-view').classList.toggle('hidden', name !== 'calendar');
  $('#profiles-view').classList.toggle('hidden', name !== 'admin');
  $('#shopping-view').classList.toggle('hidden', name !== 'shopping');
  $('#admin-view').classList.toggle('hidden', name !== 'admin');
  $$('.nav-button').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  $('.mobile-nav details').classList.toggle('active',['foods','import','admin'].includes(name));
  if (!refresh) return;
  if (name === 'home') return refreshDashboard();
  if (name === 'foods') return refreshFoods();
  if (name === 'recipes') return refreshRecipes();
  if (name === 'import') return Promise.all([refreshImportDrafts(),refreshRecipeAIConfig()]);
  if (name === 'calendar') return refreshCalendar();
  if (name === 'shopping') return refreshShopping();
  if (name === 'admin') return state.account?.role==='manager'?refreshMealSettings():refreshPeople();
}
$('#app-back')?.addEventListener('click',()=>{
  const previous=appViewHistory.pop();
  if(!previous)return;
  setView(previous,{recordHistory:false});
});
$('a.brand').addEventListener('click',event=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  void setView('home');
});
function setAdminTab(name){
  rememberNavigation('admin',name);
  $$('.admin-tabs [data-admin-tab]').forEach(button=>{const selected=button.dataset.adminTab===name;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;});
  $$('[data-admin-panel]').forEach(panel=>{panel.hidden=panel.dataset.adminPanel!==name;});
  if(name==='catalogue')void loadCatalogueEstimates();
  if(name==='recipe-categories')void refreshRecipeCatalog(true).catch(error=>showMessage($('#recipe-catalog-message'),'Catégories indisponibles : '+(error.body?.error??error.message)));
  if(name==='accounts')void accountUI.load().catch(error=>showMessage($('#account-management'),accountMessage(error)));
  if(name==='community')void accountUI.loadCommunity().catch(error=>showMessage($('#community-management'),accountMessage(error)));
}
$$('.admin-tabs [data-admin-tab]').forEach(button=>{
  button.addEventListener('click',()=>setAdminTab(button.dataset.adminTab));
  button.addEventListener('keydown',event=>{
    const buttons=$('.admin-tabs [data-admin-tab]').filter(button=>getComputedStyle(button).display!=='none'),index=buttons.indexOf(button);
    const next=event.key==='ArrowRight'?(index+1)%buttons.length:event.key==='ArrowLeft'?(index-1+buttons.length)%buttons.length:event.key==='Home'?0:event.key==='End'?buttons.length-1:-1;
    if(next>=0){event.preventDefault();buttons[next].focus();setAdminTab(buttons[next].dataset.adminTab);}
  });
});

function setupShoppingTabs(){
  const view=$('#shopping-view'),tabs=$$('.shopping-tabs [data-shopping-tab]',view);
  const tabBar=$('.shopping-tabs',view),overview=$('.shopping-overview',view);
  const range=$('.shopping-range',view);
  range.classList.add('shopping-period');
  tabBar.before(range);
  const panels=document.createElement('div');panels.className='shopping-panels';
  const content={
    list:[$('.shopping-product-tools',view),$('.shopping-list-card',view)],
    preparations:[$('.preparations-card',view)],
    stock:[$('.production-card',view)],
    stores:[$('.order-links-card',view)],
    routines:[overview.firstElementChild],
  };
  for(const tab of tabs){
    const name=tab.dataset.shoppingTab,panel=document.createElement('section');
    panel.id=`shopping-panel-${name}`;panel.className='shopping-panel admin-panel';
    panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);
    panel.dataset.shoppingPanel=name;panel.tabIndex=0;
    panel.append(...content[name]);panels.append(panel);
  }
  overview.remove();tabBar.after(panels);
  function select(name){
    if(!tabs.some(tab=>tab.dataset.shoppingTab===name))name='list';
    rememberNavigation('shopping',name);
    for(const tab of tabs){const selected=tab.dataset.shoppingTab===name;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}
    for(const panel of panels.children)panel.hidden=panel.dataset.shoppingPanel!==name;
  }
  for(const tab of tabs){
    tab.addEventListener('click',()=>select(tab.dataset.shoppingTab));
    tab.addEventListener('keydown',event=>{
      const index=tabs.indexOf(tab);
      const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index-1+tabs.length)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
      if(next<0)return;
      event.preventDefault();tabs[next].focus();select(tabs[next].dataset.shoppingTab);
    });
  }
  select('list');
  return select;
}
const selectShoppingTab=setupShoppingTabs();

const dashboardSlots = MEAL_ORDER.filter(slot=>slot!=='evening_snack');
const dashboardSlotLabels = MEAL_LABELS;
let dashboardSelectedDate=null;
function recipeImageElement(recipe,className){
  const image=document.createElement('img');image.className=className;image.alt='';image.loading='lazy';
  const fallback=()=>{image.onerror=null;image.src='/icons/app-192.png';image.classList.add('image-fallback');};
  if(recipe?.imageAvailable){image.src=`/api/recipes/${recipe.id}/image?householdId=${encodeURIComponent(state.household.id)}&v=${recipe.version??0}`;image.onerror=fallback;}
  else fallback();
  return image;
}
function mealPhotoRecipe(meal){
  return meal.items?.map(item=>item.recipe?.imageAvailable?item.recipe:state.recipes.find(recipe=>recipe.id===(item.recipe?.choiceOrigin?.adaptedFrom??item.recipe?.parentRecipeId)&&recipe.imageAvailable)).find(Boolean);
}
function dashboardPanel(title, className='dashboard-panel') {
  const panel=document.createElement('section'); panel.className=className;
  const heading=document.createElement('h2'); heading.textContent=title; panel.append(heading); return panel;
}
function dashboardAction(label,view) {
  const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=label;button.addEventListener('click',()=>setView(view));return button;
}
function formatServicePortion(recipe,quantity) {
  const display=servicePortionDisplay(recipe,quantity);
  return (display.lessThanStep?'< 5':formatQty(display.quantity))+' '+servingUnitLabel(display.unit);
}
function mealNutritionForPerson(meal,personId) {
  if(meal.isOccasion){const entry=meal.occasionEnergy?.find(value=>value.personId===personId);return{kcal:Number(entry?.kcal??0),protein:0,missing:!entry,items:[{name:meal.occasionTitle||'Repas exceptionnel',quantity:1,unit:'estimation'}]};}
  let kcal=0,protein=0,missing=false,items=[];
  for(const item of meal.items??[]){
    const amount=item.amounts.find(entry=>entry.personId===personId); if(!amount) continue;
    const per=item.recipe?.nutrition?.perYieldUnit;
    const energy=per?.energyKcal, prot=per?.proteinG;
    if(energy==null||prot==null||!item.recipe?.nutrition?.complete) missing=true;
    if(energy!=null)kcal+=energy*amount.quantity;
    if(prot!=null)protein+=prot*amount.quantity;
    items.push({recipe:item.recipe,canonicalQuantity:amount.quantity,name:item.recipe?.name??'Recette supprimée',quantity:item.recipe?displayServingQuantity(item.recipe,amount.quantity):amount.quantity,
      unit:item.recipe?servingUnitLabel(servingUnit(item.recipe)):'portion'});
  }
  return {kcal,protein,missing,items};
}
async function refreshDashboard() {
  const root=$('#dashboard-content'); if(!root||!state.household){if(root)root.replaceChildren(emptyMessage('Crée d’abord un foyer.'));return;}
  if(!root.querySelector('.dashboard-welcome'))root.replaceChildren(emptyMessage('Chargement du tableau de bord…'));
  const today=localDateValue();
  try {
    const [plan,peopleResult,planning,reserve]=await Promise.all([
      api(`/api/planning?householdId=${encodeURIComponent(state.household.id)}&weekStart=${mondayOf(today)}`),
      api(`/api/people?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/household-planning?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/energy-reserve?householdId=${encodeURIComponent(state.household.id)}&asOf=${today}`),
      recipeReviews.load().catch(()=>{})
    ]);
    state.reserveOverview=reserve;
    const meals=plan.meals??[];
    const todayMeals=meals.filter(meal=>meal.mealDate===today);
    state.people=peopleResult.people??[]; const people=state.people.filter(person=>person.active!==false); state.routines=planning.routines??[];
    const intro=document.createElement('div');intro.className='dashboard-welcome';
    const copy=document.createElement('div');const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent=displayDate(today,{weekday:'long',day:'numeric',month:'long'});
    const title=document.createElement('h1');title.textContent='Cette semaine à la maison';
    const subtitle=document.createElement('p');subtitle.textContent=`Du ${displayDate(mondayOf(today))} au ${displayDate(addDays(mondayOf(today),6))} · menus et repères du foyer.`;
    copy.append(eyebrow,title,subtitle);intro.append(copy,dashboardAction('Ouvrir le calendrier','calendar'));root.replaceChildren(intro);
    const stats=document.createElement('div');stats.className='dashboard-stats';
    const plannedCount=meals.filter(meal=>meal.slot!=='evening_snack').length;
    const plannedRecipes=new Set(meals.filter(meal=>meal.slot!=='evening_snack').flatMap(meal=>(meal.items??[]).map(item=>item.recipeId))).size;
    const lowStock=(planning.stock??[]).filter(item=>Number(item.availableQuantity)<=0);
    const nextRoutine=(planning.routines??[]).slice().sort((x,y)=>x.nextDate.localeCompare(y.nextDate))[0];
    const statData=[
      [`${plannedCount}`,'repas cette semaine'],
      [`${plannedRecipes}`,'préparation'+(plannedRecipes===1?'':'s')+' au menu'],
      [`${lowStock.length}`,'stock'+(lowStock.length===1?'':'s')+' à refaire'],
      [nextRoutine?displayDate(nextRoutine.nextDate,{day:'numeric',month:'short'}):'—',nextRoutine?routineLabels[nextRoutine.routineId]:'Prochaine routine']
    ];
    for(const [value,label] of statData){const card=document.createElement('article');card.className='dashboard-stat';const strong=document.createElement('strong');strong.textContent=value;const small=document.createElement('span');small.textContent=label;card.append(strong,small);stats.append(card);}root.append(stats);
    const layout=document.createElement('div');layout.className='dashboard-layout';
    const menu=dashboardPanel('Menus de la semaine');menu.classList.add('dashboard-menu');
    const weekStart=mondayOf(today),dashboardWeekEnd=addDays(weekStart,6);
    if(!dashboardSelectedDate||dashboardSelectedDate<weekStart||dashboardSelectedDate>dashboardWeekEnd)dashboardSelectedDate=today;
    const dayPicker=document.createElement('nav');dayPicker.className='dashboard-day-picker';dayPicker.setAttribute('aria-label','Jour à afficher sur téléphone');
    for(let index=0;index<7;index++){
      const date=addDays(weekStart,index),button=document.createElement('button');button.type='button';button.textContent=displayDate(date,{weekday:'short',day:'numeric'});
      button.setAttribute('aria-pressed',String(date===dashboardSelectedDate));
      button.addEventListener('click',()=>{
        dashboardSelectedDate=date;
        dayPicker.querySelectorAll('button').forEach((choice,choiceIndex)=>choice.setAttribute('aria-pressed',String(choiceIndex===index)));
        menu.querySelectorAll('.dashboard-day').forEach((day,dayIndex)=>day.classList.toggle('is-active',dayIndex===index));
      });dayPicker.append(button);
    }
    menu.append(dayPicker);
    for(let dayIndex=0;dayIndex<7;dayIndex++){
      const date=addDays(mondayOf(today),dayIndex);
      const day=document.createElement('section');day.className='dashboard-day';
      if(date===today)day.classList.add('today');
      if(date===dashboardSelectedDate)day.classList.add('is-active');
      const dayLabel=document.createElement('h3');dayLabel.textContent=displayDate(date,{weekday:'short',day:'numeric',month:'short'});day.append(dayLabel);
      for(const slot of dashboardSlots){
        const section=document.createElement('div');section.className='dashboard-meal-slot';
        const heading=document.createElement('h4');heading.textContent=dashboardSlotLabels[slot];section.append(heading);
        const slotMeals=meals.filter(meal=>meal.mealDate===date&&meal.slot===slot);
        for(const meal of slotMeals){
          const mealCard=document.createElement('button');mealCard.type='button';mealCard.className='dashboard-meal';
          const photoRecipe=mealPhotoRecipe(meal);
          mealCard.append(recipeImageElement(photoRecipe,'dashboard-meal-photo'));
          const name=document.createElement('strong');name.textContent=meal.isOccasion?meal.occasionTitle||'Repas exceptionnel':
            [...new Set(meal.items?.map(item=>calendarRecipeName(item.recipe,state.recipes)))].join(' + ')||'Repas';
          const preview=document.createElement('small');preview.textContent=meal.isOccasion?'Hors quotas':
            meal.items?.slice(0,2).map(item=>item.recipe?`${formatQty(item.amounts.reduce((sum,amount)=>sum+displayServingQuantity(item.recipe,amount.quantity),0))} ${servingUnitLabel(servingUnit(item.recipe))}`:'Recette supprimée').join(' · ')||'Portions à préciser';
          const status=document.createElement('small');status.className='stock-status';status.textContent=mealStatusLabel(meal);
          mealCard.append(name,preview,status);mealCard.addEventListener('click',()=>openMealDetails(meal));section.append(mealCard);
        }
        if(!slotMeals.length){const add=document.createElement('button');add.type='button';add.className='dashboard-add';add.textContent='+ Ajouter';add.addEventListener('click',()=>openMealEditor(date,slot));section.append(add);}
        day.append(section);
      }
      menu.append(day);
    }
    const sidebar=document.createElement('div');sidebar.className='dashboard-sidebar';
    recipeReviews.renderHome(sidebar);
    const profiles=dashboardPanel('Repères personnels');
    if(!people.length)profiles.append(emptyMessage('Ajoute les membres du foyer dans Profils.'));
    for(const person of people){
      const profile=latestProfile(person,today);const weight=person.weightHistory?.[0];
      const dailyMeals=todayMeals.filter(meal=>meal.attendees.some(att=>att.id===person.id));
      const statsForDay=dailyMeals.flatMap(meal=>{const info=mealNutritionForPerson(meal,person.id);return [{meal,info}];});
      const kcal=statsForDay.reduce((sum,row)=>sum+row.info.kcal,0), protein=statsForDay.reduce((sum,row)=>sum+row.info.protein,0);
      const card=document.createElement('article');card.className='dashboard-profile';
      const heading=document.createElement('div');heading.className='dashboard-profile-heading';
      const name=document.createElement('strong');name.textContent=person.displayName;
      const goal=document.createElement('span');goal.textContent=profile?.dailyEnergyKcal?`${format(kcal)} / ${format(profile.dailyEnergyKcal)} kcal`:'Objectif kcal non renseigné';
      heading.append(name,goal);card.append(heading);
      if(monthlyReview(person,today).due){const review=document.createElement('p');review.textContent=effectiveNutritionProfile(person,today)?.dailyEnergyMethod?.startsWith('Automatique ')?'Bilan automatique actualisé dans les profils':'Bilan de la cible à examiner dans les profils';review.className='form-message';card.append(review);}
      if(profile?.dailyEnergyKcal){const progress=document.createElement('progress');progress.max=profile.dailyEnergyKcal;progress.value=Math.min(kcal,profile.dailyEnergyKcal);progress.setAttribute('aria-label',`Progression calories de ${person.displayName}`);card.append(progress);}
      const details=document.createElement('p');details.textContent=`${format(protein)} g protéines · ${profile?.activityLevel?(activityLabels[profile.activityLevel]??profile.activityLevel):'activité à renseigner'}${weight?` · ${format(weight.weightKg)} kg`:''}`;card.append(details);
      const remaining=profile?.dailyEnergyKcal?profile.dailyEnergyKcal-kcal:null;
      if(remaining!=null){const small=document.createElement('small');small.textContent=remaining>=0?`${format(remaining)} kcal restantes selon le menu prévu`:`${format(Math.abs(remaining))} kcal au-dessus du repère prévu`;card.append(small);}
      if(profile && [profile.dailyFatG,profile.dailyCarbohydrateG,profile.dailyFibreG].some(value=>value!=null)){const macros=document.createElement('p');macros.textContent='Repères quotidiens · lipides '+(profile.dailyFatG??'—')+' g · glucides '+(profile.dailyCarbohydrateG??'—')+' g · fibres '+(profile.dailyFibreG??'—')+' g';card.append(macros);}profiles.append(card);
    }
    profiles.append(dashboardAction('Gérer les profils','profiles'));sidebar.append(profiles);
    const reservePanel=dashboardPanel('Épargne kcal · 30 jours');
    const adultAccounts=(reserve.accounts??[]);
    if(!adultAccounts.length)reservePanel.append(emptyMessage('Ajoute une date de naissance et un objectif kcal aux profils adultes.'));
    for(const account of adultAccounts){const card=document.createElement('article');card.className='dashboard-profile';const head=document.createElement('div');head.className='dashboard-profile-heading';const name=document.createElement('strong');name.textContent=account.name;const balance=document.createElement('span');balance.textContent=account.balanceKcal>=0?`+${format(account.balanceKcal)} kcal`:`${format(account.balanceKcal)} kcal`;balance.classList.toggle('reserve-negative',account.balanceKcal<0);head.append(name,balance);card.append(head);const note=document.createElement('small');note.textContent=account.incompleteDays?`${account.knownDays} jours calculés · ${account.incompleteDays} jour(s) incomplet(s)`:`Solde prévisionnel glissant · ${account.knownDays} jours calculés`;card.append(note);for(const plan of account.savingsPlans??[]){const planRow=document.createElement('div');planRow.className='reserve-plan-row';const planNote=document.createElement('small');planNote.textContent=`${format(plan.dailyKcal)} kcal/j · ${displayDate(plan.startsOn,{day:'numeric',month:'short'})} au ${displayDate(plan.endsOn,{day:'numeric',month:'short'})}`;const remove=document.createElement('button');remove.type='button';remove.className='text-button';remove.textContent='Retirer';remove.addEventListener('click',async()=>{remove.disabled=true;try{await api(`/api/energy-reserve/plans/${plan.id}?householdId=${encodeURIComponent(state.household.id)}`,{method:'DELETE'});await Promise.all([refreshDashboard(),refreshCalendar()]);}catch(error){note.textContent=`Suppression impossible : ${error.body?.error??error.message}`;remove.disabled=false;}});planRow.append(planNote,remove);card.append(planRow);}reservePanel.append(card);}
    reservePanel.append(renderSavingPlanForm(people));sidebar.append(reservePanel);
    const stocks=dashboardPanel('Stocks à surveiller');
    const stockItems=(planning.stock??[]).slice().sort((x,y)=>Number(x.availableQuantity)-Number(y.availableQuantity)).slice(0,5);
    if(!stockItems.length)stocks.append(emptyMessage('Aucun stock suivi pour le moment.'));
    for(const item of stockItems){const row=document.createElement('article');row.className='dashboard-stock';const name=document.createElement('strong');name.textContent=item.name;const detail=document.createElement('span');detail.textContent=`${formatQty(item.availableQuantity)} ${item.unitId} disponibles après réservation des repas`;row.append(name,detail);if(Number(item.availableQuantity)<=0){const tag=document.createElement('b');tag.textContent='À refaire';tag.className='warning-tag';row.append(tag);}stocks.append(row);}
    for(const item of (planning.ingredients??[]).filter(item=>item.alert||!item.complete)){
      const row=document.createElement('article');row.className='dashboard-stock';
      const name=document.createElement('strong');name.textContent=item.name;
      const detail=document.createElement('span');detail.textContent=`Stock : ${formatQty(item.quantityG)} g · minimum : ${formatQty(item.minimumG)} g · besoin sous ${item.leadDays} jours : ${formatQty(item.neededG)} g`;
      const tag=document.createElement('b');tag.className='warning-tag';tag.textContent=item.complete?'À commander : '+formatQty(item.orderG)+' g':'Conversion à compléter';
      row.append(name,tag,detail);stocks.append(row);
    }
    stocks.append(dashboardAction('Voir les courses et stocks','shopping'));sidebar.append(stocks);
    const routines=dashboardPanel('À venir cette semaine');
    const weekEnd=addDays(today,6);const upcoming=(planning.routines??[]).filter(item=>item.nextDate>=today&&item.nextDate<=weekEnd).sort((x,y)=>x.nextDate.localeCompare(y.nextDate));
    if(!upcoming.length)routines.append(emptyMessage('Aucune routine prévue cette semaine.'));
    upcoming.forEach(item=>{const row=document.createElement('p');row.className='dashboard-routine';row.textContent=`${displayDate(item.nextDate,{weekday:'short',day:'numeric',month:'short'})} · ${routineLabels[item.routineId]??item.routineId}`;routines.append(row);});
    routines.append(dashboardAction('Gérer le planning','shopping'));sidebar.append(routines);
    layout.append(menu,sidebar);root.append(layout);
  } catch(error){if(!root.querySelector('.dashboard-welcome'))root.replaceChildren(emptyMessage('Accueil indisponible : '+(error.body?.error??error.message)));}
}

function renderSavingPlanForm(people) {
  const form=document.createElement('form');form.className='reserve-plan-form';
  const heading=document.createElement('h3');heading.textContent='Programmer une épargne supplémentaire';form.append(heading);
  const adults=state.reserveOverview?.accounts??[];
  if(!adults.length){const note=document.createElement('p');note.className='muted';note.textContent='Aucun profil adulte avec objectif kcal disponible.';form.append(note);return form;}
  const personLabel=document.createElement('label');personLabel.textContent='Profil';const person=document.createElement('select');person.name='personId';
  for(const adult of adults)person.add(new Option(adult.name,adult.personId));personLabel.append(person);
  const dates=document.createElement('div');dates.className='yield-row';
  const startLabel=document.createElement('label');startLabel.textContent='Du';const start=document.createElement('input');start.type='date';start.name='startsOn';start.required=true;start.value=localDateValue();start.min=start.value;start.max=addDays(start.value,30);startLabel.append(start);
  const endLabel=document.createElement('label');endLabel.textContent='Au';const end=document.createElement('input');end.type='date';end.name='endsOn';end.required=true;end.value=addDays(start.value,6);end.min=start.value;end.max=addDays(start.value,29);endLabel.append(end);dates.append(startLabel,endLabel);
  start.addEventListener('change',()=>{end.min=start.value;end.max=addDays(start.value,29);if(end.value<start.value)end.value=start.value;if(end.value>end.max)end.value=end.max;});
  const amountLabel=document.createElement('label');amountLabel.textContent='Épargne visée par jour (kcal)';const amount=document.createElement('input');amount.name='dailyKcal';amount.type='number';amount.min='1';amount.max='1000';amount.step='1';amount.value='100';amount.required=true;amountLabel.append(amount);
  const note=document.createElement('p');note.className='hint';note.textContent='Jusqu’à 30 jours. Les prochaines portions proposées utiliseront ce budget réduit. Pour un repas déjà planifié, le calendrier proposera un rééquilibrage avec aperçu avant application.';
  const message=document.createElement('p');message.className='form-message';message.setAttribute('role','status');const button=document.createElement('button');button.type='submit';button.className='secondary';button.textContent='Enregistrer la période d’épargne';
  form.append(personLabel,dates,amountLabel,note,button,message);
  form.addEventListener('submit',async event=>{event.preventDefault();if(!form.reportValidity())return;button.disabled=true;message.textContent='Enregistrement…';try{await api('/api/energy-reserve/plans',{method:'POST',body:JSON.stringify({householdId:state.household.id,personId:person.value,startsOn:start.value,endsOn:end.value,dailyKcal:Number(amount.value)})});await Promise.all([refreshDashboard(),refreshCalendar()]);}catch(error){message.textContent=`Épargne non enregistrée : ${error.body?.error??error.message}`;}finally{button.disabled=false;}});
  return form;
}

const routineLabels = {
  bulk_shopping: 'Grosses courses',
  fresh_shopping: 'Courses de frais',
  whey_flour_order: 'Achats en ligne',
  pasta_pastry_production: 'Pâtes et pâtisseries',
  bread_production: 'Pain',
  batch_cooking: 'Batch cooking',
};
const routineOrder = ['bulk_shopping','fresh_shopping','whey_flour_order','pasta_pastry_production','bread_production','batch_cooking'];
const groupLabels = { bulk: 'Grosses courses', fresh: 'Frais', whey_flour: 'Achats en ligne', other: 'Autres' };
function renderRoutines(routines) {
  state.routines = routines;
  const root = $('#routine-list');
  root.replaceChildren(...routineOrder.map((id) => {
    const routine = routines.find((entry) => entry.routineId === id);
    if (!routine) return document.createElement('span');
    const row = document.createElement('div'); row.className = 'routine-row'; row.dataset.routineId = id;
    const name = document.createElement('strong'); name.textContent = routineLabels[id];
    const frequency = document.createElement('select'); frequency.setAttribute('aria-label', 'Fréquence : ' + routineLabels[id]);
    frequency.innerHTML = '<option value="weekly">Chaque semaine</option><option value="biweekly">Tous les 15 jours</option><option value="monthly">Une fois par mois</option>';
    frequency.value = routine.frequency;
    const next = document.createElement('input'); next.type = 'date'; next.required = true; next.value = routine.nextDate; next.setAttribute('aria-label', 'Prochaine date : ' + routineLabels[id]);
    const done = document.createElement('button'); done.type = 'button'; done.className = 'secondary'; done.textContent = 'Fait';
    done.addEventListener('click', async () => {
      try { await api('/api/household-planning/routines/complete', { method:'POST', body:JSON.stringify({householdId:state.household.id,routineId:id}) }); await refreshShopping(); }
      catch(error) { showMessage($('#routines-message'), 'Mise à jour impossible : '+(error.body?.error ?? error.message)); }
    });
    row.append(name,frequency,next,done); return row;
  }));
}
function formatQty(value) { return new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(value); }
function preparationStockCount(item){
  const editor=document.createElement('details');editor.className='preparation-stock-count';
  const summary=document.createElement('summary');summary.textContent='Corriger la quantité restante';
  const form=document.createElement('form');form.className='shopping-receipt-form';
  const label=document.createElement('label');label.textContent=`Quantité réellement restante (${item.unitId})`;
  const input=document.createElement('input');input.type='number';input.min='0';input.max='100000000';input.step='0.00001';input.required=true;input.value=String(Math.max(0,item.physicalQuantity));label.append(input);
  const hint=document.createElement('p');hint.className='hint';hint.textContent='Compte tout ce qu’il reste physiquement, y compris les portions réservées aux menus. Le manque éventuel sera recalculé. Cette correction ne change pas les quantités fabriquées ni les ingrédients.';
  const save=document.createElement('button');save.type='submit';save.className='secondary';save.textContent='Enregistrer le stock restant';
  const message=document.createElement('p');message.className='form-message';message.setAttribute('role','status');
  form.append(label,save);form.addEventListener('submit',async event=>{
    event.preventDefault();if(save.disabled||!form.reportValidity())return;save.disabled=true;
    try{
      await api('/api/household-planning/stock/count',{method:'PUT',body:JSON.stringify({householdId:state.household.id,recipeId:item.recipeId,quantity:Number(input.value),expectedQuantity:item.physicalQuantity})});
      const y=window.scrollY;await refreshShopping();window.scrollTo(0,y);await refreshDashboard();
      showMessage($('#production-message'),`${item.name} : stock restant enregistré à ${formatQty(Number(input.value))} ${item.unitId}. Besoins et courses actualisés.`,true);
    }catch(error){showMessage(message,error.body?.error==='preparation-stock-changed'?'Le stock a changé. Actualise la page avant de recommencer.':'Stock non enregistré : '+(error.body?.error??error.message));save.disabled=false;}
  });editor.append(summary,hint,form,message);return editor;
}
let preparationStock=[],preparationStockHouseholdId=null;
function renderPreparationStock(){
 const select=$('#preparation-stock-filter'),householdId=state.household?.id;
 if(preparationStockHouseholdId!==householdId){preparationStockHouseholdId=householdId;let saved='active';try{saved=localStorage.getItem('lapinou-preparation-stock-filter:'+householdId)??'active';}catch{}select.value=preparationStockFilters.some(([id])=>id===saved)?saved:'active';}
 const filter=select.value,visible=filterPreparationStock(preparationStock,filter);
 for(const [id,label] of preparationStockFilters)select.querySelector('option[value='+id+']').textContent=label+' ('+filterPreparationStock(preparationStock,id).length+')';
 $('#preparation-stock-filter-hint').textContent={active:'Masque les préparations sans restant réel ni réservation.',remaining:'Restant réel, y compris les portions réservées aux menus.',needed:'Réservations non couvertes ou stock négatif.',all:'Inclut les préparations épuisées sans réservation. Les anciens lots restent consultables.'}[filter];
 const hidden=preparationStock.length-filterPreparationStock(preparationStock).length;
 $('#preparation-stock-filter-summary').textContent=visible.length+' préparation(s) affichée(s) sur '+preparationStock.length+(filter==='active'&&hidden?' · '+hidden+' sans stock ni réservation masquée(s)':'');
  const stockRoot = $('#stock-list');
    stockRoot.replaceChildren(...(visible.length ? visible.map((item) => {
      const card=document.createElement('article'); card.className='stock-row';
      const title=document.createElement('strong'); title.textContent=item.name;
      const details=document.createElement('p'); details.textContent=`Fabriqué : ${formatQty(item.producedQuantity)} ${item.unitId} · restant réel : ${formatQty(item.physicalQuantity)} ${item.unitId} · réservé aux menus : ${formatQty(item.plannedQuantity)} · ${item.availableQuantity<0?'manque':'disponible hors réservations'} : ${formatQty(Math.abs(item.availableQuantity))} ${item.unitId}`;
      const status=document.createElement('span'); status.className='stock-status'; status.textContent=Number(item.availableQuantity)<0?'À produire':item.physicalQuantity>0?'En stock':'Épuisé';
      card.append(title,details,status);
      if(item.lots?.length||item.physicalQuantity!==0)card.append(preparationStockCount(item));
      for(const lot of item.lots??[]){
        const row=document.createElement('div');row.className='production-lot';
        row.dataset.stockLotId=lot.id;
        if(lot.parentLotId)row.dataset.stockParentLotId=lot.parentLotId;
        const label=document.createElement('span');label.textContent=`Lot du ${displayDate(lot.producedOn)} · ${formatQty(lot.quantity)} ${item.unitId}${lot.note?' · '+lot.note:''}${lot.plannedMealId?' · réservé à un repas précis':lot.plannedStart?' · menus du '+displayDate(lot.plannedStart)+' au '+displayDate(lot.plannedEnd):''}`;
        const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent=lot.parentLotId?'Annuler le batch complet':'Annuler le lot';
        cancel.addEventListener('click',async()=>{
          if(!confirm((lot.parentLotId?'Les deux parties de ce batch seront annulées ensemble. ' : '')+`Annuler cette saisie de ${formatQty(lot.quantity)} ${item.unitId} de « ${item.name} » ? Le lot sera retiré du stock et les ingrédients qui avaient été déduits seront remis en réserve.`))return;
          cancel.disabled=true;
          try{
            const result=await api(`/api/household-planning/production/${lot.id}?householdId=${encodeURIComponent(state.household.id)}`,{method:'DELETE'});
            const restored=(result.restored??[]).map(row=>`${row.name} : +${formatQty(row.quantityG)} g`).join(' · ');
            showMessage($('#production-message'),'Lot retiré du stock.'+(restored?' Ingrédients remis : '+restored:''),true);
            await Promise.allSettled([refreshShopping(),refreshDashboard(),refreshCalendar()]);
          }catch(error){showMessage($('#production-message'),error.body?.error==='production-already-used'
            ?'Ce lot a été utilisé ou son stock a été corrigé à la baisse. L’annuler ne laisserait pas assez de stock pour les quantités déjà sorties.'
            :'Annulation impossible : '+(error.body?.error??error.message));}
          finally{cancel.disabled=false;}
        });
        row.append(label,cancel);card.append(row);
      }
      return card;
    }) : [emptyMessage(!preparationStock.length?'Aucun stock suivi. Ajoute un type de production à une recette, puis enregistre une production.':filter==='needed'?'Aucune préparation à refaire : les réservations sont couvertes.':filter==='remaining'?'Aucune préparation avec du stock restant.':'Aucune préparation avec du stock ou des réservations. Choisis « Tout afficher » pour consulter les anciens lots.')]));
}
$('#preparation-stock-filter').addEventListener('change',()=>{try{localStorage.setItem('lapinou-preparation-stock-filter:'+state.household.id,$('#preparation-stock-filter').value);}catch{}renderPreparationStock();});
function productionStockLink(lotId) {
  const button=document.createElement('button');
  button.type='button';button.className='text-button';button.textContent='Voir le lot dans Stocks';
  button.addEventListener('click',async()=>{
    if($('#cook-dialog').open)$('#cook-dialog').close();
    const loading=setView('shopping');
    selectShoppingTab('stock');
    await loading;
    const findLot=()=>$$('#stock-list .production-lot').find(row=>
      row.dataset.stockLotId===lotId||row.dataset.stockParentLotId===lotId);
    if(!findLot()){
      $('#preparation-stock-filter').value='all';
      renderPreparationStock();
    }
    const row=findLot();
    if(row)row.scrollIntoView({block:'center'});
    else showMessage($('#production-message'),'Ce lot n’est pas disponible dans la liste des stocks.');
  });
  return button;
}
async function refreshShopping() {
  if (!state.household) return;
  const householdId = state.household.id;
  const stockRead = ++ingredientStockRead;
  const routineMessage = $('#routines-message'); if (routineMessage) routineMessage.textContent = '';
  try {
    const [planning, recipesResult] = await Promise.all([
      api('/api/household-planning?householdId='+encodeURIComponent(householdId)),
      api('/api/recipes?householdId='+encodeURIComponent(householdId)),
    ]);
    if (state.household?.id !== householdId) return;
    state.recipes = recipesResult.recipes;
    renderRoutines(planning.routines);
    if (stockRead === ingredientStockRead) {
      state.ingredients = planning.ingredients ?? [];
      renderIngredientStock(state.ingredients);
      renderSelectedIngredient();
    }
    renderProductionOptions();
    preparationStock=planning.stock;renderPreparationStock();
  } catch(error) {
    if (state.household?.id !== householdId) return;
    $('#routine-list').replaceChildren(emptyMessage('Planning indisponible : '+(error.body?.error ?? error.message)));
    $('#stock-list').replaceChildren(emptyMessage('Stock indisponible.'));
    if (stockRead === ingredientStockRead) {
      $('#ingredient-stock-list').replaceChildren(emptyMessage('Stock des produits indisponible.'));
      $('#ingredient-stock-summary').textContent = '';
    }
  }
  await refreshOrderLinks();
  await refreshFoodStores();
  await refreshShoppingList();
}
async function refreshOrderLinks() {
  const root=$('#order-links');if(!root||!state.household)return;
  try{
    const {links}=await api(`/api/household-order-links?householdId=${encodeURIComponent(state.household.id)}`);
    state.orderLinks=links;
    const choice=$('#food-store-form').elements.orderLinkId,previous=choice.value;
    choice.replaceChildren(new Option('Choisir un magasin…',''),new Option('Sans magasin (retirer l’affectation)','none'),...links.map(link=>new Option(link.label,link.id)));
    choice.value=previous;
    updateStoreSelection();
    if(!links.length){root.replaceChildren(emptyMessage('Aucun magasin enregistré.'));return;}
    root.replaceChildren(...links.map(item=>{
      const row=document.createElement('div');row.className='order-link-row';
      const label=item.url?document.createElement('a'):document.createElement('strong');label.textContent=item.label;
      if(item.url){label.href=item.url;label.target='_blank';label.rel='noopener noreferrer';}
      const host=document.createElement('small');host.textContent=item.url?new URL(item.url).hostname:'Magasin physique';
      const config=document.createElement('details');config.className='store-ha-config';
      const summary=document.createElement('summary');summary.textContent='Home Assistant';
      const field=document.createElement('input');field.placeholder='todo.grand_frais';field.value=item.homeAssistantEntityId??'';
      field.setAttribute('aria-label',`Liste Home Assistant de ${item.label}`);
      const hint=document.createElement('small');hint.textContent='Créer une liste Local to-do par magasin dans Home Assistant. URL et jeton se configurent côté serveur.';
      const saveConfig=document.createElement('button');saveConfig.type='button';saveConfig.className='secondary';saveConfig.textContent='Enregistrer';
      saveConfig.addEventListener('click',async()=>{
        saveConfig.disabled=true;
        try{await api('/api/household-order-links',{method:'POST',body:JSON.stringify({householdId:state.household.id,id:item.id,label:item.label,url:item.url,homeAssistantEntityId:field.value})});showMessage($('#order-link-message'),`Liste Home Assistant de ${item.label} enregistrée.`,true);await refreshOrderLinks();}
        catch(error){showMessage($('#order-link-message'),'Liste non enregistrée : '+(error.body?.error??error.message));saveConfig.disabled=false;}
      });
      config.append(summary,hint,field,saveConfig);
      const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Modifier';edit.setAttribute('aria-label',`Modifier le magasin ${item.label}`);
      edit.addEventListener('click',()=>{
        const form=$('#order-link-form');state.editingOrderLinkId=item.id;form.elements.label.value=item.label;form.elements.url.value=item.url??'';
        form.querySelector('button[type="submit"]').textContent='Enregistrer les modifications';$('#cancel-order-link-edit').classList.remove('hidden');
        showMessage($('#order-link-message'),`Modification du magasin « ${item.label} ».`);form.scrollIntoView({behavior:'smooth',block:'center'});
      });
      const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Supprimer';remove.setAttribute('aria-label',`Supprimer le lien ${item.label}`);
      remove.addEventListener('click',async()=>{
        const count=(state.foodStores??[]).filter(assignment=>assignment.orderLinkId===item.id).length;
        if(count&&!confirm(`Supprimer la boutique « ${item.label} » et retirer l’affectation de ${count} aliment(s) ? Ces aliments resteront dans les courses, sans boutique.`))return;
        remove.disabled=true;try{await api(`/api/household-order-links/${item.id}?householdId=${encodeURIComponent(state.household.id)}`,{method:'DELETE'});await refreshOrderLinks();await refreshFoodStores();await refreshShoppingList();}catch(error){showMessage($('#order-link-message'),'Suppression impossible : '+(error.body?.error??error.message));remove.disabled=false;}
      });
      const actions=document.createElement('div');actions.className='order-link-actions';actions.append(edit,remove);
      row.append(label,host,config,actions);return row;
    }));
  }catch(error){root.replaceChildren(emptyMessage('Liens indisponibles : '+(error.body?.error??error.message)));}
}
function foodStoreSelect(value,name) {
  const select=document.createElement('select');select.setAttribute('aria-label',`Boutique pour ${name}`);
  select.add(new Option('Sans magasin',''));
  for(const link of state.orderLinks??[])select.add(new Option(link.label,link.id));
  select.value=value;return select;
}
function updateStoreSelection() {
  const selected=[...selectedStoreFoods.values()];
  $('#food-store-selection').textContent=selected.length?`${selected.length} aliment(s) sélectionné(s) : ${selected.map(food=>food.name).join(', ')}`:'Aucun aliment sélectionné.';
  $('#food-store-form button[type="submit"]').disabled=!selected.length || !$('#food-store-form').elements.orderLinkId.value;
  $('#select-store-results').disabled=!visibleStoreFoods.length;
}
function renderStoreSearchResults(total=visibleStoreFoods.length) {
  const root=$('#food-store-results');
  root.replaceChildren(...visibleStoreFoods.map(food=>{
    const label=document.createElement('label');label.className='food-store-result';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.value=food.id;checkbox.checked=selectedStoreFoods.has(food.id);
    checkbox.addEventListener('change',()=>{
      if(checkbox.checked&&selectedStoreFoods.size>=200){checkbox.checked=false;showMessage($('#food-store-message'),'Sélectionne au maximum 200 aliments à la fois.');return;}
      if(checkbox.checked)selectedStoreFoods.set(food.id,food);else selectedStoreFoods.delete(food.id);updateStoreSelection();
    });
    label.append(checkbox,document.createTextNode(food.name));return label;
  }));
  if(!visibleStoreFoods.length)root.append(emptyMessage('Aucun aliment trouvé.'));
  if(total>visibleStoreFoods.length){const hint=document.createElement('p');hint.className='hint';hint.textContent=`${visibleStoreFoods.length} premiers résultats sur ${total}. Affine la recherche pour trouver les autres aliments.`;root.append(hint);}
  updateStoreSelection();
}
async function refreshFoodStores() {
  const root=$('#food-store-assignments');if(!state.household)return;
  if(state.foodStoreHousehold!==state.household.id){state.foodStoreHousehold=state.household.id;selectedStoreFoods.clear();visibleStoreFoods=[];$('#food-store-search').value='';$('#food-store-results').replaceChildren(emptyMessage('Saisis au moins deux caractères.'));storeSearchSequence++;updateStoreSelection();}
  try {
    const {assignments}=await api(`/api/household-food-stores?householdId=${encodeURIComponent(state.household.id)}`);state.foodStores=assignments;
    root.replaceChildren(...assignments.map(item=>{
      const row=document.createElement('div');row.className='food-store-assignment';
      const name=document.createElement('span');name.textContent=item.name;
      const select=foodStoreSelect(item.orderLinkId,item.name);
      select.addEventListener('change',async()=>{
        select.disabled=true;
        try{await saveFoodStoreSelection([item.foodId],select.value||null);await refreshFoodStores();await refreshShoppingList();}
        catch(error){showMessage($('#food-store-message'),'Affectation non enregistrée : '+(error.body?.error??error.message));select.value=item.orderLinkId;select.disabled=false;}
      });row.append(name,select);return row;
    }));
    if(!assignments.length)root.append(emptyMessage('Aucun aliment associé. Les courses sans boutique restent disponibles.'));
  }catch(error){root.replaceChildren(emptyMessage('Affectations indisponibles : '+(error.body?.error??error.message)));}
}
async function saveFoodStoreSelection(foodIds,orderLinkId) {
  return api('/api/household-food-stores',{method:'PUT',body:JSON.stringify({householdId:state.household.id,foodIds,orderLinkId})});
}
$('#food-store-search').addEventListener('input',event=>{
  clearTimeout(storeSearchTimer);const query=event.currentTarget.value.trim(),sequence=++storeSearchSequence;
  visibleStoreFoods=[];updateStoreSelection();
  $('#food-store-results').replaceChildren(emptyMessage(query.length<2?'Saisis au moins deux caractères.':'Recherche…'));
  if(query.length<2)return;
  storeSearchTimer=setTimeout(async()=>{
    try{const result=await api('/api/foods?q='+encodeURIComponent(query)+'&limit=50');if(sequence!==storeSearchSequence)return;visibleStoreFoods=result.foods;renderStoreSearchResults(result.total);}
    catch{if(sequence===storeSearchSequence)$('#food-store-results').replaceChildren(emptyMessage('Recherche indisponible.'));}
  },250);
});
$('#select-store-results').addEventListener('click',()=>{
  for(const food of visibleStoreFoods)if(selectedStoreFoods.size<200 || selectedStoreFoods.has(food.id))selectedStoreFoods.set(food.id,food);
  renderStoreSearchResults();
});
$('#clear-store-selection').addEventListener('click',()=>{selectedStoreFoods.clear();renderStoreSearchResults();});
$('#food-store-form').elements.orderLinkId.addEventListener('change',updateStoreSelection);
$('#food-store-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,message=$('#food-store-message');
  if(!state.household||!selectedStoreFoods.size||!form.reportValidity())return;
  const foodIds=[...selectedStoreFoods.keys()],orderLinkId=form.elements.orderLinkId.value;
  $('button[type="submit"]',form).disabled=true;
  try{
    await saveFoodStoreSelection(foodIds,orderLinkId==='none'?null:orderLinkId);
    selectedStoreFoods.clear();renderStoreSearchResults();await refreshFoodStores();await refreshShoppingList();
    showMessage(message,`${foodIds.length} aliment(s) ${orderLinkId==='none'?'sans boutique':'associé(s) à la boutique'}. Les listes de courses ont été actualisées.`,true);
  }catch(error){showMessage(message,'Affectation non enregistrée : '+(error.body?.error??error.message));}
  finally{updateStoreSelection();}
});
function renderProductionOptions() {
  const select=$('#production-form').elements.recipeId;
  const extra=$('#extra-production-recipe');
  const previous=select.value;
  const available=state.recipes.filter(recipe=>recipe.productionType&&recipe.productionType!=='none'&&!recipe.parentRecipeId);
  const current=available.filter(recipe=>!recipe.recipeArchived&&!recipe.choiceInstance);
  const plannedIds=new Set(state.preparations.filter(item=>item.toMakeQuantity>0&&item.productionType!=='none')
    .map(item=>item.parentRecipeId??item.recipeId));
  select.replaceChildren(new Option('Choisir une préparation des menus…',''));
  for(const recipe of available.filter(item=>plannedIds.has(item.id)))select.add(new Option(`${recipe.name} · ${formatQty(recipe.yield.amount)} ${recipe.yield.unitId}`,recipe.id));
  if(previous&&[...select.options].some(option=>option.value===previous))select.value=previous;
  extra.replaceChildren(new Option('Choisir une autre préparation…',''),...current.map(recipe=>new Option(recipe.name,recipe.id)));
  const planSelect=$('#extra-production-plan-form')?.elements.recipeId;
  if(planSelect){const selected=planSelect.value;planSelect.replaceChildren(new Option('Choisir une recette…',''),...current.map(recipe=>new Option(`${recipe.name} · ${formatQty(recipe.yield.amount)} ${recipe.yield.unitId}`,recipe.id)));planSelect.value=selected;}
}
function extraProductionRow(plan){
    const row=document.createElement('article');row.className='preparation-row extra-production-plan';row.dataset.extraProductionId=plan.id;
    const title=document.createElement('strong');title.textContent=plan.name;
    const detail=document.createElement('span');detail.textContent=`${displayDate(plan.plannedOn)} · ${formatQty(plan.quantity)} ${plan.unitId} · ${plan.completed?'Produit et ajouté au stock':'À produire'}`;
    const identity=document.createElement('div');identity.className='preparation-identity';
    identity.append(recipeImageElement(state.recipes.find(recipe=>recipe.id===plan.recipeId),'preparation-photo'),title);
    row.append(identity,detail);
    if(!plan.completed){
      const confirm=document.createElement('button');confirm.type='button';confirm.className='secondary';confirm.textContent='Confirmer la production';
      const requestId=newProductionRequestId();
      confirm.addEventListener('click',async()=>{confirm.disabled=true;try{
        await api('/api/household-planning/production',{method:'POST',body:JSON.stringify({householdId:state.household.id,recipeId:plan.recipeId,extraProductionId:plan.id,producedOn:localDateValue(),quantity:plan.quantity,storage:plan.storage,note:plan.note,requestId})});
        await Promise.allSettled([refreshShopping(),refreshDashboard(),refreshCalendar()]);
      }catch(error){showMessage($('#extra-production-plan-message'),'Production non confirmée : '+(error.body?.error??error.message));confirm.disabled=false;}});
      const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Retirer du planning';
      remove.addEventListener('click',async()=>{remove.disabled=true;try{await api(`/api/household-planning/extra-productions/${plan.id}?householdId=${encodeURIComponent(state.household.id)}`,{method:'DELETE'});await refreshShopping();}catch(error){showMessage($('#extra-production-plan-message'),'Suppression impossible : '+(error.body?.error??error.message));remove.disabled=false;}});
      const cook=document.createElement('button');cook.type='button';cook.className='primary';cook.textContent='Cuisiner';cook.addEventListener('click',()=>openExtraProductionCooking(plan));
      row.append(cook,confirm,remove);
    }else if(plan.stockLotId)row.append(productionStockLink(plan.stockLotId));

    const context=document.createElement('small');context.textContent='Hors menus · quantité explicitement planifiée';row.append(context);return row;
}
function renderExtraProductionPlans(plans){
 const root=$('#extra-production-plans-list');root.replaceChildren(...(plans.length?plans.map(extraProductionRow):[emptyMessage('Aucune préparation hors menus prévue sur cette période.')]));
}

$('#extra-production-plan-form').elements.plannedOn.value=localDateValue();
$('#extra-production-plan-form').elements.recipeId.addEventListener('change',event=>{
  const recipe=state.recipes.find(item=>item.id===event.target.value);
  if(recipe)$('#extra-production-plan-form').elements.quantity.value=recipe.minimumProductionAmount&&recipe.minimumProductionUnitId===recipe.yield.unitId
    ?Math.max(recipe.yield.amount,recipe.minimumProductionAmount):recipe.yield.amount;
});
$('#extra-production-plan-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,button=$('button[type="submit"]',form);if(!form.reportValidity()||!state.household)return;
  button.disabled=true;
  try{const chosen=await chooseRecipeCombination(state.recipes.find(r=>r.id===form.elements.recipeId.value));if(!chosen)return;await api('/api/household-planning/extra-productions',{method:'POST',body:JSON.stringify({householdId:state.household.id,recipeId:chosen.id,plannedOn:form.elements.plannedOn.value,quantity:Number(form.elements.quantity.value),storage:form.elements.storage.value,note:form.elements.note.value})});
    form.reset();form.elements.plannedOn.value=localDateValue();showMessage($('#extra-production-plan-message'),'Préparation planifiée : ingrédients ajoutés aux courses, stock inchangé.',true);await refreshShopping();}
  catch(error){showMessage($('#extra-production-plan-message'),'Planification impossible : '+(error.body?.error??error.message));}
  finally{button.disabled=false;}
});
function preparationRow(group,productionDate) {
  const sourceRecipe=state.recipes.find(entry=>entry.id===group.recipeId),recipe=sourceRecipe&&adaptedCookingRecipe(sourceRecipe,group),parts=group.parts;
  const first=parts[0],covered=parts.every(item=>item.toMakeQuantity<=0.00001);
  const untracked=first.productionType==='none';
  const mealIds=new Set(parts.flatMap(part=>part.mealIds??[]));
  const row=document.createElement('article');row.className='preparation-row'+(covered?' is-covered':'');
  const title=document.createElement('strong');title.textContent=recipe?.name??first.name;
  const identity=document.createElement('div');identity.className='preparation-identity';
  identity.append(recipeImageElement(recipe,'preparation-photo'),title);
  const nutritionBadge=recipe && !recipe.nutrition?.complete?document.createElement('span'):null;
  if(nutritionBadge){nutritionBadge.className='incomplete-tag preparation-incomplete-tag';nutritionBadge.textContent='Données incomplètes';nutritionBadge.setAttribute('aria-label','Données nutritionnelles incomplètes');}
  const dates=document.createElement('small');dates.textContent=`${(mealIds.size||Math.max(...parts.map(item=>item.mealCount)))} repas · ${displayDate(first.firstDate)}${parts.some(p=>p.lastDate!==first.firstDate)?' au '+displayDate(parts.map(p=>p.lastDate).sort().at(-1)):''}`;
  const amount=document.createElement('span');amount.className='preparation-amount';
  const suggested=suggestedProductionQuantity(group,recipe);
  amount.textContent=covered?'Couvert par le stock':recipe?`${formatQty(suggested)} ${cookingYield(recipe).unitId} ${untracked?'à cuisiner':'à produire'}`:'À produire';
  row.append(identity);if(nutritionBadge)row.append(nutritionBadge);row.append(dates,amount);
  if(first.minimumProductionQuantity>0){const minimum=document.createElement('small');minimum.className='preparation-minimum';minimum.textContent=`Lot minimum : ${formatQty(first.minimumProductionAmount)} ${productionUnitLabels[first.minimumProductionUnitId]??first.minimumProductionUnitId}`;row.append(minimum);}
  const details=document.createElement('ul');details.className='preparation-parts';
  if(group.adapted){
    for(const [part,quantity] of adaptedServiceTotals(group)){
      const line=document.createElement('li');line.textContent=(adaptedServiceLabels[part]??part)+' : '+formatQty(quantity)+' g '+(untracked?'à cuisiner':'à produire');details.append(line);
    }
  }else for(const part of parts){
    const line=document.createElement('li');
    const section=part.parentRecipeId?part.name.split(' — ').at(-1):'Recette entière';
    line.textContent=untracked
      ?section+' · '+formatQty(part.plannedQuantity)+' '+part.unitId+' prévus aux menus'
      :`${section} : ${part.toMakeQuantity<=0.00001?'couvert':`${formatQty(part.toMakeQuantity)} ${part.unitId} à produire`} · prévu ${formatQty(part.plannedQuantity)} ${part.unitId} · ${part.minimumProductionQuantity>0?'couvert par le stock et les lots prévus':'stock couvrant'} ${formatQty(part.coveredQuantity)} ${part.unitId}`;
    details.append(line);
  }
  row.append(details);
  if(recipe){
    if(recipe.replacedByRecipeId&&state.account?.role==='manager'){const update=document.createElement('button');update.type='button';update.className='secondary';update.textContent='Actualiser les repas à préparer';update.addEventListener('click',()=>replacePlannedRecipe(recipe,group.plannedStart??$('#shopping-start').value,group.plannedEnd??$('#shopping-end').value));row.append(update);}
    const link=document.createElement('button');link.type='button';link.className='secondary';link.textContent='Voir la recette';link.addEventListener('click',()=>showRecipeCard(recipe.id));row.append(link);
    const cook=document.createElement('button');cook.type='button';cook.className='primary';cook.textContent='Cuisiner';
    cook.addEventListener('click',async()=>{
      if((!untracked&&!group.adapted)||mealIds.size!==1){openCookingSheet(recipe.id,suggested,productionDate,group);return;}
      const [mealId]=mealIds;
      const householdId=state.household.id;
      cook.disabled=true;
      try{
        const data=await api(`/api/planning/meals/${mealId}/cooking?householdId=${encodeURIComponent(householdId)}&recipeId=${encodeURIComponent(group.adapted?group.parts[0].recipeId:recipe.id)}&scope=meal`);
        if(state.household?.id===householdId)openScopedCooking(data);
      }catch{row.append(emptyMessage('Impossible d’ouvrir ce repas. Rouvre-le depuis le calendrier.'));}
      finally{cook.disabled=false;}
    });row.append(cook);
  }
  const calendar=document.createElement('button');calendar.type='button';calendar.className='secondary';calendar.textContent='Voir le repas dans le calendrier';
  calendar.addEventListener('click',()=>{state.calendarWeekStart=mondayOf(first.firstDate);calendarSelectedDate=first.firstDate;setView('calendar');});row.append(calendar);
  return row;
}
function preparationGroup(label,key,items,openKeys,emptyText,productionDate,period,extraPlans=[]) {
  const group=document.createElement('details');group.className='preparation-group';group.dataset.key=key;group.open=openKeys.has(key);
  const grouped=groupPreparations(items);
  const summary=document.createElement('summary');summary.textContent=`${label} · ${grouped.length+extraPlans.length} préparation${grouped.length+extraPlans.length>1?'s':''}`;
  const body=document.createElement('div');body.className='preparation-group-body';
  body.replaceChildren(...(grouped.length?grouped.map(item=>preparationRow({...item,plannedStart:period?.start,plannedEnd:period?.end},productionDate)):[emptyMessage(emptyText)]));
  if(extraPlans.length){if(!grouped.length)body.replaceChildren();body.append(...extraPlans.map(extraProductionRow));}
  group.append(summary,body);return group;
}
async function refreshPreparations(start,end) {
  const root=$('#preparations-list'),count=$('#preparations-count');
  const request=++preparationsRequest;
  const openKeys=new Set([...root.querySelectorAll('details[open]')].map(group=>group.dataset.key));
  root.replaceChildren(emptyMessage('Calcul des préparations…'));
  try {
    await refreshProductionTypes();
    const path=(from,to)=>`/api/household-planning/preparations?householdId=${encodeURIComponent(state.household.id)}&startDate=${encodeURIComponent(from)}&endDate=${encodeURIComponent(to)}&includeMenuRecipes=1`;
    const [{preparations},{productions:extraPlans}]=await Promise.all([api(path(start,end)),api(`/api/household-planning/extra-productions?householdId=${encodeURIComponent(state.household.id)}&startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`)]);
    if(request!==preparationsRequest)return;
    renderExtraProductionPlans(extraPlans);
    if(batchCookingHouseholdId!==state.household.id){batchCookingSelection={};batchCookingRendered=false;batchCookingHouseholdId=state.household.id;}
    const window=batchCookingWindow(start,end,batchCookingSelection,[...preparations,...extraPlans.filter(p=>!p.completed).map(p=>({...p,firstDate:p.plannedOn}))]);
    if(!window)throw new Error('Période invalide');
    batchCookingSelection={monday:window.monday,duration:window.duration};
    const startChoice=$('#batch-cooking-start'),durationChoice=$('#batch-cooking-duration');
    startChoice.replaceChildren(...window.weeks.map(week=>new Option(`Du ${displayDate(week.start)} au ${displayDate(week.end)}`,week.monday)));
    startChoice.value=window.monday;durationChoice.value=window.duration;
    startChoice.disabled=window.duration==='all';
    const range=$('#batch-cooking-range');
    range.textContent=`Batch cooking : du ${displayDate(window.start)} au ${displayDate(window.end)} · ${window.weekCount} semaine${window.weekCount>1?'s':''}${window.duration!=='all'&&window.weekCount<Number(window.duration)?' (limité à la fin de la période des courses)':''}.`;
    // Recalculate this range once using the shared stock pool. Never add up
    // independent weekly projections (their stock and minimum lots overlap).
    const selected=window.start===start&&window.end===end?preparations:(await api(path(window.start,window.end))).preparations;
    if(request!==preparationsRequest)return;
    const batchItems=selected.filter(item=>item.productionType==='batch_cooking');
    const extraBatch=extraPlans.filter(p=>!p.completed&&p.productionType==='batch_cooking'&&p.plannedOn>=window.start&&p.plannedOn<=window.end);
    const menuItems=preparations.filter(item=>item.productionType==='none');
    const typedGroups=state.productionTypes.filter(type=>!['batch_cooking','none'].includes(type.id)).map(type=>({type,items:preparations.filter(item=>item.productionType===type.id),extras:extraPlans.filter(p=>!p.completed&&p.productionType===type.id)}));
    state.preparations=[...typedGroups.flatMap(group=>group.items),...batchItems];
    state.preparationScopes=new Map([...typedGroups.flatMap(group=>groupPreparations(group.items).map(g=>[g.recipeId,{start,end}])),...groupPreparations(batchItems).map(g=>[g.recipeId,{start:window.start,end:window.end}])]);
    renderProductionOptions();
    const tasks=[...typedGroups.flatMap(group=>groupPreparations(group.items)),...groupPreparations(batchItems),...groupPreparations(menuItems)];
    const extrasCount=extraBatch.length+typedGroups.reduce((sum,g)=>sum+g.extras.length,0);
    count.textContent=`${tasks.filter(group=>group.parts.some(item=>item.toMakeQuantity>0.00001)).length+extrasCount} à faire`;
    const batch=preparationGroup(`${productionTypeLabel('batch_cooking')} · du ${displayDate(window.start)} au ${displayDate(window.end)}`,'batch',batchItems,openKeys,'Aucune préparation pour cette plage.',window.start,{start:window.start,end:window.end},extraBatch);
    // Show the selected list immediately on first entry; preserve later toggles.
    const menu=menuItems.length?preparationGroup('À cuisiner pour les repas','menu',menuItems,openKeys,'',undefined,{start,end}):null;
    if(!batchCookingRendered){batch.open=true;if(menu)menu.open=true;}
    batchCookingRendered=true;
    root.replaceChildren(...typedGroups.map(({type,items,extras})=>preparationGroup(type.label,type.id,items,openKeys,`Aucune production « ${type.label} » sur cette période.`,undefined,{start,end},extras)),batch,...(menu?[menu]:[]));
  }catch(error){if(request===preparationsRequest){root.replaceChildren(emptyMessage('Préparations indisponibles : '+(error.body?.error??error.message)));count.textContent='';}}
}
for(const selector of ['#batch-cooking-start','#batch-cooking-duration']){
  $(selector).addEventListener('change',()=>{
    batchCookingSelection={monday:$('#batch-cooking-start').value,duration:$('#batch-cooking-duration').value};
    const start=$('#shopping-start').value,end=$('#shopping-end').value;
    if(state.household&&start&&end)void refreshPreparations(start,end);
  });
}
let shoppingListRead = 0;
async function refreshShoppingList({keepListVisible=false}={}) {
  const start=$('#shopping-start').value, end=$('#shopping-end').value, root=$('#shopping-list');
  const householdId = state.household?.id;
  if (!householdId || !start || !end) return;
  const read = ++shoppingListRead;
  const isCurrent = () => read === shoppingListRead && state.household?.id === householdId;
  void refreshPreparations(start,end);
  const openDetails=new Set([...root.querySelectorAll('.shopping-item-options[open]')].map(detail=>detail.closest('.shopping-item')?.dataset.key));
  if (!keepListVisible) root.replaceChildren(emptyMessage('Calcul de la liste…'));
  try {
    const [{items},preferences]=await Promise.all([
      api(`/api/shopping-list?householdId=${encodeURIComponent(householdId)}&startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`),
      api('/api/shopping-preferences?householdId='+encodeURIComponent(householdId))]);
    if (!isCurrent()) return;
    const preferenceActions={startDate:start,endDate:end,
      searchFoods:async query=>(await api('/api/foods?q='+encodeURIComponent(query)+'&limit=30')).foods,
      save:async preference=>{await api('/api/shopping-preferences',{method:'PUT',body:JSON.stringify({householdId:state.household.id,...preference})});
        const y=window.scrollY;await refreshShopping();window.scrollTo(0,y);
        const feedback=$('#shopping-export-message');
        showMessage(feedback,preference.kind==='product'?(preference.purchaseFoodId?'Regroupement enregistré. Les besoins sont réunis sous le produit à acheter.':'Regroupement retiré.'):'Exclusion mise à jour.',true);
        if(preference.kind==='product'){
          const panel=$('.shopping-preferences-panel');if(panel)panel.open=true;
          feedback.scrollIntoView({block:'nearest',behavior:'smooth'});
        }
        await refreshDashboard();}};
    const preferencesPanel=shoppingPreferencesPanel(preferences,preferenceActions);
    if(!items.length){root.replaceChildren(preferencesPanel,emptyMessage('Aucun achat nécessaire sur cette période.'));return;}
    const buckets=new Map();
    for(const item of items){const id=item.store?.id??'none';if(!buckets.has(id))buckets.set(id,{store:item.store,items:[]});buckets.get(id).items.push(item);}
    const filter=$('#shopping-store-filter'),previous=filter.value;
    const sorted=[...buckets.entries()].sort((a,b)=>a[1].store&&b[1].store?a[1].store.label.localeCompare(b[1].store.label):a[1].store?-1:1);
    filter.replaceChildren(new Option('Tous les magasins','all'),...sorted.map(([id,bucket])=>new Option(bucket.store?.label??'Sans magasin',id)));
    filter.value=[...buckets.keys(),'all'].includes(previous)?previous:'all';
    const render=()=>{
      root.replaceChildren(preferencesPanel,...sorted.filter(([id])=>filter.value==='all'||filter.value===id).map(([id,bucket])=>{
        const section=document.createElement('section');section.className='shopping-store-card';
        const header=document.createElement('div');header.className='shopping-store-header';
        const heading=document.createElement('button');heading.type='button';heading.className='shopping-store-toggle';
        const remaining=bucket.items.filter(item=>!item.checked).length;
        heading.textContent=`${bucket.store?.label??'Sans magasin'} · ${remaining} produit${remaining>1?'s':''} à acheter`;
        const storeOpen=state.openShoppingStores.has(id);heading.setAttribute('aria-expanded',String(storeOpen));
        const itemsRoot=document.createElement('div');itemsRoot.className='shopping-store-items';itemsRoot.hidden=!storeOpen;
        heading.addEventListener('click',()=>{itemsRoot.hidden=!itemsRoot.hidden;heading.setAttribute('aria-expanded',String(!itemsRoot.hidden));
          if(itemsRoot.hidden)state.openShoppingStores.delete(id);else state.openShoppingStores.add(id);});
        const actions=document.createElement('div');actions.className='shopping-store-actions';
        if(bucket.store?.url){const link=document.createElement('a');link.href=bucket.store.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Site ↗';actions.append(link);}
        const lines=bucket.items.filter(item=>!item.checked).map(item=>`${item.name} — ${item.purchase.text}${item.purchase.detail?` (${item.purchase.detail})`:''}`);
        const copy=document.createElement('button');copy.type='button';copy.className='secondary';copy.textContent='Copier';copy.addEventListener('click',async()=>{
          try{await navigator.clipboard.writeText([bucket.store?.label??'Sans magasin',...lines].join('\n'));showMessage($('#shopping-export-message'),`Liste « ${bucket.store?.label??'Sans magasin'} » copiée.`,true);}
          catch{showMessage($('#shopping-export-message'),'Copie impossible ; utilise le téléchargement.');}
        });actions.append(copy);
        const download=document.createElement('button');download.type='button';download.className='secondary';download.textContent='Télécharger';download.addEventListener('click',()=>{
          const blob=new Blob([[bucket.store?.label??'Sans magasin',...lines].join('\n')],{type:'text/plain;charset=utf-8'});
          const anchor=document.createElement('a');anchor.href=URL.createObjectURL(blob);anchor.download=`courses-${(bucket.store?.label??'sans-magasin').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${start}-${end}.txt`;
          anchor.click();setTimeout(()=>URL.revokeObjectURL(anchor.href),1000);
        });actions.append(download);
        if(bucket.store?.homeAssistantEntityId){const ha=document.createElement('button');ha.type='button';ha.className='secondary';ha.textContent='Envoyer à Home Assistant';ha.addEventListener('click',async()=>{
          ha.disabled=true;
          try{const result=await api('/api/shopping-list/export/home-assistant',{method:'POST',body:JSON.stringify({householdId:state.household.id,storeId:id,startDate:start,endDate:end})});showMessage($('#shopping-export-message'),`${bucket.store.label} : ${result.added} ajouté(s), ${result.removed} retiré(s), ${result.skipped} déjà présent(s).`,true);}
          catch(error){const code=error.body?.error??error.message;showMessage($('#shopping-export-message'),code==='home-assistant-not-configured'?'Home Assistant doit être configuré côté serveur avant l’export.':`Export impossible : ${code}`);}finally{ha.disabled=false;}
        });actions.append(ha);}
        header.append(heading,actions);section.append(header,itemsRoot);
        for(const item of bucket.items){
          const row=document.createElement('div');row.className='shopping-item'+(item.checked?' checked':'');row.dataset.key=`${item.foodId}:${item.unitId}`;
          const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=item.checked;checkbox.setAttribute('aria-label','Masquer sans ajouter au stock : '+item.name);
          const main=document.createElement('div');main.className='shopping-item-main';
          const title=document.createElement('strong');title.className='shopping-item-title';title.textContent=item.name;
          const qty=document.createElement('span');qty.className='shopping-quantity';qty.textContent=item.purchase.text;
          const detail=document.createElement('small');detail.textContent=item.purchase.detail;
          const existing=state.ingredients.find(entry=>entry.foodId===item.foodId);
          const entry=item.entry??{kind:'native',label:item.unitId,quantity:item.quantity,multiplier:1,unitId:item.unitId,step:'any',gramsPerEntry:null,detail:''};
          const stockCount=entry.gramsPerEntry>0?(existing?.quantityG??0)/entry.gramsPerEntry:null;
          const stock=document.createElement('span');stock.className='shopping-stock-quantity';stock.textContent=stockCount!=null&&entry.label!=='g'?`Stock : ${formatQty(stockCount)} ${entry.label} (${formatQty(existing?.quantityG??0)} g)`:`Stock : ${formatQty(existing?.quantityG??0)} g`;
          const itemHeader=document.createElement('div');itemHeader.className='shopping-item-head';
          const itemToggle=document.createElement('button');itemToggle.type='button';itemToggle.className='shopping-item-toggle';
          detail.className='shopping-item-inline-need';itemToggle.append(title,detail);itemToggle.setAttribute('aria-label',`Détails et besoin pour ${item.name}`);
          const itemOpen=state.openShoppingProducts.has(row.dataset.key);main.hidden=!itemOpen;row.classList.toggle('is-open',itemOpen);
          itemToggle.setAttribute('aria-expanded',String(itemOpen));
          itemToggle.addEventListener('click',()=>{main.hidden=!main.hidden;row.classList.toggle('is-open',!main.hidden);
            itemToggle.setAttribute('aria-expanded',String(!main.hidden));
            if(main.hidden)state.openShoppingProducts.delete(row.dataset.key);else state.openShoppingProducts.add(row.dataset.key);});
          itemHeader.append(checkbox,itemToggle,qty,stock);
          const foodConfig=document.createElement('button');foodConfig.type='button';foodConfig.className='secondary shopping-food-config';foodConfig.textContent='Mesures';
          foodConfig.title='Configurer les équivalences en grammes de cet aliment';foodConfig.setAttribute('aria-label',`Configurer les conversions en grammes de ${item.name}`);
          foodConfig.addEventListener('click',()=>openFoodEditor(item.foodId,{fromShopping:true,shoppingUnitId:item.unitId}));itemHeader.append(foodConfig);
          if(item.recipes?.length){
            const recipeDetails=document.createElement('details');recipeDetails.className='shopping-recipes';
            const recipeSummary=document.createElement('summary');recipeSummary.textContent=`Dans ${item.recipes.length} recette${item.recipes.length===1?'':'s'}`;
            const recipeLinks=document.createElement('div');recipeLinks.className='shopping-recipe-links';
            for(const recipe of item.recipes){
              const link=document.createElement('button');link.type='button';link.className='text-link';link.textContent=recipe.name;
              link.setAttribute('aria-label',`Ouvrir la fiche de recette ${recipe.name}`);
              link.addEventListener('click',()=>showRecipeCard(recipe.id));recipeLinks.append(link);
            }
            recipeDetails.append(recipeSummary,recipeLinks);main.append(recipeDetails);
          }
          if(item.purchaseSources?.some(source=>source.foodId!==item.foodId)){
            const sources=document.createElement('details');sources.append(Object.assign(document.createElement('summary'),{textContent:'Aliments regroupés'}));
            for(const source of item.purchaseSources){const line=document.createElement('p');line.textContent=source.name+' : '+formatQty(source.quantity)+' '+source.unitId;sources.append(line);}main.append(sources);
          }
          const inventoryActions=document.createElement('div');inventoryActions.className='shopping-inventory-actions';
          const countStock=document.createElement('details');countStock.className='shopping-count-stock';
          const countSummary=document.createElement('summary');countSummary.textContent='Saisir le stock déjà présent';countStock.append(countSummary);
          const countForm=document.createElement('form');countForm.className='shopping-receipt-form';
          const countLabel=document.createElement('label');countLabel.textContent=`Quantité totale présente (${entry.label})`;
          const countQuantity=document.createElement('input');countQuantity.type='number';countQuantity.min='0';countQuantity.step='any';countQuantity.required=true;countQuantity.placeholder='Ex. 3';countLabel.append(countQuantity);
          const countButton=document.createElement('button');countButton.type='submit';countButton.className='secondary';countButton.textContent='Enregistrer le stock compté';
          const countHint=document.createElement('small');
          countHint.textContent=`Cette quantité remplace le stock actuel${existing?` (${stockCount!=null?formatQty(stockCount)+' '+entry.label:formatQty(existing.quantityG)+' g'})`:''}. ${entry.detail||'Conversion en grammes selon la fiche aliment.'}`;
          countForm.append(countLabel,countButton);countStock.append(countForm,countHint);
          countForm.addEventListener('submit',async event=>{
            event.preventDefault();if(!countForm.reportValidity()||!state.household)return;countButton.disabled=true;const countedQuantity=Number(countQuantity.value);
            try{const result=await api('/api/household-planning/ingredients/count',{method:'PUT',body:JSON.stringify({householdId:state.household.id,foodId:item.foodId,
              quantity:countedQuantity*entry.multiplier,unitId:entry.unitId,version:existing?.version??0})});
              const y=window.scrollY;await refreshShopping();window.scrollTo(0,y);await refreshDashboard();
              showMessage($('#shopping-export-message'),`${item.name} : stock compté à ${formatQty(countedQuantity)} ${entry.label} (${formatQty(result.quantityG)} g).`,true);
            }catch(error){const code=error.body?.error??error.message;
              showMessage($('#shopping-export-message'),code==='ingredient-conversion-missing'
                ?`Conversion en grammes manquante pour ${item.name}. Complète la fiche de l’aliment.`:code==='ingredient-stock-changed'
                  ?'Le stock a changé depuis l’ouverture de cette liste. Actualise-la avant de ressaisir la quantité.':shoppingPreferenceError(error));countButton.disabled=false;}
          });inventoryActions.append(countStock);
          const receipt=document.createElement('form');receipt.className='shopping-receipt-form';
          const receiptLabel=document.createElement('label');receiptLabel.textContent=`Quantité réellement achetée (${entry.label})`;
          const receiptQuantity=document.createElement('input');receiptQuantity.type='number';receiptQuantity.min=entry.step==='1'?'1':'0.00001';receiptQuantity.step=entry.step;receiptQuantity.required=true;
          receiptQuantity.value=String(entry.quantity);
          receiptLabel.append(receiptQuantity);
          const receiptButton=document.createElement('button');receiptButton.type='submit';receiptButton.className='primary';receiptButton.textContent='Valider l’achat et ajouter au stock';
          const receiptHint=document.createElement('small');receiptHint.textContent=entry.detail;
          receipt.append(receiptLabel,receiptButton,receiptHint);let receiptRequestId=null;
          receipt.addEventListener('submit',async event=>{
            event.preventDefault();if(!receipt.reportValidity()||!state.household)return;
            const enteredQuantity=Number(receiptQuantity.value),quantity=enteredQuantity*entry.multiplier;receiptRequestId??=newProductionRequestId();receiptButton.disabled=true;
            try{
              const result=await api('/api/household-planning/purchases',{method:'POST',body:JSON.stringify({householdId:state.household.id,foodId:item.foodId,quantity,unitId:entry.unitId,requestId:receiptRequestId})});
              receiptRequestId=null;const y=window.scrollY;await refreshShopping();window.scrollTo(0,y);await refreshDashboard();
              showMessage($('#shopping-export-message'),`${item.name} : +${formatQty(enteredQuantity)} ${entry.label} ajoutés au stock (${formatQty(result.quantityG)} g).`,true);
            }catch(error){const code=error.body?.error??error.message;
              showMessage($('#shopping-export-message'),code==='ingredient-conversion-missing'
                ?`Conversion en grammes manquante pour ${item.name}. Complète la fiche de l’aliment avant de valider cet achat.`:shoppingPreferenceError(error));
              receiptButton.disabled=false;
            }
          });inventoryActions.append(receipt);main.append(inventoryActions);
          const options=document.createElement('details');options.className='shopping-item-options';
          options.open=openDetails.has(row.dataset.key);
          const summary=document.createElement('summary');summary.textContent='Options de cette liste';options.append(summary);
          if(item.warning){const warning=document.createElement('p');warning.textContent=item.warning;options.append(warning);}
          const packLabel=document.createElement('label');packLabel.textContent=`Format de paquet existant (${item.unitId}, prioritaire)`;
          const pack=document.createElement('input');pack.type='number';pack.min='0.001';pack.step='any';pack.value=item.packageQuantity??'';pack.placeholder=`Ex. 500 ${item.unitId}`;pack.setAttribute('aria-label',`Format d’achat pour ${item.name}`);packLabel.append(pack);
          const groupLabel=document.createElement('label');groupLabel.textContent='Catégorie';
          const group=document.createElement('select');group.setAttribute('aria-label','Catégorie de '+item.name);
          for(const [key,label] of Object.entries(groupLabels))group.add(new Option(label,key));group.value=item.baseGroupId;
          groupLabel.append(group);
          const storeLabel=document.createElement('label');storeLabel.textContent='Magasin';
          const storeChoice=foodStoreSelect(item.store?.id??'',item.name);storeLabel.append(storeChoice);
          const purchaseForm=document.createElement('form');purchaseForm.className='shopping-purchase-form';
          const purchaseTitle=document.createElement('strong');purchaseTitle.textContent='Unité d’achat personnalisée';
          const purchaseHint=document.createElement('small');purchaseHint.textContent='Ex. 1 sachet couvre 500 g : une recette en cuillères sera convertie grâce au poids par cuillère renseigné dans la fiche aliment. Tu peux aussi définir l’unité habituelle dans Aliments → Modifier. Le besoin reste affiché en détail. Un format de paquet renseigné ici est prioritaire.';
          const rule=item.purchaseRule??item.purchaseRuleSuggestion??{};
          const singularLabel=document.createElement('label');singularLabel.textContent='Une unité achetée';
          const singular=document.createElement('input');singular.name='singularLabel';singular.maxLength=60;singular.required=true;singular.placeholder='Ex. tête d’ail';singular.value=rule.singularLabel??'';singularLabel.append(singular);
          const pluralLabel=document.createElement('label');pluralLabel.textContent='Plusieurs unités achetées';
          const plural=document.createElement('input');plural.name='pluralLabel';plural.maxLength=60;plural.required=true;plural.placeholder='Ex. têtes d’ail';plural.value=rule.pluralLabel??'';pluralLabel.append(plural);
          const coveredLabel=document.createElement('label');coveredLabel.textContent='Quantité couverte par une unité';
          const covered=document.createElement('input');covered.name='coveredQuantity';covered.type='number';covered.min='0.00001';covered.step='any';covered.required=true;covered.placeholder='Ex. 9';covered.value=rule.coveredQuantity??'';coveredLabel.append(covered);
          const unitLabel=document.createElement('label');unitLabel.textContent='Unité de cette quantité';
          const coveredUnit=document.createElement('select');coveredUnit.name='coveredUnitId';
          for(const [value,label] of [['g','g'],['kg','kg'],['ml','ml'],['l','l'],['piece','pièce'],['tsp','cuillère à café'],['tbsp','cuillère à soupe'],['cup','tasse']])coveredUnit.add(new Option(label,value));
          coveredUnit.value=rule.coveredUnitId??item.unitId;unitLabel.append(coveredUnit);
          const noteLabel=document.createElement('label');noteLabel.textContent='Précision facultative';
          const note=document.createElement('input');note.name='estimateNote';note.maxLength=160;note.placeholder='Ex. une racine pèse 50 à 80 g';note.value=rule.estimateNote??'';noteLabel.append(note);
          const purchaseActions=document.createElement('div');purchaseActions.className='shopping-purchase-actions';
          const saveRule=document.createElement('button');saveRule.type='submit';saveRule.className='secondary';saveRule.textContent='Enregistrer l’unité';purchaseActions.append(saveRule);
          if(item.purchaseRule){const removeRule=document.createElement('button');removeRule.type='button';removeRule.className='secondary';removeRule.textContent='Revenir à l’estimation par défaut';removeRule.addEventListener('click',async()=>{
            removeRule.disabled=true;
            try{await api(`/api/household-purchase-units?householdId=${encodeURIComponent(state.household.id)}&foodId=${encodeURIComponent(item.foodId)}`,{method:'DELETE'});const y=window.scrollY;await refreshShoppingList();window.scrollTo(0,y);showMessage($('#shopping-export-message'),'Unité d’achat personnalisée retirée.',true);}
            catch(error){showMessage($('#shopping-export-message'),'Réglage non retiré : '+(error.body?.error??error.message));removeRule.disabled=false;}
          });purchaseActions.append(removeRule);}
          purchaseForm.append(purchaseTitle,purchaseHint,singularLabel,pluralLabel,coveredLabel,unitLabel,noteLabel,purchaseActions);
          purchaseForm.addEventListener('submit',async event=>{
            event.preventDefault();if(!purchaseForm.reportValidity())return;saveRule.disabled=true;
            try{await api('/api/household-purchase-units',{method:'PUT',body:JSON.stringify({householdId:state.household.id,foodId:item.foodId,singularLabel:singular.value,pluralLabel:plural.value,coveredQuantity:Number(covered.value),coveredUnitId:coveredUnit.value,estimateNote:note.value})});const y=window.scrollY;await refreshShoppingList();window.scrollTo(0,y);showMessage($('#shopping-export-message'),`Unité d’achat enregistrée pour ${item.name}.`,true);}
            catch(error){showMessage($('#shopping-export-message'),'Réglage non enregistré : '+(error.body?.error??error.message));saveRule.disabled=false;}
          });
          const editProduct=document.createElement('button');editProduct.type='button';editProduct.className='secondary';editProduct.textContent='Ouvrir la fiche produit complète';
          editProduct.addEventListener('click',()=>openFoodEditor(item.foodId,{fromShopping:true,shoppingUnitId:item.unitId}));
          options.append(shoppingPreferenceControls(item,preferences,preferenceActions),editProduct);
          const save=async()=>{
            try{await api('/api/shopping-list/state',{method:'POST',body:JSON.stringify({householdId:state.household.id,foodId:item.foodId,unitId:item.unitId,startDate:start,endDate:end,groupId:group.value,checked:checkbox.checked,packageQuantity:pack.value===''?null:Number(pack.value)})});row.classList.toggle('checked',checkbox.checked);return true;}
            catch(error){showMessage($('#shopping-export-message'),'Liste non enregistrée : '+(error.body?.error??error.message));return false;}
          };
          const saveAndRefresh=async()=>{if(await save()){const y=window.scrollY;await refreshShoppingList();window.scrollTo(0,y);}};
          checkbox.addEventListener('change',saveAndRefresh);
          pack.addEventListener('change',saveAndRefresh);
          group.addEventListener('change',saveAndRefresh);
          storeChoice.addEventListener('change',async()=>{
            storeChoice.disabled=true;
            try{await saveFoodStoreSelection([item.foodId],storeChoice.value||null);await refreshFoodStores();await refreshShoppingList();}
            catch(error){showMessage($('#shopping-export-message'),'Magasin non enregistré : '+(error.body?.error??error.message));storeChoice.value=item.store?.id??'';storeChoice.disabled=false;}
          });
          main.append(options);row.append(itemHeader,main);itemsRoot.append(row);
        }
        return section;
      }));
    };
    filter.onchange=render;render();
  } catch(error) {
    if (isCurrent()) root.replaceChildren(emptyMessage('Liste indisponible : '+(error.body?.error ?? error.message)));
  }
}
$('#routines-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const routines=$$('#routine-list .routine-row').map(row=>({routineId:row.dataset.routineId,frequency:$('select',row).value,nextDate:$('input',row).value}));
  try{await api('/api/household-planning/routines',{method:'PUT',body:JSON.stringify({householdId:state.household.id,routines})});await refreshShopping();showMessage($('#routines-message'),'Planning enregistré.',true);}
  catch(error){showMessage($('#routines-message'),'Enregistrement impossible : '+(error.body?.error??error.message));}
});
let pendingProduction = null;
$('#production-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,button=$('button[type="submit"]',form) ?? $('button.primary',form);
  if (button.disabled || !state.household) return;
  const payload={householdId:state.household.id,recipeId:form.elements.recipeId.value,producedOn:form.elements.producedOn.value,quantity:Number(form.elements.quantity.value),storage:form.elements.storage.value,note:form.elements.note.value,...productionPeriod(form)};
  const fingerprint=JSON.stringify(payload);
  if(pendingProduction?.fingerprint!==fingerprint) pendingProduction={fingerprint,requestId:newProductionRequestId()};
  button.disabled=true;
  try{
    const chosen=await chooseRecipeCombination(state.recipes.find(r=>r.id===payload.recipeId));if(!chosen)return;payload.recipeId=chosen.id;
    const resolvedFingerprint=JSON.stringify(payload);if(pendingProduction?.fingerprint!==resolvedFingerprint)pendingProduction={fingerprint:resolvedFingerprint,requestId:newProductionRequestId()};
    const {lot}=await api('/api/household-planning/production',{method:'POST',body:JSON.stringify({...payload,requestId:pendingProduction.requestId})});
    pendingProduction=null;form.reset();setProductionPeriod(form,null);form.elements.producedOn.value=localDateValue();
    const deductions=(lot.deductions??[]).map(item=>`${item.name} : −${formatQty(item.usedG)} g`).join(' · ');
    const warnings=(lot.stockWarnings??[]).map(item=>`${item.name} : ${formatQty(item.quantity)} ${item.unitId}`).join(' · ');
    const message=$('#production-message');
    showMessage(message,'Production ajoutée au stock.'+(deductions?' Ingrédients déduits : '+deductions:'')+(warnings?' Stocks à régulariser : '+warnings:''),true);
    if(lot.id)message.append(' ',productionStockLink(lot.id));
    await refreshShopping();await refreshDashboard();await refreshCalendar();
  } catch(error){
    const body=error.body??{};
    const messages={
      'invalid-production-period':'Choisis une plage de menus valide (63 jours maximum).',
      'prepared-component-insufficient':'Prépare d’abord '+body.name+' : '+formatQty(body.requiredQuantity)+' '+body.unitId+' nécessaires, '+formatQty(body.availableQuantity)+' disponibles.',
      'ingredient-stock-insufficient':`Stock insuffisant pour ${body.name} : ${formatQty(body.requiredG)} g nécessaires, ${formatQty(body.availableG)} g disponibles. Vérifie ton inventaire.`,
      'ingredient-conversion-missing':`Conversion en grammes manquante pour ${body.name}. Complète la fiche de l’aliment.`,
      'production-request-conflict':'Cette tentative a déjà été enregistrée avec d’autres valeurs. Actualise les stocks avant de réessayer.',
      'production-request-cancelled':'Ce lot a été annulé. Actualise la page avant de saisir une nouvelle production.',
    };
    showMessage($('#production-message'),messages[body.error]??'Production non enregistrée : '+(body.error??error.message));
  } finally {button.disabled=false;}
});
$('#refresh-shopping').addEventListener('click',refreshShoppingList);
function resetOrderLinkForm(){
  const form=$('#order-link-form');state.editingOrderLinkId=null;form.reset();form.querySelector('button[type="submit"]').textContent='Ajouter le magasin';$('#cancel-order-link-edit').classList.add('hidden');
}
$('#cancel-order-link-edit').addEventListener('click',()=>{resetOrderLinkForm();$('#order-link-message').textContent='';});
$('#order-link-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;
  const editing=state.editingOrderLinkId,existing=(state.orderLinks??[]).find(item=>item.id===editing);
  const payload={householdId:state.household.id,label:form.elements.label.value,url:form.elements.url.value,...(editing?{id:editing,homeAssistantEntityId:existing?.homeAssistantEntityId??null}:{})};
  try{await api('/api/household-order-links',{method:'POST',body:JSON.stringify(payload)});resetOrderLinkForm();showMessage($('#order-link-message'),editing?'Magasin modifié.':'Magasin ajouté.',true);await refreshOrderLinks();await refreshFoodStores();await refreshShoppingList();}
  catch(error){showMessage($('#order-link-message'),`${editing?'Modification':'Ajout'} impossible : `+(error.body?.error??error.message));}
  finally{button.disabled=false;}
});
$('#production-form').elements.recipeId.addEventListener('change', event => { const recipe=state.recipes.find(item=>item.id===event.target.value); if(recipe){$('#production-form').elements.quantity.value=recipe.yield.amount;setProductionPeriod($('#production-form'),state.preparationScopes?.get(recipe.id));} });
$('#extra-production-recipe').addEventListener('change',event=>{
  const recipe=state.recipes.find(item=>item.id===event.target.value);
  if(!recipe)return;
  const select=$('#production-form').elements.recipeId;
  if(![...select.options].some(option=>option.value===recipe.id))select.add(new Option(recipe.name,recipe.id));
  select.value=recipe.id;select.dispatchEvent(new Event('change'));
});


function newProductionRequestId() {
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
const ingredientSearch = $('#ingredient-search');
const ingredientFood = $('#ingredient-food');
const ingredientReceipt = $('#ingredient-receipt-form');
const ingredientCount = $('#ingredient-stock-form');
const ingredientEdit = $('#ingredient-edit-details');
let selectedIngredient = null;
let ingredientSearchSequence = 0, ingredientSelectionSequence = 0, ingredientSearchTimer;
let pendingIngredientReceipt = null;
let ingredientStockRead = 0;

function renderSelectedIngredient() {
  const item = selectedIngredient;
  const selection = $('#ingredient-selection');
  selection.hidden = !item || item.householdId !== state.household?.id;
  if (selection.hidden) return;
  const stock = state.ingredients.find(row => row.foodId === item.foodId);
  $('#ingredient-selected-name').textContent = stock?.name ?? item.name;
  $('#ingredient-selected-stock').textContent =
    (item.sourceName ? 'Achats pour « '+item.sourceName+' » regroupés ici. ' : '') +
    (stock ? 'Stock actuel : ' + formatQty(stock.quantityG) + ' g.' : 'Stock non suivi. Le premier achat crée le suivi.');
}

function fillIngredientCount() {
  const item = state.ingredients.find(row => row.foodId === selectedIngredient?.foodId);
  ingredientCount.dataset.version = String(item?.version ?? 0);
  const fields = ingredientCount.elements;
  fields.quantityG.value = item && item.quantityG >= 0 ? item.quantityG : '';
  for (const field of ['minimumG','targetG','leadDays']) fields[field].value = item?.[field] ?? 0;
  showMessage($('#ingredient-message'),'');
}

async function selectIngredient(foodId,name,{focus=null}={}) {
  const sequence = ++ingredientSelectionSequence;
  const householdId = state.household?.id;
  selectedIngredient = null;
  ingredientEdit.open = false;
  renderSelectedIngredient();
  const message = $('#ingredient-search-message');
  showMessage(message,'');
  if (!foodId || !householdId) return;
  showMessage(message,'Chargement du produit…');
  const preferences = await api('/api/shopping-preferences?householdId='+encodeURIComponent(householdId)).catch(()=>null);
  if (sequence !== ingredientSelectionSequence || householdId !== state.household?.id) return;
  const mapping = preferences?.mappings.find(row => row.foodId === foodId);
  selectedIngredient = {
    householdId, foodId:mapping?.purchaseFoodId ?? foodId,
    name:mapping?.purchaseName ?? name, sourceName:mapping ? name : null,
  };
  ingredientReceipt.reset();
  ingredientReceipt.elements.unitId.value = mapping?.targetUnitId ?? 'g';
  showMessage($('#ingredient-receipt-message'),'');
  fillIngredientCount();
  renderSelectedIngredient();
  showMessage(message,preferences ? '' : 'Regroupements d’achat temporairement indisponibles.');
  if (focus === 'count') {
    ingredientEdit.open = true;
    ingredientCount.elements.quantityG.focus();
  } else if (focus === 'receipt') ingredientReceipt.elements.quantity.focus();
}

ingredientSearch.addEventListener('input', () => {
  const query = ingredientSearch.value.trim(), sequence = ++ingredientSearchSequence;
  const householdId = state.household?.id;
  clearTimeout(ingredientSearchTimer);
  void selectIngredient(null);
  ingredientFood.disabled = true;
  ingredientFood.replaceChildren(new Option(query.length < 2 ? 'Saisis au moins deux caractères' : 'Recherche…',''));
  if (query.length < 2 || !householdId) return;
  ingredientSearchTimer = setTimeout(async () => {
    try {
      const {foods} = await api('/api/foods?q='+encodeURIComponent(query)+'&limit=30');
      if (sequence !== ingredientSearchSequence || householdId !== state.household?.id) return;
      ingredientFood.replaceChildren(new Option(foods.length ? 'Choisir un aliment…' : 'Aucun aliment trouvé',''),
        ...foods.map(food => new Option(food.brand ? food.name+' · '+food.brand : food.name,food.id)));
      ingredientFood.disabled = !foods.length;
    } catch {
      if (sequence === ingredientSearchSequence && householdId === state.household?.id) {
        ingredientFood.replaceChildren(new Option('Recherche indisponible',''));
        showMessage($('#ingredient-search-message'),'La recherche n’a pas abouti. Réessaie.');
      }
    }
  },180);
});

ingredientFood.addEventListener('change', () => void selectIngredient(ingredientFood.value,ingredientFood.selectedOptions[0]?.textContent));
ingredientEdit.addEventListener('toggle', () => { if (ingredientEdit.open) fillIngredientCount(); });
$('#ingredient-open-food').addEventListener('click', () => {
  if (selectedIngredient && selectedIngredient.householdId === state.household?.id)
    void openFoodEditor(selectedIngredient.foodId,{fromShopping:true});
});

function filterIngredientStock(items,mode,query) {
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr');
  const words = normalize(query).trim().split(/\s+/);
  const statuses = {
    negative:item=>item.quantityG<0, empty:item=>item.quantityG===0, positive:item=>item.quantityG>0,
    order:item=>item.alert, shortage:item=>item.quantityG>=0 && item.projectedG<0, incomplete:item=>item.complete===false,
  };
  return items.filter(item => {
    const name = normalize(item.name);
    return words.every(word => name.includes(word)) && (statuses[mode]?.(item) ?? true);
  });
}

async function refreshIngredientStockAfterCount(householdId) {
  const stockRead = ++ingredientStockRead;
  const {ingredients} = await api('/api/household-planning?householdId='+encodeURIComponent(householdId),
    {signal:AbortSignal.timeout(30000)});
  if (state.household?.id !== householdId || stockRead !== ingredientStockRead) return;
  state.ingredients = ingredients ?? [];
  renderIngredientStock(state.ingredients,{keepPosition:true});
  renderSelectedIngredient();
}

function createIngredientInlineCount(foodId, householdId) {
  const form = document.createElement('form');
  form.className = 'ingredient-inline-count';
  const label = document.createElement('label');
  label.textContent = 'Quantité présente (g)';
  const quantity = document.createElement('input');
  Object.assign(quantity,{name:'quantity',type:'number',required:true,min:'0',max:'100000000',step:'any'});
  label.append(quantity);
  const save = document.createElement('button');
  Object.assign(save,{type:'submit',className:'secondary',textContent:'Enregistrer'});
  const message = document.createElement('p');
  message.className = 'form-message';
  message.setAttribute('role','status');
  form.append(label,save,message);
  quantity.addEventListener('input',()=>{
    form.dataset.dirty = 'true';
    showMessage(message,'');
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (save.disabled || !form.reportValidity() || state.household?.id !== householdId) return;
    if (form.dataset.dirty !== 'true') return;
    const payload = {householdId,foodId,quantity:quantity.valueAsNumber,unitId:'g',version:Number(form.dataset.version)};
    save.disabled = quantity.readOnly = true;
    showMessage(message,'Enregistrement…');
    try {
      const result = await api('/api/household-planning/ingredients/count',{method:'PUT',body:JSON.stringify(payload)});
      if (state.household?.id !== householdId) return;
      form.dataset.dirty = 'false';
      form.dataset.version = result.version;
      quantity.value = String(result.quantityG);
      const stockMessage = $('#ingredient-stock-count-status');
      showMessage(stockMessage,'');
      const name = state.ingredients.find(row=>row.foodId===foodId)?.name;
      await refreshIngredientStockAfterCount(householdId).then(()=>{
        showMessage(message,'Quantité enregistrée.',true);
        if (!form.isConnected && name && state.household?.id === householdId) {
          showMessage(stockMessage,name+' · '+formatQty(result.quantityG)+' g enregistrés.',true);
        }
      },()=>showMessage(message,'Quantité enregistrée. Actualise les courses pour voir les prévisions à jour.',true));
      if (state.household?.id === householdId) {
        void Promise.allSettled([refreshShoppingList({keepListVisible:true}),refreshDashboard()]);
      }
    } catch (error) {
      if (state.household?.id !== householdId) return;
      if (error.body?.error === 'ingredient-stock-changed') {
        form.dataset.dirty = 'false';
        await refreshIngredientStockAfterCount(householdId).then(
          ()=>showMessage(message,'Le stock a changé. Vérifie la quantité affichée et saisis à nouveau ton comptage.'),
          ()=>showMessage(message,'Le stock a changé. Actualise les courses avant de réessayer.')
        );
      } else {
        showMessage(message,shoppingPreferenceError(error));
      }
    } finally {
      save.disabled = quantity.readOnly = false;
    }
  });
  return form;
}

function renderIngredientStock(items,{keepPosition=false}={}) {
  const root = $('#ingredient-stock-list');
  const householdId = state.household?.id;
  const previous = new Map(root.dataset.householdId === householdId
    ? [...root.children].filter(card=>card.dataset.foodId).map(card=>[card.dataset.foodId,card]) : []);
  root.dataset.householdId = householdId ?? '';
  const visible = filterIngredientStock(items,$('#ingredient-stock-filter').value,$('#ingredient-stock-query').value);
  const focus = document.activeElement;
  const focusedCard = focus?.closest('.stock-row');
  const focusedId = focusedCard?.dataset.foodId;
  const restoreFocus = previous.get(focusedId) === focusedCard && !!focusedCard;
  const visibleIds = new Set(visible.map(item=>item.foodId));
  const anchor = keepPosition && [...previous.values()].find(card=>{
    const rect = card.getBoundingClientRect();
    return visibleIds.has(card.dataset.foodId) && rect.bottom > 0 && rect.top < window.innerHeight;
  });
  const anchorTop = anchor && anchor.getBoundingClientRect().top;
  const previousIds = [...previous.keys()];
  $('#ingredient-stock-summary').textContent = visible.length+' sur '+items.length+' produits suivis';
  if (!visible.length) {
    root.replaceChildren(emptyMessage(items.length ? 'Aucun produit ne correspond à ces filtres.' : 'Aucun produit suivi. Recherche un aliment pour saisir son stock ou un achat.'));
    if (restoreFocus) $('#ingredient-stock-filter').focus();
    return;
  }
  root.replaceChildren(...visible.map(item=>{
    const card=document.createElement('article');card.className='stock-row';
    card.dataset.foodId = item.foodId;
    const previousCard = previous.get(item.foodId);
    const form = previousCard?.querySelector('.ingredient-inline-count') ?? createIngredientInlineCount(item.foodId,householdId);
    const quantity = form.elements.quantity;
    quantity.setAttribute('aria-label','Quantité présente de '+item.name+' (g)');
    if (form.dataset.dirty !== 'true') {
      form.dataset.version = item.version;
      quantity.value = item.quantityG >= 0 ? String(item.quantityG) : '';
    }
    const name=document.createElement('strong');name.textContent=item.name;
    const tag=document.createElement('span');tag.className=item.quantityG<0||item.alert?'warning-tag':'stock-status';
    tag.textContent=item.quantityG<0?'Stock négatif':item.alert?'À commander':item.quantityG===0?'Épuisé':'En stock';
    const detail=document.createElement('p');
    detail.textContent='Stock : '+formatQty(item.quantityG)+' g · minimum : '+formatQty(item.minimumG)+' g · cible : '+formatQty(item.targetG)+' g';
    const forecast=document.createElement('p');
    forecast.textContent='Besoins sous '+item.leadDays+' j : '+formatQty(item.neededG)+' g · restant estimé : '+formatQty(item.projectedG)+' g';
    if(!item.complete)forecast.textContent+=' · estimation incomplète';
    if(item.orderG>0){
      const order=document.createElement('b');order.className='warning-tag';order.textContent='Commande suggérée : '+formatQty(item.orderG)+' g';
      forecast.append(' · ',order);
    }
    const actions=document.createElement('div');actions.className='ingredient-row-actions';
    for (const [label,focus] of [['Saisir un achat','receipt'],['Modifier les seuils','count']]) {
      const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=label;
      button.addEventListener('click',()=>{
        clearTimeout(ingredientSearchTimer);ingredientSearchSequence++;
        ingredientSearch.value=item.name;
        ingredientFood.disabled=false;ingredientFood.replaceChildren(new Option(item.name,item.foodId,true,true));
        void selectIngredient(item.foodId,item.name,{focus});
      });
      actions.append(button);
    }
    card.append(name,' · ',tag,detail,form,forecast,actions);
    if(item.movements?.length){
      const history=document.createElement('details');history.className='stock-movement-history';
      history.open = previousCard?.querySelector('.stock-movement-history')?.open ?? false;
      const summary=document.createElement('summary');summary.textContent='Derniers mouvements';history.append(summary);
      const reasons={inventory:'Inventaire corrigé',purchase:'Achat validé',production:'Production enregistrée',
        'production-cancelled':'Production annulée','meal-preparation':'Repas préparé','meal-preparation-cancelled':'Préparation annulée'};
      for(const movement of item.movements){
        const line=document.createElement('p');
        const source=movement.sourceQuantity!=null?' · '+formatQty(movement.sourceQuantity)+' '+movement.sourceUnitId:'';
        line.textContent=(reasons[movement.reason]??movement.reason)+' : '+(movement.deltaG>=0?'+':'')+formatQty(movement.deltaG)+' g'+source;
        history.append(line);
      }
      card.append(history);
    }
    return card;
  }));
  if (anchor) {
    const current = [...root.children].find(card=>card.dataset.foodId === anchor.dataset.foodId);
    window.scrollBy({top:current.getBoundingClientRect().top - anchorTop,behavior:'instant'});
  }
  if (restoreFocus) {
    const nextId = focusedId && visibleIds.has(focusedId) ? focusedId
      : previousIds.slice(previousIds.indexOf(focusedId)+1).find(id=>visibleIds.has(id));
    const nextCard = [...root.children].find(card=>card.dataset.foodId === nextId) ?? root.lastElementChild;
    const target = focus.isConnected && !focus.disabled ? focus : nextCard.querySelector('.ingredient-inline-count input');
    target?.focus({preventScroll:true});
  }
}

$('#ingredient-stock-query').addEventListener('input',()=>renderIngredientStock(state.ingredients));
$('#ingredient-stock-filter').addEventListener('change',()=>renderIngredientStock(state.ingredients));

ingredientReceipt.addEventListener('submit',async event=>{
  event.preventDefault();
  const selected = selectedIngredient, form = event.currentTarget, button = $('button[type="submit"]',form);
  if (!selected || selected.householdId !== state.household?.id || button.disabled || !form.reportValidity()) return;
  const payload = {householdId:selected.householdId,foodId:selected.foodId,
    quantity:Number(form.elements.quantity.value),unitId:form.elements.unitId.value};
  const fingerprint = JSON.stringify(payload);
  if (pendingIngredientReceipt?.fingerprint !== fingerprint)
    pendingIngredientReceipt = {fingerprint,requestId:newProductionRequestId()};
  button.disabled = form.elements.quantity.disabled = form.elements.unitId.disabled = true;
  try {
    const result = await api('/api/household-planning/purchases',{method:'POST',
      body:JSON.stringify({...payload,requestId:pendingIngredientReceipt.requestId})});
    pendingIngredientReceipt = null;
    if (selectedIngredient === selected) {
      form.elements.quantity.value = '';
      showMessage($('#ingredient-receipt-message'),selected.name+' : +'+formatQty(result.quantityG)+' g ajoutés au stock.',true);
    }
    if (state.household?.id === selected.householdId) await Promise.allSettled([refreshShopping(),refreshDashboard()]);
  } catch(error) {
    if (selectedIngredient === selected) showMessage($('#ingredient-receipt-message'),error.body?.error==='ingredient-conversion-missing'
      ? 'Équivalence en grammes manquante. Choisis des grammes ou complète la fiche aliment.'
      : shoppingPreferenceError(error));
  } finally { button.disabled = form.elements.quantity.disabled = form.elements.unitId.disabled = false; }
});

ingredientCount.addEventListener('submit',async event=>{
  event.preventDefault();
  const selected = selectedIngredient, form = event.currentTarget, button = $('button[type="submit"]',form);
  if (!selected || selected.householdId !== state.household?.id || button.disabled || !form.reportValidity()) return;
  const payload={householdId:selected.householdId,foodId:selected.foodId,version:Number(form.dataset.version)};
  for(const field of ['quantityG','minimumG','targetG','leadDays'])payload[field]=Number(form.elements[field].value);
  const message=$('#ingredient-message');
  if(payload.targetG<payload.minimumG){showMessage(message,'Le stock cible doit être au moins égal au minimum.');return;}
  button.disabled=true;
  try{
    await api('/api/household-planning/ingredients',{method:'PUT',body:JSON.stringify(payload)});
    if(state.household?.id===selected.householdId)await Promise.allSettled([refreshShopping(),refreshDashboard()]);
    if(selectedIngredient===selected){
      fillIngredientCount();
      showMessage(message,'Stock compté enregistré.',true);
    }
  }catch(error){
    if (selectedIngredient===selected) showMessage(message,error.body?.error==='ingredient-stock-changed'
      ? 'Le stock a changé. Actualise les courses, puis referme et rouvre l’inventaire.'
      : shoppingPreferenceError(error));
  }finally{button.disabled=false;}
});

function localDateValue() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function refreshPeople() {
  const list = $('#people-list');
  if (!state.household) { list.replaceChildren(emptyMessage('Crée d’abord un foyer.')); return; }
  list.replaceChildren(emptyMessage('Chargement des profils…'));
  try {
    const { people } = await api(`/api/people?householdId=${encodeURIComponent(state.household.id)}`);
    state.people = people;
    list.replaceChildren(...(people.length ? people.filter(person=>!state.account||state.account.role==='manager'||person.id===state.account.personId).map(profileCard) : [emptyMessage('Aucun profil pour le moment. Ajoute les personnes à planifier.')]));
  } catch (error) {
    list.replaceChildren(emptyMessage(`Profils indisponibles : ${error.body?.error ?? error.message}`));
  }
}

function breakfastDrinkPreference(person) {
  const householdId=state.household.id;
  const section=document.createElement('details'), heading=document.createElement('summary');
  const form=document.createElement('form'), label=document.createElement('label'), select=document.createElement('select');
  const save=document.createElement('button'), status=document.createElement('p');
  section.className='breakfast-drink-preference';
  heading.textContent='Boisson du petit-déjeuner';
  label.textContent='Boisson par défaut';
  select.add(new Option('Aucune boisson par défaut',''));
  label.append(select);
  save.type='submit';save.className='secondary';save.textContent='Enregistrer la boisson';
  save.disabled=select.disabled=true;
  status.className='form-message';status.setAttribute('role','status');
  form.append(label,save,status);section.append(heading,form);
  let loaded=false, loading=false;
  section.addEventListener('toggle',async()=>{
    if(!section.open||loaded||loading)return;
    loading=true;
    showMessage(status,'Chargement…');
    try{
      const {drinks}=await api('/api/breakfast-drinks?householdId='+encodeURIComponent(householdId));
      if(state.household?.id!==householdId)return;
      for(const drink of drinks)select.add(new Option(drink.name,drink.id));
      const available=drinks.some(drink=>drink.id===person.breakfastDrinkRecipeId);
      select.value=available?person.breakfastDrinkRecipeId:'';
      showMessage(status,person.breakfastDrinkRecipeId&&!available?'La boisson enregistrée est indisponible. Tu peux en choisir une autre.':'');
      loaded=true;save.disabled=select.disabled=false;
    }catch{
      showMessage(status,'Boissons indisponibles. Referme cette section et rouvre-la pour réessayer.');
    }finally{loading=false;}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(save.disabled||state.household?.id!==householdId)return;
    save.disabled=select.disabled=true;
    try{
      const result=await api('/api/people/'+person.id+'/breakfast-drink',{method:'POST',
        body:JSON.stringify({householdId,recipeId:select.value||null})});
      if(state.household?.id!==householdId)return;
      person.breakfastDrinkRecipeId=result.breakfastDrinkRecipeId;
      const current=state.people.find(entry=>entry.id===person.id);
      if(current)current.breakfastDrinkRecipeId=result.breakfastDrinkRecipeId;
      showMessage(status,'Préférence enregistrée pour les prochains petits-déjeuners.',true);
    }catch(error){
      showMessage(status,error.body?.error==='breakfast-drink-unavailable'?'Cette boisson est devenue indisponible. Choisis-en une autre.':'Impossible d’enregistrer la préférence.');
    }finally{save.disabled=select.disabled=false;}
  });
  return section;
}

async function refreshProfileViews(){
  await refreshPeople();
  await Promise.all([refreshCalendar(),refreshDashboard(),refreshProteinSettings(),refreshServingCaps()]);
  updateMealRatiosPreview();
}

function profileManagement(person) {
  const panel=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent='Gérer le profil';panel.append(heading);
  const form=document.createElement('form');form.className='form-grid';
  const field=(labelText,type,value)=>{
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=labelText;input.type=type;input.value=value??'';label.append(input);form.append(label);return input;
  };
  const displayName=field('Nom affiché','text',person.displayName);displayName.required=true;displayName.maxLength=80;
  const birthDate=field('Date de naissance','date',person.birthDate?.slice(0,10));
  const label=document.createElement('label'),active=document.createElement('select');label.textContent='Participation aux nouveaux menus';
  active.add(new Option('Actif','yes'));active.add(new Option('Archivé / inactif','no'));active.value=person.active===false?'no':'yes';label.append(active);form.append(label);
  const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Enregistrer le profil';
  const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Supprimer le profil';
  const note=document.createElement('p');note.className='muted';note.textContent='Un profil inutilisé est supprimé définitivement. Si le profil est lié à un compte ou possède un historique, il est archivé et ses données sont conservées.';
  form.append(save,remove);panel.append(form,note);
  const message=$('#people-message'),householdId=state.household.id;
  const endpoint='/api/accounts/profiles/'+person.id;
  async function change(method,body){
    if(state.household?.id!==householdId)return;
    save.disabled=remove.disabled=true;
    try{
      const result=await api(endpoint,{method,...(body?{body:JSON.stringify(body)}:{})});
      if(state.household?.id!==householdId)return;
      await refreshProfileViews();
      showMessage(message,method==='DELETE'?(result.deleted?'Profil supprimé définitivement.':'Profil archivé. Son historique et les éventuels comptes associés sont conservés.'):'Profil enregistré.',true);
    }catch(error){showMessage(message,'Modification impossible : '+accountMessage(error));}
    finally{save.disabled=remove.disabled=false;}
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!form.reportValidity())return;
    void change('PUT',{displayName:displayName.value,birthDate:birthDate.value,active:active.value==='yes'});
  });
  remove.addEventListener('click',()=>{
    if(confirm('Supprimer « '+person.displayName+' » ? Sans historique ni compte associé, la suppression sera définitive. Sinon le profil sera archivé.'))void change('DELETE');
  });
  return panel;
}

function profileCard(person) {
  const card = document.createElement('details'); card.className = 'profile-card';
  const heading = document.createElement('summary'); heading.className = 'profile-card-heading';
  const title = document.createElement('h3'); title.textContent = person.displayName+(person.active===false?' · Archivé':'');
  const current=effectiveNutritionProfile(person,localDateValue());
  const currentGoal=effectiveDatedEntry(person.weightGoalHistory,localDateValue());
  const overview=document.createElement('span');overview.className='muted';
  const age=ageAtDate(person.birthDate,localDateValue());
  overview.textContent=[age==null?'Âge inconnu':`${age} ans`,current?.dailyEnergyKcal ? `${format(current.dailyEnergyKcal)} kcal/j` : 'Besoin à renseigner',current?.heightCm ? `${format(current.heightCm)} cm` : null,person.weightHistory[0]?.weightKg ? `${format(person.weightHistory[0].weightKg)} kg mesurés` : null,currentGoal?`${format(currentGoal.comfortableWeightKg)} kg poids de forme`:null].filter(Boolean).join(' · ');
  heading.append(title,overview);card.append(heading);
  const birth = document.createElement('p'); birth.className = 'muted'; birth.textContent = person.birthDate ? `Né(e) le ${displayDate(person.birthDate.slice(0,10))}` : 'Date de naissance non renseignée';card.append(birth);
  if(state.account?.role==='manager')card.append(profileManagement(person));
  card.append(breakfastDrinkPreference(person));
  renderNutritionGoals(card,person,{api,householdId:state.household.id,today:localDateValue(),onSaved:async()=>{await refreshPeople();const settings=await api(`/api/serving-caps?householdId=${encodeURIComponent(state.household.id)}`);state.servingCaps=settings.caps??{};state.commonProteinG=settings.commonProteinG??COMMON_PROTEIN_G;}});
  const histories = document.createElement('div'); histories.className = 'profile-histories';
  const weights = document.createElement('section'); const weightTitle = document.createElement('h4'); weightTitle.textContent = 'Historique du poids'; weights.append(weightTitle);
  if (!person.weightHistory.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'Aucun relevé saisi.'; weights.append(empty); }
  else {
    const list = document.createElement('ul');
    for (const item of person.weightHistory.slice(0, 12)) { const row = document.createElement('li'); row.textContent = `${item.measuredOn} · ${format(item.weightKg)} kg`; list.append(row); }
    weights.append(list);
  }
  const history = document.createElement('section'); const historyTitle = document.createElement('h4'); historyTitle.textContent = 'Historique du profil'; history.append(historyTitle);
  if (!person.profileHistory.length) { const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'Taille, activité et besoin quotidien encore non renseignés.'; history.append(empty); }
  else {
    const list = document.createElement('ul');
    for (const item of person.profileHistory.slice(0, 12)) {
      const details = [item.heightCm == null ? null : `${format(item.heightCm)} cm`, item.activityLevel, item.dailyEnergyKcal == null ? null : `${format(item.dailyEnergyKcal)} kcal/j (${item.dailyEnergyOrigin})`, item.dailyEnergyMethod].filter(Boolean).join(' · ');
      const row = document.createElement('li'); const ageThen=ageAtDate(person.birthDate,item.effectiveFrom);row.textContent = `${item.effectiveFrom} · ${ageThen==null?'âge inconnu':`${ageThen} ans`} · révision ${item.revisionOrder??1} · ${details || 'Aucune donnée saisie'}`; list.append(row);
    }
    history.append(list);
  }
  const goals=document.createElement('section');goals.append(Object.assign(document.createElement('h4'),{textContent:'Historique des objectifs de poids'}));
  if(!person.weightGoalHistory?.length){const empty=document.createElement('p');empty.className='muted';empty.textContent='Aucun poids de forme choisi.';goals.append(empty);}
  else{const list=document.createElement('ul');for(const item of person.weightGoalHistory){const row=document.createElement('li'),ageThen=ageAtDate(person.birthDate,item.effectiveFrom);row.textContent=`${item.effectiveFrom} · ${ageThen==null?'âge inconnu':`${ageThen} ans`} · révision ${item.revisionOrder} · poids de forme ${format(item.comfortableWeightKg)} kg${item.interimTargetKg==null?'':` · étape ${format(item.interimTargetKg)} kg`}${item.effectiveFrom>localDateValue()?' · futur':''}`;list.append(row);}goals.append(list);}
  histories.append(weights, goals, history); card.append(histories); return card;
}

let foodsRequest=0,currentFoodPageIds=[],bulkDeleteIds=[],bulkDeleteDeletableIds=[],bulkDeleteProtectedCount=0;
function updateFoodSelectionUi(){
  const count=state.selectedFoodIds.size,pageIds=currentFoodPageIds.map(id=>id.toLowerCase()),selectedOnPage=pageIds.filter(id=>state.selectedFoodIds.has(id)).length;
  $('#food-selection-count').textContent=count?`${count.toLocaleString('fr-FR')} aliment${count===1?'':'s'} sélectionné${count===1?'':'s'}`:'Aucun aliment sélectionné';
  $('#clear-food-selection').disabled=!count;$('#bulk-delete-foods').disabled=!count;$('#bulk-edit-foods').disabled=!count;
  $('#food-selection-actions').classList.toggle('hidden',!count);
  const page=$('#select-food-page');page.checked=pageIds.length>0&&selectedOnPage===pageIds.length;page.indeterminate=selectedOnPage>0&&selectedOnPage<pageIds.length;
}
async function refreshFoods() {
  const request=++foodsRequest;
  const params = new URLSearchParams({ limit: String(state.limit), offset: String(state.offset) });
  if (state.query) params.set('q', state.query);
  if (state.foodCategory) params.set('category', state.foodCategory);
  if (state.missingField) params.set('missingField', state.missingField);
  if (state.onlyIncomplete) params.set('incomplete', 'true');
  $('#food-rows').innerHTML = '<tr><td colspan="6" class="empty">Chargement…</td></tr>';
  try {
    const { foods, total } = await api(`/api/foods?${params}`);
    if(request!==foodsRequest)return;
    const validOffset=clampFoodPageOffset(total,state.limit,state.offset);
    if(validOffset!==state.offset){state.offset=validOffset;return refreshFoods();}
    state.total = total;
    $('#food-count').textContent = `${total.toLocaleString('fr-FR')} aliment${total > 1 ? 's' : ''}`;
    const pageLabel=total?`${state.offset+1}–${Math.min(state.offset+foods.length,total)} sur ${total}`:'Aucun résultat';
    for(const selector of ['#page-label','#page-label-top'])$(selector).textContent=pageLabel;
    for(const selector of ['#previous-page','#previous-page-top'])$(selector).disabled=state.offset===0;
    for(const selector of ['#next-page','#next-page-top'])$(selector).disabled=state.offset+state.limit>=total;
    if (!foods.length) {
      currentFoodPageIds=[];$('#food-rows').innerHTML = '<tr><td colspan="6" class="empty">Aucun aliment trouvé.</td></tr>';updateFoodSelectionUi();
      return;
    }
    let usage=null;
    if(state.household){
      try {
        const result=await api(`/api/foods/recipe-usage?${new URLSearchParams({householdId:state.household.id,foodIds:foods.map(food=>food.id).join(',')})}`);
        usage=new Map(result.usage.map(entry=>[entry.foodId,entry.recipes]));
      } catch { /* Keep the catalogue usable without presenting an error as zero references. */ }
    }
    if(request!==foodsRequest)return;
    currentFoodPageIds=foods.map(food=>food.id);$('#food-rows').replaceChildren(...foods.map(food=>foodRow(food,usage?.get(food.id) ?? null)));updateFoodSelectionUi();
  } catch {
    if(request!==foodsRequest)return;
    currentFoodPageIds=[];$('#food-rows').innerHTML = '<tr><td colspan="6" class="empty">Catalogue indisponible. Vérifie la connexion à la base.</td></tr>';updateFoodSelectionUi();
  }
}

function foodRow(food, recipes = null) {
  const row = document.createElement('tr');
  const selectCell=document.createElement('td');selectCell.className='food-select-cell';
  const select=document.createElement('input');select.type='checkbox';select.checked=state.selectedFoodIds.has(food.id.toLowerCase());select.setAttribute('aria-label',`Sélectionner ${food.name}`);
  select.addEventListener('change',()=>{const id=food.id.toLowerCase();if(select.checked)state.selectedFoodIds.add(id);else state.selectedFoodIds.delete(id);updateFoodSelectionUi();});selectCell.append(select);
  const name = document.createElement('td');
  name.className='food-name-cell';
  const strong = document.createElement('strong'); strong.textContent = food.name;
  strong.title=food.name;
  const small = document.createElement('small'); small.textContent = [food.foodCategory,food.brand].filter(Boolean).join(' · ');
  const requiredValues = ['energy_kcal', 'protein_g', 'carbohydrate_g', 'fat_g', 'fibre_g'];
  const hasMissingNutrition = requiredValues.some((key) => food.nutrients_per_100g?.[key] == null);
  if (hasMissingNutrition) small.textContent += `${small.textContent ? ' · ' : ''}À compléter`;
  name.append(strong);if(small.textContent)name.append(small);
  const recipeUsage=document.createElement('td');recipeUsage.className='food-recipe-usage-cell';
  if(recipes){
    const usage=document.createElement('details');usage.className='food-recipe-usage';
    const summary=document.createElement('summary');summary.textContent=`Dans ${recipes.length} recette${recipes.length>1?'s':''}`;
    const links=document.createElement('div');links.className='food-recipe-links';
    for(const recipe of recipes){
      const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent=recipe.name;
      link.addEventListener('click',()=>showRecipeCard(recipe.id,recipe.name));links.append(link);
    }
    if(!recipes.length){const empty=document.createElement('small');empty.textContent='Cet aliment n’apparaît dans aucune recette du foyer.';links.append(empty);}
    usage.append(summary,links);recipeUsage.append(usage);
  } else {
    const status=document.createElement('small');status.textContent=state.household?'Indisponible':'Foyer requis';recipeUsage.append(status);
  }
  const source = document.createElement('td'); source.textContent = food.source === 'ciqual' ? 'Ciqual' : food.source === 'manual' ? 'Saisie manuelle' : food.source;source.title=food.source==='ciqual'?`Ciqual ${food.source_reference??''}`:source.textContent;
  const values = document.createElement('td'); values.className = 'food-nutrients';
  values.textContent = nutrientLabels.map(([key, unit]) => `${format(food.nutrients_per_100g?.[key === 'energyKcal' ? 'energy_kcal' : key === 'proteinG' ? 'protein_g' : key === 'carbohydrateG' ? 'carbohydrate_g' : 'fat_g'])} ${unit}`).join(' · ');
  const action = document.createElement('td');
  const actionButtons=document.createElement('div');actionButtons.className='food-actions';
  const duplicate = document.createElement('button'); duplicate.type = 'button'; duplicate.className = 'secondary'; duplicate.textContent = 'Dupliquer';
  duplicate.setAttribute('aria-label', `Dupliquer ${food.name}`);
  duplicate.addEventListener('click', () => openFoodEditor(food.id, { duplicate: true })); actionButtons.append(duplicate);
  const button = document.createElement('button'); button.className = 'secondary'; button.textContent = 'Modifier'; button.addEventListener('click', () => openFoodEditor(food.id)); actionButtons.append(button);
  if (hasMissingNutrition) {
    const complete = document.createElement('button'); complete.className = 'primary'; complete.textContent = 'Compléter';
    complete.setAttribute('aria-label', `Rechercher des valeurs nutritionnelles manquantes pour ${food.name}`);
    complete.addEventListener('click', () => openFoodEditor(food.id, { searchExternal: true })); actionButtons.append(complete);
  }
  const remove = document.createElement('button'); remove.type='button'; remove.className='secondary danger-button'; remove.textContent='Supprimer';
  remove.setAttribute('aria-label',`Supprimer ${food.name}`);
  remove.addEventListener('click',async()=>{
    if(!confirm(`Supprimer « ${food.name} » du catalogue ? Cette action est définitive. Une fiche utilisée dans une recette ou un stock ne pourra pas être supprimée.`))return;
    remove.disabled=true;
    try{await api(`/api/foods/${food.id}`,{method:'DELETE'});showMessage($('#food-list-message'),`« ${food.name} » a été supprimé du catalogue.`,true);await refreshFoods();await refreshFoodCategories().catch(()=>{});}
    catch(error){const body=error.body??{};const refs=[...(body.recipes??[])];const details=refs.length?` Recettes concernées : ${refs.join(', ')}.`:'';const stocks=body.stockCount?` Fiche suivie dans ${body.stockCount} stock(s).`:'';showMessage($('#food-list-message'),body.error==='food-in-use'?`Suppression impossible : cet aliment est encore utilisé.${details}${stocks}`:`Suppression impossible : ${body.error??error.message}`);remove.disabled=false;}
  });actionButtons.append(remove);action.append(actionButtons);
  if(state.account&&!state.account.applicationAdmin){
    remove.hidden=true;button.textContent='Proposer une correction';button.setAttribute('aria-label','Proposer une correction pour '+food.name);
    if(state.account.role!=='manager'){const propose=document.createElement('button');propose.type='button';propose.className='secondary';propose.textContent='Proposer une correction';propose.setAttribute('aria-label','Proposer une correction pour '+food.name);propose.addEventListener('click',()=>openFoodEditor(food.id));action.append(propose);}
  }
  row.append(selectCell,name,recipeUsage,source,values,action); return row;
}

$('#select-food-page').addEventListener('change',event=>{
  for(const id of currentFoodPageIds){const key=id.toLowerCase();if(event.target.checked)state.selectedFoodIds.add(key);else state.selectedFoodIds.delete(key);}
  refreshFoods();
});
$('#select-food-results').addEventListener('click',async event=>{
  const button=event.currentTarget,query=state.query,category=state.foodCategory,missingField=state.missingField,onlyIncomplete=state.onlyIncomplete,total=state.total;
  if(!total)return;button.disabled=true;const original=button.textContent;let ids=[];
  try{
    for(let offset=0;offset<total;offset+=100){
      if(state.query!==query||state.foodCategory!==category||state.missingField!==missingField||state.onlyIncomplete!==onlyIncomplete)throw new Error('Le filtre a changé pendant la sélection. Recommence avec les résultats affichés.');
      const params=new URLSearchParams({limit:'100',offset:String(offset)});if(query)params.set('q',query);if(category)params.set('category',category);if(missingField)params.set('missingField',missingField);if(onlyIncomplete)params.set('incomplete','true');
      const page=await api(`/api/foods?${params}`);ids.push(...page.foods.map(food=>food.id.toLowerCase()));button.textContent=`Sélection… ${Math.min(offset+100,total).toLocaleString('fr-FR')} / ${total.toLocaleString('fr-FR')}`;
    }
    for(const id of ids)state.selectedFoodIds.add(id);
    updateFoodSelectionUi();showMessage($('#food-list-message'),`${ids.length.toLocaleString('fr-FR')} aliment${ids.length===1?'':'s'} correspondant${ids.length===1?'':'s'} au filtre ajouté${ids.length===1?'':'s'} à la sélection.`,true);
  }catch(error){showMessage($('#food-list-message'),error.body?.error??error.message);}
  finally{button.textContent=original;button.disabled=false;}
});
$('#clear-food-selection').addEventListener('click',()=>{state.selectedFoodIds.clear();refreshFoods();});

let catalogueEstimateFoods=[],catalogueEstimateSelected=new Map(),catalogueEstimatePage=0,catalogueEstimatePreview=null,catalogueEstimateRequest=null,catalogueEstimateLoading=false,catalogueEstimateHouseholdId=null;
let catalogueEstimateExclusions={categories:[],foodIds:[]};
const estimateField=()=>$('#catalogue-estimate-field').value;
const estimateCurrent=catalogueCurrent;
const estimateNote=(proposal)=>proposal?`${proposal.source} — ${proposal.method}${proposal.url?` ${proposal.url}`:''}`.slice(0,500):'';
function invalidateCatalogueEstimatePreview(){catalogueEstimatePreview=null;catalogueEstimateRequest=null;$('#catalogue-estimate-apply').disabled=catalogueEstimateSelected.size===0;$('#catalogue-estimate-preview-rows').replaceChildren();}
async function loadCatalogueEstimates(force=false){
  if(catalogueEstimateLoading||(!force&&catalogueEstimateFoods.length&&catalogueEstimateHouseholdId===state.household?.id))return;
  catalogueEstimateLoading=true;$('#catalogue-estimate-rows').replaceChildren(emptyMessage('Chargement du catalogue…'));
  try{const householdId=state.household?.id;if(!householdId)throw new Error('Aucun foyer sélectionné.');
    const [result,settings]=await Promise.all([api('/api/foods/catalogue-estimates',{timeoutMs:30000}),api(`/api/foods/catalogue-review-exclusions?householdId=${encodeURIComponent(householdId)}`)]);
    catalogueEstimateFoods=result.foods;catalogueEstimateExclusions=settings.exclusions;catalogueEstimateHouseholdId=householdId;renderCatalogueReviewCategories();renderCatalogueExclusionCategories();renderCatalogueEstimates();}
  catch(error){showMessage($('#catalogue-estimate-message'),`Catalogue indisponible : ${error.body?.error??error.message}`);}
  finally{catalogueEstimateLoading=false;}
}
function catalogueEstimateFiltered(){
  return filterCatalogueReview(catalogueEstimateFoods,{field:estimateField(),query:$('#catalogue-estimate-search').value,category:$('#catalogue-estimate-category').value,filter:$('#catalogue-estimate-filter').value,selectedIds:new Set(catalogueEstimateSelected.keys()),exclusions:catalogueEstimateExclusions,hideSame:$('#catalogue-estimate-hide-same').checked});
}
function renderCatalogueReviewCategories(){
  const select=$('#catalogue-estimate-category'),previous=select.value,all=document.createElement('option');all.value='';all.textContent='Toutes les catégories';select.replaceChildren(all);
  const categories=[...new Set(catalogueEstimateFoods.map(food=>food.foodCategory??'__none__'))].sort((a,b)=>a.localeCompare(b,'fr'));
  for(const category of categories){const option=document.createElement('option');option.value=category;option.textContent=category==='__none__'?'Sans catégorie':category;select.append(option);}
  select.value=categories.includes(previous)?previous:'';
}
async function saveCatalogueExclusions(next){
  const message=$('#catalogue-estimate-exclusions-message');
  try{const result=await api('/api/foods/catalogue-review-exclusions',{method:'PUT',body:JSON.stringify({householdId:state.household.id,exclusions:next})});
    catalogueEstimateExclusions=result.exclusions;
    for(const food of catalogueEstimateFoods)if(catalogueExclusion(food,catalogueEstimateExclusions))catalogueEstimateSelected.delete(food.id);
    catalogueEstimatePage=0;invalidateCatalogueEstimatePreview();renderCatalogueExclusionCategories();renderCatalogueEstimates();showMessage(message,'Exclusions enregistrées pour ce foyer.',true);
  }catch(error){renderCatalogueExclusionCategories();showMessage(message,`Exclusions non enregistrées : ${error.body?.error??error.message}`);}
}
function renderCatalogueExclusionCategories(){
  const root=$('#catalogue-estimate-category-exclusions');root.replaceChildren();
  const categories=[...new Set(catalogueEstimateFoods.map(food=>food.foodCategory??'__none__'))].sort((a,b)=>a.localeCompare(b,'fr'));
  for(const category of categories){const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=catalogueEstimateExclusions.categories.includes(category);check.addEventListener('change',()=>{
    const next={...catalogueEstimateExclusions,categories:check.checked?[...catalogueEstimateExclusions.categories,category]:catalogueEstimateExclusions.categories.filter(item=>item!==category)};
    void saveCatalogueExclusions(next);
  });label.append(check,document.createTextNode(` ${category==='__none__'?'Sans catégorie':category}`));root.append(label);}
}
function downloadCatalogueCsv(foods,suffix){
  const csv=catalogueReviewCsv(foods,{field:estimateField(),selected:catalogueEstimateSelected,exclusions:catalogueEstimateExclusions});
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`lapinou-aliments-${estimateField()}-${suffix}.csv`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderCatalogueEstimates(){
  const field=estimateField(),filtered=catalogueEstimateFiltered(),pageSize=Number($('#catalogue-estimate-page-size').value),maxPage=Math.max(0,Math.ceil(filtered.length/pageSize)-1);
  catalogueEstimatePage=Math.min(catalogueEstimatePage,maxPage);
  const page=filtered.slice(catalogueEstimatePage*pageSize,(catalogueEstimatePage+1)*pageSize),root=$('#catalogue-estimate-rows');root.replaceChildren();
  const proposed=filtered.filter(food=>food.estimates?.[field]).length;
  const renderCount=()=>{$('#catalogue-estimate-count').textContent=`${filtered.length.toLocaleString('fr-FR')} résultat(s) filtré(s) · ${proposed.toLocaleString('fr-FR')} avec estimation · ${catalogueEstimateSelected.size} cochée(s) (500 maximum par validation)`;};
  renderCount();
  $('#catalogue-estimate-page-label').textContent=filtered.length?`${catalogueEstimatePage*pageSize+1}–${Math.min((catalogueEstimatePage+1)*pageSize,filtered.length)} sur ${filtered.length}`:'Aucun résultat';
  $('#catalogue-estimate-prev').disabled=catalogueEstimatePage===0;$('#catalogue-estimate-next').disabled=catalogueEstimatePage===maxPage;
  for(const food of page){
    const proposal=food.estimates?.[field],current=estimateCurrent(food,field),selected=catalogueEstimateSelected.get(food.id),row=document.createElement('div');row.className='catalogue-estimate-row';
    const check=document.createElement('input');check.type='checkbox';check.checked=Boolean(selected);check.setAttribute('aria-label',`Modifier ${food.name}`);
    const name=document.createElement('div');name.className='catalogue-estimate-name';name.append(document.createTextNode(food.name));if(food.code){const code=document.createElement('small');code.textContent=`Ciqual ${food.code}`;name.append(code);}
    const before=document.createElement('span');before.textContent=current==null?'Actuel : vide':`Actuel : ${current}`;
    const value=document.createElement('input');value.type=field==='foodCategory'?'text':'number';value.step='any';value.min=field==='foodCategory'?'':'0.000001';value.max=field==='cookingFactor'?'10':'';value.setAttribute('aria-label',`Valeur à enregistrer pour ${food.name}`);value.value=selected?.value??proposal?.value??current??'';
    const source=document.createElement('input');source.type='text';source.maxLength=500;source.setAttribute('aria-label',`Source pour ${food.name}`);source.placeholder='Source (facultative)';source.value=selected?.sourceNote??estimateNote(proposal);
    const details=document.createElement('small');details.className='catalogue-estimate-detail';details.textContent=proposal?`Estimation : ${proposal.value} · ${proposal.uncertainty} · ${proposal.method}`:'Aucune estimation.';
    const open=document.createElement('button');open.type='button';open.className='secondary catalogue-estimate-open';open.textContent='Fiche';open.addEventListener('click',()=>void openFoodEditor(food.id));
    const saveSelection=()=>{if(check.checked)catalogueEstimateSelected.set(food.id,{foodId:food.id,version:food.version,value:value.value,sourceNote:source.value});else catalogueEstimateSelected.delete(food.id);invalidateCatalogueEstimatePreview();renderCount();};
    check.addEventListener('change',()=>{
      if(check.checked){
        if(catalogueEstimateSelected.size>=500){check.checked=false;showMessage($('#catalogue-estimate-message'),'Maximum 500 fiches par validation. Valide cette sélection puis continue avec les autres.');return;}
        const issue=catalogueSelectionIssue(food,field,value.value);
        if(issue){check.checked=false;showMessage($('#catalogue-estimate-message'),`${food.name} : ${issue==='unchanged'?'cette valeur est déjà enregistrée.':'saisis une valeur valide avant de cocher la fiche.'}`);if(issue==='invalid-value')value.focus();return;}
      }
      saveSelection();
    });
    value.addEventListener('input',()=>{if(check.checked)saveSelection();else invalidateCatalogueEstimatePreview();});source.addEventListener('input',()=>{if(check.checked)saveSelection();else invalidateCatalogueEstimatePreview();});
    row.append(check,name,before,value,source,open);
    if(field==='cookingFactor'){
      row.classList.add('has-exclusion');
      const excluded=catalogueExclusion(food,catalogueEstimateExclusions),toggle=document.createElement('button');toggle.type='button';toggle.className='secondary catalogue-estimate-exclude';toggle.textContent=excluded==='catégorie'?'Exclu par catégorie':excluded?'Réintégrer':'Exclure de cuisson';toggle.disabled=excluded==='catégorie';
      if(excluded){check.disabled=true;value.disabled=true;source.disabled=true;}
      toggle.addEventListener('click',()=>{const ids=catalogueEstimateExclusions.foodIds;void saveCatalogueExclusions({...catalogueEstimateExclusions,foodIds:excluded?ids.filter(id=>id!==food.id.toLowerCase()):[...ids,food.id.toLowerCase()]});});row.append(toggle);
    }
    row.append(details);root.append(row);
  }
  if(!page.length)root.append(emptyMessage('Aucune fiche pour ce filtre.'));
}
for(const selector of ['#catalogue-estimate-search','#catalogue-estimate-category','#catalogue-estimate-filter','#catalogue-estimate-page-size','#catalogue-estimate-hide-same'])$(selector).addEventListener(selector.endsWith('search')?'input':'change',()=>{catalogueEstimatePage=0;renderCatalogueEstimates();});
$('#catalogue-estimate-field').addEventListener('change',()=>{catalogueEstimateSelected.clear();catalogueEstimatePage=0;invalidateCatalogueEstimatePreview();renderCatalogueEstimates();});
$('#catalogue-estimate-prev').addEventListener('click',()=>{catalogueEstimatePage--;renderCatalogueEstimates();});
$('#catalogue-estimate-next').addEventListener('click',()=>{catalogueEstimatePage++;renderCatalogueEstimates();});
$('#catalogue-estimate-clear').addEventListener('click',()=>{catalogueEstimateSelected.clear();invalidateCatalogueEstimatePreview();renderCatalogueEstimates();});
$('#catalogue-estimate-export-filtered').addEventListener('click',()=>downloadCatalogueCsv(catalogueEstimateFiltered(),'filtre'));
$('#catalogue-estimate-export-selected').addEventListener('click',()=>{if(!catalogueEstimateSelected.size){showMessage($('#catalogue-estimate-message'),'Coche au moins une fiche à exporter.');return;}downloadCatalogueCsv(catalogueEstimateFoods.filter(food=>catalogueEstimateSelected.has(food.id)),'selection');});
$('#catalogue-estimate-select-page').addEventListener('click',()=>{
  const pageSize=Number($('#catalogue-estimate-page-size').value),field=estimateField(),page=catalogueEstimateFiltered().slice(catalogueEstimatePage*pageSize,(catalogueEstimatePage+1)*pageSize);
  for(const food of page){const proposal=food.estimates?.[field];if(!proposal||catalogueSelectionIssue(food,field,proposal.value)||catalogueEstimateSelected.has(food.id)||catalogueEstimateSelected.size>=500)continue;catalogueEstimateSelected.set(food.id,{foodId:food.id,version:food.version,value:String(proposal.value),sourceNote:estimateNote(proposal)});}
  invalidateCatalogueEstimatePreview();renderCatalogueEstimates();
});
function catalogueEstimatePayload(dryRun){
  const field=estimateField(),chosen=[...catalogueEstimateSelected.values()].map(item=>({item,food:catalogueEstimateFoods.find(food=>food.id===item.foodId)}));
  const changed=chosen.filter(({item,food})=>food&&!catalogueSame(estimateCurrent(food,field),field==='foodCategory'?item.value.trim():Number(item.value)));
  const changes=changed.map(({item})=>({foodId:item.foodId,version:Number(item.version),value:field==='foodCategory'?item.value.trim():Number(item.value),sourceNote:item.sourceNote.trim()}));
  if(!changes.length)throw new Error('Aucune valeur cochée ne diffère de sa valeur actuelle.');
  if(changes.some(item=>field==='foodCategory'?!item.value:!Number.isFinite(item.value)||item.value<=0))throw new Error('Vérifie les valeurs cochées.');
  return {field,sourceNote:'',overwrite:true,changes,dryRun};
}
$('#catalogue-estimate-preview').addEventListener('click',async()=>{
  invalidateCatalogueEstimatePreview();const message=$('#catalogue-estimate-message'),button=$('#catalogue-estimate-preview');button.disabled=true;
  try{const payload=catalogueEstimatePayload(true),result=await api('/api/foods/bulk-edit',{method:'POST',body:JSON.stringify(payload),timeoutMs:120000});
    const root=$('#catalogue-estimate-preview-rows');root.replaceChildren();for(const item of result.preview){const line=document.createElement('p');line.textContent=`${item.name} : ${item.current??'vide'} → ${item.proposed}${item.conflict?` · conflit : ${item.conflict}`:''}`;root.append(line);}
    const conflicts=result.preview.filter(item=>item.conflict);if(conflicts.length)throw new Error(`${conflicts.length} conflit(s) : recharge la liste avant de valider.`);
    catalogueEstimatePreview=result;catalogueEstimateRequest=payload;$('#catalogue-estimate-apply').disabled=false;showMessage(message,`${result.preview.length} ligne(s) vérifiée(s). Tu peux valider.`,true);
  }catch(error){showMessage(message,`Aperçu impossible : ${error.body?.error??error.message}`);}finally{button.disabled=false;}
});
$('#catalogue-estimate-apply').addEventListener('click',async()=>{
  const button=$('#catalogue-estimate-apply');button.disabled=true;
  try{const payload=catalogueEstimatePayload(true),checked=await api('/api/foods/bulk-edit',{method:'POST',body:JSON.stringify(payload),timeoutMs:120000});
    const conflicts=checked.preview.filter(item=>item.conflict);if(conflicts.length)throw new Error(`${conflicts.length} conflit(s) : recharge la liste avant de valider.`);
    const result=await api('/api/foods/bulk-edit',{method:'POST',body:JSON.stringify({...payload,dryRun:false}),timeoutMs:300000});
    catalogueEstimateSelected.clear();catalogueEstimateFoods=[];invalidateCatalogueEstimatePreview();await loadCatalogueEstimates(true);await refreshFoods();
    showMessage($('#catalogue-estimate-message'),`${result.applied} fiche(s) enregistrée(s).`,true);
  }catch(error){showMessage($('#catalogue-estimate-message'),`Enregistrement impossible : ${error.body?.error??error.message}. Aucun changement si le lot a échoué.`);button.disabled=catalogueEstimateSelected.size===0;}
});

const bulkFoodNutrients={energyKcal:'energy_kcal',proteinG:'protein_g',carbohydrateG:'carbohydrate_g',fatG:'fat_g',fibreG:'fibre_g'};
const bulkFoodUnits={tspGrams:'tsp',tbspGrams:'tbsp',pinchGrams:'pinch',scoopGrams:'scoop',pieceGrams:'piece'};
let bulkFoodRows=[],bulkFoodPreview=null,bulkFoodRequest=null,bulkFoodRevision=0,bulkFoodLoad=0;
const formatBulkValue=value=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:6}).format(value);
function bulkFoodCurrent(food,field){
  if(bulkFoodNutrients[field])return food.nutrients?.[bulkFoodNutrients[field]]??null;
  if(bulkFoodUnits[field])return food.gramsPerUnit?.[bulkFoodUnits[field]]??null;
  return food[field]??null;
}
function invalidateBulkFoodPreview(){bulkFoodRevision++;bulkFoodPreview=null;bulkFoodRequest=null;$('#confirm-bulk-food-edit').disabled=true;$('#bulk-food-edit-message').textContent='';$('#bulk-food-edit-preview').replaceChildren();}
function renderBulkFoodRows(){
  invalidateBulkFoodPreview();
  const field=$('#bulk-food-field').value,root=$('#bulk-food-edit-rows'),category=field==='foodCategory';
  $('#bulk-food-category-row').classList.toggle('hidden',!category);
  for(const selector of ['#bulk-food-overwrite-row','#bulk-food-common-row','#bulk-food-source-row'])$(selector).classList.toggle('hidden',category);
  $('#bulk-food-manual-hint').textContent=category?'Choisis une catégorie existante ou saisis un nouveau nom. Elle sera appliquée à tous les aliments ci-dessous, après confirmation.':'Saisis les nouvelles valeurs, puis vérifie l’aperçu. Les valeurs existantes sont protégées sauf choix explicite.';
  root.replaceChildren();
  for(const food of bulkFoodRows){
    const row=document.createElement('div');row.className='bulk-food-edit-row';
    const title=document.createElement(category?'span':'label');title.textContent=food.name;
    const current=document.createElement('small');const value=bulkFoodCurrent(food,field);
    current.textContent=value==null?(category?'Sans catégorie':'Non renseigné'):'Actuel : '+(category?value:formatBulkValue(Number(value)));
    row.append(title,current);
    if(!category){
      const input=document.createElement('input');input.id='bulk-value-'+food.id;title.htmlFor=input.id;input.dataset.foodId=food.id;input.placeholder='Laisser vide pour ignorer';
      input.type='number';input.min=bulkFoodNutrients[field]?'0':'0.000001';input.step='any';
      input.addEventListener('input',invalidateBulkFoodPreview);row.append(input);
    }
    root.append(row);
  }
  if(!root.childElementCount)root.append(emptyMessage('Aucune fiche à modifier.'));
}
async function openBulkFoodEdit(){
  const load=++bulkFoodLoad;bulkFoodRows=[];
  const dialog=$('#bulk-food-edit-dialog'),ids=[...state.selectedFoodIds];
  for(const selector of ['#bulk-food-source','#bulk-food-common','#bulk-food-category'])$(selector).value='';
  $('#bulk-food-overwrite').checked=false;
  $('#bulk-food-field').value=state.missingField||'foodCategory';
  renderBulkFoodRows();dialog.showModal();$('#bulk-food-edit-rows').replaceChildren(emptyMessage('Chargement des fiches…'));
  try{
    const result=await api('/api/foods/bulk-edit/rows',{method:'POST',body:JSON.stringify({foodIds:ids})});
    if(load!==bulkFoodLoad||!dialog.open)return;
    if(result.foods.length!==ids.length)throw new Error('Des fiches ne sont plus disponibles. Ferme et actualise la sélection.');
    bulkFoodRows=result.foods;renderBulkFoodRows();
  }catch(error){if(load===bulkFoodLoad&&dialog.open)$('#bulk-food-edit-rows').replaceChildren(emptyMessage('Chargement impossible : '+(error.body?.error??error.message)));}
}
$('#review-catalogue-foods').addEventListener('click',()=>{setView('admin');setAdminTab('catalogue');});
$('#bulk-edit-foods').addEventListener('click',()=>{
  if(state.selectedFoodIds.size>250){showMessage($('#food-list-message'),'Sélectionne au maximum 250 aliments pour une édition groupée. Tu peux traiter les autres ensuite.');return;}
  void openBulkFoodEdit();
});
$('#bulk-food-field').addEventListener('change',renderBulkFoodRows);
$('#fill-bulk-food-common').addEventListener('click',()=>{const value=$('#bulk-food-common').value.trim();if(!value)return;for(const input of $('#bulk-food-edit-rows').querySelectorAll('input[data-food-id]'))if(!input.value)input.value=value;invalidateBulkFoodPreview();});
for(const selector of ['#bulk-food-source','#bulk-food-category'])$(selector).addEventListener('input',invalidateBulkFoodPreview);
$('#bulk-food-overwrite').addEventListener('change',invalidateBulkFoodPreview);
for(const selector of ['#close-bulk-food-edit','#cancel-bulk-food-edit'])$(selector).addEventListener('click',()=>$('#bulk-food-edit-dialog').close());
function bulkFoodPayload(dryRun){
  const field=$('#bulk-food-field').value;
  if(field==='foodCategory'){
    const entered=$('#bulk-food-category').value.trim();
    if(!entered||entered.length>80||entered==='__none__')throw new Error('Choisis une catégorie ou saisis son nom.');
    const value=[...$('#food-category-options').options].find(option=>option.value.toLowerCase()===entered.toLowerCase())?.value??entered;
    const changes=bulkFoodRows.filter(food=>food.foodCategory!==value).map(food=>({foodId:food.id,version:Number(food.version),value}));
    if(!changes.length)throw new Error('Aucun aliment sélectionné ne change de catégorie.');
    return {field,sourceNote:'',overwrite:true,changes,dryRun};
  }
  const byId=new Map(bulkFoodRows.map(food=>[food.id,food]));
  const changes=[...$('#bulk-food-edit-rows').querySelectorAll('input[data-food-id]')].filter(input=>input.value.trim()).map(input=>({foodId:input.dataset.foodId,version:Number(byId.get(input.dataset.foodId).version),value:Number(input.value)}));
  if(!changes.length)throw new Error('Saisis au moins une nouvelle valeur.');
  return {field,sourceNote:$('#bulk-food-source').value.trim(),overwrite:$('#bulk-food-overwrite').checked,changes,dryRun};
}

function renderBulkFoodPreview(preview){
  const root=$('#bulk-food-edit-preview');root.replaceChildren();
  for(const item of preview){const line=document.createElement('div');line.className='bulk-food-edit-preview-line';line.textContent=`${item.name??item.foodId} : ${item.current??'non renseigné'} → ${item.proposed}${item.sourceNote?' · '+item.sourceNote:''}${item.conflict?` · conflit : ${item.conflict}`:''}`;root.append(line);}
}
$('#preview-bulk-food-edit').addEventListener('click',async()=>{
  invalidateBulkFoodPreview();const revision=bulkFoodRevision;
  try{
    const request=bulkFoodPayload(true);const result=await api('/api/foods/bulk-edit',{method:'POST',body:JSON.stringify(request)});
    if(revision!==bulkFoodRevision||!$('#bulk-food-edit-dialog').open)return;
    renderBulkFoodPreview(result.preview);
    const conflicts=result.preview.filter(item=>item.conflict);
    $('#bulk-food-edit-message').textContent=conflicts.length?`${conflicts.length} conflit(s) listé(s) ci-dessous. Corrige-les avant d’appliquer.`:`${result.preview.length} changement(s) proposés. Vérifie les changements avant d’appliquer.`;
    if(!conflicts.length){bulkFoodPreview=result;bulkFoodRequest=request;$('#confirm-bulk-food-edit').disabled=false;}
  }catch(error){if(revision!==bulkFoodRevision||!$('#bulk-food-edit-dialog').open)return;const preview=error.body?.preview;if(preview)renderBulkFoodPreview(preview);$('#bulk-food-edit-message').textContent=preview?`${preview.filter(item=>item.conflict).length} conflit(s) listé(s) ci-dessous. Une valeur existe déjà ou la fiche a changé.`:`Aperçu impossible : ${error.body?.error??error.message}`;}
});
$('#confirm-bulk-food-edit').addEventListener('click',async event=>{
  if(!bulkFoodPreview||!bulkFoodRequest)return;const button=event.currentTarget;button.disabled=true;
  try{
    const result=await api('/api/foods/bulk-edit',{method:'POST',body:JSON.stringify({...bulkFoodRequest,dryRun:false})});
    $('#bulk-food-edit-dialog').close();state.selectedFoodIds.clear();await refreshFoods();await refreshFoodCategories().catch(()=>{});
    catalogueEstimateFoods=[];
    showMessage($('#food-list-message'),`${result.applied} fiche(s) modifiée(s).`,true);
  }catch(error){$('#bulk-food-edit-message').textContent=`Application impossible : ${error.body?.error??error.message}. Recharge les fiches si elles ont changé.`;}
  finally{invalidateBulkFoodPreview();}
});

function renderBulkDeletePreview(result){
  const root=$('#bulk-food-delete-preview');root.replaceChildren();bulkDeleteDeletableIds=result.deletable.map(food=>food.id);bulkDeleteProtectedCount=result.dueToUsage.length;
  const summary=document.createElement('p');summary.textContent=`${bulkDeleteIds.length.toLocaleString('fr-FR')} sélectionné${bulkDeleteIds.length===1?'':'s'} · ${result.deletable.length.toLocaleString('fr-FR')} supprimable${result.deletable.length===1?'':'s'} · ${result.dueToUsage.length.toLocaleString('fr-FR')} protégé${result.dueToUsage.length===1?'':'s'}${result.missingCount?` · ${result.missingCount} déjà absent${result.missingCount===1?'':'s'}`:''}.`;root.append(summary);
  if(result.deletable.length){const heading=document.createElement('h3');heading.textContent='Aliments qui seront supprimés';root.append(heading);const list=document.createElement('ul');for(const food of result.deletable.slice(0,30)){const item=document.createElement('li');item.textContent=food.name;list.append(item);}if(result.deletable.length>30){const item=document.createElement('li');item.textContent=`… et ${result.deletable.length-30} autres`;list.append(item);}root.append(list);}
  if(result.dueToUsage.length){const heading=document.createElement('h3');heading.textContent='Aliments conservés car encore utilisés';root.append(heading);const list=document.createElement('ul');list.className='bulk-blocked-list';for(const food of result.dueToUsage.slice(0,30)){const reasons=[];if(food.recipes.length)reasons.push(`recette${food.recipes.length>1?'s':''} : ${food.recipes.slice(0,3).join(', ')}`);if(food.stockCount)reasons.push(`${food.stockCount} stock(s)`);if(food.purchaseRuleCount)reasons.push(`${food.purchaseRuleCount} regroupement(s) d’achat`);if(food.yieldConversionCount)reasons.push(`${food.yieldConversionCount} conversion(s) alimentaire(s)`);const item=document.createElement('li');item.textContent=`${food.name} — ${reasons.join(' · ')}`;list.append(item);}if(result.dueToUsage.length>30){const item=document.createElement('li');item.textContent=`… et ${result.dueToUsage.length-30} autres`;list.append(item);}root.append(list);}
  const confirm=$('#confirm-bulk-food-delete');confirm.textContent=`Supprimer ${result.deletable.length.toLocaleString('fr-FR')} aliment${result.deletable.length===1?'':'s'} inutilisé${result.deletable.length===1?'':'s'}`;confirm.disabled=result.deletable.length===0;
}
$('#bulk-delete-foods').addEventListener('click',async()=>{
  bulkDeleteIds=[...state.selectedFoodIds];bulkDeleteDeletableIds=[];$('#bulk-food-delete-preview').replaceChildren(emptyMessage('Vérification des aliments sélectionnés…'));$('#bulk-food-delete-message').textContent='';$('#confirm-bulk-food-delete').disabled=true;$('#bulk-food-delete-dialog').showModal();
  try{const result=await api('/api/foods/bulk-delete',{method:'POST',body:JSON.stringify({foodIds:bulkDeleteIds,dryRun:true})});renderBulkDeletePreview(result);}
  catch(error){$('#bulk-food-delete-preview').replaceChildren(emptyMessage(`Aperçu indisponible : ${error.body?.error??error.message}`));}
});
const closeBulkFoodDialog=()=>$('#bulk-food-delete-dialog').close();
$('#close-bulk-food-delete').addEventListener('click',closeBulkFoodDialog);$('#cancel-bulk-food-delete').addEventListener('click',closeBulkFoodDialog);
$('#confirm-bulk-food-delete').addEventListener('click',async event=>{
  const button=event.currentTarget;if(!bulkDeleteDeletableIds.length)return;button.disabled=true;button.textContent='Suppression…';
  try{
    const result=await api('/api/foods/bulk-delete',{method:'POST',body:JSON.stringify({foodIds:bulkDeleteDeletableIds})});
    for(const id of bulkDeleteIds)state.selectedFoodIds.delete(id.toLowerCase());
    closeBulkFoodDialog();await refreshFoods();updateFoodSelectionUi();
    const retained=bulkDeleteProtectedCount+result.dueToUsage.length;showMessage($('#food-list-message'),`${result.deleted.length.toLocaleString('fr-FR')} aliment${result.deleted.length===1?'':'s'} supprimé${result.deleted.length===1?'':'s'}${retained?` · ${retained} conservé${retained===1?'':'s'} car encore utilisé${retained===1?'':'s'}`:''}.`,true);
  }catch(error){$('#bulk-food-delete-message').textContent=`Suppression impossible : ${error.body?.error??error.message}`;button.disabled=false;button.textContent='Réessayer la suppression';}
});

function format(value) { return value == null ? '—' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Number(value)); }

function renderFoodPortionRules(form,rules={},readOnly=false){
  const panel=$('#food-portion-settings'),units=$('#food-portion-units');
  if(!panel||!units)return;
  form.dataset.foodPortionRules=JSON.stringify(rules);
  foodEditorDialog.setAvailable('portioning',!readOnly);
  units.replaceChildren(...[['g','Grammes'],['ml','Millilitres'],['piece','Pièces'],['tsp','C. à café'],['tbsp','C. à soupe']].map(([unit,text])=>{
    const label=document.createElement('label');
    const input=document.createElement('input');input.type='number';input.min='0.00001';input.step='any';
    input.dataset.foodPortionUnit=unit;
    input.value=rules[unit]?.roundingStep??'';
    input.disabled=readOnly;
    label.append(document.createTextNode(text),input);
    return label;
  }));
}
async function openFoodEditor(id = null, { searchExternal = false, fromRecipe = false, fromShopping = false, duplicate = false, shoppingUnitId = null, focusField = null, correctionRecipe = null } = {}) {
  state.editingFoodFromRecipe = fromRecipe;
  state.editingFoodFromShopping = fromShopping;
  const form = $('#food-form'); form.reset(); form.elements.id.value = '';
  form.dataset.otherUnitConversions='{}';
  renderFoodPortionRules(form);
  delete form.dataset.foodMeasuredValues;
  form.dataset.correctionRecipeId=correctionRecipe?.id??'';
  foodEditorDialog.select('general');
  $('#food-correction-context').textContent=correctionRecipe?'Correction pour « '+correctionRecipe.name+' ». Les apports seront actualisés après enregistrement.':'';
  form.dataset.purchaseUnitReady = String(Boolean(state.household));
  form.dataset.purchaseUnitExists = 'false';
  form.dataset.shoppingSettingsReady='false';form.dataset.shoppingSettingsDirty='false';
  const shoppingSettings=$('#food-shopping-settings');shoppingSettings.disabled=!state.household;
  $('#food-shopping-settings-status').textContent=state.household?'':'Crée un foyer pour régler les courses.';
  const purchaseSettings = $('#food-purchase-unit-settings');
  purchaseSettings.classList.toggle('hidden', !state.household);
  purchaseSettings.disabled = !state.household;
  $('#food-purchase-unit-status').textContent = state.household ? '' : 'Crée un foyer pour définir une unité d’achat.';
  delete form.dataset.officialReadonly;delete form.dataset.originalCanonical;
  form.querySelector('[type=submit]').textContent='Enregistrer';
  for(const name of ['name','brand','foodCategory','aliases','energyKcal','proteinG','carbohydrateG','fatG','fibreG','gramsPerMillilitre','cookingFactor','tspGrams','tbspGrams','scoopGrams','cupGrams','pieceGrams'])if(form.elements[name])form.elements[name].disabled=false;
  delete form.dataset.duplicateSource;
  delete form.dataset.duplicateSourceNote;
  delete form.dataset.duplicateNutrientSourceNote;
  $('#food-message').textContent = '';
  $('#food-dialog-title').textContent = duplicate ? 'Dupliquer cet aliment' : id ? 'Modifier cet aliment' : 'Nouvel aliment';
  if (id) {
    try {
      const { food } = await api(`/api/foods/${id}`);
      form.elements.id.value = duplicate ? '' : food.id;
      form.elements.name.value = duplicate ? `${food.name} (copie)` : food.name;
      form.elements.brand.value = food.brand ?? '';
      form.elements.foodCategory.value = food.foodCategory ?? '';
      form.elements.aliases.value = duplicate ? '' : (food.aliases ?? []).filter((alias) => alias !== food.name).join(', ');
      for (const key of ['energyKcal', 'proteinG', 'carbohydrateG', 'fatG', 'fibreG']) form.elements[key].value = food.nutrientsPer100g?.[key] ?? '';
      form.elements.gramsPerMillilitre.value = food.gramsPerMillilitre ?? '';
      form.elements.cookingFactor.value = food.cookingFactor ?? '';
      renderFoodPortionRules(form,food.portionRules,food.official&&!state.account?.applicationAdmin&&!duplicate);
      form.elements.tspGrams.value = food.gramsPerUnit?.tsp ?? '';
      form.elements.tbspGrams.value = food.gramsPerUnit?.tbsp ?? '';
      form.dataset.otherUnitConversions=JSON.stringify(food.gramsPerUnit??{});
      form.elements.scoopGrams.value = food.gramsPerUnit?.scoop ?? '';
      form.elements.cupGrams.value = food.gramsPerUnit?.cup ?? '';
      form.elements.pieceGrams.value = food.gramsPerUnit?.piece ?? '';
      $('#nutrition-completion').classList.remove('hidden');
      $('#nutrition-matches').replaceChildren();
      $('#nutrition-matches').dataset.foodId = food.id;
      if(food.official&&state.account?.applicationAdmin&&!duplicate)$('#food-message').textContent='Aliment du catalogue commun : les modifications s’appliquent à tous les foyers.';
      if(food.official&&!state.account?.applicationAdmin&&!duplicate){
        form.dataset.officialReadonly='proposal';form.dataset.originalCanonical=JSON.stringify(food);
        form.querySelector('[type=submit]').textContent='Proposer la correction';
        $('#nutrition-completion').classList.add('hidden');
        $('#food-message').textContent='Propose tes corrections : l’administrateur les examinera avant de modifier cet aliment commun. Les réglages d’achat restent propres à ton foyer.';
      }
      if (duplicate) {
        const reference = food.source_reference ? `, référence ${food.source_reference}` : '';
        const provenance = `${food.source ?? 'source inconnue'}${reference}`;
        form.dataset.duplicateSource = food.name;
        form.dataset.duplicateSourceNote = `Fiche créée par duplication de « ${food.name} » (${provenance}). Vérifier les valeurs pour cette variante.`;
        form.dataset.duplicateNutrientSourceNote = `Valeurs copiées de « ${food.name} » (${provenance}) ; à vérifier pour cette variante.`;
        showMessage($('#food-message'), 'Les valeurs nutritionnelles et conversions sont préremplies. Modifie le nom, puis vérifie les données propres à cette variante.', true);
      }
    } catch { showMessage($('#food-message'), 'Impossible de charger cette fiche.'); return; }
  } else {
    $('#nutrition-completion').classList.add('hidden');
    $('#nutrition-matches').replaceChildren();
  }
  if (state.household && id && !duplicate) {
    try {
      const { units } = await api(`/api/household-purchase-units?householdId=${encodeURIComponent(state.household.id)}`);
      const rule = units.find(item => item.foodId === id);
      if (rule) {
        form.dataset.purchaseUnitExists = 'true';
        form.elements.purchaseMode.value='named';
        form.elements.purchaseSingularLabel.value = rule.singularLabel;
        form.elements.purchasePluralLabel.value = rule.pluralLabel;
        form.elements.purchaseCoveredQuantity.value = rule.coveredQuantity;
        form.elements.purchaseCoveredUnitId.value = rule.coveredUnitId;
        form.elements.purchaseEstimateNote.value = rule.estimateNote ?? '';
        $('#food-purchase-unit-status').textContent = `Actuel : ${rule.singularLabel} · 1 unité couvre ${format(rule.coveredQuantity)} ${rule.coveredUnitId}.`;
      }
    } catch {
      form.dataset.purchaseUnitReady = 'false';
      purchaseSettings.disabled = true;
      $('#food-purchase-unit-status').textContent = 'Réglage d’achat indisponible. Les autres champs de la fiche restent modifiables.';
    }
  }
  if(state.household){
    try{
      const settings=id&&!duplicate?(await api(`/api/food-shopping-settings?householdId=${encodeURIComponent(state.household.id)}&foodId=${encodeURIComponent(id)}`)).settings:
        {groups:[],packs:[],orderLinkId:null,links:(await api(`/api/household-order-links?householdId=${encodeURIComponent(state.household.id)}`)).links};
      form.dataset.shoppingSettingsJson=JSON.stringify(settings);form.dataset.shoppingSettingsReady='true';shoppingSettings.disabled=false;
      const store=form.elements.shoppingOrderLinkId;store.replaceChildren(new Option('Sans magasin',''),...settings.links.map(link=>new Option(link.label,link.id)));
      store.value=settings.orderLinkId??'';
      form.elements.shoppingUnitId.value=form.elements.purchaseMode.value==='named'?form.elements.purchaseCoveredUnitId.value:shoppingUnitId??settings.packs[0]?.unitId??settings.groups[0]?.unitId??'g';
      showFoodShoppingUnit(form);
    }catch{shoppingSettings.disabled=true;$('#food-shopping-settings-status').textContent='Réglages des courses indisponibles. Les autres champs restent modifiables.';}
  }
  if(state.account?.role!=='manager'){ $('#food-shopping-settings').disabled=true;$('#food-purchase-unit-settings').disabled=true;}
  foodPurchaseMode(form);updateFoodMeasureComparisons();
  form.elements.purchaseMode.disabled=form.dataset.purchaseUnitReady!=='true'||state.account?.role!=='manager';
  foodEditorDialog.setAvailable('shopping',Boolean(state.household));
  $('#food-dialog').showModal();
  if(focusField&&form.elements[focusField]){const field=form.elements[focusField];foodEditorDialog.reveal(field);field.focus();field.scrollIntoView({block:'nearest'});}
  if (id && searchExternal) $('#find-external-nutrition').click();
}
function showFoodShoppingUnit(form){
  const settings=JSON.parse(form.dataset.shoppingSettingsJson||'{"groups":[],"packs":[]}'),unit=form.elements.shoppingUnitId.value;
  form.elements.shoppingGroupId.value=settings.groups.find(item=>item.unitId===unit)?.groupId??'bulk';
  form.elements.shoppingPackageQuantity.value=settings.packs.find(item=>item.unitId===unit)?.packageQuantity??'';
}
const foodMeasureNames=['gramsPerMillilitre',...Object.keys(foodMeasureVolumes)];
function foodMeasuredValues(form){
  return JSON.parse(form.dataset.foodMeasuredValues||JSON.stringify(Object.fromEntries(foodMeasureNames.map(name=>[name,form.elements[name].value===''?null:Number(form.elements[name].value)]))));
}
function updateFoodMeasureComparisons(editingField=null){
  const form=$('#food-form'),explicit=foodMeasuredValues(form);form.dataset.foodMeasuredValues=JSON.stringify(explicit);
  const derived=deriveFoodMeasures(explicit);
  for(const [name,item] of Object.entries(derived)){
    const input=form.elements[name];if(name!==editingField)input.value=item.value==null?'':String(item.value);
    let hint=input.parentElement.querySelector('[data-measure-hint]');
    if(!hint){hint=document.createElement('small');hint.dataset.measureHint='true';hint.className='hint';input.parentElement.append(hint);}
    hint.textContent=item.derived?'Calculé depuis '+foodMeasureLabels[item.source]:'';
    input.dataset.derived=String(item.derived);
  }
  const differences=foodMeasureComparisons(Object.fromEntries(Object.entries(derived).map(([name,item])=>[name,item.value])));
  $('#food-measure-comparisons').textContent=differences.length?'À vérifier : '+differences.map(item=>item.label+' pesée '+format(item.measured)+' g, contre '+format(item.fromDensity)+' g selon la densité').join(' ; ')+'. Les poids saisis par mesure restent prioritaires ; aucune valeur n’est remplacée.':'';
}
for(const name of foodMeasureNames)$('#food-form').elements[name].addEventListener('input',event=>{
  const form=event.currentTarget.form,values=foodMeasuredValues(form);values[name]=event.currentTarget.value===''?null:Number(event.currentTarget.value);
  form.dataset.foodMeasuredValues=JSON.stringify(values);
  updateFoodMeasureComparisons(name);
});
$('#food-form').elements.purchaseMode.addEventListener('change',event=>{
  const form=event.currentTarget.form;foodPurchaseMode(form);form.dataset.shoppingSettingsDirty='true';
  if(form.elements.purchaseMode.value==='named'){form.elements.purchaseCoveredUnitId.value=form.elements.shoppingUnitId.value;}
});
$('#food-form').elements.purchaseCoveredUnitId.addEventListener('change',event=>{
  const form=event.currentTarget.form;form.elements.shoppingUnitId.value=event.currentTarget.value;showFoodShoppingUnit(form);form.dataset.shoppingSettingsDirty='true';
});
$('#food-form').elements.shoppingUnitId.addEventListener('change',event=>{showFoodShoppingUnit(event.currentTarget.form);event.currentTarget.form.dataset.shoppingSettingsDirty='true';});
for(const name of ['shoppingGroupId','shoppingPackageQuantity','shoppingOrderLinkId'])$('#food-form').elements[name].addEventListener('change',event=>{event.currentTarget.form.dataset.shoppingSettingsDirty='true';});

$('#food-search').addEventListener('input', (event) => {
  clearTimeout(state.debounce);
  state.debounce = setTimeout(() => { state.query = event.target.value.trim(); state.offset = 0; refreshFoods(); }, 180);
});
$('#food-incomplete').addEventListener('change', (event) => { state.onlyIncomplete = event.target.checked; state.offset = 0; refreshFoods(); });
$('#food-category-filter').addEventListener('change',event=>{state.foodCategory=event.target.value;state.offset=0;refreshFoods();});
$('#food-missing-field').addEventListener('change',event=>{state.missingField=event.target.value;state.offset=0;$('#bulk-food-field').value=event.target.value||'foodCategory';refreshFoods();});
async function refreshFoodCategories(){
  const {categories,uncategorized}=await api('/api/foods/categories');
  const filter=$('#food-category-filter'),selected=filter.value;
  filter.replaceChildren(new Option('Toutes',''),new Option(`Sans catégorie (${uncategorized})`,'__none__'),...categories.map(item=>new Option(`${item.category} (${item.count})`,item.category)));
  filter.value=selected;
  if(filter.value!==selected){state.foodCategory='';state.offset=0;await refreshFoods();}
  $('#food-category-options').replaceChildren(...categories.map(item=>{const option=document.createElement('option');option.value=item.category;return option;}));
}
refreshFoodCategories().catch(()=>{});
$('#add-food-category').addEventListener('click',()=>{
  $('#food-category-form').reset();$('#food-category-message').textContent='';$('#food-category-dialog').showModal();
});
$('#cancel-food-category').addEventListener('click',()=>$('#food-category-dialog').close());
$('#food-category-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,button=form.querySelector('[type=submit]'),name=form.elements.name.value.trim();
  if(!name){showMessage($('#food-category-message'),'Saisis un nom de catégorie.');return;}
  button.disabled=true;
  try{
    const result=await api('/api/foods/categories',{method:'POST',body:JSON.stringify({name})});
    $('#food-category-dialog').close();
    await refreshFoodCategories().catch(()=>{});
    showMessage($('#food-list-message'),result.created?'Catégorie « '+result.category+' » créée.':'La catégorie « '+result.category+' » existe déjà.',true);
  }catch(error){showMessage($('#food-category-message'),'Création impossible : '+(error.body?.error??error.message));}
  finally{button.disabled=false;}
});
function moveFoodPage(direction){state.offset=Math.max(0,state.offset+direction*state.limit);refreshFoods();}
for(const selector of ['#previous-page','#previous-page-top'])$(selector).addEventListener('click',()=>moveFoodPage(-1));
for(const selector of ['#next-page','#next-page-top'])$(selector).addEventListener('click',()=>moveFoodPage(1));
$('#food-page-size').addEventListener('change',event=>{state.limit=Math.min(250,Math.max(1,Number(event.target.value)||50));state.offset=0;refreshFoods();});
$('#add-food').addEventListener('click', () => openFoodEditor());
$('#export-foods').addEventListener('click', async event => {
  const button = event.currentTarget;
  if (!state.household) return showMessage($('#food-list-message'), 'Choisis un foyer avant l’export.');
  button.disabled = true;
  try {
    const response = await fetch(`/api/foods/export?${new URLSearchParams({ householdId: state.household.id })}`, {
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `HTTP ${response.status}`);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lapinou-aliments.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showMessage($('#food-list-message'), 'Catalogue exporté. Le fichier contient tous les aliments du catalogue.', true);
  } catch (error) {
    showMessage($('#food-list-message'), `Export impossible : ${error.message}`);
  } finally {
    button.disabled = false;
  }
});
$('#find-external-nutrition').addEventListener('click', async () => {
  const matches = $('#nutrition-matches');
  const foodId = matches.dataset.foodId;
  matches.textContent = 'Recherche dans Open Food Facts…';
  try {
    const { products } = await api(`/api/foods/${foodId}/nutrition-suggestions`);
    matches.replaceChildren();
    if (!products.length) { matches.textContent = 'Aucun produit avec des valeurs nutritionnelles trouvé dans Open Food Facts.'; return; }
    for (const candidate of products) matches.append(externalNutritionCandidate(candidate, foodId));
  } catch (error) { matches.textContent = `Recherche externe impossible : ${error.body?.error ?? error.message}`; }
});

function externalNutritionCandidate(candidate, targetFoodId) {
  const card = document.createElement('article'); card.className = 'nutrition-candidate';
  const title = document.createElement('strong'); title.textContent = candidate.name;
  const reference = document.createElement('small'); reference.textContent = ['Open Food Facts', candidate.brand, candidate.quantity, `code-barres ${candidate.barcode}`].filter(Boolean).join(' · ');
  const sourceLink = document.createElement('a'); sourceLink.href = candidate.url; sourceLink.target = '_blank'; sourceLink.rel = 'noopener noreferrer'; sourceLink.textContent = 'Voir la fiche source';
  const values = document.createElement('p');
  const nutrientKeys = [['energyKcal', 'kcal'], ['proteinG', 'g protéines'], ['carbohydrateG', 'g glucides'], ['fatG', 'g lipides'], ['fibreG', 'g fibres']];
  values.textContent = nutrientKeys.map(([key, unit]) => `${format(candidate.nutrientsPer100g?.[key])} ${unit}`).join(' · ');
  const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'secondary'; apply.textContent = 'Appliquer les valeurs manquantes';
  apply.addEventListener('click', async () => {
    apply.disabled = true;
    try {
      const result = await api(`/api/foods/${targetFoodId}/complete-nutrition`, { method: 'POST', body: JSON.stringify({ source: 'open-food-facts', sourceReference: candidate.barcode }) });
      for (const key of ['energyKcal', 'proteinG', 'carbohydrateG', 'fatG', 'fibreG']) {
        if ($('#food-form').elements[key].value === '' && result.food.nutrientsPer100g[key] != null) $('#food-form').elements[key].value = result.food.nutrientsPer100g[key];
      }
      const labels = { energy_kcal: 'énergie', protein_g: 'protéines', carbohydrate_g: 'glucides', fat_g: 'lipides', fibre_g: 'fibres' };
      showMessage($('#food-message'), result.filledNutrients.length
        ? `Valeurs ajoutées : ${result.filledNutrients.map((key) => labels[key] ?? key).join(', ')}. Enregistre la fiche pour valider les autres modifications.`
        : 'Aucune valeur manquante disponible dans cette correspondance.', true);
      await refreshFoods();
    } catch (error) {
      showMessage($('#food-message'), `Complétion impossible : ${error.body?.error ?? error.message}`);
      apply.disabled = false;
    }
  });
  card.append(title, reference, sourceLink, values, apply); return card;
}

$$('.nav-button').forEach((button) => button.addEventListener('click', () => {
  setView(button.dataset.view);
  const menu=button.closest('.mobile-nav details');if(menu)menu.open=false;
}));

$('#food-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if(event.submitter?.value==='cancel'){$('#food-dialog').close();return;}
  const form = event.currentTarget;
  const numeric = (name) => form.elements[name].value === '' ? null : Number(form.elements[name].value);
  const purchaseFields = ['purchaseSingularLabel', 'purchasePluralLabel', 'purchaseCoveredQuantity'];
  const hasPurchaseUnit = form.elements.purchaseMode.value==='named';
  if (form.dataset.purchaseUnitReady === 'true' && hasPurchaseUnit && purchaseFields.some(name => !form.elements[name].value.trim())) {
    foodEditorDialog.select('shopping');
    $('#food-purchase-unit-status').textContent = 'Renseigne le singulier, le pluriel et la quantité contenue.';
    return;
  }
  const payload = {
    name: form.elements.name.value,
    brand: form.elements.brand.value || null,
    foodCategory: form.elements.foodCategory.value || null,
    aliases: form.elements.aliases.value.split(',').map((value) => value.trim()).filter(Boolean),
    nutrientsPer100g: Object.fromEntries(['energyKcal', 'proteinG', 'carbohydrateG', 'fatG', 'fibreG'].map((key) => [key, numeric(key)])),
    gramsPerMillilitre: foodMeasuredValues(form).gramsPerMillilitre,
    cookingFactor: numeric('cookingFactor'),
    gramsPerUnit: foodMeasurePayload(JSON.parse(form.dataset.otherUnitConversions||'{}'),{...foodMeasuredValues(form),pieceGrams:numeric('pieceGrams')}),
  };
  if(form.dataset.foodPortionRules!==undefined&&form.dataset.officialReadonly!=='proposal'){
    const rules=JSON.parse(form.dataset.foodPortionRules);
    for(const input of $$('[data-food-portion-unit]',form)){
      const unit=input.dataset.foodPortionUnit;
      if(input.value!=='') (rules[unit]??={}).roundingStep=Number(input.value);
      else if(rules[unit] && rules[unit].roundingStep!==null) delete rules[unit].roundingStep;
    }
    payload.portionRules=rules;
  }
  if (form.dataset.duplicateSource) {
    payload.sourceNote = form.dataset.duplicateSourceNote;
    payload.nutrientSourceNote = form.dataset.duplicateNutrientSourceNote;
  }
  const id = form.elements.id.value;
  let savedFood = false;
  try {
    let proposed=false,result;
    if(form.dataset.officialReadonly==='proposal'){
      const before=JSON.parse(form.dataset.originalCanonical);
      const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
      if(Object.keys(payload).some(key=>JSON.stringify(stable(payload[key]))!==JSON.stringify(stable(before[key])))){
        await api('/api/community/food-proposals',{method:'POST',body:JSON.stringify({foodId:id,input:payload})});proposed=true;
      }
      result={food:{id}};
    }else result=await api(id ? '/api/foods/'+id : '/api/foods', {method:id?'PATCH':'POST',body:JSON.stringify(payload)});
    if(proposed)showMessage($('#food-list-message'),'Correction proposée à l’administrateur. La fiche commune reste inchangée jusqu’à sa validation.',true);
    savedFood = true;
    form.elements.id.value = result.food.id;
    if (state.household && state.account?.role==='manager' && form.dataset.purchaseUnitReady === 'true') {
      if (hasPurchaseUnit) {
        await api('/api/household-purchase-units', { method: 'PUT', body: JSON.stringify({
          householdId: state.household.id, foodId: result.food.id,
          singularLabel: form.elements.purchaseSingularLabel.value,
          pluralLabel: form.elements.purchasePluralLabel.value,
          coveredQuantity: numeric('purchaseCoveredQuantity'),
          coveredUnitId: form.elements.purchaseCoveredUnitId.value,
          estimateNote: form.elements.purchaseEstimateNote.value,
        }) });
        form.dataset.purchaseUnitExists = 'true';
      } else if (form.dataset.purchaseUnitExists === 'true') {
        await api(`/api/household-purchase-units?householdId=${encodeURIComponent(state.household.id)}&foodId=${encodeURIComponent(result.food.id)}`, { method: 'DELETE' });
        form.dataset.purchaseUnitExists = 'false';
      }
    }
    if(state.household&&state.account?.role==='manager'&&form.dataset.shoppingSettingsReady==='true'&&form.dataset.shoppingSettingsDirty==='true'){
      await api('/api/food-shopping-settings',{method:'PUT',body:JSON.stringify({householdId:state.household.id,foodId:result.food.id,
        unitId:form.elements.shoppingUnitId.value,groupId:form.elements.shoppingGroupId.value,
        packageQuantity:hasPurchaseUnit||form.elements.shoppingPackageQuantity.value===''?null:Number(form.elements.shoppingPackageQuantity.value),
        orderLinkId:form.elements.shoppingOrderLinkId.value||null})});
    }
    $('#food-dialog').close();
    await refreshFoods();
    await refreshFoodCategories().catch(()=>{});
    if(state.household)await refreshFoodCookingConflicts();
    if (state.editingFoodFromShopping) { state.editingFoodFromShopping = false; await refreshShoppingList(); }
    await refreshFoodStores();
    if (state.editingFoodFromRecipe) showMessage($('#recipe-message'), proposed?'Correction proposée ; les valeurs actuelles restent appliquées.':'Fiche mise à jour. Les valeurs seront recalculées à l’enregistrement de la recette.', true);
    if(form.dataset.correctionRecipeId&&!proposed){await refreshRecipes();await showRecipeCard(form.dataset.correctionRecipeId);}
    if(!$('#admin-panel-catalogue').hidden){catalogueEstimateSelected.clear();invalidateCatalogueEstimatePreview();await loadCatalogueEstimates(true);}
  } catch (error) {
    if (savedFood) {
      showMessage($('#food-message'), `Fiche enregistrée, mais réglage d’unité d’achat non enregistré : ${error.body?.error ?? error.message}`);
      return;
    }
    const duplicates = error.body?.matches?.map((food) => food.name).join(', ');
    showMessage($('#food-message'), error.body?.error === 'possible-duplicate' ? `Cette fiche ressemble à un aliment déjà présent : ${duplicates}.` : error.body?.error==='cooking-factor-in-use' ? 'Ce coefficient est utilisé par une recette qui cuit cet aliment. Modifie d’abord ses ingrédients.' : `Enregistrement impossible : ${error.body?.error ?? error.message}`);
  }
});

async function loadHouseholds(){
  const root=$('#household-box');
  try{
    const {households}=await api('/api/households');
    const previousId=state.household?.id;
    state.household=households.find(h=>h.id===state.account?.householdId)??null;
    if(previousId!==state.household?.id){
      state.ingredients=[];state.recipeCatalogCategories=null;state.recipeCatalogHouseholdId=null;
      ingredientSearch.value='';
      ingredientSearch.dispatchEvent(new Event('input'));
      $('#ingredient-stock-query').value='';
      $('#ingredient-stock-filter').value='all';
      renderIngredientStock(state.ingredients);
    }
    root.replaceChildren();
    if(!state.household){root.textContent='Aucun foyer associé · Administration → Comptes et foyers';return;}
    const label=document.createElement('label');label.textContent='Foyer';
    const select=document.createElement('select');select.setAttribute('aria-label','Foyer actif');
    for(const house of households)select.add(new Option(house.name,house.id));
    select.value=state.household.id;select.disabled=households.length<2;
    select.addEventListener('change',()=>accountUI.changeHousehold(select.value));
    label.append(select);root.append(label);
  }catch{root.textContent='Foyer indisponible';}
}

function addRecipeLine(initial = null) {
  if(initial?.recipeId)return addRecipeIngredientLine(initial);
  const row = document.createElement('div'); row.className = 'recipe-line';
  const foodBox = document.createElement('div'); foodBox.className = 'food-choice';
  const search = document.createElement('input'); search.type = 'search'; search.placeholder = 'Rechercher un aliment'; search.autocomplete = 'off';
  const select = document.createElement('select'); select.setAttribute('aria-label', 'Aliment lié'); select.innerHTML = '<option value="">Choisir un aliment</option>';
  const changeMatch = document.createElement('button'); changeMatch.type = 'button'; changeMatch.className = 'text-button change-match hidden'; changeMatch.textContent = 'Changer l’aliment';
  const editFood = document.createElement('button'); editFood.type = 'button'; editFood.className = 'text-button edit-food hidden'; editFood.textContent = 'Fiche aliment';
  const incompleteTag = document.createElement('span'); incompleteTag.className = 'incomplete-tag hidden'; incompleteTag.textContent = 'Incomplet';
  incompleteTag.setAttribute('aria-label', 'Données nutritionnelles ou conversion à compléter');
  if (initial?.incomplete) incompleteTag.classList.remove('hidden');
  editFood.addEventListener('click', () => { if (select.value) openFoodEditor(select.value, { fromRecipe: true }); });
  changeMatch.addEventListener('click', () => { select.value = ''; search.value = ''; search.classList.remove('hidden'); row.classList.remove('has-match'); changeMatch.classList.add('hidden'); editFood.classList.add('hidden'); incompleteTag.classList.add('hidden'); search.focus(); });
  const hint = document.createElement('div'); hint.className = 'food-hint'; hint.setAttribute('aria-live', 'polite');
  if (initial?.foodId) { select.add(new Option(initial.foodName ?? 'Aliment sélectionné', initial.foodId, true, true)); search.classList.add('hidden'); row.classList.add('has-match'); changeMatch.classList.remove('hidden'); editFood.classList.remove('hidden'); }
  else if (initial?.foodName) search.value = initial.foodName;
  let timeout;
  search.addEventListener('input', () => {
    select.value = '';
    clearTimeout(timeout);
    timeout = setTimeout(async () => {
      if (search.value.trim().length < 2) return;
      try {
        const { foods } = await api(`/api/foods?q=${encodeURIComponent(search.value.trim())}&limit=20&unit=${encodeURIComponent(unit.value)}`);
        select.replaceChildren(new Option(foods.length ? 'Choisir un aliment' : 'Aucun aliment correspondant', ''), ...foods.map((food) => new Option(`${food.name}${food.brand ? ` · ${food.brand}` : ''}`, food.id)));
        hint.replaceChildren(document.createTextNode(foods.length
          ? 'Aucune suggestion ne convient ? Tu peux créer cette fiche sans inventer ses valeurs nutritionnelles. ' : 'Aucun résultat. Tu peux créer cette fiche sans inventer ses valeurs nutritionnelles. '));
          const create = document.createElement('button'); create.type = 'button'; create.className = 'text-button'; create.textContent = `Créer « ${search.value.trim()} »`;
          create.addEventListener('click', async () => {
            const name = search.value.trim();
            create.disabled = true;
            try {
              const { food } = await api('/api/foods', { method: 'POST', body: JSON.stringify({
                name, brand: null, aliases: [],
                nutrientsPer100g: { energyKcal: null, proteinG: null, carbohydrateG: null, fatG: null, fibreG: null },
                gramsPerMillilitre: null, gramsPerUnit: {},
              }) });
              select.replaceChildren(new Option(food.name, food.id, true, true));
              select.dispatchEvent(new Event('change'));
              search.classList.add('hidden'); row.classList.add('has-match'); changeMatch.classList.remove('hidden'); editFood.classList.remove('hidden');
              search.value = '';
              hint.textContent = 'Fiche créée. Les nutriments restent à compléter dans le catalogue.';
              await refreshFoods();
            } catch (error) {
              const matches = error.body?.matches ?? [];
              if (matches.length) {
                select.replaceChildren(new Option('Choisir une fiche existante', ''), ...matches.map((food) => new Option(food.name, food.id)));
                hint.textContent = 'Une fiche similaire existe déjà : sélectionne-la dans la liste.';
              } else {
                hint.textContent = `Création impossible : ${error.body?.error ?? error.message}`;
                create.disabled = false;
              }
            }
          });
        hint.append(create);
      } catch { select.replaceChildren(new Option('Catalogue indisponible', '')); hint.textContent = ''; }
    }, 180);
  });
  select.addEventListener('change', () => {
    incompleteTag.classList.add('hidden');
    if (select.value) { search.value = ''; search.classList.add('hidden'); row.classList.add('has-match'); changeMatch.classList.remove('hidden'); editFood.classList.remove('hidden'); hint.replaceChildren(); }
    else { search.classList.remove('hidden'); row.classList.remove('has-match'); changeMatch.classList.add('hidden'); editFood.classList.add('hidden'); }
  });
  const quantity = document.createElement('input'); quantity.type = 'number'; quantity.min = '0.01'; quantity.step = 'any';
  quantity.value = initial && Object.hasOwn(initial, 'quantity') ? String(initial.quantity ?? '') : '100';
  quantity.placeholder = quantity.value ? '' : 'À préciser'; quantity.required = true; quantity.setAttribute('aria-label', 'Quantité');
  const unit = document.createElement('select'); unit.setAttribute('aria-label', 'Unité');
  for (const [id, label] of [['g','g'],['kg','kg'],['ml','ml'],['l','l'],['tsp','c. à café'],['tbsp','c. à soupe'],['cup','tasse'],['pinch','pincée'],['scoop','scoop (60 ml)'],['piece','pièce']]) unit.add(new Option(label, id));
  if (initial?.unitId) unit.value = initial.unitId;
  if (initial?.unknownUnit) { unit.add(new Option('Unité à préciser', ''), 0); unit.value = ''; unit.required = true; }
  unit.addEventListener('change', () => { if (search.value.trim().length >= 2) search.dispatchEvent(new Event('input')); });
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-line'; remove.textContent = '×'; remove.setAttribute('aria-label', 'Supprimer cet ingrédient'); remove.addEventListener('click', () => removeRecipeIngredient(row));
  const serving = document.createElement('select'); serving.name = 'servingPart'; serving.className = 'serving-part-choice'; serving.setAttribute('aria-label','Partie servie');
  serving.add(new Option('Viande, légumes, sauce','main')); serving.add(new Option('Féculents','starch')); serving.add(new Option('Légumes','vegetables')); serving.value = initial?.servingPart ?? 'main';
  const servingMode=$('#recipe-form').elements.servingMode.value;
  serving.hidden = servingMode === 'original';
  if(servingMode === 'whole') {
    serving.options[0].textContent='Autre ingrédient du plat';serving.options[1].textContent='Féculent intégré au plat';
    if(Number(initial?.cookingFactor)>1)serving.value='starch';
  }
  serving.options[2].hidden = $('#recipe-form').elements.servingMode.value !== 'three';
  serving.options[2].disabled = serving.options[2].hidden;
  if(!serving.options[2].hidden) serving.options[0].textContent='Viande / protéines et sauce';
  serving.addEventListener('change',updateServingConfiguration);
  const cooking = document.createElement('input'); cooking.type='hidden';cooking.name='cookingFactor';cooking.value=String(initial?.cookingFactor??1);
  const cookingState=document.createElement('select');cookingState.name='cookingState';cookingState.required=true;
  if(!initial?.cookingState)cookingState.add(new Option('Choisir l’état…',''));
  else if(initial.cookingState==='legacy')cookingState.add(new Option('Calcul historique · à vérifier','legacy'));
  cookingState.add(new Option('Servi cru · poids inchangé','served_raw'));
  cookingState.add(new Option('Cuit dans cette recette · poids cru saisi','cooked_from_raw'));
  cookingState.add(new Option('Ajouté déjà cuit · poids cuit saisi','already_cooked'));
  cookingState.value=initial?.cookingState??'';
  const controls=document.createElement('div');controls.className='recipe-line-controls';
  const field=(text,input,className)=>{const label=document.createElement('label');label.className=className;label.append(document.createTextNode(text),input);return label;};
  const quantityField=field('Quantité',quantity,'ingredient-quantity-field'),unitField=field('Unité',unit,'ingredient-unit-field');
  const servingField=field(servingMode === 'whole'?'Type d’ingrédient':'Partie servie',serving,'ingredient-serving-field');
  servingField.hidden=serving.hidden;
  controls.append(quantityField,unitField,servingField,field('État de l’ingrédient',cookingState,'ingredient-cooking-state-field'),cooking,remove);
  const actions=document.createElement('div');actions.className='ingredient-actions';actions.append(changeMatch,editFood);
  foodBox.append(search,select,incompleteTag);row.append(foodBox,controls,hint,actions,ingredientPortionFields(initial?.portionRule));$('#recipe-lines').append(row);
  if (initial?.foodId) changeMatch.classList.remove('hidden');
  recipeChoices.attach(row,initial?.choiceGroup);
  // Imported ingredient names are already a useful search query. Trigger the
  // same lookup as typing so the dropdown is populated during recipe review.
  if (initial?.foodName && !initial?.foodId) search.dispatchEvent(new Event('input'));
}

function componentUnitOptions(recipe) {
  const units=new Set([recipe.yield.unitId,...Object.keys(recipe.outputUnits??{}),'g']);
  if(units.has('g'))units.add('kg');
  if(units.has('ml'))units.add('l');
  return [...units].map(id=>[id,({piece:'pièce',slice:'tranche',portion:'portion'})[id]??id]);
}
function addRecipeIngredientLine(initial=null) {
  const row=document.createElement('div');row.className='recipe-line recipe-ingredient-line';
  const box=document.createElement('div');box.className='food-choice';
  const caption=document.createElement('span');caption.textContent='Préparation maison';
  const select=document.createElement('select');select.setAttribute('aria-label','Recette liée');select.required=true;
  select.add(new Option('Choisir une préparation…',''));
  for(const recipe of state.recipes.filter(r=>r.id!==state.editingRecipeId&&(!r.choiceInstance||r.id===initial?.recipeId)&&(!r.recipeArchived||r.id===initial?.recipeId)).sort((a,b)=>a.name.localeCompare(b.name,'fr')))select.add(new Option(recipe.name,recipe.id));
  select.value=initial?.recipeId??'';
  const quantity=document.createElement('input');quantity.type='number';quantity.min='0.001';quantity.max='100000';quantity.step='any';quantity.required=true;quantity.value=String(initial?.quantity??1);quantity.setAttribute('aria-label','Quantité');
  const unit=document.createElement('select');unit.setAttribute('aria-label','Unité');unit.required=true;
  const hint=document.createElement('p');hint.className='hint';
  const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent='Voir la préparation';
  link.addEventListener('click',()=>{if(select.value)showRecipeCard(select.value);});
  const refresh=()=>{const recipe=state.recipes.find(r=>r.id===select.value);unit.replaceChildren();link.hidden=!recipe;
    if(!recipe){hint.textContent='Ajoute d’abord ta recette de pain, sauce ou accompagnement dans les recettes.';return;}
    for(const [id,label] of componentUnitOptions(recipe))unit.add(new Option(label,id));
    unit.value=initial?.recipeId===recipe.id?initial.unitId:recipe.yield.unitId;
    hint.textContent='Base : '+formatQty(recipe.yield.amount)+' '+recipe.yield.unitId+'. '+Object.entries(recipe.outputUnits??{}).map(([key,value])=>formatQty(value)+' '+key).join(' · ')+'. Les préparations suivies en stock doivent être fabriquées avant le plat.';
  };
  select.addEventListener('change',refresh);refresh();
  const serving=document.createElement('select');serving.name='servingPart';serving.className='serving-part-choice';
  for(const [id,label] of [['main','Viande, légumes, sauce'],['starch','Féculents'],['vegetables','Légumes']])serving.add(new Option(label,id));
  serving.value=initial?.servingPart??'main';
  const factor=document.createElement('select');factor.name='cookingFactor';factor.className='component-cooking-factor';factor.add(new Option('Déjà préparé — ×1','1'));
  const controls=document.createElement('div');controls.className='recipe-line-controls';
  const field=(text,input)=>{const label=document.createElement('label');label.className=input===quantity?'ingredient-quantity-field':input===unit?'ingredient-unit-field':'ingredient-serving-field';label.append(document.createTextNode(text),input);return label;};
  const remove=document.createElement('button');remove.type='button';remove.className='remove-line';remove.textContent='×';remove.setAttribute('aria-label','Supprimer cette préparation');remove.addEventListener('click',()=>removeRecipeIngredient(row));
  controls.append(field('Quantité',quantity),field('Unité',unit),field('Partie servie',serving),remove);
  box.append(caption,select);row.append(box,controls,hint,link,factor,ingredientPortionFields(initial?.portionRule));factor.hidden=true;$('#recipe-lines').append(row);updateServingConfiguration();
}
function removeRecipeIngredient(row) {
  const rows=$$('.recipe-line',$('#recipe-lines'));
  const position=rows.indexOf(row)+1;
  for(const other of rows){
    const reference=$('[data-portion-rule="referenceIndex"]',other);
    if(!reference?.value || !position)continue;
    const value=Number(reference.value);
    if(value===position)reference.value='';
    else if(value>position)reference.value=String(value-1);
  }
  row.remove();
}
function ingredientPortionFields(rule={}) {
  const panel=document.createElement('details');
  panel.className='ingredient-portion-rule';
  const summary=document.createElement('summary');summary.textContent='Exception de portionnement';
  panel.hidden=!Object.keys(rule??{}).length&&!document.getElementById?.('recipe-show-partition-exceptions')?.checked;
  panel.append(summary);
  const control=(name,label,input)=>{
    input.dataset.portionRule=name;
    const field=document.createElement('label');
    field.append(document.createTextNode(label),input);
    panel.append(field);
  };
  const selects={
    behavior:[['','Par défaut'],['target','Quantité cible'],['fixed-per-person','Fixe par personne'],
      ['fixed-per-preparation','Fixe par préparation'],['adjust-calories','Selon les calories'],
      ['adjust-weight','Selon le poids disponible'],['proportional','Proportionnelle à une ligne']],
    ingredientKind:[['','Automatique'],['meat','Viande'],['fish','Poisson'],['starch','Féculent'],
      ['vegetable','Légume'],['frozenVegetable','Légume surgelé'],['fruit','Fruit'],['egg','Œuf'],
      ['avocado','Avocat'],['cucumber','Concombre'],['culturedDairy','Yaourt ou fromage blanc'],
      ['cheese','Fromage'],['stock','Bouillon'],['coulis','Coulis'],['cream','Crème'],['milk','Lait'],
      ['lemonJuice','Jus de citron'],['oil','Huile'],['flour','Farine'],['whey','Whey'],
      ['yeast','Levure'],['spice','Épice']],
  };
  for(const [name,options] of Object.entries(selects)){
    const input=document.createElement('select');
    options.forEach(([value,label])=>input.add(new Option(label,value)));
    if(rule[name]!=null&&!options.some(([value])=>value===rule[name]))input.add(new Option(rule[name],rule[name]));
    input.value=rule[name]??'';
    control(name,name==='behavior'?'Comportement':'Type pour les arrondis',input);
  }
  for(const [name,label] of [['target','Cible'],['minimum','Minimum par préparation'],['maximum','Maximum par préparation'],
    ['roundingStep','Pas d’arrondi'],['referenceIndex','Numéro de la ligne de référence'],['ratio','Coefficient de proportion'],
    ['retainedWaterGPerUnit','Eau retenue en g par unité']]){
    const input=document.createElement('input');input.type='number';input.min=name==='referenceIndex'?'1':'0';
    input.step=name==='referenceIndex'?'1':'any';
    input.value=rule[name]==null?'':String(name==='referenceIndex'?rule[name]+1:rule[name]);
    if(name==='roundingStep'&&Object.hasOwn(rule,name)&&rule[name]===null)input.dataset.explicitNull='true';
    control(name,label,input);
  }
  const protein=document.createElement('select');for(const [value,label] of [['','Automatique'],['true','Oui'],['false','Non']])protein.add(new Option(label,value));protein.value=rule.primaryProtein==null?'':String(rule.primaryProtein);
  control('primaryProtein','Source protéique principale',protein);
  return panel;
}
function recipeLineInput(row) {
  const component=$('select[aria-label="Recette liée"]',row);
  const portionRule=Object.fromEntries($$('[data-portion-rule]',row).flatMap(input=>{
    const key=input.dataset.portionRule;
    if(input.type==='checkbox')return input.checked?[[key,true]]:[];
    if(input.value==='')return input.dataset.explicitNull==='true'?[[key,null]]:[];
    if(key==='primaryProtein')return [[key,input.value==='true']];
    return [[key,input.type==='number'?Number(input.value)-(key==='referenceIndex'?1:0):input.value]];
  }));
  return {...(row.querySelector('.ingredient-portion-rule')?{portionRule}:{}),...(component?{recipeId:component.value}:{foodId:$('select[aria-label="Aliment lié"]',row).value}),
    quantity:Number($('input[aria-label="Quantité"]',row).value),unitId:$('select[aria-label="Unité"]',row).value};
}
document.getElementById?.('recipe-show-partition-exceptions')?.addEventListener('change',event=>{
  for(const panel of document.querySelectorAll('#recipe-lines .ingredient-portion-rule')){
    const hasRule=[...panel.querySelectorAll('[data-portion-rule]')].some(input=>input.value!==''||input.dataset.explicitNull==='true');
    panel.hidden=!event.target.checked&&!hasRule;
  }
});
$('#add-recipe-line').addEventListener('click',()=>addRecipeIngredientLine());

$('#add-line').addEventListener('click', addRecipeLine);
function updateServingConfiguration() {
  const form = $('#recipe-form'); const mode = form.elements.servingMode.value;

  const split = ['separate','three'].includes(mode);

  $('#recipe-lines').classList.toggle('serving-parts-active',split);
  $$('.serving-part-choice').forEach(select => {
    select.hidden = mode === 'original';
    select.closest('label').hidden=select.hidden;
    select.closest('label').firstChild.textContent=mode === 'whole'?'Type d’ingrédient':'Partie servie';
    select.options[0].textContent = mode === 'whole' ? 'Autre ingrédient du plat' : mode === 'three' ? 'Viande / protéines et sauce' : 'Viande, légumes, sauce';
    select.options[1].textContent = mode === 'whole' ? 'Féculent intégré au plat' : 'Féculents';
    select.options[2].hidden = mode !== 'three';
    select.options[2].disabled = mode !== 'three';
    if(mode !== 'three' && select.value === 'vegetables') select.value = 'main';
  });
  const status=$('#serving-assignment-status');
  status.classList.toggle('hidden',!split);
  const starchLines=$$('.serving-part-choice').filter(select=>select.value==='starch').length;
  status.textContent=starchLines ? `${starchLines} ingrédient(s) affecté(s) aux féculents. Les autres restent dans le plat.` : 'Choisis « Féculents » sur la ligne du riz, des pâtes ou des autres féculents dans les ingrédients ci-dessous. Cette affectation est nécessaire pour enregistrer deux parties.';
  if(mode === 'three') status.textContent='Choisis le service de chaque ingrédient.';
}
function currentPortioningSuggestion(){
  const form=$('#recipe-form');
  const ingredients=$$('.recipe-line').map(row=>{
    const select=$('select[aria-label="Aliment lié"], select[aria-label="Recette liée"]',row);
    return {name:select?.value?select.selectedOptions[0]?.textContent:$('input[type="search"]',row)?.value};
  });
  const input={yieldUnit:form.elements.yieldUnit.value,recipeType:form.elements.recipeType.value,
    name:form.elements.name.value,instructions:form.elements.instructions.value,ingredients};
  return {...suggestRecipePortioning(input),input};
}
let reviewedPortioningSuggestion=null;
function reviewPortioningSuggestion(){
  const suggestion=currentPortioningSuggestion();
  const status=$('#portioning-suggestion-status');
  const apply=$('#apply-portioning-suggestion');
  reviewedPortioningSuggestion=suggestion;
  apply.hidden=suggestion.mode==='ambiguous';
  if(apply.hidden){
    status.textContent='Mode à vérifier. Le rendement et les instructions ne suffisent pas à déterminer le service.';
    return;
  }
  const names={main:'Plat ou protéines',starch:'Féculents',vegetables:'Légumes'};
  const grouping=['separate','three'].includes(suggestion.mode)?suggestion.parts.map((part,index)=>{
    const name=suggestion.input.ingredients[index].name;
    return name?name+' → '+names[part]:null;
  }).filter(Boolean).join(' · '):'';
  status.textContent='Mode suggéré · '+recipePortioningLabels[suggestion.mode]+(grouping?' · '+grouping:'');
}
$('#suggest-portioning').addEventListener('click',reviewPortioningSuggestion);
$('#apply-portioning-suggestion').addEventListener('click',()=>{
  const suggestion=currentPortioningSuggestion();
  if(!reviewedPortioningSuggestion||JSON.stringify(suggestion.input)!==JSON.stringify(reviewedPortioningSuggestion.input)){
    reviewPortioningSuggestion();
    return;
  }
  $('#recipe-form').elements.servingMode.value=suggestion.mode==='piece'?'original':suggestion.mode;
  $$('.serving-part-choice').forEach((select,index)=>{select.value=suggestion.parts[index]??'main';});
  updateServingConfiguration();
  $('#apply-portioning-suggestion').hidden=true;
});
$('#recipe-form').elements.servingMode.addEventListener('change',updateServingConfiguration);
$('#recipe-form').elements.recipeType.addEventListener('change', () => {
  const form = $('#recipe-form');
  if (!['dish','salad'].includes(form.elements.recipeType.value) && ['separate','three'].includes(form.elements.servingMode.value)) form.elements.servingMode.value = 'whole';
  if (['dessert','beverage','sauce'].includes(form.elements.recipeType.value)) form.elements.servingMode.value = 'original';
  updateServingConfiguration();
});
$('#recipe-choice-lists').addEventListener('click',()=>recipeChoices.manage());
$('#new-recipe').addEventListener('click', () => openRecipeEditor());
$('#cancel-recipe').addEventListener('click', () => recipeEditorDialog.close());
$('#delete-current-recipe')?.addEventListener('click',event=>{
  if(state.editingRecipeForDeletion)requestRecipeDeletion(state.editingRecipeForDeletion,event.currentTarget,$('#recipe-delete-message'));
});
$('#ignore-import-draft').addEventListener('click', async (event) => {
  const draftId = state.importingDraftId;
  if (!draftId || !state.household) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api(`/api/recipe-imports/${draftId}/discarded`, { method: 'POST', body: JSON.stringify({ householdId: state.household.id }) });
    state.importingDraftId = null;
    state.generateImportedImage = false;
    button.classList.add('hidden');
    recipeEditorDialog.close({discard:true});
    $('#recipe-form').classList.add('hidden');
    $('#recipe-result').classList.add('hidden');
    $('#recipe-import-source')?.remove();
    await setView('import');
    showMessage($('#recipe-import-message'), 'Brouillon ignoré.', true);
  } catch {
    showMessage($('#recipe-message'), 'Impossible d’ignorer ce brouillon.');
  } finally {
    button.disabled = false;
  }
});
$('#recipe-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = $('#recipe-message'); message.textContent = '';
  if(recipeEditorDialog.isBusy()||!recipeEditorDialog.validate())return;
  if (!state.household) { showMessage(message, 'Crée d’abord un foyer en haut de la page.'); return; }
  const lines = $$('.recipe-line').map(recipeLineInput);
  if(lines.some(line=>!line.foodId&&!line.recipeId)){
    recipeEditorDialog.select('ingredients');showMessage(message,'Associe chaque ligne à un aliment ou à une préparation maison.');return;
  }
  const form = event.currentTarget;
  const servingMode = form.elements.servingMode.value;
  const servingOptions = { servingMode, separateStarch: servingMode !== 'original', cookingFactors: { main:1, starch:1, vegetables:1 } };
  $$('.recipe-line').forEach((row,index) => { lines[index].servingPart = ['separate','three'].includes(servingMode) ? $('select[name="servingPart"]',row).value : 'main'; const factor=$('[name="cookingFactor"]',row).value; lines[index].cookingFactor=factor === '' ? null : Number(factor);if(lines[index].foodId)lines[index].cookingState=$('select[name="cookingState"]',row).value; });
  if (['separate','three'].includes(servingMode) && !lines.some(line=>line.servingPart === 'starch')) {
    showMessage(message,'Affecte le riz ou les autres féculents à « Féculents » sur leurs lignes d’ingrédients avant d’enregistrer. Le service séparé est conservé dans le formulaire.');
    recipeEditorDialog.select('ingredients');
    return;
  }
  if (servingMode === 'three' && !lines.some(line=>line.servingPart === 'vegetables')) {
    recipeEditorDialog.select('ingredients');showMessage($('#recipe-message'),'Affecte au moins un ingrédient à « Légumes » avant d’enregistrer les trois parties.');return;
  }
  recipeEditorDialog.setBusy(true);
  try {
    const path = state.editingRecipeId ? `/api/recipes/${state.editingRecipeId}` : '/api/recipes';
    const method = state.editingRecipeId ? 'PUT' : 'POST';
    const { recipe } = await api(path, { method, body: JSON.stringify({ name: form.elements.name.value, description: form.elements.description.value, productionType: form.elements.productionType.value, minimumProductionAmount:Number(form.elements.minimumProductionAmount.value||0),minimumProductionUnitId:form.elements.minimumProductionUnitId.value, recipeType: form.elements.recipeType.value, catalogClassification:{categoryId:form.elements.catalogCategory.value,subcategoryId:form.elements.catalogSubcategory.value||null}, mealMoments: [...form.querySelectorAll('input[name="mealMoments"]:checked')].map((input) => input.value), instructions: form.elements.instructions.value,steps:recipeMethodEditor.steps(),cooking:recipeMethodEditor.cooking(),reviewValidated:form.elements.reviewValidated.checked,ratingEnabled:form.elements.ratingEnabled.checked, sourceUrl: form.elements.sourceUrl.value || null, householdId: state.household.id, yield: { amount: Number(form.elements.yieldAmount.value), unitId: form.elements.yieldUnit.value }, outputUnits:Object.fromEntries(['piece','slice','portion','g','ml'].flatMap(unit=>{const value=form.elements['output_'+unit]?.value;return value?[[unit,Number(unit===form.elements.yieldUnit.value?form.elements.yieldAmount.value:value)]]:[];})), ...servingOptions,choiceGroups:recipeChoices.serialize(Array.from(document.querySelectorAll('#recipe-lines > .recipe-line'))), lines }) });
    const generateImage=state.generateImportedImage;state.generateImportedImage=false;
    if (state.importingDraftId) {
      await api(`/api/recipe-imports/${state.importingDraftId}/converted`, { method: 'POST', body: JSON.stringify({ householdId: state.household.id }) });
      state.importingDraftId = null;
      $('#ignore-import-draft')?.classList.add('hidden');
    }
    renderRecipe(recipe); showMessage(message, recipe.replacesRecipeId?'Recette enregistrée. Les anciens lots et repas gardent leur version.':'Recette enregistrée. Les valeurs affichées sont calculées depuis le catalogue.', true);
    state.editingRecipeId = null;
    state.editingRecipeForDeletion=null;$('#delete-current-recipe')?.classList.add('hidden');
    $('#recipe-form-title').textContent = 'Nouvelle recette';
    if(generateImage&&recipeImageConfig.enabled){
      showMessage(message,'Recette enregistrée. Création de son illustration…',true);
      try{await api(`/api/recipes/${recipe.id}/image/ai`,{method:'POST',body:JSON.stringify({householdId:state.household.id}),signal:AbortSignal.timeout(100_000)});showMessage(message,'Recette enregistrée et illustration créée. Tu peux la remplacer par une photo personnelle.',true);}
      catch(error){showMessage(message,`Recette enregistrée. ${recipeImageErrorMessage(error)} Tu peux réessayer depuis le bouton Photo.`,false);}
    }
    await refreshRecipes();await Promise.all([refreshShopping(),refreshCalendar(),refreshDashboard()]);
    showMessage($('#recipe-list-message'), message.textContent||'Recette enregistrée.',true);
    if(recipe.replacesRecipeId){const update=document.createElement('button');update.type='button';update.className='secondary';update.textContent='Actualiser les repas à préparer';update.addEventListener('click',()=>replacePlannedRecipe({id:recipe.replacesRecipeId},$('#shopping-start').value,$('#shopping-end').value));$('#recipe-list-message').append(update);}
    recipeEditorDialog.close({discard:true});
  } catch (error) {
    const servingErrors={
      'invalid-recipe-steps':'Vérifie les étapes : au plus 300 étapes et 20 000 caractères au total.',
      'invalid-cooking-details':'Vérifie les durées en minutes entières et la température entre 0 et 500 °C.',
      'invalid-recipe-validation':'La validation doit être cochée ou décochée.',
      'recipe-output-in-use':'Cette préparation a déjà été utilisée dans une autre production. Garde son unité et ses parties de service pour préserver l’historique ; duplique-la pour créer un autre format.',
      'recipe-ingredient-cycle':'Une préparation ne peut pas contenir elle-même, même via une autre recette.',
      'recipe-ingredient-not-found':'Une préparation liée est indisponible dans ce foyer. Choisis une recette existante.',
      'recipe-ingredient-unit-missing':'Cette unité n’est pas définie pour la préparation choisie. Renseigne son équivalence dans la recette source (par exemple 20 tranches pour un pain).',
      'invalid-output-units':'Vérifie les équivalences : valeurs positives, et même quantité que le rendement pour son unité.',
      'invalid-production-minimum':'Le lot minimum doit être un nombre positif ou nul, dans une unité reconnue.',
      'production-minimum-requires-tracking':'Choisis un type dans « Production à suivre » avant de définir un lot minimum.',
      'production-minimum-unit-missing':'Renseigne l’équivalence de cette unité dans « Utiliser cette recette à la pièce, à la tranche… » avant de définir le lot minimum.',

      'starch-ingredients-required':'Affecte au moins un ingrédient à la partie « Féculents » avant d’enregistrer le service séparé.',
      'vegetable-ingredients-required':'Affecte au moins un ingrédient à la partie « Légumes » avant d’enregistrer les trois parties.',
      'serving-weight-conversion-required':'Pour estimer les grammes, complète la conversion en grammes des ingrédients exprimés en ml, cuillères ou pièces dans leurs fiches aliments.',
      'invalid-serving-parts':'La séparation des féculents est réservée aux plats. Garde au moins un ingrédient dans la partie principale.',
      'invalid-cooking-factor':'Le coefficient de cuisson doit être un nombre positif, au maximum 10.',
      'invalid-cooking-state':'Choisis si chaque aliment est servi cru, cuit dans la recette ou ajouté déjà cuit.',
      'cooking-factor-required':'Renseigne le coefficient de cuisson dans la fiche de cet aliment avant de choisir « Cuit dans cette recette ».',
      'serving-parts-cannot-be-disabled':'Le retour aux proportions de la recette est prévu pour « Préparation servie ensemble ». Les modes avec plusieurs parties ne peuvent pas être regroupés automatiquement.',
      'serving-part-removal-not-supported':'Une partie déjà utilisée ne peut pas être supprimée implicitement. Conserve les parties existantes pour protéger le planning et le stock.',
      'recipe-replaced':'Cette fiche a déjà été remplacée. Ouvre sa version actuelle depuis la liste des recettes.',
    };
    showMessage(message,servingErrors[error.body?.error] ?? `Enregistrement impossible : ${error.body?.error ?? error.message}`);
  } finally { recipeEditorDialog.setBusy(false); }
});

async function openRecipeEditor(id = null, duplicate = false) {
  await refreshProductionTypes();
  try{await refreshRecipeCatalog();}catch(error){showMessage($('#recipe-list-message'),'Classement indisponible : '+(error.body?.error??error.message));return;}
  $('#portioning-suggestion-status')?.replaceChildren();
  const applySuggestion=$('#apply-portioning-suggestion');if(applySuggestion)applySuggestion.hidden=true;
  const form = $('#recipe-form');
  $('#recipe-import-source')?.remove();
  form.reset();form.elements.ratingEnabled.checked=true;recipeMethodEditor.load();
  setRecipeCatalogEditor({recipeType:'dish'});
  populateProductionTypeSelect(form.elements.productionType,'none');
  $('#recipe-lines').replaceChildren();
  $('#recipe-message').textContent = '';
  $('#recipe-result').classList.add('hidden');
  state.editingRecipeId = duplicate ? null : id;
  if($('#recipe-variant-preview'))$('#recipe-variant-preview').hidden=true;
  state.editingRecipeForDeletion=null;
  const remove=$('#delete-current-recipe');if(remove){remove.classList.add('hidden');remove.disabled=true;}
  const deleteMessage=$('#recipe-delete-message');if(deleteMessage)deleteMessage.textContent='';
  state.importingDraftId = null;
  $('#ignore-import-draft')?.classList.add('hidden');
  state.generateImportedImage=false;
  $('#recipe-form-title').textContent = duplicate ? 'Dupliquer une recette' : id ? 'Modifier la recette' : 'Nouvelle recette';
  if (id) {
    try {
      const { recipe } = await api(`/api/recipes/${id}`);
      const compare=$('#recipe-variant-preview');if(compare&&!duplicate){compare.hidden=!recipe.choiceGroups?.length;compare.onclick=()=>recipeChoices.compare(recipe);}
      if(!duplicate&&recipe.replacedByRecipeId)return openRecipeEditor(recipe.replacedByRecipeId);
      if(!duplicate){state.editingRecipeForDeletion=recipe;if(remove){remove.classList.remove('hidden');remove.disabled=false;}}
      form.elements.name.value = duplicate ? `${recipe.name.slice(0,190)} (variante)` : recipe.name;
      form.elements.description.value = recipe.description ?? '';
      if(recipe.recipeType && form.elements.recipeType.options && ![...form.elements.recipeType.options].some(option=>option.value===recipe.recipeType))form.elements.recipeType.add(new Option(state.mealAdditions.find(item=>item.recipeType===recipe.recipeType)?.label??recipe.recipeType,recipe.recipeType));
      form.elements.recipeType.value = recipe.recipeType ?? 'dish';
      setRecipeCatalogEditor(recipe);
      for (const checkbox of form.querySelectorAll('input[name="mealMoments"]')) checkbox.checked = (recipe.mealMoments ?? []).includes(checkbox.value);
      populateProductionTypeSelect(form.elements.productionType,recipe.productionType ?? 'none');
      form.elements.sourceUrl.value = recipe.sourceUrl ?? '';
      recipeMethodEditor.load(recipe);form.elements.reviewValidated.checked=!duplicate&&Boolean(recipe.reviewValidated);form.elements.ratingEnabled.checked=recipe.ratingEnabled!==false;
      form.elements.yieldAmount.value = recipe.yield.amount;
      if(form.elements.yieldUnit.options&&![...form.elements.yieldUnit.options].some(option=>option.value===recipe.yield.unitId))
        form.elements.yieldUnit.add(new Option(recipe.yield.unitId,recipe.yield.unitId));
      form.elements.yieldUnit.value = recipe.yield.unitId;
      form.elements.minimumProductionAmount.value=recipe.minimumProductionAmount??0;
      form.elements.minimumProductionUnitId.value=recipe.minimumProductionUnitId??recipe.yield.unitId;
      for(const unit of ['piece','slice','portion','g','ml'])if(form.elements['output_'+unit])form.elements['output_'+unit].value=recipe.outputUnits?.[unit]??'';
      if (form.elements.servingMode) {
        form.elements.servingMode.value = recipe.separateStarch ? (recipe.servingParts?.some(part=>part.servingPart==='vegetables') ? 'three' : recipe.servingParts?.some(part=>part.servingPart==='starch') ? 'separate' : 'whole') : 'original';
      }
      const incompleteLines = new Set((recipe.nutrition.lineIssues ?? []).map((issue) => issue.lineIndex));
      recipe.lines.forEach((line, index) => addRecipeLine({ ...line,choiceGroup:recipe.choiceGroups?.find(g=>g.lineIndex===index), cookingFactor:line.cookingFactor??(line.foodCookingFactor!=null?'':ingredientCookingFactor(recipe,line)), incomplete: incompleteLines.has(index) }));
    } catch (error) {
      showMessage($('#recipe-message'), `Impossible de charger cette recette : ${error.body?.error ?? error.message}`);
      recipeEditorDialog.open();
      return;
    }
  } else { form.elements.minimumProductionAmount.value=0;form.elements.minimumProductionUnitId.value=['piece','slice','portion','g','ml'].includes(form.elements.yieldUnit.value)?form.elements.yieldUnit.value:'portion';form.elements.servingMode && (form.elements.servingMode.value = 'whole'); addRecipeLine(); }
  if (form.elements.servingMode) updateServingConfiguration();
  recipeEditorDialog.open();
}

function currentRecipeCatalog(){
  return state.recipeCatalogHouseholdId===state.household?.id&&state.recipeCatalogCategories ? state.recipeCatalogCategories : catalogCategories(defaultRecipeCategories,state.mealAdditions??[],[]);
}
async function refreshRecipeCatalog(showEditor=false){
  const id=state.household?.id;if(!id)return;
  if(state.recipeCatalogHouseholdId!==id||showEditor){
    const result=await api('/api/recipe-categories?householdId='+encodeURIComponent(id));
    if(state.household?.id!==id)return;
    state.recipeCatalogCategories=result.categories;state.recipeCatalogHouseholdId=id;
  }
  if(showEditor)renderRecipeCatalogAdmin(structuredClone(currentRecipeCatalog()));
}
function setRecipeCatalogEditor(recipe){
  const form=$('#recipe-form'),categories=currentRecipeCatalog(),classification=recipeCatalogClass(recipe,categories);
  const categorySelect=form.elements.catalogCategory;
  categorySelect.replaceChildren(...categories.map(c=>new Option(c.label,c.id)));
  categorySelect.value=classification.categoryId;
  if(!categorySelect.value)categorySelect.value=categories[0]?.id??'';
  setRecipeCatalogSubcategory(classification.subcategoryId);
}
function setRecipeCatalogSubcategory(subcategoryId=null,notify=false){
  const form=$('#recipe-form'),c=currentRecipeCatalog().find(c=>c.id===form.elements.catalogCategory.value);
  const select=form.elements.catalogSubcategory;
  select.replaceChildren(new Option('Aucune',''),...(c?.subcategories??[]).map(s=>new Option(s.label,s.id)));
  select.value=subcategoryId??'';select.disabled=!c?.subcategories.length;
  if(!c)return;
  const type=form.elements.recipeType;
  if(![...type.options].some(o=>o.value===c.recipeType))type.add(new Option(c.label,c.recipeType));
  const changed=type.value!==c.recipeType;type.value=c.recipeType;
  if(changed&&notify)type.dispatchEvent(new Event('change'));
}
$('#recipe-catalog-category').addEventListener('change',()=>setRecipeCatalogSubcategory(null,true));
let recipeCatalogDraft=[];
function renderRecipeCatalogAdmin(draft){
  recipeCatalogDraft=draft;
  const root=$('#recipe-catalog-categories');root.replaceChildren();
  const button=(label,action,style='secondary')=>{const b=document.createElement('button');b.type='button';b.className=style;b.textContent=label;b.addEventListener('click',action);return b;};
  const field=(label,value,onInput)=>{const container=document.createElement('label'),input=document.createElement('input');container.textContent=label;input.required=true;input.maxLength=60;input.value=value;input.addEventListener('input',()=>onInput(input.value));container.append(input);return container;};
  for(const c of draft){
    const row=document.createElement('section');row.className='recipe-catalog-row';
    const head=document.createElement('div');head.className='recipe-catalog-head';
    const roleLabel=document.createElement('label'),role=document.createElement('select');roleLabel.textContent='Utilisation dans le repas';
    for(const [key,label] of Object.entries(recipeCategoryRoles))role.add(new Option(label,key));
    if(!Object.hasOwn(recipeCategoryRoles,c.recipeType))role.add(new Option(c.label,c.recipeType));
    role.value=c.recipeType;
    role.disabled=currentRecipeCatalog().some(existing=>existing.id===c.id);
    role.addEventListener('change',()=>{c.recipeType=role.value;renderRecipeCatalogAdmin(draft);});roleLabel.append(role);
    head.append(field('Catégorie',c.label,value=>{c.label=value;}),roleLabel,button('Supprimer',()=>{renderRecipeCatalogAdmin(draft.filter(item=>item!==c));},'secondary danger-button'));row.append(head);
    for(const sub of c.subcategories){
      const line=document.createElement('div');line.className='recipe-catalog-sub';
      const move=document.createElement('select');move.setAttribute('aria-label','Déplacer '+sub.label);move.add(new Option('Déplacer vers…',''));
      for(const other of draft.filter(other=>other!==c&&other.recipeType===c.recipeType))move.add(new Option(other.label,other.id));
      move.disabled=move.options.length===1;
      move.addEventListener('change',()=>{const target=draft.find(item=>item.id===move.value);if(!target)return;c.subcategories=c.subcategories.filter(item=>item!==sub);target.subcategories.push(sub);renderRecipeCatalogAdmin(draft);});
      line.append(field('Sous-catégorie',sub.label,value=>{sub.label=value;}),move,button('Supprimer',()=>{c.subcategories=c.subcategories.filter(item=>item!==sub);renderRecipeCatalogAdmin(draft);},'secondary danger-button'));row.append(line);
    }
    row.append(button('+ Sous-catégorie',()=>{c.subcategories.push({id:'sub-'+crypto.randomUUID(),label:''});renderRecipeCatalogAdmin(draft);},'text-button'));
    root.append(row);
  }
}
$('#recipe-catalog-add').addEventListener('click',()=>renderRecipeCatalogAdmin([...recipeCatalogDraft,{id:'cat-'+crypto.randomUUID(),label:'',recipeType:'dish',subcategories:[]}]));
$('#recipe-catalog-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,message=$('#recipe-catalog-message'),id=state.household?.id;if(!id||!form.reportValidity())return;
  const button=$('button[type="submit"]',form);button.disabled=true;
  try{
    const result=await api('/api/recipe-categories',{method:'PUT',body:JSON.stringify({householdId:id,categories:recipeCatalogDraft})});
    if(state.household?.id!==id)return;
    state.recipeCatalogCategories=result.categories;state.recipeCatalogHouseholdId=id;
    renderRecipeCatalogAdmin(structuredClone(result.categories));
    await refreshRecipes();renderFilteredRecipes();showMessage(message,'Classement enregistré.',true);
  }catch(error){showMessage(message,error.body?.error==='recipe-category-in-use'?'Catégorie utilisée par « '+(error.body.recipeName??'une recette')+' ». Reclasse cette recette avant de supprimer la catégorie.':'Enregistrement impossible : '+(error.body?.error??error.message));}
  finally{button.disabled=false;}
});
const recipeFilterChoices={
  type:[['','Tous'],['dish','Plat'],['salad','Salade'],['sauce','Sauce'],['beverage','Boisson'],['accompaniment','Accompagnement'],['dessert','Dessert']],
  moment:[['','Tous'],['breakfast','Petit-déjeuner'],['lunch','Déjeuner'],['snack','Collation'],['dinner','Dîner'],['untagged','Sans tag']],
};
const recipeFilters={type:'',subcategory:'',moment:'',service:'',stockTracking:'',query:'',missing:'',validation:'all',page:1};
let recipeDisplay=recipeDisplayPreferences();
async function showRecipeCard(recipeId,recipeName=null){
  if(recipeEditorDialog.isOpen()){openCookingSheet(recipeId,undefined,undefined,undefined,'free');return;}
  const recipe=recipeCardForSource(state.recipes,recipeId) ?? (recipeName?{id:recipeId,name:recipeName}:null);
  if(recipe?.choiceInstance){openCookingSheet(recipe.id,undefined,undefined,undefined,'free');return;}
  if(!recipe)return;
  recipeFilters.type='';recipeFilters.subcategory='';recipeFilters.moment='';recipeFilters.service='';recipeFilters.stockTracking='';recipeFilters.missing='';recipeFilters.validation='all';recipeFilters.query=recipe.name;recipeFilters.page=1;
  $('#recipe-search').value=recipe.name;
  $('#recipe-missing-filter').value='';
  await setView('recipes');
  $('#recipe-list [data-recipe-id="'+recipe.id+'"]')?.scrollIntoView({block:'center'});
}
let cookingRecipeId=null,cookingRequest=null,cookingPartInputs=[],cookingState=null;
let stopCookingInstagram=()=>{};
function currentCookingRecipe(){const recipe=state.recipes.find(item=>item.id===cookingRecipeId);return recipe&&cookingState?.mode==='menus'&&cookingState.planned?.adapted?adaptedCookingRecipe(recipe,cookingState.planned):recipe;}
function renderCookingIngredients(){
  const recipe=currentCookingRecipe(),form=$('#cook-form');if(!recipe)return;
  const free=cookingState?.mode==='free';
  const servingQuantities=!free&&cookingPartInputs.length?cookingPartInputs.map(({part,input})=>({recipeId:part.recipeId,quantity:Number(input.value)})):undefined;
  if(servingQuantities)form.elements.quantity.value=String(servingQuantities.reduce((sum,part)=>sum+part.quantity,0));
  const quantity=Number(form.elements.quantity.value),root=$('#cook-ingredients');root.replaceChildren();
  $('#cook-quantity-summary').textContent='Quantités · '+formatQty(quantity)+' '+({portion:'portions',piece:'pièces',slice:'tranches',g:'g',ml:'ml'}[(free?recipe.yield:cookingYield(recipe)).unitId]??'')+(free?' · Hors menus':' · Selon les menus')+(cookingState?.planned?.extraProduction?' · Quantité planifiée':' · Ajuster');
  if(cookingState){
    if(free)cookingState.freeQuantity=form.elements.quantity.value;
    else{cookingState.menuQuantity=form.elements.quantity.value;if(servingQuantities)cookingState.menuParts=servingQuantities;}
  }
  const equivalent=$('#cook-equivalent');equivalent.hidden=!free||!recipe.servingParts?.length;
  equivalent.textContent=free&&Number.isFinite(quantity)&&quantity>0&&recipe.servingParts?.length
    ?`Poids total estimé : ${formatQty(cookingYield(recipe).amount*quantity/recipe.yield.amount)} g pour ${formatQty(quantity)} ${recipe.yield.unitId}.` : '';
  if(cookingState)cookingState.ingredientAdjustments=[];
  const rounding=$('#cook-rounding');
  rounding.disabled=!recipe.productionType||recipe.productionType==='none';
  if(!Number.isFinite(quantity)||quantity<=0)return;
  const names=recipe.cookingAdapted?adaptedServiceLabels:{main:recipe.servingParts?.length>2?'Viande et protéines':'Préparation principale',vegetables:'Légumes',starch:'Féculents'};
  const exactLines=(free?scaledSourceIngredients(recipe,quantity):scaledIngredients(recipe,quantity,servingQuantities)).filter(line=>line.scaledQuantity>0);
  const lines=rounding.checked&&!rounding.disabled?roundCookingLines(exactLines,recipe.recipeType):exactLines;
  if(cookingState)cookingState.ingredientAdjustments=cookingAdjustments(lines);
  const parts=[...new Set(lines.map(line=>line.servingPart??'main'))];
  for(const part of parts){
    const section=document.createElement('section');section.className='cook-part';
    if(parts.length>1){const heading=document.createElement('h4');heading.textContent=names[part]??part;section.append(heading);}
    const list=document.createElement('ul');
    for(const line of lines.filter(item=>(item.servingPart??'main')===part)){
      const entry=document.createElement('li'),label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';
      const unitLabel={piece:line.scaledQuantity===1?'pièce':'pièces',slice:line.scaledQuantity===1?'tranche':'tranches',portion:line.scaledQuantity===1?'portion':'portions',tsp:'c. à café',tbsp:'c. à soupe',pinch:'pincée(s)',scoop:'dosette(s)',cup:'tasse(s)'}[line.unitId]??line.unitId;
      const fraction=['tsp','tbsp','piece'].includes(line.unitId)?formatKitchenFraction(line.scaledQuantity):null;
      label.append(check,document.createTextNode(` ${fraction??formatQty(line.scaledQuantity)} ${unitLabel} · ${line.foodName??'Aliment à vérifier'}`));entry.append(label);
      if(line.exactQuantity!=null)label.title='Quantité théorique : '+formatQty(line.exactQuantity)+' '+unitLabel;
      if(line.recipeId){const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent='Voir la préparation';link.addEventListener('click',()=>{$('#cook-dialog').close();showRecipeCard(line.recipeId);});entry.append(link);}
      list.append(entry);
    }
    section.append(list);root.append(section);
  }
}
function productionPeriod(form){
  if(!form.elements.reservePeriod?.checked)return {};
  const start=form.elements.plannedStart.value,end=form.elements.plannedEnd.value,planned=typeof cookingState!=='undefined'?cookingState?.planned:null;
  return {plannedStart:start,plannedEnd:end,...(form.id==='cook-form'&&planned?.plannedMealId&&start===planned.plannedStart&&end===planned.plannedEnd?{plannedMealId:planned.plannedMealId}:{})};
}
function setProductionPeriod(form,period){
  if(!form.elements?.reservePeriod)return;
  form.elements.reservePeriod.checked=Boolean(period?.start&&period?.end);
  form.elements.plannedStart.value=period?.start??'';form.elements.plannedEnd.value=period?.end??'';
  updateProductionPeriod(form);
}
function updateProductionPeriod(form){
  if(!form.elements?.reservePeriod)return;
  for(const name of ['plannedStart','plannedEnd']){form.elements[name].disabled=!form.elements.reservePeriod.checked;form.elements[name].required=form.elements.reservePeriod.checked;}
  form.elements.plannedEnd.min=form.elements.plannedStart.value;
  if(form.id==='cook-form'){const hint=form.querySelector('.production-period .hint');if(hint)hint.textContent=productionPeriod(form).plannedMealId?'Ces portions sont réservées au repas sélectionné, sans être affectées à un autre repas du même jour. Un surplus devient disponible après cette journée.':'Les portions sont réservées aux repas de cette plage, dans leur ordre. Le surplus peut couvrir les repas suivants. Sans plage, les premiers repas planifiés sont prioritaires.';}
}
for(const id of ['cook-form','production-form']){
 const periodForm=$('#'+id);
 periodForm?.elements?.reservePeriod?.addEventListener('change',()=>updateProductionPeriod(periodForm));
 periodForm?.elements?.plannedStart?.addEventListener('input',()=>updateProductionPeriod(periodForm));
}
function configureCookingMode(){
  if(!cookingState)return;
  cookingState.mode=cookingState.planned?.extraProduction||$('#cook-mode').value==='free'?'free':'menus';
  const recipe=currentCookingRecipe();if(!recipe)return;
  const free=cookingState.mode==='free',planned=cookingState.planned,form=$('#cook-form');
  const tracked=recipe.productionType&&recipe.productionType!=='none';
  const confirmMeal=!tracked&&!free&&planned?.plannedMealId&&planned.parts.length>0;
  const save=$('#save-cook');
  save.classList.toggle('hidden',!tracked&&!confirmMeal);
  save.textContent=confirmMeal?'Marquer le repas préparé':'Ajouter la production au stock';
  showMessage($('#cook-message'),tracked?'':confirmMeal
    ?'Valide quand le repas entier est prêt. Les ingrédients suivis seront déduits.'
    :'Cette recette n’est pas suivie en stock.');
  const target=free?recipe.yield:cookingYield(recipe);
  form.elements.quantity.value=free?cookingState.freeQuantity:cookingState.menuQuantity;
  form.elements.quantity.step=free?'0.001':'any';
  cookingPartInputs=[];
  const split=!free&&(recipe.cookingAdapted||recipe.servingParts?.length>1),partFields=$('#cook-part-quantities');partFields.replaceChildren();partFields.hidden=!split;
  $('#cook-total-quantity').hidden=split;form.elements.quantity.required=!split;form.elements.quantity.disabled=split;
  $('#cook-quantity-label').textContent=free&&recipe.yield.unitId==='portion'?'Nombre de portions à préparer':free&&recipe.yield.unitId==='piece'?'Nombre de pièces à préparer':'Quantité à fabriquer';
  if(recipe.cookingAdapted){
    for(const [part,quantity] of adaptedServiceTotals(planned)){
      const label=document.createElement('label');label.textContent=(adaptedServiceLabels[part]??part)+' · '+formatQty(quantity)+' g';partFields.append(label);
    }
    for(const part of recipe.servingParts){
      const input=document.createElement('input');input.type='hidden';input.value=String(cookingState.menuParts.find(item=>item.recipeId===part.id)?.quantity??0);
      cookingPartInputs.push({part:{recipeId:part.id},input});
    }
  }else if(split){
    const names={main:recipe.servingParts.length>2?'Viande et protéines':'Viande et légumes',vegetables:'Légumes',starch:'Féculents'};
    for(const part of recipe.servingParts.map(part=>({recipeId:part.id,servingPart:part.servingPart,quantity:cookingState.menuParts.find(item=>item.recipeId===part.id)?.quantity??0}))){
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='number';input.min='0';input.max='100000';input.step='0.00001';input.required=true;input.value=String(part.quantity);
      input.setAttribute('aria-label',`${names[part.servingPart]??part.servingPart} à fabriquer (g)`);
      input.addEventListener('input',renderCookingIngredients);
      label.append(document.createTextNode(`${names[part.servingPart]??part.servingPart} à fabriquer (g)`),input);partFields.append(label);cookingPartInputs.push({part,input});
    }
  }
  $('#cook-unit').textContent=target.unitId;$('#cook-base-yield').textContent=recipe.cookingAdapted?'Quantités du calendrier prioritaires sur celles du texte de la recette.':split?'Chaque partie est calculée séparément depuis les menus. Ses ingrédients suivent sa propre quantité à fabriquer.':`Recette de base : ${formatQty(recipe.yield.amount)} ${recipe.yield.unitId}${!free&&productionRecipe(recipe)!==recipe?`, soit ${formatQty(target.amount)} ${target.unitId} estimés`:''}. Les ingrédients ci-dessous suivent la quantité choisie.`;
  setProductionPeriod($('#cook-form'),free?null:{start:cookingState?.planned?.plannedStart,end:cookingState?.planned?.plannedEnd});
  const plan=$('#cook-planned');
  plan.hidden=false;plan.textContent=free?'Préparation hors menus : les proportions de la recette sont conservées, sans ajustement aux objectifs nutritionnels des profils. Les menus ne sont pas modifiés.':planned?.parts.length?`Besoins des menus, toutes les personnes et dates de cette période réunies : ${planned.parts.map(part=>`${part.parentRecipeId?part.name?.split(' — ').at(-1)+' : ':''}${part.minimumProductionQuantity>0?`${formatQty(part.plannedQuantity)} ${part.unitId} prévus · ${formatQty(part.coveredQuantity)} ${part.unitId} couverts par le stock et les lots prévus · ${formatQty(part.toMakeQuantity)} ${part.unitId} à fabriquer (lot minimum pris en compte)`:`${formatQty(part.plannedQuantity)} ${part.unitId} prévus − ${formatQty(part.coveredQuantity)} ${part.unitId} couverts par le stock = ${formatQty(part.toMakeQuantity)} ${part.unitId} à fabriquer`}`).join(' ; ')}. Quantités modifiables.`:'Aucun besoin de menu sur cette période : aucune quantité de recette complète n’est proposée automatiquement.';
  if(recipe.cookingAdapted){
    plan.textContent='Préparation des menus · ingrédients à cuisiner ci-dessous, hors quantités déjà couvertes par le stock.';
    if(planned.plannedMealId){
      const people=adaptedPersonPortions(planned);
      for(const [personId,portions] of people){
        const section=document.createElement('div'),title=document.createElement('strong');title.textContent=state.people.find(p=>p.id===personId)?.displayName??'Convive';section.append(title);
        const list=document.createElement('ul');
        for(const portion of portions){
          const li=document.createElement('li');li.textContent=(adaptedServiceLabels[portion.part]??portion.part)+' · '+formatQty(portion.quantity)+' g : '+portion.lines.map(line=>formatQty(line.scaledQuantity)+' '+({piece:'pièce(s)',tsp:'c. à café',tbsp:'c. à soupe'}[line.unitId]??line.unitId)+' '+line.foodName).join(' ; ');list.append(li);
        }
        section.append(list);plan.append(section);
      }
    }
    if(form.elements.reservePeriod)form.elements.reservePeriod.disabled=true;
    for(const name of ['plannedStart','plannedEnd'])if(form.elements[name])form.elements[name].readOnly=true;
  }else{
    if(form.elements.reservePeriod)form.elements.reservePeriod.disabled=false;for(const name of ['plannedStart','plannedEnd'])if(form.elements[name])form.elements[name].readOnly=false;
  }
  if(planned?.extraProduction){const extra=planned.extraProduction;plan.textContent='Préparation hors menus prévue le '+displayDate(extra.plannedOn)+' : '+formatQty(extra.quantity)+' '+recipe.yield.unitId+'. L’enregistrement confirmera cette préparation et ajoutera le lot une seule fois au stock. La quantité reste celle du planning.';}
  renderCookingIngredients();
}
function openExtraProductionCooking(plan){
 if(plan.completed)return;openCookingSheet(plan.recipeId,plan.quantity,localDateValue(),{parts:[],extraProduction:plan,keepMenuComposition:true},'free');
}
async function chooseRecipeCombination(recipe,selection,{required=false}={}){
 if(required||recipeCanBeComposed(recipe)){
  recipe=(await api('/api/recipes/'+recipe.id)).recipe;
  required=true;
 }
 const seen=new Set();
 while(recipe?.replacedByRecipeId){
  if(seen.has(recipe.id))throw new Error('recipe-replacement-cycle');
  seen.add(recipe.id);
  recipe=(await api('/api/recipes/'+recipe.replacedByRecipeId)).recipe;
 }
 if(!recipe?.choiceGroups?.length){
  if(required||recipeCanBeComposed(recipe))throw new Error('recipe-choice-groups-missing');
  return recipe;
 }
 const result=await recipeChoices.choose(recipe,selection);
 if(result&&!state.recipes.some(r=>r.id===result.id))state.recipes.push(result);
 return result;
}
function recipeCompositionMessage(error){
 return error.message==='recipe-choice-groups-missing'
  ? 'Aucune variante enregistrée pour cette recette. Dans la fiche recette, relie une liste de choix à un ingrédient et enregistre.'
  : 'Impossible de charger cette composition. Réessaie.';
}
async function planRecipeFromCatalogue(recipe,slot,companions,targets=[slot]){
 const chosen=await chooseRecipeCombination(recipe);if(!chosen)return false;
 await openMealEditor(slot.date,slot.slot);
 const form=$('#meal-form');for(const box of form.querySelectorAll('#meal-attendees input'))box.checked=true;
 const attendees=[...form.querySelectorAll('#meal-attendees input:checked')].map(box=>box.value),items={};let index=0;
 const category=['dish','salad'].includes(chosen.recipeType)?null:state.mealAdditions.find(c=>c.recipeType===chosen.recipeType&&c.slots.includes(slot.slot))??state.mealAdditions.find(c=>c.recipeType===chosen.recipeType);
 const role=category?mealAdditionRole(category.id,slot.slot):'main',categoryId=category?.id??'main';
 if(chosen.servingParts?.length&&(role==='main'||chosen.servingParts.length>1)){for(const part of chosen.servingParts)items[index++]={recipeId:part.id,role:part.servingPart==='main'?'main':'accompaniment',categoryId:part.servingPart==='main'?'main':'accompaniment',amounts:{}};}
 else if(role==='main')items[index++]={recipeId:chosen.id,role,categoryId,amounts:{}};
 else items[index++]={recipeId:'',role,categoryId,assignments:Object.fromEntries(attendees.map(id=>[id,{recipeId:chosen.id,quantity:String(individualDefaultQuantity(chosen,role))}]))};
 for(const id of companions){const c=mealAdditionById(id),r=id==='main'?'main':mealAdditionRole(id,slot.slot);if(id!=='main'&&!c)continue;items[index++]={recipeId:'',role:r,categoryId:id,...(r==='main'?{amounts:{}}:{assignments:{}})};}
 state.planningFromCatalogue=true;state.planningTargets=targets;state.planningRequest=null;
 form.elements.mealDate.disabled=form.elements.slot.disabled=targets.length>1;
 const summary=document.createElement('p');summary.id='planning-target-summary';summary.className='cooking-scope-summary';summary.textContent=targets.length+' repas à ajouter : '+targets.map(t=>displayDate(t.date)+' · '+slotLabels[t.slot]).join(' ; ')+'. Les personnes et quantités vérifiées seront copiées à l’identique.';$('#meal-dialog-title').after(summary);
 renderPlannedItems(items,{autoSuggest:true});updateMealType();
 $('#meal-message').textContent='Vérifie les personnes et les portions, puis choisis les compléments demandés. Rien n’est enregistré avant Enregistrer le repas.';
}
function openScopedCooking(data){
 const index=state.recipes.findIndex(r=>r.id===data.recipe.id);if(index<0)state.recipes.push(data.recipe);else state.recipes[index]=data.recipe;
 const planned={...(groupPreparations(data.preparations).find(g=>g.recipeId===data.recipe.id)??{recipeId:data.recipe.id,parts:[]}),plannedStart:data.period.start,plannedEnd:data.period.end,plannedMealId:data.plannedMealId,keepMenuComposition:true};
 openCookingSheet(data.recipe.id,suggestedProductionQuantity(planned,adaptedCookingRecipe(data.recipe,planned)),localDateValue(),planned,'menus');
}
function openCookingSheet(recipeId,quantity,productionDate,planned,initialMode='menus'){
 const template=state.recipes.find(r=>r.id===recipeId);
 if(!planned?.adapted&&!planned?.keepMenuComposition&&template?.choiceGroups?.length&&(initialMode==='free'||!planned?.parts?.length)){
  void chooseRecipeCombination(template).then(chosen=>{if(chosen)openCookingSheet(chosen.id,quantity,productionDate,undefined,'free');}).catch(()=>showMessage($('#recipe-list-message'),'Impossible de charger les choix de la recette.'));return;
 }

  const recipe=state.recipes.find(item=>item.id===recipeId);if(!recipe)return;
  cookingRecipeId=recipeId;cookingRequest=null;cookingPartInputs=[];
  const form=$('#cook-form');form.reset();$('#cook-mode').value=initialMode;$('#cook-rounding').checked=true;
  $('#cook-mode').options[0].disabled=Boolean(planned?.unavailable);
  cookingState={mode:'menus',planned,menuQuantity:String(planned?.adapted?suggestedProductionQuantity(planned,adaptedCookingRecipe(recipe,planned)):quantity??0),menuParts:suggestedServingQuantities(planned,planned?.adapted?adaptedCookingRecipe(recipe,planned):recipe),freeQuantity:String(planned?.extraProduction?.quantity??recipe.yield.amount)};
  $('#save-cook').disabled=false;
  form.elements.producedOn.value=productionDate||localDateValue();
  $('#cook-title').textContent=recipe.name;$('#cook-description').textContent=recipe.description??'';
  renderCookingMethod(recipe,{imageFactory:r=>recipeImageElement(r,'cook-portrait'),getRating:()=>recipeReviews.badge(recipe.id)});
  const source=$('#cook-source');source.replaceChildren();if(recipe.sourceUrl){const link=document.createElement('a');link.href=recipe.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Source de la recette';source.append(link);}
  stopCookingInstagram();stopCookingInstagram=mountCookingInstagram($('#cook-video'),recipe.sourceUrl,document);
  const tracked=recipe.productionType&&recipe.productionType!=='none';
  $('#cook-production-fields').classList.toggle('hidden',!tracked);
  form.elements.producedOn.required=Boolean(tracked);
  configureCookingMode();
  const extra=planned?.extraProduction;$('#cook-mode').disabled=Boolean(extra);form.elements.quantity.readOnly=Boolean(extra);
  form.querySelector?.('.production-period')?.classList.toggle('hidden',Boolean(extra));
  if(extra){form.elements.storage.value=extra.storage;form.elements.note.value=extra.note??'';}
  $('#cook-dialog').showModal();
}
$('#cook-dialog')?.addEventListener('close',()=>stopCookingInstagram());
$('#cook-dialog')?.addEventListener('cancel',()=>stopCookingInstagram());
$('#cook-mode')?.addEventListener('change',configureCookingMode);
$('#cook-form')?.elements.quantity.addEventListener('input',renderCookingIngredients);
$('#cook-rounding')?.addEventListener('change',renderCookingIngredients);
for(const id of ['close-cook-dialog','cancel-cook'])$('#'+id)?.addEventListener('click',()=>$('#cook-dialog').close());
$('#cook-form')?.addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,recipe=currentCookingRecipe(),button=$('#save-cook');
  if(!recipe||button.disabled)return;
  const free=cookingState?.mode==='free';
  if(!recipe.productionType||recipe.productionType==='none'){
    const planned=cookingState?.planned;
    if(!free&&planned?.plannedMealId&&planned.parts.length){
      await changeMealPreparation({id:planned.plannedMealId},true,button,$('#cook-message'),$('#cook-dialog'));
    }
    return;
  }
  if(!form.reportValidity())return;
  const servingQuantities=!free&&cookingPartInputs.length?cookingPartInputs.map(({part,input})=>({recipeId:part.recipeId,quantity:Number(input.value)})):null;
  if(servingQuantities && !servingQuantities.some(part=>part.quantity>0)){showMessage($('#cook-message'),'Aucune quantité à fabriquer pour ces menus.');return;}
  const payload={householdId:state.household.id,recipeId:free||servingQuantities?recipe.id:productionRecipe(recipe).id,producedOn:form.elements.producedOn.value,
    ...(servingQuantities?{servingQuantities,...(recipe.cookingAdapted?{adaptedComposition:true}:{})}:{quantity:Number(form.elements.quantity.value)}),storage:form.elements.storage.value,note:form.elements.note.value,...productionPeriod(form),...(cookingState?.planned?.extraProduction?{extraProductionId:cookingState.planned.extraProduction.id}:{})};
  if(cookingState?.ingredientAdjustments?.length)payload.ingredientAdjustments=cookingState.ingredientAdjustments;
  const fingerprint=JSON.stringify(payload);if(cookingRequest?.fingerprint!==fingerprint)cookingRequest={fingerprint,requestId:newProductionRequestId()};
  button.disabled=true;let saved=false;
  try{
    const {lot}=await api('/api/household-planning/production',{method:'POST',body:JSON.stringify({...payload,requestId:cookingRequest.requestId})});
    const warnings=(lot?.stockWarnings??[]).map(item=>`${item.name} : ${formatQty(item.quantity)} ${item.unitId}`).join(' · ');
    cookingRequest=null;saved=true;
    const message=$('#cook-message');
    showMessage(message,'Production ajoutée au stock.'+(warnings?' Stocks à régulariser : '+warnings+'.':''),true);
    if(lot?.id)message.append(' ',productionStockLink(lot.id));
    await Promise.allSettled([refreshShopping(),refreshDashboard(),refreshCalendar()]);
  }catch(error){const body=error.body??{};
    showMessage($('#cook-message'),body.error==='prepared-component-insufficient'
      ?'Prépare d’abord '+body.name+' : '+formatQty(body.requiredQuantity)+' '+body.unitId+' nécessaires, '+formatQty(body.availableQuantity)+' disponibles.'
      :body.error==='extra-production-not-pending'?'Cette préparation a déjà été produite ou retirée du planning. Ferme la fiche et actualise la liste.':body.error==='extra-production-mismatch'?'La préparation prévue a changé. Ferme la fiche et rouvre Cuisiner depuis son planning.':body.error==='invalid-production-period'?'Choisis une plage de menus valide (63 jours maximum).':body.error==='production-ingredients-changed'?'Les quantités de la recette ont changé. Rouvre la fiche Cuisiner avant de confirmer.':body.error==='invalid-production-parts'?'La composition de cette recette a changé. Actualise la page et rouvre la fiche Cuisiner avant de réessayer.':'Production non enregistrée : '+(body.error??error.message));}
  finally{button.disabled=saved;}
});
try{
  const saved=JSON.parse(localStorage.getItem('lapinou-recipe-filters')??'{}');
  if(typeof saved.type==='string')recipeFilters.type=saved.type;
  if(typeof saved.subcategory==='string')recipeFilters.subcategory=saved.subcategory;
  if(recipeFilterChoices.moment.some(([value])=>value===saved.moment))recipeFilters.moment=saved.moment;
  if(saved.service==='original'||Object.hasOwn(recipePortioningLabels,saved.service))recipeFilters.service=saved.service;
  if(saved.stockTracking==='none')recipeFilters.stockTracking=saved.stockTracking;
  recipeDisplay=recipeDisplayPreferences(JSON.parse(localStorage.getItem('lapinou-recipe-display')??'{}'));
}catch{}
function filteredRecipeRows() {
  const current=state.recipes.filter(recipe=>!recipe.recipeArchived&&!recipe.choiceInstance);
  return recipeReviews.filterRecipes(filterRecipeDirectory(current,{...recipeFilters,type:'',category:recipeFilters.type,categories:currentRecipeCatalog(),plannedRecipeIds:state.plannedRecipeIds}));
}

function renderFilteredRecipes(){
  const currentRecipes=state.recipes.filter(recipe=>!recipe.recipeArchived&&!recipe.choiceInstance);
  const categories=currentRecipeCatalog();
  if(state.recipeCatalogHouseholdId===state.household?.id&&!categories.some(c=>c.id===recipeFilters.type)){recipeFilters.type='';recipeFilters.subcategory='';}
  const selectedCategory=categories.find(c=>c.id===recipeFilters.type);
  if(!selectedCategory?.subcategories.some(s=>s.id===recipeFilters.subcategory))recipeFilters.subcategory='';
  const recipes=filteredRecipeRows();
  const bulkButton=$('#open-bulk-portioning');
  if(bulkButton)bulkButton.hidden=!recipes.length||!(state.account?.role==='manager'||state.account?.applicationAdmin);
  const recipesPerPage=recipeDisplay.perPage;
  const root=$('#recipe-list');root.classList.toggle('recipe-list-view',recipeDisplay.view==='list');
  root.style.setProperty('--recipe-columns',String(recipeDisplay.columns));root.style.setProperty('--recipe-tablet-columns',String(Math.min(2,recipeDisplay.columns)));
  for(const view of ['grid','list'])$('#recipe-view-'+view).setAttribute('aria-pressed',String(recipeDisplay.view===view));
  $('#recipe-columns-label').hidden=recipeDisplay.view==='list';
  $('#recipe-columns').value=String(recipeDisplay.columns);$('#recipe-per-page').value=String(recipeDisplay.perPage);
  $('#recipe-service-filter').value=recipeFilters.service;
  $('#recipe-stock-tracking-filter').value=recipeFilters.stockTracking;
  const typeChoices=[['','Toutes'],...categories.map(c=>[c.id,c.label])];
  const subcategoryChoices=[['','Toutes'],...(selectedCategory?.subcategories??[]).map(s=>[s.id,s.label])];
  $('#recipe-subcategory-filters').disabled=!selectedCategory?.subcategories.length;
  const pages=Math.max(1,Math.ceil(recipes.length/recipesPerPage));
  recipeFilters.page=Math.min(recipeFilters.page,pages);
  const start=(recipeFilters.page-1)*recipesPerPage;
  $('#recipe-list').replaceChildren(...(recipes.length?recipes.slice(start,start+recipesPerPage).map(recipeCard):[emptyMessage(currentRecipes.length?'Aucune recette avec ces filtres.':'Aucune recette enregistrée.')]));
    $('#recipe-filter-count').textContent=recipeFilters.missing==='nutrition-planned'&&state.plannedRecipeLookupError
    ?'Le calendrier ne peut pas être vérifié pour le moment.'
    :`${recipes.length} recette${recipes.length===1?'':'s'} affichée${recipes.length===1?'':'s'} sur ${currentRecipes.length}`;
  const pagination=$('#recipe-pagination');pagination.replaceChildren();
  if(pages>1){
    for(const [label,page] of [['← Précédent',recipeFilters.page-1],[`Page ${recipeFilters.page} / ${pages}`,null],['Suivant →',recipeFilters.page+1]]){
      if(page===null){const position=document.createElement('span');position.textContent=label;pagination.append(position);continue;}
      const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=label;button.disabled=page<1||page>pages;
      button.addEventListener('click',()=>{recipeFilters.page=page;renderFilteredRecipes();$('#recipe-filters-anchor').scrollIntoView({block:'start'});});pagination.append(button);
    }
  }
  for(const key of ['type','subcategory','moment']){
    const choices=key==='type'?typeChoices:key==='subcategory'?subcategoryChoices:recipeFilterChoices[key];
    const root=$('#recipe-'+key+'-filters');root.replaceChildren(...choices.map(([value,label])=>new Option(label,value)));root.value=recipeFilters[key];
  }
  renderActiveRecipeFilters();
  $('#recipe-missing-filter').value=recipeFilters.missing;$('#recipe-validation-filter').value=recipeFilters.validation;
}
function persistRecipeFilters(){
 try{localStorage.setItem('lapinou-recipe-filters',JSON.stringify({type:recipeFilters.type,subcategory:recipeFilters.subcategory,moment:recipeFilters.moment,service:recipeFilters.service,stockTracking:recipeFilters.stockTracking}));localStorage.setItem('lapinou-recipe-validation',recipeFilters.validation);}catch{}
}
function renderActiveRecipeFilters(){
 const root=$('#recipe-active-filters');root.replaceChildren();let advanced=0;
 const controls={type:'#recipe-type-filters',subcategory:'#recipe-subcategory-filters',moment:'#recipe-moment-filters',validation:'#recipe-validation-filter',service:'#recipe-service-filter',missing:'#recipe-missing-filter',stockTracking:'#recipe-stock-tracking-filter'};
 const labels={type:'Catégorie',subcategory:'Sous-catégorie',moment:'Moment',validation:'Relecture',service:'Service',missing:'À compléter',stockTracking:'Suivi en stock'};
 function chip(text,clear){const button=document.createElement('button');button.type='button';button.className='recipe-filter-chip';button.textContent=text+' ×';button.setAttribute('aria-label','Effacer le filtre '+text);button.addEventListener('click',()=>{clear();recipeFilters.page=1;persistRecipeFilters();renderFilteredRecipes();});root.append(button);}
 if(recipeFilters.query)chip('Recherche : '+recipeFilters.query,()=>{recipeFilters.query='';$('#recipe-search').value='';});
 for(const [key,selector] of Object.entries(controls)){
  const value=recipeFilters[key];if(!value||value==='all')continue;
  const control=$(selector),label=[...control.options].find(o=>o.value===value)?.textContent??value;
  if(['service','missing','stockTracking'].includes(key))advanced++;
  chip(labels[key]+' : '+label,()=>{recipeFilters[key]=key==='validation'?'all':'';if(key==='type')recipeFilters.subcategory='';});
 }
 const ratings=$('#recipe-rating-filter');if(ratings?.value&&ratings.value!=='all'){advanced++;chip('Avis : '+ratings.selectedOptions[0].textContent,()=>{ratings.value='all';ratings.dispatchEvent(new Event('change'));});}
 $('#recipe-advanced-count').textContent=advanced?'('+advanced+')':'';
 if(root.children.length){const clear=document.createElement('button');clear.type='button';clear.className='text-button';clear.textContent='Tout effacer';clear.addEventListener('click',()=>{for(const key of ['type','subcategory','moment','query','missing','service','stockTracking'])recipeFilters[key]='';recipeFilters.validation='all';recipeFilters.page=1;$('#recipe-search').value='';if(ratings){ratings.value='all';ratings.dispatchEvent(new Event('change'));}persistRecipeFilters();renderFilteredRecipes();});root.append(clear);}
}
for(const key of ['type','subcategory','moment'])$('#recipe-'+key+'-filters').addEventListener('change',event=>{recipeFilters[key]=event.target.value;if(key==='type')recipeFilters.subcategory='';recipeFilters.page=1;persistRecipeFilters();renderFilteredRecipes();});

function saveRecipeDisplay(){try{localStorage.setItem('lapinou-recipe-display',JSON.stringify(recipeDisplay));}catch{}renderFilteredRecipes();}
for(const view of ['grid','list'])$('#recipe-view-'+view)?.addEventListener('click',()=>{recipeDisplay.view=view;saveRecipeDisplay();});
$('#recipe-columns')?.addEventListener('change',event=>{recipeDisplay.columns=Number(event.target.value);saveRecipeDisplay();});
$('#recipe-per-page')?.addEventListener('change',event=>{recipeDisplay.perPage=Number(event.target.value);recipeFilters.page=1;saveRecipeDisplay();});
for(const [key,selector] of [['service','#recipe-service-filter'],['stockTracking','#recipe-stock-tracking-filter']]){
  $(selector)?.addEventListener('change',event=>{recipeFilters[key]=event.target.value;recipeFilters.page=1;persistRecipeFilters();renderFilteredRecipes();});
}
$('#recipe-search')?.addEventListener('input',event=>{recipeFilters.query=event.target.value.trim();recipeFilters.page=1;renderFilteredRecipes();});
$('#recipe-validation-filter')?.addEventListener('change',event=>{recipeFilters.validation=event.target.value;recipeFilters.page=1;try{localStorage.setItem('lapinou-recipe-validation',recipeFilters.validation);}catch{}renderFilteredRecipes();});
try{const saved=localStorage.getItem('lapinou-recipe-validation');if(['all','validated','unvalidated'].includes(saved))recipeFilters.validation=saved;}catch{}
$('#recipe-missing-filter')?.addEventListener('change',event=>{recipeFilters.missing=event.target.value;recipeFilters.page=1;renderFilteredRecipes();});
$('#open-recipe-import')?.addEventListener('click',()=>setView('import'));
$('#back-to-recipes')?.addEventListener('click',()=>setView('recipes'));
let refreshRecipesPending=null,refreshRecipesLoaded=null,refreshRecipesSequence=0;
async function refreshRecipes(){
 const key=state.household?.id+':'+api.revision();if(refreshRecipesPending?.key===key)return refreshRecipesPending.promise;
 if(refreshRecipesLoaded?.key===key&&Date.now()-refreshRecipesLoaded.at<60000&&$('#recipe-list')?.querySelector('.recipe-card'))return Promise.resolve();
 const entry={key,promise:null},sequence=++refreshRecipesSequence;
 entry.promise=dorefreshRecipes(sequence).then(success=>{if(success&&sequence===refreshRecipesSequence)refreshRecipesLoaded={key,at:Date.now()};}).finally(()=>{if(refreshRecipesPending===entry)refreshRecipesPending=null;});refreshRecipesPending=entry;return entry.promise;
}
async function dorefreshRecipes(sequence) {
  const list = $('#recipe-list');
  if (!state.household) { list.innerHTML = '<p class="empty">Crée d’abord un foyer pour enregistrer des recettes.</p>'; return; }
  const populated=list.querySelector('.recipe-card');if(!populated)list.innerHTML = '<p class="empty">Chargement des recettes…</p>';
  try {
    await refreshProductionTypes();
    await refreshRecipeCatalog();
    const today=localDateValue(),monthStart=`${today.slice(0,7)}-01`;
    const [{ recipes }, plannedLookup] = await Promise.all([
      api(`/api/recipes?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/planning/recipe-ids?householdId=${encodeURIComponent(state.household.id)}&fromDate=${encodeURIComponent(monthStart)}`).then(value=>({value}),error=>({error})),
    ]);
    if(sequence!==refreshRecipesSequence)return;
    await recipeReviews.load().catch(()=>{});
    if(sequence!==refreshRecipesSequence)return;
    state.recipes = recipes;
    state.plannedRecipeIds = plannedLookup.value?.recipeIds ?? [];
    state.plannedRecipeLookupError = plannedLookup.error ?? null;
    renderFilteredRecipes();return true;
  } catch (error) {
    if(sequence!==refreshRecipesSequence)return;
    const message = document.createElement('p'); message.className = 'empty'; message.textContent = `Liste indisponible : ${error.body?.error ?? error.message}`; if(populated)showMessage($('#recipe-list-message'),'Actualisation impossible. Les recettes déjà chargées restent affichées ; réessaie en ouvrant Recettes.');else list.replaceChildren(message);
  }
}

function emptyMessage(text) { const item = document.createElement('p'); item.className = 'empty'; item.textContent = text; return item; }

async function refreshImportDrafts() {
  const list = $('#recipe-import-list');
  if (!state.household) { list.replaceChildren(emptyMessage('Crée d’abord un foyer.')); return; }
  try {
    const { drafts } = await api(`/api/recipe-imports?householdId=${encodeURIComponent(state.household.id)}`);
    if (!drafts.length) { list.replaceChildren(emptyMessage('Aucun brouillon importé.')); return; }
    list.replaceChildren(...drafts.map((draft) => {
      const row = document.createElement('article'); row.className = 'import-draft';
      const copy = document.createElement('div'); const title = document.createElement('strong'); title.textContent = draft.name || 'Recette importée';
      const details = document.createElement('p'); details.className = 'muted'; details.textContent = `${draft.ingredients.length} ingrédient${draft.ingredients.length === 1 ? '' : 's'} · ${draft.sourcePlatform || draft.sourceKind}${draft.sourceUrl ? ` · ${draft.sourceUrl}` : ''}`; copy.append(title, details);
      const actions = document.createElement('div'); actions.className = 'recipe-card-actions';
      const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary'; button.textContent = 'Vérifier'; button.addEventListener('click', () => { void openImportDraft(draft); });
      const discard = document.createElement('button'); discard.type = 'button'; discard.className = 'secondary'; discard.textContent = 'Ignorer'; discard.addEventListener('click', async () => {
        try { await api(`/api/recipe-imports/${draft.id}/discarded`, { method: 'POST', body: JSON.stringify({ householdId: state.household.id }) }); await refreshImportDrafts(); }
        catch { showMessage($('#recipe-import-message'), 'Impossible d’ignorer ce brouillon.'); }
      });
      actions.append(button, discard); row.append(copy, actions); return row;
    }));
  } catch { list.replaceChildren(emptyMessage('Impossible de charger les brouillons importés.')); }
}

async function openImportDraft(draft) {
  await setView('recipes');
  $('#portioning-suggestion-status')?.replaceChildren();
  const applySuggestion=$('#apply-portioning-suggestion');if(applySuggestion)applySuggestion.hidden=true;
  const form = $('#recipe-form'); form.reset(); $('#recipe-lines').replaceChildren();
  state.editingRecipeId = null; state.importingDraftId = draft.id;
  state.editingRecipeForDeletion=null;$('#delete-current-recipe')?.classList.add('hidden');
  if($('#recipe-delete-message'))$('#recipe-delete-message').textContent='';
  $('#ignore-import-draft').classList.remove('hidden');
  $('#recipe-form-title').textContent = 'Vérifier la recette importée';
  form.elements.name.value = draft.name || '';
  form.elements.description.value = draft.description || '';
  recipeMethodEditor.load(draft);form.elements.reviewValidated.checked=false;form.elements.ratingEnabled.checked=true;
  form.elements.yieldAmount.value = draft.extractionMethod === 'openai' && draft.yieldAmount == null ? '' : draft.yieldAmount || 1;
  form.elements.yieldUnit.value = draft.yieldUnitId || 'portion';
  form.elements.sourceUrl.value = draft.sourceUrl || '';
  form.elements.servingMode.value = 'original'; updateServingConfiguration();
  for (const line of draft.ingredients) addRecipeLine({ foodName: line.foodName || line.rawText, quantity: line.quantity, unitId: line.unitId || (draft.extractionMethod === 'openai' ? null : toUnitId(line.rawText)), unknownUnit: draft.extractionMethod === 'openai' && !line.unitId });
  const reviewNotes = [...(draft.warnings ?? [])];
  reviewPortioningSuggestion();
  if (draft.variants?.length) reviewNotes.push('Choisis une variante et ajoute ses ingrédients avant d’enregistrer la recette.');
  showMessage($('#recipe-message'), reviewNotes.length ? `À vérifier : ${reviewNotes.join(' ')}` : 'Vérifie le rendement, les quantités et les aliments associés avant d’enregistrer.', true);
  let source = $('#recipe-import-source');
  if (!source) { source = document.createElement('details'); source.id = 'recipe-import-source'; $('#recipe-editor-panel-information').append(source); }
  source.replaceChildren();
  const summary = document.createElement('summary'); summary.textContent = 'Texte original de la recette';
  const original = document.createElement('pre'); original.style.whiteSpace = 'pre-wrap'; original.textContent = typeof draft.original === 'string' ? draft.original : draft.original?JSON.stringify(draft.original,null,2):'';
  source.append(summary, original);
  recipeEditorDialog.open();
}

function toUnitId(value = '') {
  const unit = value.toLowerCase();
  if (/\bkg\b|kilogramme/.test(unit)) return 'kg';
  if (/\bml\b|millilitre/.test(unit)) return 'ml';
  if (/\bl\b|litre/.test(unit)) return 'l';
  if (/c\.?\s*(à\s*)?café|cuillère.*café/.test(unit)) return 'tsp';
  if (/c\.?\s*(à\s*)?soupe|cuillère.*soupe/.test(unit)) return 'tbsp';
  if (/tasse/.test(unit)) return 'cup';
  if (/pièce|œuf|oeuf|gousse|tranche|muffin/.test(unit)) return 'piece';
  return 'g';
}

$('#recipe-import-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!state.household) { showMessage($('#recipe-import-message'), 'Crée d’abord un foyer.'); return; }
  const useAI = form.elements.useAI.checked;
  if (!form.elements.text.value.trim() && !useAI) { showMessage($('#recipe-import-message'), 'Colle le texte de la recette ou active OpenAI pour importer depuis un lien Instagram.'); return; }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true; button.textContent = 'Analyse en cours…';
  const generateImageAfterReview=form.elements.generateImage.checked;
  try {
    const result = await api(useAI ? '/api/recipe-imports/ai' : '/api/recipe-imports/text', { method: 'POST', timeoutMs: useAI ? 90_000 : undefined, body: JSON.stringify({ householdId: state.household.id, text: form.elements.text.value, sourceUrl: form.elements.sourceUrl.value || null }) });
    form.reset(); showMessage($('#recipe-import-message'), 'Recette ajoutée aux brouillons. Associe ses ingrédients aux aliments du catalogue.', true);
    await refreshImportDrafts();
    const { drafts } = await api(`/api/recipe-imports?householdId=${encodeURIComponent(state.household.id)}`);
    const draft = drafts.find((item) => item.id === result.drafts?.[0]?.id);
    if (draft) { state.generateImportedImage=generateImageAfterReview; await openImportDraft(draft); }
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      showMessage($('#recipe-import-message'), 'L’analyse a dépassé le délai d’attente. Ton texte est toujours dans le champ : réessaie, ou importe le texte sans OpenAI.');
      return;
    }
    const messages = {
      'instagram-caption-unavailable': 'Instagram ne permet pas de lire la description complète. Colle la description dans le champ texte, puis relance l’analyse.',
      'invalid-instagram-post-url': 'Pour importer avec un lien seul, indique un lien vers une publication ou un reel Instagram. Pour YouTube, colle aussi le texte.',
      'openai-not-configured': 'OpenAI n’est pas configuré sur le serveur. Tu peux importer le texte sans OpenAI.',
      'openai-access-denied': 'La configuration OpenAI doit être vérifiée (clé ou accès au modèle).',
      'openai-rate-limited': 'OpenAI a atteint une limite d’utilisation. Vérifie les crédits et limites, puis réessaie.',
      'openai-timeout': 'OpenAI n’a pas répondu à temps. Le texte est conservé : tu peux réessayer.',
      'openai-invalid-recipe': 'L’analyse n’a pas produit un brouillon suffisamment fiable. Précise le texte ou utilise l’import sans OpenAI.',
    };
    showMessage($('#recipe-import-message'), messages[error.body?.error] || `Import impossible : ${error.body?.error ?? error.message}`);
  } finally { button.disabled = false; button.textContent = 'Analyser et ajouter aux brouillons'; }
});

async function refreshRecipeAIConfig() {
  const checkbox = $('#recipe-import-form').elements.useAI;
  const imageCheckbox=$('#recipe-import-form').elements.generateImage;
  try {
    const config = await api('/api/recipe-imports/config');
    recipeImageConfig={enabled:Boolean(config.imageGenerationEnabled),storage:config.imageStorage};
    renderRecipeImageStorageStatus(config.imageStorage);
    checkbox.disabled = !config.openaiEnabled;
    imageCheckbox.disabled=!recipeImageConfig.enabled;
    $('#recipe-ai-status').textContent = config.openaiEnabled
      ? 'En activant OpenAI, le texte de la recette est envoyé à ton API pour analyse (utilisation facturée sur ton compte). Vérifie le brouillon avant enregistrement.'
      : 'OpenAI n’est pas configuré. L’import par texte reste disponible.';
    $('#recipe-image-ai-status').textContent=recipeImageConfig.enabled?'La génération d’image est facultative. Elle démarre après validation/enregistrement, et peut entraîner des frais OpenAI.':'La génération d’image IA n’est pas configurée. Les photos personnelles restent disponibles.';
  } catch { recipeImageConfig={enabled:false,storage:null};renderRecipeImageStorageStatus(null);checkbox.disabled = true;imageCheckbox.disabled=true; $('#recipe-ai-status').textContent = 'OpenAI indisponible. L’import par texte reste disponible.';$('#recipe-image-ai-status').textContent='OpenAI indisponible. Les photos personnelles restent disponibles.'; }
}

function renderRecipeImageStorageStatus(storage) {
  const target=$('#recipe-image-storage-status');if(!target)return;
  if(!storage){target.textContent='Configuration du stockage indisponible.';return;}
  if(storage.mode==='database'){target.textContent='Stockage actuel : base PostgreSQL. Aucun dossier RECIPE_IMAGE_DIR n’est configuré.';return;}
  const directory=storage.directory||'/images';
  if(storage.mounted===false){target.textContent=`Attention : ${directory} n’est pas un volume monté dans le conteneur ; les images risquent de disparaître lors de son remplacement.`;return;}
  if(storage.writable===false){target.textContent=`Attention : ${directory} est configuré, mais le serveur ne peut pas y écrire. Vérifie les droits du dossier monté.`;return;}
  target.textContent=`Stockage configuré : ${directory} dans le conteneur${storage.mounted===true?` (volume monté sur ${storage.mountPoint})`:''}${storage.writable===true?' ; écriture autorisée.':'.'}`;
}

function refreshRecipeImagePreview() {
  const image=$('#recipe-image-preview'),placeholder=$('#recipe-image-placeholder');
  if(!imageRecipeId){image.classList.add('hidden');placeholder.classList.remove('hidden');return;}
  const recipe=state.recipes.find(item=>item.id===imageRecipeId);
  if(!recipe?.imageAvailable){image.removeAttribute('src');image.classList.add('hidden');placeholder.classList.remove('hidden');return;}
  image.src=`/api/recipes/${imageRecipeId}/image?householdId=${encodeURIComponent(state.household.id)}&v=${Date.now()}`;
  image.classList.remove('hidden');placeholder.classList.add('hidden');
}
function openRecipeImageEditor(recipe){
  imageRecipeId=recipe.id;$('#recipe-image-title').textContent=`Photo · ${recipe.name}`;
  $('#generate-recipe-image').disabled=!recipeImageConfig.enabled;$('#recipe-image-file').value='';
  showMessage($('#recipe-image-message'),recipeImageConfig.enabled?'Choisis une photo, ou demande une illustration IA. Une nouvelle image remplacera l’actuelle.':'Choisis une photo personnelle. La génération IA n’est pas configurée.');
  refreshRecipeImagePreview();$('#recipe-image-dialog').showModal();
}
function recipeImageErrorMessage(error){
  const body=error.body??{},code=String(body.providerCode??'').toLowerCase();
  const detail={
    invalid_api_key:'La clé API OpenAI est invalide ou révoquée. Vérifie la clé OPENAI_API_KEY utilisée par le conteneur.',
    ip_not_authorized:'L’adresse IP du serveur Lapinou Dish n’est pas autorisée pour ce projet OpenAI.',
    organization_verification_required:'OpenAI demande la vérification de l’organisation API pour les modèles image. Vérifie l’organisation sélectionnée dans la plateforme API, pas seulement ton profil personnel.',
    organization_not_verified:'L’organisation API utilisée par cette clé n’est pas vérifiée ou son statut n’a pas encore été actualisé.',
    model_not_found:'Le projet API n’a pas accès au modèle image configuré. Vérifie OPENAI_IMAGE_MODEL et les accès du projet.',
    permission_denied:'La clé ou le projet OpenAI n’a pas la permission d’appeler le modèle image.',
    unsupported_country_region_territory:'L’API OpenAI indique que la région de sortie du serveur n’est pas prise en charge.',
  }[code];
  const fallback=body.providerStatus===401?'OpenAI refuse l’authentification : vérifie la clé API du conteneur et le projet associé.':body.providerStatus===403?'OpenAI refuse l’accès : vérifie l’organisation API, ses autorisations et l’accès au modèle image.':body.error??error.message;
  return `${detail??fallback}${body.providerStatus?` (HTTP ${body.providerStatus}${code?`, ${code}`:''})`:''}${body.requestId?` · Requête OpenAI ${body.requestId}`:''}`;
}
$('#close-recipe-image')?.addEventListener('click',()=>$('#recipe-image-dialog').close());
$('#recipe-image-file')?.addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file||!imageRecipeId)return;
  if(file.size>15*1024*1024){showMessage($('#recipe-image-message'),'Image trop volumineuse. Choisis un fichier de moins de 15 Mo.');return;}
  try{
    const bitmap=await createImageBitmap(file),scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.84));if(!blob)throw new Error('conversion-failed');
    if(blob.size>5*1024*1024)throw new Error('image-too-large');
    const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
    showMessage($('#recipe-image-message'),'Enregistrement de la photo…');
    const result=await api(`/api/recipes/${imageRecipeId}/image`,{method:'PUT',body:JSON.stringify({householdId:state.household.id,mediaType:'image/jpeg',imageBase64:btoa(binary)})});
    if(result.storage)renderRecipeImageStorageStatus(result.storage);
    const recipe=state.recipes.find(item=>item.id===imageRecipeId);if(recipe)recipe.imageAvailable=true;renderFilteredRecipes();refreshRecipeImagePreview();showMessage($('#recipe-image-message'),imageSavedMessage('Photo personnelle enregistrée.',result.storage),true);
  }catch(error){showMessage($('#recipe-image-message'),error.message==='image-too-large'?'Photo encore trop volumineuse après redimensionnement.':`Impossible d’enregistrer la photo : ${error.body?.error??error.message}`);}
  finally{event.target.value='';}
});
$('#generate-recipe-image')?.addEventListener('click',async()=>{
  if(!imageRecipeId)return;const button=$('#generate-recipe-image');button.disabled=true;
  showMessage($('#recipe-image-message'),'Création de l’illustration… cela peut prendre un peu de temps.');
  try{const result=await api(`/api/recipes/${imageRecipeId}/image/ai`,{method:'POST',body:JSON.stringify({householdId:state.household.id}),signal:AbortSignal.timeout(100_000)});if(result.storage)renderRecipeImageStorageStatus(result.storage);const recipe=state.recipes.find(item=>item.id===imageRecipeId);if(recipe)recipe.imageAvailable=true;renderFilteredRecipes();refreshRecipeImagePreview();showMessage($('#recipe-image-message'),imageSavedMessage('Illustration créée.',result.storage)+' Tu peux la remplacer quand tu veux.',true);}
  catch(error){showMessage($('#recipe-image-message'),`Illustration non créée : ${recipeImageErrorMessage(error)}`);}
  finally{button.disabled=!recipeImageConfig.enabled;}
});
function imageSavedMessage(label,storage) {
  if(storage?.mode==='database')return `${label} Enregistrée dans PostgreSQL (aucun dossier de fichiers configuré).`;
  if(storage?.mode==='filesystem')return `${label} Enregistrée dans ${storage.directory} dans le conteneur.`;
  return label;
}
$('#delete-recipe-image')?.addEventListener('click',async()=>{
  if(!imageRecipeId)return;
  try{await api(`/api/recipes/${imageRecipeId}/image?householdId=${encodeURIComponent(state.household.id)}`,{method:'DELETE'});const recipe=state.recipes.find(item=>item.id===imageRecipeId);if(recipe)recipe.imageAvailable=false;renderFilteredRecipes();refreshRecipeImagePreview();showMessage($('#recipe-image-message'),'Photo supprimée.',true);}
  catch(error){showMessage($('#recipe-image-message'),`Impossible de supprimer la photo : ${error.body?.error??error.message}`);}
});

$('#recipe-archive-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  if (!state.household) { showMessage($('#recipe-archive-message'), 'Crée d’abord un foyer.'); return; }
  if (file.size > 6_500_000) { showMessage($('#recipe-archive-message'), 'Archive trop volumineuse (limite : 6,5 Mo).'); return; }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer()); let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const result = await api('/api/recipe-imports/archive', { method: 'POST', body: JSON.stringify({ householdId: state.household.id, archiveBase64: btoa(binary) }) });
    showMessage($('#recipe-archive-message'), `${result.imported} recette(s) importée(s), ${result.duplicates} déjà présente(s), ${result.skipped} fiche(s) sans ingrédient ignorée(s).`, true);
    await refreshImportDrafts();
  } catch (error) { showMessage($('#recipe-archive-message'), `Import impossible : ${error.body?.error ?? error.message}`); }
  finally { event.target.value = ''; }
});

async function requestRecipeDeletion(recipe,button,message){
  if(button.disabled||!state.household)return;
  if(!confirm(`Retirer « ${recipe.name} » du catalogue ? Si elle figure dans l’historique, elle sera archivée pour y rester consultable. Sans historique, la suppression est définitive.`))return;
  button.disabled=true;showMessage(message,'Suppression…');
  try{
    const result=await api(`/api/recipes/${recipe.id}`,{method:'DELETE',body:JSON.stringify({householdId:state.household.id,version:recipe.version})});
    if(result.archived)state.recipes=state.recipes.map(item=>item.id===recipe.id?{...item,recipeArchived:true}:item);
    else state.recipes=state.recipes.filter(item=>item.id!==recipe.id);
    if(state.editingRecipeId===recipe.id){state.editingRecipeId=null;state.editingRecipeForDeletion=null;recipeEditorDialog.close({discard:true});$('#recipe-form').classList.add('hidden');$('#recipe-result').classList.add('hidden');}
    renderFilteredRecipes();
    const outcome=result.archived?'a été archivée. Les anciens repas et productions restent consultables.':'a été supprimée.';
    showMessage($('#recipe-list-message'),`« ${recipe.name} » ${outcome}${result.imageCleanupPending?' Un fichier photo n’a pas pu être nettoyé.':''}`,!result.imageCleanupPending);
    await refreshRecipes();
  }catch(error){
    const body=error.body??{};
    const reason=body.error==='recipe-in-use'
      ?`Cette recette est encore utilisée.${body.meals?' Retire-la ou remplace-la dans les menus d’aujourd’hui ou à venir.':''}${body.pendingProductions?' Elle a des préparations prévues à traiter.':''}${body.recipes?.length?' Elle est un ingrédient de : '+body.recipes.map(r=>r.name).join(', ')+'.':''}`
      :body.error==='recipe-version-conflict'?'Cette recette a changé depuis son affichage. Actualise la liste avant de la supprimer.'
      :body.error==='recipe-not-found'?'Cette recette n’est plus disponible. Actualise la liste.'
      :'La suppression n’a pas abouti. Réessaie après avoir vérifié la connexion.';
    showMessage(message,`Suppression impossible : ${reason}`);button.disabled=false;
  }
}

function renderRecipeServingBadges(recipe,overlay=false){
 const badges=document.createElement('div');badges.className='recipe-serving-badges'+(overlay?' recipe-image-badges':'');
 const top=document.createElement('div'),bottom=document.createElement('div');top.className='recipe-badges-top';bottom.className='recipe-badges-bottom';
 const add=(badge,position='bottom')=>{if(overlay)(position==='top'?top:bottom).append(badge);else badges.append(badge);};
 const energy=recipeEnergyBadge(recipe);
 if(energy){const badge=document.createElement('span');badge.className=energy.dense?'recipe-energy-dense':'recipe-energy';badge.textContent=format(energy.kcal)+' kcal / '+energy.label+(recipe.choiceGroups?.length?' · par défaut':'');badge.title=recipe.choiceGroups?.length?'Valeur pour les choix par défaut. Les apports suivent la combinaison retenue.':energy.label==='100 g'?'Calories pour 100 g servis.':'Calories par '+energy.label+'.';add(badge);}
 if(recipe.containsWhey){const badge=document.createElement('span');badge.className='recipe-whey';badge.textContent=overlay?'Whey':'Contient de la whey';badge.title='Contient de la whey';add(badge);}
 if(recipe.reviewValidated){const badge=document.createElement('span');badge.className='recipe-validated';badge.textContent=overlay?'✓':'✓ Validée';badge.title='Recette validée';badge.setAttribute('aria-label','Recette validée');add(badge,'top');}
 const rating=recipeReviews.badge(recipe.id);if(rating){if(overlay){rating.setAttribute('aria-label',rating.textContent);rating.textContent='★ '+format(rating.dataset.average);}add(rating,'top');}
 if(overlay)badges.append(top,bottom);
 return energy||recipe.containsWhey||rating||recipe.reviewValidated?badges:null;
}

function recipeCard(recipe) {
  const card = document.createElement('article'); card.className = 'recipe-card';card.dataset.recipeId=recipe.id;
  const permissions=recipePermissions(recipe,typeof state!=='undefined'?state.account:null);
  const header=document.createElement('div');header.className='recipe-row-header';
  const visual=document.createElement('div');visual.className='recipe-card-visual';
  visual.append(recipeImageElement(recipe,'recipe-list-photo'));
  const identity=document.createElement('div');identity.className='recipe-row-identity';
  const title=document.createElement('h3');title.textContent=recipe.name;
  const categoryLabel=typeof currentRecipeCatalog==='function'?recipeCatalogLabel(recipe,currentRecipeCatalog()):typeof state!=='undefined'?state.mealAdditions?.find(item=>item.recipeType===recipe.recipeType)?.label:null;
  const subtitle=document.createElement('p');subtitle.textContent=`${categoryLabel??recipeTypeLabel(recipe.recipeType)} · ${format(recipe.yield.amount)} ${{portion:recipe.yield.amount===1?'portion':'portions',piece:recipe.yield.amount===1?'pièce':'pièces',slice:recipe.yield.amount===1?'tranche':'tranches'}[recipe.yield.unitId]??recipe.yield.unitId} · ${recipe.lines.length} ingrédient${recipe.lines.length===1?'':'s'}`;
  if(recipe.choiceGroups?.length){const choices=document.createElement('p');choices.className='recipe-choice-count';choices.textContent=recipe.choiceGroups.map(g=>g.label).join(' · ')+' · choix personnalisables';const compare=document.createElement('button');compare.type='button';compare.className='text-button recipe-variant-nutrition';compare.textContent='Apports selon les choix';compare.setAttribute('aria-label','Apports selon les choix de '+recipe.name);compare.addEventListener('click',()=>recipeChoices.compare(recipe));identity.append(choices,compare);}
  const serviceDescription=document.createElement('p');serviceDescription.className='recipe-service-label';serviceDescription.textContent=recipePortioningLabels[recipePortioningMode(recipe)];
  const heading=document.createElement('div');heading.className='recipe-title-row';
  const rename=document.createElement('button');rename.type='button';rename.className='text-button recipe-rename-button';rename.textContent='Renommer';rename.setAttribute('aria-label',`Renommer ${recipe.name}`);rename.setAttribute('aria-expanded','false');
  heading.append(title);
  const renameEditor=document.createElement('div');renameEditor.className='recipe-rename-editor';renameEditor.hidden=true;
  const nameLabel=document.createElement('label');nameLabel.textContent='Titre de la recette';const nameInput=document.createElement('input');nameInput.type='text';nameInput.required=true;nameInput.maxLength=200;nameInput.value=recipe.name;nameLabel.append(nameInput);
  const renameActions=document.createElement('div');renameActions.className='form-actions';
  const renameSave=document.createElement('button');renameSave.type='button';renameSave.className='secondary';renameSave.textContent='Enregistrer le titre';
  const renameCancel=document.createElement('button');renameCancel.type='button';renameCancel.className='secondary';renameCancel.textContent='Annuler';
  const renameStatus=document.createElement('p');renameStatus.className='form-message';renameStatus.setAttribute('role','status');
  renameActions.append(renameSave,renameCancel);renameEditor.append(nameLabel,renameActions,renameStatus);
  const closeRename=()=>{renameEditor.hidden=true;rename.setAttribute('aria-expanded','false');nameInput.value=recipe.name;renameStatus.textContent='';actionToggle.focus();};
  rename.addEventListener('click',()=>{renameEditor.hidden=false;rename.setAttribute('aria-expanded','true');nameInput.value=recipe.name;nameInput.focus();nameInput.select();});
  renameCancel.addEventListener('click',closeRename);
  const saveName=async()=>{
    if(renameSave.disabled)return;
    const name=nameInput.value.trim();if(!name){nameInput.setCustomValidity('Saisis un titre.');nameInput.reportValidity();return;}nameInput.setCustomValidity('');if(!nameInput.reportValidity())return;
    if(name===recipe.name){closeRename();return;}
    renameSave.disabled=true;renameCancel.disabled=true;nameInput.disabled=true;renameStatus.textContent='Enregistrement…';
    try{
      const result=await api(`/api/recipes/${recipe.id}`,{method:'PATCH',body:JSON.stringify({householdId:state.household.id,version:recipe.version,name})});
      Object.assign(recipe,result.recipe);await refreshRecipes();showMessage($('#recipe-list-message'),`Titre enregistré : « ${recipe.name} ».`,true);
      $('#recipe-list [data-recipe-id="'+recipe.id+'"] .recipe-action-menu summary')?.focus();
      await Promise.allSettled([refreshShopping(),refreshDashboard()]);
    }catch(error){renameStatus.textContent=error.body?.error==='recipe-version-conflict'?'Recette modifiée ailleurs. Actualise la liste avant de renommer.':`Titre non enregistré : ${error.body?.error??error.message}`;}
    finally{renameSave.disabled=false;renameCancel.disabled=false;nameInput.disabled=false;}
  };
  nameInput.addEventListener('input',()=>nameInput.setCustomValidity(''));
  nameInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();saveName();}if(event.key==='Escape'&&!renameSave.disabled){event.preventDefault();closeRename();}});
  renameSave.addEventListener('click',saveName);
  identity.append(heading,renameEditor,subtitle,serviceDescription);
  const badges=renderRecipeServingBadges(recipe,true);if(badges)visual.append(badges);
  const nutrition=document.createElement('p');nutrition.className='recipe-nutrition';
  const proteinScale=['g','ml'].includes(recipe.yield.unitId)?100:1;
  nutrition.textContent=`${format(recipe.nutrition.perYieldUnit.proteinG==null?null:recipe.nutrition.perYieldUnit.proteinG*proteinScale)} g protéines / ${{portion:'portion',piece:'pièce',slice:'tranche',g:'100 g',ml:'100 ml'}[recipe.yield.unitId]??recipe.yield.unitId}`;
  const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Modifier';edit.setAttribute('aria-label',`Modifier ${recipe.name}`);edit.addEventListener('click',()=>openRecipeEditor(recipe.id));
  const duplicate=document.createElement('button');duplicate.type='button';duplicate.className='secondary';duplicate.textContent='Dupliquer';duplicate.setAttribute('aria-label',`Dupliquer ${recipe.name}`);duplicate.addEventListener('click',()=>openRecipeEditor(recipe.id,true));
  const photo=document.createElement('button');photo.type='button';photo.className='secondary';photo.textContent='Photo';photo.addEventListener('click',()=>openRecipeImageEditor(recipe));
  const cook=document.createElement('button');cook.type='button';cook.className='primary';cook.textContent='Cuisiner';cook.setAttribute('aria-label',`Cuisiner ${recipe.name}`);cook.addEventListener('click',async()=>{
    cook.disabled=true;cook.textContent='Cuisiner';
    try{
      const start=$('#shopping-start').value||localDateValue(),end=$('#shopping-end').value||addDays(start,29);
      const {preparations}=await api(`/api/household-planning/preparations?householdId=${encodeURIComponent(state.household.id)}&startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`);
      const planned={...(groupPreparations(preparations).find(group=>group.recipeId===recipe.id)??{parts:[]}),plannedStart:start,plannedEnd:end};
      openCookingSheet(recipe.id,suggestedProductionQuantity(planned,recipe),undefined,planned,planned.parts.length?'menus':'free');
    }catch{
      openCookingSheet(recipe.id,0,undefined,{parts:[],unavailable:true},'free');
      showMessage($('#cook-message'),'Les besoins des menus sont indisponibles. La préparation hors menus reste disponible.');
    }
    finally{cook.disabled=false;}
  });
  const removalMessage=document.createElement('p');removalMessage.className='form-message';removalMessage.setAttribute('role','status');
  const remove=document.createElement('button');remove.type='button';remove.className='secondary danger-button';remove.textContent='Supprimer';remove.setAttribute('aria-label',`Supprimer ${recipe.name}`);
  remove.addEventListener('click',()=>requestRecipeDeletion(recipe,remove,removalMessage));
  const actions=document.createElement('div');actions.className='recipe-card-actions';
  const actionMenu=document.createElement('details');actionMenu.className='recipe-action-menu';
  const actionToggle=document.createElement('summary');actionToggle.textContent='⋯';actionToggle.setAttribute('aria-label','Actions pour '+recipe.name);actionMenu.append(actionToggle);
  const menuItems=document.createElement('div');menuItems.className='recipe-menu-items';actionMenu.append(menuItems);
  const menuAction=button=>menuItems.append(button);menuItems.addEventListener('click',()=>{actionMenu.open=false;});
  if(permissions.photo){photo.setAttribute('aria-label','Photo de '+recipe.name);menuAction(photo);}
  if(permissions.duplicate)menuAction(duplicate);
  if(permissions.edit)menuAction(edit);
  if(permissions.rename)menuAction(rename);
  if(permissions.remove)menuAction(remove);
  actionMenu.addEventListener('keydown',event=>{if(event.key==='Escape'){actionMenu.open=false;actionToggle.focus();}});
  actionMenu.addEventListener('toggle',()=>{if(actionMenu.open){for(const other of document.querySelectorAll('.recipe-action-menu[open]'))if(other!==actionMenu)other.open=false;const rect=actionToggle.getBoundingClientRect();actionMenu.classList.toggle('opens-up',rect.bottom+menuItems.offsetHeight>innerHeight-12&&rect.top>menuItems.offsetHeight+12);}});
  actions.append(cook);if(typeof state!=='undefined'&&state.account?.role==='manager'){const plan=document.createElement('button');plan.type='button';plan.className='secondary recipe-plan';plan.textContent='Planifier';plan.setAttribute('aria-label','Planifier '+recipe.name);plan.addEventListener('click',async()=>{try{if(!state.people.length||!state.mealAdditions.length)await refreshCalendar();await recipePlanning.browse(recipe,localDateValue());}catch{showMessage($('#recipe-list-message'),'Impossible de charger le planning. Aucun repas n’a été modifié.');}});actions.append(plan);}if(permissions.edit||permissions.curate)actions.append(actionMenu);
  header.append(visual,identity,nutrition,actions);card.append(header);
  card.append(removalMessage);
  const missing=recipeMissingData(recipe);

  const settings=document.createElement('div');settings.className='recipe-row-settings';
  const production=document.createElement('label');production.textContent='Production à suivre';
  const select=document.createElement('select');select.setAttribute('aria-label',`Production à suivre pour ${recipe.name}`);
  populateProductionTypeSelect(select,recipe.productionType??'none');production.append(select);
  const moments=document.createElement('fieldset');moments.className='recipe-row-moments';
  const legend=document.createElement('legend');legend.textContent='Moments adaptés';moments.append(legend);
  for(const [value,label] of Object.entries({breakfast:'Petit-déjeuner',lunch:'Déjeuner',dinner:'Dîner',snack:'Collation'})){
    const item=document.createElement('label');const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.value=value;checkbox.checked=(recipe.mealMoments??[]).includes(value);
    item.append(checkbox,document.createTextNode(label));moments.append(item);
  }
  const save=document.createElement('button');save.type='button';save.className='secondary recipe-row-save';save.textContent='Enregistrer';save.disabled=true;
  const status=document.createElement('span');status.className='recipe-row-status';status.setAttribute('role','status');
  const config=document.createElement('fieldset');config.className='recipe-quick-configuration';
  const configLegend=document.createElement('legend');configLegend.textContent='Service et rendement';config.append(configLegend);
  const makeControl=(text,control)=>{const label=document.createElement('label');label.append(document.createTextNode(text),control);config.append(label);return control;};
  const mode=makeControl('Type de service',document.createElement('select'));mode.setAttribute('aria-label',`Service pour ${recipe.name}`);
  for(const [value,label] of recipeServiceChoices){const option=document.createElement('option');option.value=value;option.textContent=label;option.disabled=['separate','three'].includes(value)&&!['dish','salad'].includes(recipe.recipeType);mode.append(option);}
  mode.value=recipeServiceMode(recipe);
  const amount=makeControl('Nombre / quantité de base',document.createElement('input'));amount.type='number';amount.min='0.001';amount.max='100000';amount.step='any';amount.required=true;amount.value=String(recipe.yield.amount);
  const unit=makeControl('Unité du rendement',document.createElement('select'));
  for(const [value,label] of [['portion','portions'],['piece','pièces'],['slice','tranches'],['g','grammes'],['ml','millilitres']]){const option=document.createElement('option');option.value=value;option.textContent=label;unit.append(option);}
  unit.value=recipe.yield.unitId;
  const assignments=document.createElement('details');assignments.className='recipe-quick-assignments';const assignmentTitle=document.createElement('summary');assignmentTitle.textContent='Affectation des ingrédients et cuisson';assignments.append(assignmentTitle);config.append(assignments);
  const factorInputs=[];
  const partSelects=recipe.lines.map(line=>{
    const row=document.createElement('div');row.className='recipe-quick-ingredient';
    const name=document.createElement('strong');name.textContent=line.foodName??'Préparation maison';
    const label=document.createElement('label'),input=document.createElement('select');input.className='recipe-quick-part';label.append(document.createTextNode('Partie servie'),input);
    const factor=document.createElement('input');factor.type='hidden';factor.value=String(line.cookingFactor??ingredientCookingFactor(recipe,line));factorInputs.push(factor);
    row.append(name,label,factor);assignments.append(row);return input;
  });
  let previousMode=mode.value;
  let suggestionsShown=false;
  const configureParts=()=>{
    const split=['separate','three'].includes(mode.value);
    const proposeParts=split && !suggestionsShown && ['original','whole'].includes(recipeServiceMode(recipe));
    assignments.hidden=false;
    partSelects.forEach((input,index)=>{
      input.parentElement.hidden=!split;
      const line=recipe.lines[index];
      const suggestion=proposeParts?line.suggestedServingPart:null;
      const previous=suggestion==='starch'||(suggestion==='vegetables'&&mode.value==='three')
        ?suggestion:input.value||line.servingPart||'main';
      input.replaceChildren();
      for(const [value,text] of [['main',mode.value==='three'?'Viande / protéines et sauce':'Viande et légumes'],['vegetables','Légumes'],['starch','Féculents']]){
        if(value==='vegetables'&&mode.value!=='three')continue;
        const option=document.createElement('option');
        option.value=value;option.textContent=text;input.append(option);
      }
      input.value=[...input.options].some(option=>option.value===previous)?previous:'main';
    });
    if(proposeParts)suggestionsShown=true;
    if(split&&mode.value!==previousMode)assignments.open=true;
    previousMode=mode.value;
  };
  configureParts();
  const configuration=()=>({servingMode:mode.value,yield:{amount:Number(amount.value),unitId:unit.value},lineCookingFactors:factorInputs.map(input=>Number(input.value)),lineParts:partSelects.map(input=>['separate','three'].includes(mode.value)?input.value:'main')});
  let savedConfiguration=JSON.stringify(configuration());
  const currentMoments=()=>[...moments.querySelectorAll('input:checked')].map(input=>input.value);
  const isDirty=()=>select.value!==(recipe.productionType??'none')||JSON.stringify(currentMoments().sort())!==JSON.stringify([...(recipe.mealMoments??[])].sort())||JSON.stringify(configuration())!==savedConfiguration;
  const updateDirty=()=>{save.disabled=!isDirty();status.textContent=save.disabled?'':'Modifications non enregistrées';};
  select.addEventListener('change',updateDirty);moments.addEventListener('change',updateDirty);config.addEventListener('input',updateDirty);config.addEventListener('change',updateDirty);mode.addEventListener('change',()=>{configureParts();updateDirty();});
  save.addEventListener('click',async()=>{
    if(!amount.reportValidity())return;
    const changed=JSON.stringify(configuration())!==savedConfiguration;
    const payload={householdId:state.household.id,version:recipe.version,productionType:select.value,mealMoments:currentMoments(),...(changed?{configuration:configuration()}:{})};
    save.disabled=true;select.disabled=true;moments.disabled=true;config.disabled=true;status.textContent='Enregistrement…';
    try{
      const result=await api(`/api/recipes/${recipe.id}`,{method:'PATCH',body:JSON.stringify(payload)});
      Object.assign(recipe,result.recipe);savedConfiguration=JSON.stringify(configuration());status.textContent='Enregistré';
      const index=state.recipes.findIndex(item=>item.id===recipe.id);if(index!==-1)state.recipes[index]=recipe;
      await refreshRecipes();
      showMessage($('#recipe-list-message'),result.recipe.replacesRecipeId?'Réglages enregistrés. Les anciens lots et repas gardent leur version.':`Réglages de « ${recipe.name} » enregistrés.`,true);
      await Promise.allSettled([refreshShopping(),refreshDashboard()]);
    }catch(error){const code=error.body?.error;status.textContent=({
      'recipe-version-conflict':'Recette modifiée ailleurs. Actualise la liste.',
      'recipe-replaced':'Cette fiche a été remplacée. Actualise la liste pour ouvrir la version actuelle.',
      'recipe-output-in-use':'Unité utilisée dans un historique : crée une variante.',
      'starch-ingredients-required':'Affecte au moins un ingrédient aux féculents.',
      'vegetable-ingredients-required':'Affecte au moins un ingrédient aux légumes.',
      'invalid-serving-parts':'Vérifie l’affectation : chaque partie doit contenir un ingrédient.',
      'serving-parts-cannot-be-disabled':'Cette recette a plusieurs parties : conserve le service séparé ou crée une variante.',
      'serving-part-removal-not-supported':'Une partie existante ne peut pas être retirée : crée une variante.',
      'serving-weight-conversion-required':'Complète les équivalences de poids des ingrédients dans leur fiche.'
    })[code]??`Échec : ${code??error.message}`;}
    finally{select.disabled=false;moments.disabled=false;config.disabled=false;save.disabled=!isDirty();}
  });
  settings.append(production,config,moments,save,status);
  const settingsDetails=document.createElement('details');settingsDetails.className='recipe-card-settings';const settingsSummary=document.createElement('summary');settingsSummary.textContent='Réglages rapides';settingsDetails.append(settingsSummary,settings);settingsDetails.hidden=true;
  if(permissions.edit){card.append(settingsDetails);const quick=document.createElement('button');quick.type='button';quick.textContent='Réglages rapides';quick.addEventListener('click',()=>{actionMenu.open=false;settingsDetails.hidden=false;settingsDetails.open=true;settingsDetails.scrollIntoView({block:'nearest'});});menuItems.append(quick);}
  const more=document.createElement('details');more.className='recipe-row-more';
  const summary=document.createElement('summary');summary.textContent=missing.length?'Informations · '+missing.length+' à vérifier':'Nutrition et portions';
  more.append(summary);
  const details=document.createElement('div');details.className='recipe-row-more-content';
  if(missing.length){const note=document.createElement('p');note.className='warning';note.textContent=missing.map(item=>item.label).join(' · ');details.append(note);}
  if (recipe.servingParts?.length) {
    const weights=document.createElement('p'); weights.className='muted'; weights.textContent='Poids estimés du batch : '+recipe.servingParts.map(part=>`${part.servingPart==='starch'?'féculents':part.servingPart==='vegetables'?'légumes':recipe.servingParts.length>2?'viande / protéines':recipe.servingParts.length>1?'viande et légumes':'plat entier'} ${formatQty(part.yield.amount)} g`).join(' · '); details.append(weights);
  }
  const macros=document.createElement('p');macros.textContent=`${format(recipe.nutrition.perYieldUnit.energyKcal)} kcal · P ${format(recipe.nutrition.perYieldUnit.proteinG)} g · G ${format(recipe.nutrition.perYieldUnit.carbohydrateG)} g · L ${format(recipe.nutrition.perYieldUnit.fatG)} g / ${recipe.yield.unitId}`;details.append(macros);
  if (recipe.nutrition.unresolvedLineIndexes?.length) {
    const partial = document.createElement('p'); partial.className = 'muted'; partial.textContent = 'Sous-total partiel : les ingrédients sans conversion sont exclus.'; details.append(partial);
  }
  if (!recipe.nutrition.complete) details.append(nutritionIssues(recipe));
  more.append(details);card.append(more);return card;
}

function renderRecipe(recipe) {
  const result = $('#recipe-result'); result.classList.remove('hidden'); result.replaceChildren();
  const title = document.createElement('h3'); title.textContent = `${recipe.name} · ${recipe.yield.amount} ${recipe.yield.unitId}`; result.append(title);
  const badges=renderRecipeServingBadges(recipe);if(badges)result.append(badges);
  if (recipe.nutrition.unresolvedLineIndexes?.length) {
    const partial = document.createElement('p'); partial.className = 'warning';
    partial.textContent = `Sous-total partiel : calculé avec ${recipe.nutrition.calculatedLineIndexes?.length ?? 0} ingrédient(s) convertible(s). Les autres sont exclus tant que leur poids n’est pas connu.`;
    result.append(partial);
  }
  const grid = document.createElement('div'); grid.className = 'nutrition-grid';
  const rows = [['Énergie', recipe.nutrition.perYieldUnit.energyKcal, 'kcal'], ['Protéines', recipe.nutrition.perYieldUnit.proteinG, 'g'], ['Glucides', recipe.nutrition.perYieldUnit.carbohydrateG, 'g'], ['Lipides', recipe.nutrition.perYieldUnit.fatG, 'g'], ['Fibres', recipe.nutrition.perYieldUnit.fibreG, 'g']];
  for (const [label, value, unit] of rows) { const cell = document.createElement('div'); const caption = document.createElement('span'); caption.textContent = `${label} par ${recipe.yield.unitId}`; const amount = document.createElement('strong'); amount.textContent = value == null ? 'Inconnu' : `${format(value)} ${unit}`; cell.append(caption, amount); grid.append(cell); }
  result.append(grid);
  if (!recipe.nutrition.complete) {
    const warning = document.createElement('p'); warning.className = 'warning'; warning.textContent = 'Calcul incomplet : les données nutritionnelles inconnues ne sont pas remplacées par zéro.'; result.append(warning);
    result.append(nutritionIssues(recipe));
  }
  const batch = document.createElement('p'); batch.className = 'muted'; batch.textContent = `${recipe.nutrition.unresolvedLineIndexes?.length ? 'Sous-total calculable' : 'Total de la recette'} : ${format(recipe.nutrition.batch.energyKcal)} kcal`; result.append(batch);
}

function nutritionIssues(recipe) {
  const list = document.createElement('ul'); list.className = 'nutrition-issues';
  const nutrientNames = { energyKcal: 'énergie', proteinG: 'protéines', carbohydrateG: 'glucides', fatG: 'lipides', fibreG: 'fibres' };
  for (const issue of recipe.nutrition.lineIssues ?? []) {
    const line = recipe.lines[issue.lineIndex];
    const item = document.createElement('li');
    const name = line?.recipeName || line?.foodName || `Ingrédient ${issue.lineIndex + 1}`;
    if(issue.reason==='component-data-missing')item.textContent=name+' : données incomplètes dans la préparation liée.';
    else if (issue.reason === 'unit-conversion-missing') item.textContent = `${name} (${format(line.quantity)} ${line.unitId}) : conversion en grammes inconnue pour cet aliment.`;
    else if (issue.reason === 'food-not-linked') item.textContent = `${name} : aucun aliment du catalogue associé.`;
    else item.textContent = `${name} : valeur${issue.missingNutrients.length > 1 ? 's' : ''} manquante${issue.missingNutrients.length > 1 ? 's' : ''} pour ${issue.missingNutrients.map((key) => nutrientNames[key] ?? key).join(', ')}.`;
    if(line?.recipeId){const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent='Ouvrir la préparation à corriger';link.addEventListener('click',()=>showRecipeCard(line.recipeId));item.append(' ',link);}
    else if(line?.foodId){const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent=issue.reason==='unit-conversion-missing'?'Renseigner la conversion':'Compléter la fiche aliment';link.addEventListener('click',()=>openFoodEditor(line.foodId,{focusField:foodCorrectionField(line,issue),correctionRecipe:recipe}));item.append(' ',link);}
    else if(recipePermissions(recipe,state.account).edit){const link=document.createElement('button');link.type='button';link.className='text-button';link.textContent='Associer un aliment';link.addEventListener('click',()=>openRecipeEditor(recipe.id));item.append(' ',link);}
    list.append(item);
  }
  if (!list.childElementCount) { const item = document.createElement('li'); item.textContent = 'Vérifie les conversions et les valeurs nutritionnelles des aliments.'; list.append(item); }
  return list;
}

function mealRatiosFromForm() {
  const form=$('#meal-ratios-form');
  return Object.fromEntries(MEAL_ORDER.map(slot=>[slot,form.elements[slot].value === '' ? NaN : Number(form.elements[slot].value)/100]));
}
function updateMealRatiosPreview() {
  const ratios=mealRatiosFromForm(),total=MEAL_ORDER.reduce((sum,slot)=>sum+ratios[slot],0)*100;
  $('#meal-ratios-total').textContent=Number.isFinite(total)?`Total : ${format(total)} %${validMealRatios(ratios)?' ✓':' — ajuste les valeurs pour atteindre 100 %'}`:'Renseigne les quatre pourcentages.';
  $('#meal-ratios-form button[type="submit"]').disabled=!validMealRatios(ratios);
  const root=$('#meal-ratios-preview');root.replaceChildren();
  if(!validMealRatios(ratios))return;
  const heading=document.createElement('h3');heading.textContent='Objectifs par personne';root.append(heading);
  for(const person of state.people.filter(person=>person.active!==false)){
    const daily=latestProfile(person,localDateValue())?.dailyEnergyKcal;
    const line=document.createElement('p');
    line.textContent=daily?`${person.displayName} · ${format(daily)} kcal/j : `+dashboardSlots.map(slot=>`${MEAL_LABELS[slot]} ${format(daily*ratios[slot])} kcal`).join(' · '):`${person.displayName} : besoin quotidien à renseigner dans le profil.`;
    root.append(line);
  }
}
async function refreshFoodCookingConflicts(){
  const root=$('#food-cooking-conflicts');if(!root)return;
  if(!state.household){root.replaceChildren(emptyMessage('Crée un foyer pour consulter les coefficients à vérifier.'));return;}
  try{
    const {conflicts}=await api(`/api/foods/cooking-factor-conflicts?householdId=${encodeURIComponent(state.household.id)}`);
    root.replaceChildren();
    if(!conflicts.length){root.append(emptyMessage('Aucun conflit de coefficient de cuisson.'));return;}
    for(const conflict of conflicts){
      const row=document.createElement('article');row.className='food-cooking-conflict';
      const title=document.createElement('strong');title.textContent=conflict.foodName;
      const detail=document.createElement('p');detail.textContent=conflict.recipes.map(recipe=>`${recipe.name} ×${format(recipe.factor)}`).join(' · ');
      const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Fixer dans la fiche aliment';edit.addEventListener('click',()=>openFoodEditor(conflict.foodId,{focusField:'cookingFactor'}));
      row.append(title,detail,edit);root.append(row);
    }
  }catch(error){root.replaceChildren(emptyMessage(`Conflits indisponibles : ${error.body?.error??error.message}`));}
}
const ADDITION_RECIPE_TYPES=[['accompaniment','Accompagnement'],['salad','Salade'],['beverage','Boisson'],['sauce','Sauce'],['dessert','Dessert']];
const ADDITION_ROLE_LABELS={main:'Plat principal',accompaniment:'Accompagnement',beverage:'Boisson',dessert:'Dessert',sauce:'Sauce'};
function roleForRecipeType(type){return type==='salad'?'accompaniment':type;}
function mealAdditionById(id){return state.mealAdditions.find(item=>item.id===id)??null;}
function mealAdditionRole(id,slot=$('#meal-form')?.elements.slot.value){const category=mealAdditionById(id);return category?.sharedSlots?.includes(slot)?'main':category?.role??roleForRecipeType(category?.recipeType??id);}
function mealAdditionLabel(id){return mealAdditionById(id)?.label??ADDITION_ROLE_LABELS[id]??id;}
function renderMealAdditionCategories(additions=state.mealAdditions){
  const root=$('#meal-addition-categories');root.replaceChildren();
  for(const addition of additions){
    const row=document.createElement('fieldset');row.className='meal-addition-row';row.dataset.id=addition.id;
    const head=document.createElement('div');head.className='meal-addition-fields';
    const nameBox=document.createElement('div');nameBox.className='meal-addition-name';
    const title=document.createElement('strong');title.textContent=addition.label;
    const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Modifier';details.append(summary);
    const label=document.createElement('label');label.textContent='Nom affiché';const name=document.createElement('input');name.required=true;name.maxLength=60;name.value=addition.label;name.dataset.categoryName='true';label.append(name);details.append(label);
    const typeLabel=document.createElement('label');typeLabel.textContent='Recettes proposées';const type=document.createElement('select');type.dataset.recipeType='true';
    for(const [value,text] of ADDITION_RECIPE_TYPES)type.add(new Option(text,value));
    for(const c of currentRecipeCatalog())if(![...type.options].some(o=>o.value===c.recipeType)&&c.recipeType.startsWith('custom-'))type.add(new Option(c.label,c.recipeType));
    if(![...type.options].some(o=>o.value===addition.recipeType))type.add(new Option(addition.label,addition.recipeType));type.value=addition.recipeType;typeLabel.append(type);details.append(typeLabel);
    const role=document.createElement('input');role.type='hidden';role.dataset.categoryRole='true';role.value=addition.role??roleForRecipeType(addition.recipeType);
    type.addEventListener('change',()=>{if(!type.value.startsWith('custom-'))role.value=roleForRecipeType(type.value);else role.value=state.mealAdditions.find(a=>a.recipeType===type.value)?.role??'dessert';});
    name.addEventListener('input',()=>{title.textContent=name.value.trim()||'Nouvel ajout';});
    details.open=addition.label==='Nouvel ajout';nameBox.append(title,details,role);head.append(nameBox);
    for(const slot of dashboardSlots){
      const label=document.createElement('label');label.textContent=MEAL_LABELS[slot];
      const select=document.createElement('select');select.dataset.additionSlot=slot;
      for(const [value,text] of [['','Non'],['individual','Individuel'],['shared','Commun']])select.add(new Option(text,value));
      select.value=(addition.sharedSlots??[]).includes(slot)?'shared':addition.slots.includes(slot)?'individual':'';label.append(select);head.append(label);
    }
    const remove=document.createElement('button');remove.type='button';remove.className='secondary danger-button';remove.textContent='Supprimer';remove.addEventListener('click',()=>row.remove());
    head.append(remove);row.append(head);root.append(row);
  }
}
function mealAdditionsFromForm(){return $$('.meal-addition-row',$('#meal-addition-categories')).map(row=>{
  const selections=$$('[data-addition-slot]',row);
  return {id:row.dataset.id,label:$('[data-category-name]',row).value.trim(),recipeType:$('[data-recipe-type]',row).value,role:$('[data-category-role]',row).value,
    slots:selections.filter(input=>input.value).map(input=>input.dataset.additionSlot),sharedSlots:selections.filter(input=>input.value==='shared').map(input=>input.dataset.additionSlot)};
});}
function renderPlannedAdditionActions(){
  const root=$('#planned-addition-actions');if(!root)return;root.replaceChildren();
  const slot=$('#meal-form').elements.slot.value;
  for(const category of state.mealAdditions.filter(item=>item.slots.includes(slot))){
    const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent=`+ ${category.label}`;button.dataset.categoryId=category.id;
    button.addEventListener('click',()=>{const items=currentFormAmounts(),role=mealAdditionRole(category.id,slot);items[Math.max(-1,...Object.keys(items).map(Number))+1]={recipeId:'',role,categoryId:category.id,...(role==='main'?{amounts:{}}:{assignments:{}})};renderPlannedItems(items);});root.append(button);
  }
}
async function refreshMealAdditions(){
  try{const result=await api(`/api/meal-additions?householdId=${encodeURIComponent(state.household.id)}`);state.mealAdditions=result.additions??[];renderMealAdditionCategories();renderPlannedAdditionActions();renderFilteredRecipes();}
  catch(error){showMessage($('#meal-additions-message'),`Catégories indisponibles : ${error.body?.error??error.message}`);}
}
$('#add-meal-category').addEventListener('click',()=>{
  const existing=mealAdditionsFromForm();let index=1;while(existing.some(item=>item.id===`custom-${index}`))index++;
  renderMealAdditionCategories([...existing,{id:`custom-${index}`,label:'Nouvel ajout',recipeType:`custom-${index}`,role:'dessert',slots:dashboardSlots,sharedSlots:[]}]);
  $('#meal-addition-categories .meal-addition-row:last-child [data-category-name]')?.focus();
});
$('#meal-additions-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,message=$('#meal-additions-message');
  if(!form.reportValidity()||!state.household)return;
  const additions=mealAdditionsFromForm();
  if(additions.some(item=>!item.slots.length)){showMessage(message,'Choisis au moins un créneau pour chaque ajout.');return;}
  const button=$('button[type="submit"]',form);button.disabled=true;
  try{const result=await api('/api/meal-additions',{method:'PUT',body:JSON.stringify({householdId:state.household.id,additions})});state.mealAdditions=result.additions;state.recipeCatalogHouseholdId=null;await refreshRecipeCatalog();renderMealAdditionCategories();renderPlannedAdditionActions();renderFilteredRecipes();showMessage(message,'Ajouts enregistrés. Les repas déjà planifiés restent inchangés.',true);}
  catch(error){showMessage(message,`Enregistrement impossible : ${error.body?.error??error.message}`);}
  finally{button.disabled=false;}
});
const productionUnitLabels={piece:'pièce(s)',slice:'tranche(s)',portion:'portion(s)',g:'g',ml:'ml'};
function productionTypeLabel(id){return state.productionTypes.find(item=>item.id===id)?.label??({batch_cooking:'Batch cooking',pasta:'Pâtes',pastry:'Pâtisserie',bread:'Pain'}[id]??id);}
function populateProductionTypeSelect(select,value){
  select.replaceChildren(new Option('Aucune','none'),...state.productionTypes.map(item=>new Option(item.label,item.id)));
  if(value&&![...select.options].some(option=>option.value===value))select.add(new Option(value,value));
  select.value=value??'none';
}
function renderProductionTypeRows(types=state.productionTypes){
  const root=$('#production-type-rows');if(!root)return;root.replaceChildren();
  for(const type of types){
    const row=document.createElement('div');row.className='production-type-row';row.dataset.id=type.id;
    const label=document.createElement('label');label.textContent='Nom';const name=document.createElement('input');name.value=type.label;name.required=true;name.maxLength=60;name.dataset.productionName='true';label.append(name);
    row.append(label);
    if(type.id.startsWith('custom-')){const remove=document.createElement('button');remove.type='button';remove.className='secondary danger-button';remove.textContent='Supprimer';remove.addEventListener('click',()=>row.remove());row.append(remove);}
    else {const fixed=document.createElement('span');fixed.className='muted';fixed.textContent='Type intégré';row.append(fixed);}
    root.append(row);
  }
}
function productionTypesFromForm(){return $$('.production-type-row',$('#production-type-rows')).map(row=>({
  id:row.dataset.id,label:$('[data-production-name]',row).value.trim(),minimumAmount:0,minimumUnitId:'portion',
}));}
async function refreshProductionTypes(){
  if(!state.household)return;
  if(state.productionTypesHouseholdId===state.household.id&&state.productionTypes.length)return;
  const result=await api(`/api/production-types?householdId=${encodeURIComponent(state.household.id)}`);
  state.productionTypes=result.productionTypes??[];state.productionTypesHouseholdId=state.household.id;
  renderProductionTypeRows();
}
$('#add-production-type')?.addEventListener('click',()=>{
  const existing=productionTypesFromForm(),base='custom-nouveau-type';let id=base,index=2;while(existing.some(item=>item.id===id))id=`${base}-${index++}`;
  renderProductionTypeRows([...existing,{id,label:'Nouveau type',minimumAmount:0,minimumUnitId:'piece'}]);
  $('#production-type-rows .production-type-row:last-child [data-production-name]')?.focus();
});
$('#production-types-form')?.addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,message=$('#production-types-message');if(!form.reportValidity()||!state.household)return;
  const button=$('button[type="submit"]',form);button.disabled=true;
  try{
    const result=await api('/api/production-types',{method:'PUT',body:JSON.stringify({householdId:state.household.id,productionTypes:productionTypesFromForm()})});
    state.productionTypes=result.productionTypes;state.productionTypesHouseholdId=state.household.id;renderProductionTypeRows();
    showMessage(message,'Types de production enregistrés. Les lots minimums se règlent dans chaque fiche recette.',true);await refreshRecipes();await refreshShopping();
  }catch(error){const code=error.body?.error;showMessage(message,code==='production-type-in-use'?`Ce type est utilisé par ${error.body.recipeCount} recette(s). Réaffecte-les avant de le supprimer.`:code==='production-minimum-unit-missing'?`La recette « ${error.body.recipeName} » doit définir son rendement en ${productionUnitLabels[error.body.unitId]??error.body.unitId} avant d’activer ce minimum.`:`Enregistrement impossible : ${code??error.message}`);}
  finally{button.disabled=false;}
});
async function refreshMealSettings() {
  const form=$('#meal-ratios-form');
  $('button[type="submit"]',form).disabled=true;
  if(!state.household)return;
  try {
    const settings=await api(`/api/meal-settings?householdId=${encodeURIComponent(state.household.id)}`);
    state.mealRatios=settings.ratios;
    for(const slot of dashboardSlots)form.elements[slot].value=Number((settings.ratios[slot]*100).toFixed(4));
    form.elements.evening_snack.value='0';
    await Promise.all([refreshPeople(),refreshProductionTypes(),refreshProteinSettings()]);updateMealRatiosPreview();
    await refreshPlateSettings();await refreshServingCaps();await refreshFoodCookingConflicts();await refreshMealAdditions();
    showMessage($('#meal-ratios-message'),'');
  }catch(error){showMessage($('#meal-ratios-message'),`Répartition indisponible : ${error.body?.error ?? error.message}`);}
}
$('#meal-ratios-form').addEventListener('input',updateMealRatiosPreview);
$('#meal-ratios-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,ratios=mealRatiosFromForm(),message=$('#meal-ratios-message');
  if(!form.reportValidity() || !validMealRatios(ratios)){showMessage(message,'Le total doit être égal à 100 %.');return;}
  if(!state.household)return;
  const button=$('button[type="submit"]',form);button.disabled=true;
  try {
    const settings=await api('/api/meal-settings',{method:'PUT',body:JSON.stringify({householdId:state.household.id,ratios})});
    state.mealRatios=settings.ratios;
    await Promise.all([refreshCalendar(),refreshDashboard()]);
    showMessage(message,'Répartition enregistrée. Les quantités déjà saisies sont conservées ; utilise « Recalculer les portions » dans les repas à ajuster.',true);
  }catch(error){showMessage(message,`Enregistrement impossible : ${error.body?.error ?? error.message}`);}
  finally{updateMealRatiosPreview();}
});

async function refreshProteinSettings() {
 if(state.household)try{state.proteinTargets=(await api('/api/protein-settings?householdId='+encodeURIComponent(state.household.id))).targets??{};}catch{}
 const root=$('#protein-targets-fields'),button=$('#protein-targets-form button[type="submit"]');root.replaceChildren(emptyMessage('Les repères sont désormais calculés automatiquement dans chaque profil. Renseigne les données et antécédents dans Profils ; aucun minimum à saisir ici.'));button.hidden=true;button.disabled=true;
 for(const person of state.people.filter(person=>person.active!==false)){const profile=latestProfile(person,localDateValue()),line=document.createElement('p');line.textContent=person.displayName+' · protéines '+(profile?.dailyProteinG??'calcul à compléter')+' g/j';root.append(line);}
}
$('#protein-targets-form').addEventListener('submit',event=>event.preventDefault());

async function refreshServingCaps(){
  const root=$('#serving-caps-fields'),button=$('#serving-caps-form button[type="submit"]');
  root.replaceChildren();button.disabled=true;
  const householdId=state.household?.id;
  if(!householdId)return;
  try{
    const settings=await api('/api/serving-caps?householdId='+encodeURIComponent(householdId));
    if(state.household?.id!==householdId)return;
    state.servingCaps=settings.caps??{};
    state.commonProteinG=settings.commonProteinG??COMMON_PROTEIN_G;
    $('#common-protein-portion').value=state.commonProteinG;
    for(const person of state.people){
      const group=document.createElement('fieldset'),legend=document.createElement('legend'),fields=document.createElement('div');
      legend.textContent=person.displayName;fields.className='serving-caps-grid';
      for(const [key,field] of Object.entries(SERVING_CAP_FIELDS)){
        if(key==='meat'||key==='fish')continue;
        const label=document.createElement('label'),input=document.createElement('input');
        label.textContent=field.label;input.type='number';input.min='1';input.max=String(field.max);input.step='1';
        input.dataset.personId=person.id;input.dataset.cap=key;
        input.placeholder=Number.isFinite(field.defaultValue)?String(field.defaultValue):'Sans plafond';
        input.value=state.servingCaps[person.id]?.[key]??'';
        label.append(input);fields.append(label);
      }
      group.append(legend,fields);root.append(group);
    }
    if(!state.people.length)root.append(emptyMessage('Ajoute un profil pour personnaliser ses plafonds.'));
    button.disabled=!state.people.length;
  }catch(error){root.replaceChildren(emptyMessage('Plafonds indisponibles : '+(error.body?.error??error.message)));}
}

$('#serving-caps-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,householdId=state.household?.id,button=$('button[type="submit"]',form),message=$('#serving-caps-message');
  if(!householdId||!form.reportValidity())return;
  const caps={};
  for(const person of state.people){
    const {meat,fish}=state.servingCaps?.[person.id]??{};
    if(meat!=null||fish!=null)caps[person.id]={meat,fish};
  }
  for(const input of form.querySelectorAll('input[data-cap]')){
    if(input.value==='')continue;
    (caps[input.dataset.personId]??={})[input.dataset.cap]=Number(input.value);
  }
  button.disabled=true;
  try{
    const commonProteinG=Number($('#common-protein-portion').value);
    const result=await api('/api/serving-caps',{method:'PUT',body:JSON.stringify({householdId,caps,commonProteinG})});
    if(state.household?.id!==householdId)return;
    state.servingCaps=result.caps??{};
    state.commonProteinG=result.commonProteinG??COMMON_PROTEIN_G;
    showMessage(message,'Plafonds enregistrés. Ils seront utilisés pour les prochaines propositions de portions.',true);
  }catch(error){showMessage(message,'Enregistrement impossible : '+(error.body?.error??error.message));}
  finally{button.disabled=false;}
});


function plateRatiosFromForm() {
  const form=$('#plate-ratios-form');
  return Object.fromEntries(Object.entries(PLATE_PARTS).map(([mode,parts])=>[mode,Object.fromEntries(parts.map(part=>{
    const value=form.elements[`${mode}-${part}`].value;
    return [part,value===''?NaN:Number(value)/100];
  }))]));
}
function updatePlateRatiosPreview() {
  const ratios=plateRatiosFromForm();
  for(const [mode,parts] of Object.entries(PLATE_PARTS)) {
    const total=parts.reduce((sum,part)=>sum+ratios[mode][part],0)*100;
    $(`#plate-total-${mode}`).textContent=Number.isFinite(total)?`Total : ${format(total)} %${Math.abs(total-100)<1e-7?' ✓':' — total attendu : 100 %'}`:'Renseigne chaque proportion.';
    $(`#plate-example-${mode}`).textContent=Number.isFinite(total)?'Exemple pour 400 g : '+parts.map(part=>`${part==='starch'?'féculents':part==='vegetables'?'légumes':mode==='whole'?'plat entier':mode==='separate'?'viande et légumes':'viande / protéines'} ${formatQty(400*ratios[mode][part])} g`).join(' · '):'';
  }
  $('#plate-ratios-form button[type="submit"]').disabled=!validPlateRatios(ratios);
}
async function refreshPlateSettings() {
  const root=$('#plate-ratios-fields');root.replaceChildren();
  $('#plate-ratios-form button[type="submit"]').disabled=true;
  const settings=await api(`/api/plate-settings?householdId=${encodeURIComponent(state.household.id)}`);
  state.plateRatios=settings.ratios;
  const labels={whole:'Tout ensemble',separate:'Viande et légumes ensemble, féculents séparés',three:'Protéines, féculents et légumes séparés'};
  for(const [mode,parts] of Object.entries(PLATE_PARTS)) {
    const group=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent=labels[mode];
    const fields=document.createElement('div');fields.className='form-grid';
    for(const part of parts) {
      const label=document.createElement('label');label.textContent=(part==='starch'?'Féculents':part==='vegetables'?'Légumes':mode==='whole'?'Plat entier':mode==='separate'?'Viande et légumes':'Viande / protéines')+' (%)';
      const input=document.createElement('input');input.type='number';input.name=`${mode}-${part}`;input.min='0.1';input.max='100';input.step='0.1';input.required=true;input.readOnly=mode==='whole';input.value=Number((settings.ratios[mode][part]*100).toFixed(4));label.append(input);fields.append(label);
    }
    const total=document.createElement('p');total.id=`plate-total-${mode}`;total.setAttribute('role','status');
    const example=document.createElement('small');example.className='muted';example.id=`plate-example-${mode}`;
    group.append(legend,fields,total,example);root.append(group);
  }
  updatePlateRatiosPreview();
}
$('#plate-ratios-form').addEventListener('input',updatePlateRatiosPreview);
$('#plate-ratios-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,ratios=plateRatiosFromForm(),message=$('#plate-ratios-message');
  if(!form.reportValidity() || !validPlateRatios(ratios)){showMessage(message,'Chaque mode doit totaliser 100 %, avec une valeur positive pour chaque partie.');return;}
  if(!state.household)return;
  $('button[type="submit"]',form).disabled=true;
  try {
    const settings=await api('/api/plate-settings',{method:'PUT',body:JSON.stringify({householdId:state.household.id,ratios})});state.plateRatios=settings.ratios;
    await refreshCalendar();await refreshPlateSettings();
    showMessage(message,'Composition enregistrée. Utilise « Recalculer les portions » dans les repas à ajuster.',true);
  }catch(error){showMessage(message,`Enregistrement impossible : ${error.body?.error??error.message}`);}
  finally{if($('#plate-ratios-fields input'))updatePlateRatiosPreview();}
});

async function init() {
  try {
    const session = await api('/api/session');
    if(!session.authenticated){if(session.needsAccountSetup)accountUI.showSetup();else if(!$('#login-dialog').open)$('#login-dialog').showModal();return;}
    state.account=session.account;accountUI.renderSession(session);
  } catch { $('#login-dialog').showModal(); return; }
  $('#connection').textContent = 'Connexion à la base…';
  const health = api('/api/health').then(() => {
    $('#connection').textContent = 'Base connectée';
    $('#connection').classList.remove('error');
  }).catch(() => {
    $('#connection').textContent = 'Base indisponible';
    $('#connection').classList.add('error');
  });
  await loadHouseholds();
  if(!state.household){await health;setView('admin');setAdminTab('accounts');return;}
  $('#shopping-start').value = localDateValue(); $('#shopping-end').value = addDays(localDateValue(), 29); $('#production-form').elements.producedOn.value = localDateValue();
  const storedView=savedNavigation('view');
  const view=$$('.nav-button').some(button=>button.dataset.view===storedView)?storedView:'home';
  const viewLoading=setView(view,{refresh:!['home','foods','calendar'].includes(view)});
  if(view==='shopping')selectShoppingTab(savedNavigation('shopping'));
  if(view==='admin'){
    const storedTab=savedNavigation('admin');
    const allowed=$$('.admin-tabs [data-admin-tab]').some(button=>button.dataset.adminTab===storedTab&&getComputedStyle(button).display!=='none');
    setAdminTab(allowed?storedTab:'profiles');
  }
  await Promise.all([refreshFoods(), health, viewLoading]);
  await Promise.all([refreshPeople(), refreshCalendar(), refreshDashboard(), view==='import'?null:refreshRecipeAIConfig()]);
  addRecipeLine();
}

$('#person-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.household) { showMessage($('#people-message'), 'Crée d’abord un foyer.'); return; }
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    await api('/api/people', { method: 'POST', body: JSON.stringify({ householdId: state.household.id, ...data }) });
    form.reset(); showMessage($('#people-message'), 'Profil ajouté.', true); await refreshPeople();await refreshProteinSettings();await refreshServingCaps();
  } catch (error) { showMessage($('#people-message'), error.body?.error === 'person-already-exists' ? 'Ce nom de profil existe déjà dans le foyer.' : 'Impossible de créer le profil.'); }
});

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  showMessage($('#login-message'), '');
  try {
    await api('/api/login', { method: 'POST', body: JSON.stringify({login:form.elements.login.value,password:form.elements.password.value}) });
    form.reset();
    $('#login-dialog').close();
    await init();
  } catch (error) {
    showMessage($('#login-message'), accountMessage(error));
  }
});

init();



const slotLabels = MEAL_LABELS;
let calendarSelectedDate=null;
const activityLabels = { sedentary: 'Sédentaire', light: 'Légère', moderate: 'Modérée', active: 'Importante', very_active: 'Très importante' };

function dateOnly(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
function addDays(value, days) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateOnly(date);
}
function mondayOf(value) {
  const date = new Date(`${value}T12:00:00`);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return dateOnly(date);
}
function displayDate(value, options = { weekday: 'short', day: '2-digit', month: 'short' }) {
  return new Intl.DateTimeFormat('fr-FR', options).format(new Date(`${value}T12:00:00`));
}
function latestProfile(person, date) {
  return effectiveNutritionProfile(person,date);
}

let refreshCalendarPending=null,refreshCalendarLoaded=null,refreshCalendarSequence=0;
async function refreshCalendar(){
 const key=state.household?.id+':'+(state.calendarWeekStart??mondayOf(localDateValue()))+':'+api.revision();if(refreshCalendarPending?.key===key)return refreshCalendarPending.promise;
 if(refreshCalendarLoaded?.key===key&&Date.now()-refreshCalendarLoaded.at<60000&&$('#calendar-grid')?.querySelector('.calendar-day'))return Promise.resolve();
 const entry={key,promise:null},sequence=++refreshCalendarSequence;
 entry.promise=dorefreshCalendar(sequence).then(success=>{if(success&&sequence===refreshCalendarSequence)refreshCalendarLoaded={key,at:Date.now()};}).finally(()=>{if(refreshCalendarPending===entry)refreshCalendarPending=null;});refreshCalendarPending=entry;return entry.promise;
}
async function dorefreshCalendar(sequence) {
  const grid = $('#calendar-grid');
  if (!grid || !state.household) {
    if (grid) grid.replaceChildren(emptyMessage('Crée d’abord un foyer.'));
    return;
  }
  const today = localDateValue();
  state.calendarWeekStart ??= mondayOf(today);
  const requestedWeek=state.calendarWeekStart,requestedHousehold=state.household.id;
  const populated=grid.dataset.week===requestedWeek&&grid.querySelector('.calendar-day');if(!populated)grid.replaceChildren(emptyMessage('Chargement de la semaine…'));
  try {
    const end = addDays(state.calendarWeekStart, 6);
    const [plan, peopleResult, recipesResult, mealSettings, reserve, plateSettings, proteinSettings, mealAdditionsResult, servingCaps] = await Promise.all([
      api(`/api/planning?householdId=${encodeURIComponent(state.household.id)}&weekStart=${state.calendarWeekStart}`),
      api(`/api/people?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/recipes?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/meal-settings?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/energy-reserve?householdId=${encodeURIComponent(state.household.id)}&asOf=${end}`),
      api(`/api/plate-settings?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/protein-settings?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/meal-additions?householdId=${encodeURIComponent(state.household.id)}`),
      api(`/api/serving-caps?householdId=${encodeURIComponent(state.household.id)}`),
    ]);
    if(sequence!==refreshCalendarSequence||state.calendarWeekStart!==requestedWeek||state.household?.id!==requestedHousehold)return;
    grid.dataset.week=requestedWeek;
    state.mealRatios=mealSettings.ratios;
    state.plateRatios=plateSettings.ratios;
    state.proteinTargets=proteinSettings.targets??{};
    state.servingCaps=servingCaps.caps??{};
    state.commonProteinG=servingCaps.commonProteinG??COMMON_PROTEIN_G;
    state.mealAdditions=mealAdditionsResult.additions??[];
    state.people = peopleResult.people;
    state.recipes = recipesResult.recipes;
    state.calendarReserveOverview=reserve;
    state.calendarMeals = plan.meals ?? [];
    state.calendarConsumption = new Map((plan.homeConsumption ?? []).map(entry => [entry.date+':'+entry.personId,entry]));
    $('#calendar-week-title').textContent = `${displayDate(state.calendarWeekStart, { day: '2-digit', month: 'long' })} – ${displayDate(end, { day: '2-digit', month: 'long', year: 'numeric' })}`;
    if(!calendarSelectedDate||calendarSelectedDate<state.calendarWeekStart||calendarSelectedDate>end)calendarSelectedDate=today>=state.calendarWeekStart&&today<=end?today:state.calendarWeekStart;
    const picker=$('#calendar-day-picker');picker.replaceChildren();
    for(let index=0;index<7;index++){
      const date=addDays(state.calendarWeekStart,index),button=document.createElement('button');button.type='button';button.textContent=displayDate(date,{weekday:'short',day:'numeric'});
      button.setAttribute('aria-pressed',String(date===calendarSelectedDate));
      button.addEventListener('click',()=>{
        calendarSelectedDate=date;
        picker.querySelectorAll('button').forEach((choice,choiceIndex)=>choice.setAttribute('aria-pressed',String(choiceIndex===index)));
        grid.querySelectorAll('.calendar-day').forEach((day,dayIndex)=>day.classList.toggle('is-active',dayIndex===index));
      });picker.append(button);
    }
    grid.replaceChildren(...Array.from({ length: 7 }, (_, index) => renderCalendarDay(addDays(state.calendarWeekStart, index), plan.meals ?? [], today)));
    renderCalendarSummary(plan.meals ?? [], state.people, state.calendarWeekStart);
    renderCalendarEnergyAlerts(plan.meals ?? [],state.people,state.calendarWeekStart);return true;
  } catch (error) {
    if(state.calendarWeekStart!==requestedWeek||state.household?.id!==requestedHousehold)return;
    if(populated){showMessage($('#calendar-copy-message'),'Actualisation impossible. La semaine déjà chargée reste affichée.');return;}
    $('#calendar-energy-alerts').hidden=true;
    grid.replaceChildren(emptyMessage(`Calendrier indisponible : ${error.body?.error ?? error.message}`));
  }
}

function renderCalendarDay(date, meals, today) {
  const day = document.createElement('article');
  day.className = `calendar-day${date === today ? ' today' : ''}`;
  day.dataset.date = date;
  if(date===calendarSelectedDate)day.classList.add('is-active');
  const heading = document.createElement('div'); heading.className = 'calendar-day-heading';
  heading.innerHTML = `<span>${displayDate(date, { weekday: 'short' })}</span><strong>${displayDate(date, { day: '2-digit', month: 'short' })}</strong>`;
  if (date === today) { const badge = document.createElement('small'); badge.className = 'today-badge'; badge.textContent = 'AUJ.'; heading.append(badge); }
  const copy=document.createElement('button');copy.type='button';copy.className='text-button calendar-copy';copy.textContent='Dupliquer la journée';copy.addEventListener('click',()=>recipePlanning.copyPeriod(date,1));heading.append(copy);
  day.append(heading);
  if(state.account?.role==='manager'){
    const choose=document.createElement('button');choose.type='button';choose.className='secondary';
    choose.textContent='Choisir les repas';choose.addEventListener('click',()=>openDayMeals(date,meals));day.append(choose);
  }
  if (date <= today) {
    const actions = renderDailyConsumptionActions(date,meals);
    if (actions) day.append(actions);
  }
  for (const slot of MEAL_ORDER.filter(slot=>slot!=='evening_snack'||meals.some(meal=>meal.mealDate===date&&meal.slot===slot))) {
    const section = document.createElement('section'); section.className = 'calendar-slot';
    section.dataset.slot = slot;
    const slotHeading = document.createElement('div'); slotHeading.className = 'calendar-slot-heading';
    const label = document.createElement('span'); label.textContent = slotLabels[slot];
    const add = document.createElement('button'); add.type = 'button'; add.className = 'calendar-add'; add.textContent = '+ Ajouter';
    add.addEventListener('click', () => openMealEditor(date, slot));
    const slotMeals = meals.filter((item) => item.mealDate === date && item.slot === slot);
    if (!slotMeals.length) { slotHeading.append(label, add); section.append(slotHeading); }
    for (const meal of slotMeals) section.append(renderMealCard(meal));
    day.append(section);
  }
  day.append(renderDailyEnergySummary(date,meals));
  return day;
}

async function loadPlanningStock(date, mealId = null) {
  if (!date || !state.household) return null;
  const params = new URLSearchParams({householdId:state.household.id,date});
  if (mealId) params.set('mealId',mealId);
  try {
    const {stock} = await api('/api/planning/recipe-stock?'+params);
    return new Map(stock.map(entry => [entry.recipeId,entry]));
  } catch {
    return null;
  }
}

function annotatePlanningStock(root, stock) {
  const recipes = new Map(allPlanningRecipes().map(recipe => [recipe.id,recipe]));
  for (const option of root.querySelectorAll('select option')) {
    const recipe = recipes.get(option.value);
    if (!recipe) continue;
    option.dataset.baseLabel ??= option.textContent;
    const detail = stock && preparationStockLabel(recipe,stock,
      (quantity,unit) => formatQty(quantity)+' '+servingUnitLabel(unit));
    option.textContent = option.dataset.baseLabel + (detail ? ' · '+detail : '');
  }
}

let mealEditorStock = null;
let mealEditorStockRequest = 0;
async function refreshMealEditorStock() {
  const view = ++mealEditorStockRequest;
  const dialog = $('#meal-dialog'), date = $('#meal-form').elements.mealDate.value;
  const householdId = state.household?.id;
  mealEditorStock = null;
  annotatePlanningStock($('#planned-items'),null);
  const stock = await loadPlanningStock(date,state.calendarMealId);
  if (view !== mealEditorStockRequest || !dialog.open || state.household?.id !== householdId) return;
  mealEditorStock = stock;
  if (stock) annotatePlanningStock($('#planned-items'),stock);
}

function openDayMeals(date, calendarMeals) {
  const dialog = $('#day-meals-dialog'), root = $('#day-meals-choices'), message = $('#day-meals-message');
  const existing = calendarMeals.filter(meal => meal.mealDate === date);
  const people = state.people.filter(person => person.active !== false);
  const ratios = state.mealRatios ?? SLOT_RATIOS;
  const fields = [];
  let composing=false, suggestedSnackId=null;
  const stillOpen=()=>dialog.open&&choices.parentElement===root;
  async function pickRecipe(field, template) {
    const previous=state.recipes.find(recipe=>recipe.id===field.confirmedId);
    if(saving||composing){field.picker.setSelection(previous);return;}
    field.compositionError='';
    if(!recipeCanBeComposed(template)){
      field.confirmedId=template?.id;
      field.template=null;
      if(field.slot==='snack')suggestedSnackId=null;
      render();
      return;
    }
    composing=true;
    field.picker.setSelection(previous);
    render();
    try{
      const initial=field.template?.id===template.id?previous?.choiceOrigin?.selection:undefined;
      const resolved=await chooseRecipeCombination(template,initial);
      if(!stillOpen()||!resolved)return;
      field.confirmedId=resolved.id;
      field.template=template;
      field.picker.setSelection(resolved);
      if(field.slot==='snack')suggestedSnackId=null;
    }catch(error){field.compositionError=recipeCompositionMessage(error);}
    finally{
      composing=false;
      if(stillOpen())render();
    }
  }
  root.replaceChildren();
  message.textContent = '';
  $('#day-meals-title').textContent = 'Choisir les repas · ' + displayDate(date);
  const choices = document.createElement('form');
  choices.className = 'day-meal-slots';
  root.append(choices);
  for (const slot of MEAL_ORDER.filter(slot=>slot!=='evening_snack')) {
    const group = document.createElement('fieldset'), legend = document.createElement('legend');
    legend.textContent = slotLabels[slot]; group.append(legend); choices.append(group);
    const occupied = existing.filter(meal => meal.slot === slot);
    if (occupied.length) {
      for (const meal of occupied) {
        const open = document.createElement('button');
        open.type = 'button'; open.className = 'secondary';
        const firstRecipe = meal.items?.[0]?.recipe;
        const recipe = state.recipes.find(entry => entry.id === (firstRecipe?.parentRecipeId ?? firstRecipe?.id));
        open.textContent = recipe?.name ?? firstRecipe?.parentRecipeName ?? firstRecipe?.name ?? meal.occasionTitle ?? slotLabels[slot];
        open.addEventListener('click', () => { dialog.close(); openMealDetails(meal); });
        const attendees = document.createElement('small');
        attendees.textContent = meal.attendees?.map(person => person.displayName).join(', ') ?? '';
        group.append(open, attendees);
      }
      continue;
    }
    const recipes=recipesForPlanning(slot,'main').filter(recipe=>!['lunch','dinner'].includes(slot)||!recipe.recipeType||['dish','salad'].includes(recipe.recipeType));
    const field={slot,recipes};
    const picker=createDayRecipePicker(slot,'Plat principal · '+slotLabels[slot],recipes,recipe=>void pickRecipe(field,recipe),
      (quantity,unit)=>formatQty(quantity)+' '+servingUnitLabel(unit));
    group.append(picker.element);
    const attendees = people.map(person => {
      const label = document.createElement('label'), input = document.createElement('input');
      input.type = 'checkbox'; input.checked = true; input.value = person.id;
      label.className = 'attendee-option'; label.append(input, document.createTextNode(person.displayName));
      group.append(label);
      return input;
    });
    const complements = document.createElement('div');
    complements.className = 'day-meal-complements';
    group.append(complements);
    fields.push(Object.assign(field,{picker,attendees,complements}));
  }
  const review = document.createElement('div');
  review.className = 'day-meal-review';
  root.append(review);
  const selectedExtras = new Map(), extraCompositionErrors = new Map(), breakfastChoices = new Map();
  let stock = null;
  let request, saving=false, useBalance=null, useAdaptation=true, dayPreview=null;

  async function pickExtra(key, template) {
    if (saving||composing) { render(key); return; }
    extraCompositionErrors.delete(key);
    if (!recipeCanBeComposed(template)) {
      if (template) selectedExtras.set(key,template.id);
      else selectedExtras.delete(key);
      render(key);
      return;
    }
    const previous = state.recipes.find(recipe=>recipe.id===selectedExtras.get(key));
    const initial = previous?.choiceOrigin?.templateId===template.id ? previous.choiceOrigin.selection : undefined;
    composing=true;
    render(key);
    try {
      const resolved = await chooseRecipeCombination(template,initial);
      if (stillOpen()&&resolved) selectedExtras.set(key,resolved.id);
    } catch (error) {
      extraCompositionErrors.set(key,recipeCompositionMessage(error));
    } finally {
      composing=false;
      if (stillOpen()) render(key);
    }
  }
  const render = (focusKey=null) => {
    review.replaceChildren();
    for (const field of fields) {
      field.complements.replaceChildren();
      if(field.compositionError){
        const notice=document.createElement('p');
        notice.className='form-message';notice.setAttribute('role','status');notice.textContent=field.compositionError;
        field.complements.append(notice);
      }
      if(!field.template)continue;
      const change=document.createElement('button');
      change.type='button';change.className='text-button';change.textContent='Modifier la composition';
      change.disabled=composing||saving;
      change.addEventListener('click',()=>void pickRecipe(field,field.template));
      field.complements.append(change);
    }
    message.textContent = '';
    const draft = fields.filter(field => field.picker.value).map(field => ({
      slot: field.slot, recipe: state.recipes.find(recipe => recipe.id === field.picker.value),
      attendeeIds: field.attendees.filter(input => input.checked).map(input => input.value)
    }));
    if (draft.some(meal => !meal.attendeeIds.length || !meal.recipe)) {
      message.textContent = 'Coche au moins un participant pour chaque repas choisi.';
      return;
    }
    const warnings = new Set();
    const byId = new Map(allPlanningRecipes().map(recipe => [recipe.id, recipe]));
    const mainItems = (meal, attendeeIds=meal.attendeeIds, energyBudget) => {
      const parts = meal.recipe.servingParts?.length ? meal.recipe.servingParts : [meal.recipe];
      const items = parts.map(part => ({
        recipeId: part.id, role: part.servingPart && part.servingPart !== 'main' ? 'accompaniment' : 'main'
      }));
      const notices = applyAutomaticPortions(items, attendeeIds, {date, slot: meal.slot, quiet:true, energyBudget, capAttendeeIds:meal.attendeeIds});
      if (energyBudget == null) for (const warning of notices) warnings.add(warning);
      return items.map(item => ({recipeId:item.recipeId, role:item.role,
        amounts:attendeeIds.map(personId => ({personId, quantity:Number(item.amounts?.[personId])}))}));
    };
    const deferredSnack = draft.find(meal=>meal.slot==='snack'&&meal.recipe.id===suggestedSnackId);
    const meals = draft.filter(meal=>meal!==deferredSnack).map(meal => ({...meal, items:mainItems(meal)}));
    const snack = meals.find(meal => meal.slot === 'snack');
    if (snack && !snack.items.some(item => item.amounts.some(amount => amount.quantity > 0))) {
      message.textContent = 'La collation choisie ne tient dans le budget d’aucun convive. Choisis une autre recette.';
      return;
    }
    const missingPortions = meals.flatMap(meal => meal.slot==='snack' ? [] : meal.items
      .filter(item => item.role==='main' || meal.slot==='breakfast')
      .flatMap(item => item.amounts.filter(amount => !(amount.quantity>0)).map(amount =>
        slotLabels[meal.slot]+' · '+(byId.get(item.recipeId)?.name??meal.recipe.name)+' · '+
        people.find(person=>person.id===amount.personId)?.displayName)));
    if (missingPortions.length) {
      message.textContent = 'Portion à vérifier : '+missingPortions.join(' / ')+'. '+[...warnings].join(' ');
      return;
    }
    for (const meal of meals.filter(meal=>['lunch','dinner'].includes(meal.slot))) {
      if (meal.items.some(item=>item.role==='accompaniment' && item.amounts.some(amount=>!(amount.quantity>0)))) {
        warnings.add(slotLabels[meal.slot]+' : une partie de l’accompagnement ne rentre pas dans les plafonds.');
      }
    }
    if (snack) {
      const omitted = people.filter(person => snack.attendeeIds.includes(person.id) && !snack.items.some(item =>
        item.amounts.some(amount => amount.personId === person.id && amount.quantity > 0)));
      if (omitted.length) warnings.add('Collation non servie faute de budget disponible pour '+omitted.map(person=>person.displayName).join(', ')+'.');
    }
    const participation = [...existing, ...draft.map(meal => ({mealDate:date, slot:meal.slot, attendees:meal.attendeeIds.map(id => ({id}))}))];
    const used = new Map(), unknownEnergy = new Set(), incompleteRecipes = new Set();
    for (const person of people) {
      const totals = calculateDailyEnergy(existing, person.id, date);
      used.set(person.id, totals.kcal ?? 0);
      if (plannedMacro(existing.filter(meal=>!meal.isOccasion),person.id,date,'energyKcal').incomplete) unknownEnergy.add(person.id);
    }
    for (const meal of existing) for (const item of meal.items ?? []) {
      if (item.amounts.some(({personId}) => itemMacro(item,personId,'energyKcal')?.incomplete)) {
        incompleteRecipes.add(item.recipe?.name ?? 'Recette supprimée');
      }
    }
    const energy = item => byId.get(item.recipeId)?.nutrition?.perYieldUnit?.energyKcal;
    const account = item => {
      const recipe = byId.get(item.recipeId);
      for (const amount of item.amounts) {
        const value = itemMacro({...item,recipe},amount.personId,'energyKcal');
        if (value?.incomplete) {
          unknownEnergy.add(amount.personId);
          incompleteRecipes.add(recipe?.name ?? 'Recette supprimée');
        }
        if (value?.grams != null) used.set(amount.personId, used.get(amount.personId) + value.grams);
      }
    };
    for (const meal of meals) for (const item of meal.items) account(item);
    const targets = new Map(people.map(person => {
      const daily=latestProfile(person,date)?.dailyEnergyKcal;
      const share=homeBudgetShare(participation,person.id,date,ratios);
      return [person.id,daily==null?null:daily*share];
    }));
    const adjustPortions = useBalance ?? fields.every(field=>field.picker.value);
    if (adjustPortions) expandDayMealPortions(meals,{
      targets,used,incomplete:unknownEnergy,energy,
      propose:(meal,personId,budget)=>mainItems(meal,[personId],budget).map(item=>item.amounts[0].quantity),
    });
    const extras=[], groups=[], suggestions=[];
    const suggest=(label,recipeName,description,apply)=>suggestions.push({label,recipeName,description,apply});
    const personName=id=>people.find(person=>person.id===id)?.displayName??'';
    const fits=(personId,kcal)=>fitsDayExtra(targets.get(personId),used.get(personId),unknownEnergy.has(personId),kcal);
    const breakfast=meals.find(meal=>meal.slot==='breakfast');
    if(breakfast){
      const field=fields.find(entry=>entry.slot==='breakfast');
      const category=state.mealAdditions.find(entry=>entry.role==='beverage'&&entry.recipeType==='beverage'&&entry.slots.includes('breakfast'));
      const drinks=recipesForPlanning('breakfast','beverage',[],'beverage').map(recipe=>({recipe,role:'beverage',categoryId:category?.id??'beverage'}));
      const additions=state.mealAdditions.filter(entry=>entry.role==='dessert'&&entry.slots.includes('breakfast')).flatMap(entry=>
        recipesForPlanning('breakfast','dessert',[],entry.recipeType).filter(recipe=>recipe.id!==(breakfast.recipe.choiceOrigin?.templateId??breakfast.recipe.id))
          .map(recipe=>({recipe,role:'dessert',categoryId:entry.id})));
      const breakfastEnergy=new Map(breakfast.attendeeIds.map(personId=>[personId,breakfast.items.reduce((sum,item)=>
        sum+(itemMacro({...item,recipe:byId.get(item.recipeId)},personId,'energyKcal')?.grams??0),0)]));
      const morningGroups=[
        {key:'drink',title:'Boissons du petit-déjeuner',label:'Boisson',empty:'Sans boisson',options:drinks},
        {key:'breakfast-extra',title:'Complément facultatif',label:'Complément',empty:'Sans complément',options:additions},
      ];
      for(const group of morningGroups){
        const isDrink=group.key==='drink';
        const candidates=new Map(group.options.filter(({recipe})=>!recipe.servingParts?.length).map(entry=>[entry.recipe.id,entry]));
        const grid=document.createElement('div'),heading=document.createElement('strong');
        grid.className='day-meal-breakfast-extras';heading.textContent=group.title;grid.append(heading);
        const selected=new Map();
        let hasOptions=isDrink, focusSelect;
        for(const person of people.filter(entry=>breakfast.attendeeIds.includes(entry.id))){
          const label=document.createElement('label'),select=document.createElement('select');
          select.setAttribute('aria-label',group.label+' du petit-déjeuner · '+person.displayName);
          label.append(document.createTextNode(person.displayName),select);
          select.add(new Option(group.empty,''));
          const key=group.key+':'+person.id;
          const wanted=breakfastChoices.has(key)?breakfastChoices.get(key):(isDrink?person.breakfastDrinkRecipeId:null);
          const goal=latestProfile(person,date)?.dailyEnergyKcal;
          const slotGoal=goal==null?null:goal*(ratios.breakfast??0);
          let chosenCalories=null, recommendation;
          for(const {recipe,role,categoryId} of candidates.values()){
            const quantity=individualDefaultQuantity(recipe,role),amount={personId:person.id,quantity};
            const calories=itemMacro({recipe,amounts:[amount]},person.id,'energyKcal');
            if(!calories)continue;
            const incomplete=calories.incomplete||unknownEnergy.has(person.id);
            if(!fitsDayExtra(targets.get(person.id),used.get(person.id),incomplete,calories.grams))continue;
            const withinSlot=fitsDayExtra(slotGoal,breakfastEnergy.get(person.id),incomplete,calories.grams);
            select.add(new Option(recipe.name+' · '+format(calories.grams)+' kcal',recipe.id));
            hasOptions=true;
            if(!isDrink&&!recipe.choiceGroups?.length&&calories.grams>0&&
              (!recommendation||(withinSlot&&!recommendation.withinSlot)||(withinSlot===recommendation.withinSlot&&calories.grams>recommendation.kcal))){
              recommendation={recipe,kcal:calories.grams,withinSlot};
            }
            if(recipe.id!==wanted)continue;
            chosenCalories=calories.grams;
            if(!selected.has(recipe.id))selected.set(recipe.id,{recipeId:recipe.id,role,categoryId,amounts:[]});
            selected.get(recipe.id).amounts.push(amount);
          }
          if(chosenCalories!=null){
            select.value=wanted;
            breakfastEnergy.set(person.id,breakfastEnergy.get(person.id)+chosenCalories);
          }
          else if(wanted){
            const note=document.createElement('small'),entry=candidates.get(wanted);
            note.textContent=entry?entry.recipe.name+' indisponible avec le solde actuel.':'Choix enregistré indisponible.';
            label.append(note);hasOptions=true;
          }
          if(chosenCalories==null&&recommendation){
            const {recipe,kcal}=recommendation;
            suggest('Petit-déjeuner · '+person.displayName,recipe.name,format(kcal)+' kcal',()=>{
              breakfastChoices.set(key,recipe.id);render(key);
            });
          }
          select.addEventListener('change',event=>{event.stopPropagation();breakfastChoices.set(key,select.value);render(key);});
          grid.append(label);
          if(key===focusKey)focusSelect=select;
        }
        if(hasOptions){
          field.complements.append(grid);
          focusSelect?.focus({preventScroll:true});
        }
        for(const item of selected.values()){extras.push({meal:breakfast,item});account(item);}
      }
    }
    const eligible = (item,previous=null) => {
      const amounts = item.amounts.filter(({personId,quantity}) => {
        const oldQuantity = previous?.amounts.find(amount => amount.personId === personId)?.quantity;
        const previousEnergy = oldQuantity ? energy(previous) * oldQuantity : 0;
        return fitsDayExtra(targets.get(personId), used.get(personId)-previousEnergy,
          unknownEnergy.has(personId), energy(item)*quantity);
      });
      return item.role === 'sauce' && amounts.length !== item.amounts.length ? [] : amounts;
    };
    for(const meal of meals){
      const roles=['lunch','dinner'].includes(meal.slot)
        ? (meal.recipe.recipeType==='salad'?['sauce','dessert']:['dessert']) : [];
      for(const role of roles){
        const category=state.mealAdditions.find(entry=>entry.role===role && entry.slots.includes(meal.slot) && !entry.sharedSlots?.includes(meal.slot));
        const key=meal.slot+':'+role;
        const selectedId=selectedExtras.get(key);
        const candidates=recipesForPlanning(meal.slot,role,[selectedId],category?.recipeType)
          .filter(recipe=>!recipe.servingParts?.length&&(recipe.choiceOrigin?.templateId??recipe.id)!==(meal.recipe.choiceOrigin?.templateId??meal.recipe.id));
        const templates=candidates.filter(recipeCanBeComposed);
        const items=candidates.filter(recipe=>!recipeCanBeComposed(recipe)).flatMap(recipe=>{
          const quantity=individualDefaultQuantity(recipe,role);
          const amounts=meal.attendeeIds.map(personId=>({personId,quantity}));
          const kcal=itemMacro({recipe,amounts},meal.attendeeIds[0],'energyKcal');
          if(!kcal||kcal.incomplete)return [];
          return [{recipeId:recipe.id,role,categoryId:category?.id??role,amounts}];
        });
        const wanted=items.find(item=>item.recipeId===selectedId);
        const amounts=wanted?eligible(wanted):[];
        const selected=amounts.length?{...wanted,amounts}:null;
        if(selected){extras.push({meal,item:selected});account(selected);}
        else {
          if(selectedId){
            const recipe=byId.get(selectedId);
            if(recipe?.choiceOrigin){
              extraCompositionErrors.set(key,wanted
                ? 'Cette variante ne tient dans le solde d’aucun convive.'
                : 'Les apports de cette variante sont incomplets. Vérifie sa fiche avant de l’ajouter.');
            }else warnings.add('Un complément a été retiré faute de solde disponible.');
          }
          selectedExtras.delete(key);
        }
        groups.push({meal,role,key,items,selected,templates});
      }
    }
    function snackCandidate(meal){
      const recipe=meal.recipe;
      if(recipe.servingParts?.length||recipe.choiceGroups?.length||recipe.energyKnown===false||!(recipe.nutrition?.perYieldUnit?.energyKcal>0))return null;
      const amounts=meal.attendeeIds.flatMap(personId=>{
        const balance=targets.get(personId)-used.get(personId);
        if(!fits(personId,0)||!(balance>0))return [];
        const [item]=mainItems(meal,[personId],balance);
        const amount=item?.amounts[0];
        if(!(amount?.quantity>0)||!fits(personId,amount.quantity*energy(item)))return [];
        return [amount];
      });
      if(!amounts.length)return null;
      return {recipeId:recipe.id,role:'main',amounts};
    }
    const snackField=fields.find(field=>field.slot==='snack');
    if(deferredSnack){
      const item=snackCandidate(deferredSnack);
      if(item){meals.push({...deferredSnack,items:[item]});account(item);}
      else warnings.add('La collation proposée ne tient plus dans le solde disponible.');
      if(item&&item.amounts.length<deferredSnack.attendeeIds.length){
        warnings.add('Collation proposée pour '+item.amounts.map(amount=>personName(amount.personId)).join(', ')+'.');
      }
    }else if(snackField&&!snackField.picker.value&&(meals.length||existing.length)){
      const attendeeIds=snackField.attendees.filter(input=>input.checked).map(input=>input.value);
      let best;
      for(const recipe of snackField.recipes){
        if(recipe.mealMoments?.length&&!recipe.mealMoments.includes('snack'))continue;
        if(!recipe.mealMoments?.includes('snack')&&!['dessert','custom-dairy'].includes(recipe.recipeType))continue;
        const candidate=snackCandidate({recipe,slot:'snack',attendeeIds});
        if(!candidate)continue;
        if(!best||candidate.amounts.length>best.amounts.length)best=candidate;
        if(best.amounts.length===attendeeIds.length)break;
      }
      if(best){
        const recipe=byId.get(best.recipeId);
        suggest('Collation',recipe.name,best.amounts.map(amount=>
          personName(amount.personId)+' '+format(amount.quantity*energy(best))+' kcal').join(' · '),()=>{
          useBalance??=adjustPortions;
          suggestedSnackId=recipe.id;snackField.confirmedId=recipe.id;
          snackField.picker.setSelection(recipe);render();
        });
      }
    }
    const groupKeys=new Set(groups.map(group=>group.key));
    for(const key of selectedExtras.keys())if(!groupKeys.has(key))selectedExtras.delete(key);
    for(const key of extraCompositionErrors.keys())if(!groupKeys.has(key))extraCompositionErrors.delete(key);
    for(const {meal,role,key,items,selected,templates} of groups){
      const options=items.map(item=>({...item,amounts:eligible(item,selected)}))
        .filter(item=>item.amounts.length || item.recipeId===selected?.recipeId)
        .map(item=>item.recipeId===selected?.recipeId?selected:item);
      if(role==='dessert'&&!selected){
        const recommended=options.filter(item=>energy(item)>0)
          .sort((a,b)=>b.amounts.length-a.amounts.length||b.amounts[0].quantity*energy(b)-a.amounts[0].quantity*energy(a))[0];
        if(recommended)suggest(slotLabels[meal.slot]+' · Dessert',byId.get(recommended.recipeId).name,
          recommended.amounts.map(amount=>personName(amount.personId)).join(', ')+' · '+format(recommended.amounts[0].quantity*energy(recommended))+' kcal/personne',()=>{
            void pickExtra(key,byId.get(recommended.recipeId));
          });
      }
      const label=document.createElement('label'), select=document.createElement('select');
      const title=role==='sauce'?'Sauce':'Dessert';
      select.setAttribute('aria-label',slotLabels[meal.slot]+' · '+title);
      label.append(document.createTextNode(title),select);
      select.add(new Option(options.length||templates.length?'Aucun complément':'Aucune proposition dans le solde',''));
      for(const item of options){
        const recipients=item.amounts.length<meal.attendeeIds.length?' · '+item.amounts.length+'/'+meal.attendeeIds.length+' convives':'';
        select.add(new Option(byId.get(item.recipeId).name+' · '+format(item.amounts[0].quantity*energy(item))+' kcal/personne'+recipients,item.recipeId));
      }
      for(const recipe of templates)select.add(new Option(recipe.name+' · Choisir la variante',recipe.id));
      if(selected)select.value=selected.recipeId;
      select.disabled=(!options.length&&!templates.length)||composing||saving;
      select.addEventListener('change',event=>{event.stopPropagation();return pickExtra(key,byId.get(select.value));});
      const complements = fields.find(field=>field.slot===meal.slot).complements;
      complements.append(label);
      const template=templates.find(recipe=>recipe.id===byId.get(selected?.recipeId)?.choiceOrigin?.templateId);
      if(template){
        const edit=document.createElement('button');edit.type='button';edit.className='text-button';
        edit.textContent='Modifier la variante';edit.disabled=composing||saving;
        edit.addEventListener('click',()=>pickExtra(key,template));
        complements.append(edit);
      }
      if(extraCompositionErrors.has(key)){
        const notice=document.createElement('p');
        notice.className='form-message';notice.setAttribute('role','status');
        notice.textContent=extraCompositionErrors.get(key);complements.append(notice);
      }
      if(selected && selected.amounts.length < meal.attendeeIds.length) {
        const recipients=document.createElement('small');
        recipients.textContent='Pour '+selected.amounts.map(amount=>people.find(person=>person.id===amount.personId).displayName).join(', ');
        complements.append(recipients);
      }
      if(key===focusKey&&!select.disabled)select.focus({preventScroll:true});
    }
    const configuredMeals=new Set(meals.filter(meal=>['lunch','dinner'].includes(meal.slot)&&
      !['piece','slice'].includes(meal.recipe?.yield?.unitId)&&!meal.recipe?.outputUnits?.piece&&!meal.recipe?.outputUnits?.slice&&
      meal.recipe?.lines?.some(line=>Object.keys(line.portionRule??{}).length||line.foodPortionRule)).map(meal=>meal.slot));
    const payload=meals.map(meal=>({slot:meal.slot,attendeeIds:meal.attendeeIds,
      items:[...meal.items,...extras.filter(entry=>entry.meal===meal).map(entry=>entry.item)],
      ...(useAdaptation&&configuredMeals.has(meal.slot)?{adaptComposition:true}:{})})).filter(meal=>meal.items.length);
    const fingerprint=JSON.stringify(payload);
    if(dayPreview?.fingerprint!==fingerprint)dayPreview=null;
    const needsPreview=payload.some(meal=>meal.adaptComposition);
    if(configuredMeals.size){
      const label=document.createElement('label'),checkbox=document.createElement('input');
      checkbox.type='checkbox';checkbox.checked=useAdaptation;checkbox.disabled=saving||composing;
      label.className='day-meal-balance';
      label.append(checkbox,document.createTextNode('Adapter les ingrédients des plats configurés'));
      checkbox.addEventListener('change',()=>{useAdaptation=checkbox.checked;render();});
      review.append(label);
    }
    const previewMeals=dayPreview?.meals;
    if(previewMeals){
      const details=document.createElement('details'),title=document.createElement('summary');
      title.textContent='Portions calculées';details.append(title);
      for(const meal of previewMeals){
        const group=document.createElement('section'),heading=document.createElement('strong');
        heading.textContent=slotLabels[meal.slot];group.append(heading);
        for(const item of meal.items){
          const row=document.createElement('p');
          row.textContent=item.recipe.name+' · '+item.amounts.map(({personId,quantity})=>{
            const name=people.find(person=>person.id===personId)?.displayName??'Convive';
            return name+' '+formatServicePortion(item.recipe,quantity);
          }).join(', ');
          group.append(row);
        }
        details.append(group);
      }
      const notices=document.createElement('p');displayPortionWarnings(previewMeals.flatMap(meal=>meal.portionWarnings??[]),notices);
      details.append(notices);review.append(details);
    }
    const totals=document.createElement('section'), heading=document.createElement('strong');
    totals.className='day-meal-totals';heading.textContent=needsPreview&&!previewMeals?'Estimation avant adaptation / budget à la maison':'Calories prévues / budget à la maison';totals.append(heading);
    for(const person of people){
      const actualMeals=previewMeals?[...existing,...previewMeals]:null;
      const total=actualMeals?(calculateDailyEnergy(actualMeals,person.id,date).kcal??0):used.get(person.id);
      const target=targets.get(person.id);
      const incomplete=actualMeals?plannedMacro(actualMeals.filter(meal=>!meal.isOccasion),person.id,date,'energyKcal').incomplete:unknownEnergy.has(person.id);
      const row=document.createElement('div'),name=document.createElement('strong'),amount=document.createElement('span');
      name.textContent=person.displayName;
      amount.textContent=(incomplete?'≥ ':'')+format(total)+' / '+(target==null?'—':format(target))+' kcal';
      row.append(name,amount);
      if(target!=null) {
        const status=document.createElement('small');
        status.textContent=incomplete?'Calcul incomplet':total>target?'Dépassement de '+format(total-target)+' kcal':'Reste '+format(target-total)+' kcal';
        if(!incomplete&&total>target)status.className='day-meal-over';
        row.append(status);
      }
      totals.append(row);
    }
    review.append(totals);
    if(incompleteRecipes.size){
      const note=document.createElement('p');note.className='muted';
      note.textContent='Calories à vérifier : '+[...incompleteRecipes].join(', ')+'.';
      review.append(note);
    }
    if(meals.length){
      const toggle=document.createElement('label'), checkbox=document.createElement('input');
      checkbox.type='checkbox';checkbox.checked=adjustPortions;
      toggle.className='day-meal-balance';
      toggle.append(checkbox,document.createTextNode('Utiliser le solde pour le déjeuner et le dîner'));
      checkbox.addEventListener('change',()=>{useBalance=checkbox.checked;render('balance');});
      review.append(toggle);
      if(focusKey==='balance')checkbox.focus({preventScroll:true});
    }
    if(warnings.size&&!previewMeals){
      const details=document.createElement('details'), title=document.createElement('summary');
      title.textContent='Notes sur les portions proposées';details.append(title);
      for(const warning of warnings){const note=document.createElement('p');note.textContent=warning;details.append(note);}
      review.append(details);
    }
    if(suggestions.length){
      const panel=document.createElement('section'),title=document.createElement('strong');
      panel.className='day-meal-suggestions';title.textContent='Compléter la journée';panel.append(title);
      for(const suggestion of suggestions){
        const row=document.createElement('div'),label=document.createElement('span'),note=document.createElement('small'),add=document.createElement('button');
        label.textContent=suggestion.label+' · '+suggestion.recipeName;note.textContent=suggestion.description;
        add.type='button';add.className='secondary';add.textContent='Ajouter';
        add.setAttribute('aria-label','Ajouter '+suggestion.recipeName+' · '+suggestion.label);
        add.disabled=composing||saving;add.addEventListener('click',()=>{if(!composing&&!saving)suggestion.apply();});
        row.append(label,note,add);panel.append(row);
      }
      review.append(panel);
    }
    if(stock) annotatePlanningStock(choices,stock);
    if(!meals.length)return;
    const save=document.createElement('button');save.type='button';save.className='primary';save.textContent=needsPreview&&!previewMeals?'Voir les portions adaptées':'Enregistrer ces repas';review.append(save);
    save.disabled=!meals.length || saving || composing;
    save.addEventListener('click',async()=>{
      if(saving||composing)return;
      if(!payload.length){message.textContent='Sélectionne au moins un repas à enregistrer.';return;}
      const sealed=payload.map(meal=>{
        const token=previewMeals?.find(entry=>entry.slot===meal.slot)?.compositionToken;
        return token?{...meal,compositionToken:token}:meal;
      });
      const requestFingerprint=JSON.stringify(sealed);
      if(request?.fingerprint!==requestFingerprint)request={fingerprint:requestFingerprint,id:newProductionRequestId()};
      saving=true;save.disabled=true;
      const controls=[...choices.elements,...review.querySelectorAll('input')].filter(control=>!control.disabled);
      for(const control of controls)control.disabled=true;
      try{
        if(needsPreview&&!previewMeals){
          const result=await api('/api/planning/day-preview',{method:'POST',
            body:JSON.stringify({householdId:state.household.id,date,meals:payload})});
          if(!stillOpen())return;
          dayPreview={fingerprint,meals:result.meals};
          message.textContent='';
          saving=false;render();
          return;
        }
        await api('/api/planning/day',{method:'POST',body:JSON.stringify({householdId:state.household.id,date,meals:sealed,requestId:request.id})});
        dialog.close();await Promise.all([refreshCalendar(),refreshDashboard()]);
      }catch(error){
        if(['composition-preview-stale','composition-preview-required'].includes(error.body?.error)){dayPreview=null;saving=false;render();}
        message.textContent=error.body?.error==='planning-slot-unavailable'?'Un créneau est déjà occupé. Rouvre cette journée pour actualiser la sélection.'
          :['composition-preview-stale','composition-preview-required'].includes(error.body?.error)?'Les données ont changé. Recalcule l’aperçu des portions.'
          :error.body?.error==='incompatible-portion-rules'?'Contraintes incompatibles pour '+(slotLabels[error.body.slot]??'un repas')+'. Vérifie les règles et les plafonds.'
          :error.body?.error==='recipe-archived'?'Une recette a été archivée. Choisis une autre recette.'
          :'Enregistrement impossible. Vérifie les recettes et quantités sélectionnées.';
      }finally{saving=false;save.disabled=false;for(const control of controls)control.disabled=false;}
    });
  };
  choices.addEventListener('change',()=>render());
  choices.addEventListener('submit',event=>event.preventDefault());
  render();
  dialog.showModal();
  if (fields.length) {
    const householdId = state.household.id;
    void loadPlanningStock(date).then(available => {
      if (!dialog.open || choices.parentElement !== root || state.household?.id !== householdId || !available) return;
      stock = available;
      for(const field of fields)field.picker.setStock(available);
      annotatePlanningStock(root, stock);
    });
  }
}

const dailyConsumptionEndpoint = '/api/planning/home-consumption';
let dailyConsumptionView = 0;

function editableDailyConsumption(date,meals) {
  return state.people.filter(person=>(state.account?.role==='manager'||state.account?.personId===person.id) &&
    (person.active!==false||meals.some(meal=>meal.mealDate===date&&meal.attendees?.some(attendee=>attendee.id===person.id))||state.calendarConsumption?.has(date+':'+person.id)))
    .map(person=>({person,parts:consumptionParts(meals,person.id,date),
      recorded:state.calendarConsumption?.has(date+':'+person.id)}));
}

async function saveDailyConsumption(date,entries,householdId) {
  const data = await api(dailyConsumptionEndpoint,{method:'POST',body:JSON.stringify({householdId,date,entries})});
  if(state.household?.id!==householdId)return;
  const calendar = state.calendarConsumption ??= new Map();
  for(const {personId,parts} of data.entries) calendar.set(date+':'+personId,homeConsumptionTotals(parts));
  const column = $('#calendar-grid').querySelector('[data-date="'+date+'"]');
  if(column){
    const updated = renderCalendarDay(date,state.calendarMeals,localDateValue());
    column.replaceWith(updated);
    updated.querySelector('.edit-day-consumption')?.focus({preventScroll:true});
  }
}

function dailyConsumptionError(error) {
  return error.body?.error==='consumption-changed'||error.body?.error==='part-not-confirmable'
    ? 'Le relevé ou le planning a changé. Rouvre « Modifier » pour vérifier la journée.'
    : 'Impossible d’enregistrer les repas consommés. Réessaie.';
}

function renderDailyConsumptionActions(date,meals) {
  const profiles=editableDailyConsumption(date,meals).filter(entry=>entry.parts.length||entry.recorded);
  if(!profiles.length)return null;
  const householdId=state.household.id;
  const pending=profiles.filter(entry=>!entry.recorded);
  const actions=document.createElement('div'),confirm=document.createElement('button'),edit=document.createElement('button');
  actions.className='daily-consumption-actions';
  confirm.type=edit.type='button';
  confirm.className='primary';
  edit.className='secondary edit-day-consumption';
  confirm.textContent=pending.length?'Confirmer la journée':'Journée confirmée';
  confirm.disabled=!pending.length;
  edit.textContent='Modifier';
  edit.setAttribute('aria-label','Modifier les repas consommés du '+displayDate(date));
  const message=document.createElement('small');message.setAttribute('role','status');
  confirm.addEventListener('click',async()=>{
    confirm.disabled=edit.disabled=true;
    message.textContent='';
    const entries=pending.map(({person,parts})=>({personId:person.id,revision:null,selections:consumptionSelections(parts)}));
    try { await saveDailyConsumption(date,entries,householdId); }
    catch(error) { message.textContent=dailyConsumptionError(error);confirm.disabled=edit.disabled=false; }
  });
  edit.addEventListener('click',()=>openDailyConsumption(date,meals));
  actions.append(confirm,edit,message);
  return actions;
}

async function openDailyConsumption(date,meals) {
  const dialog=$('#daily-macros-dialog'), form=$('#daily-macros-form'), message=$('#daily-macros-message');
  const list=$('#daily-consumed-meals'), button=form.querySelector('button');
  const householdId=state.household.id, view=++dailyConsumptionView;
  const activeView=()=>view===dailyConsumptionView&&dialog.open&&state.household?.id===householdId;
  $('#daily-macros-title').textContent='Modifier les repas consommés · '+displayDate(date);
  form.onsubmit=event=>event.preventDefault();
  list.replaceChildren();
  message.textContent='Chargement…';
  button.disabled=true;
  dialog.showModal();

  let data;
  try { data=await api(dailyConsumptionEndpoint+'?'+new URLSearchParams({householdId,date})); }
  catch { if(activeView())message.textContent='Chargement impossible.';return; }
  if(!activeView())return;
  const recorded=new Map(data.entries.map(entry=>[entry.personId,entry]));
  const choices=[];
  for(const {person,parts} of editableDailyConsumption(date,meals)){
    const saved=recorded.get(person.id);
    if(!parts.length&&!saved)continue;
    const existing=new Map((saved?.parts??[]).map(part=>[part.itemId,part]));
    const planned=new Set(parts.map(part=>part.itemId));
    const details=document.createElement('details'), summary=document.createElement('summary');
    details.open=!choices.length;
    details.append(summary);
    const groups=new Map(), inputs=[];
    const available=[...parts,...(saved?.parts??[]).filter(part=>!planned.has(part.itemId))];
    const updateSummary=()=>{
      summary.textContent=person.displayName+' · '+inputs.filter(({input})=>input.checked).length+'/'+available.length+' cochées';
    };
    for(const part of available){
      if(!groups.has(part.mealId)){
        const group=document.createElement('fieldset'), heading=document.createElement('legend');
        heading.textContent=slotLabels[part.slot]??'Repas';
        group.append(heading);details.append(group);groups.set(part.mealId,group);
      }
      const entry=existing.get(part.itemId)??part;
      const label=document.createElement('label'), input=document.createElement('input');
      input.type='checkbox';
      input.checked=!saved||existing.has(part.itemId);
      input.addEventListener('change',updateSummary);
      const quantity=entry.unitId?' · '+formatQty(entry.quantity)+' '+servingUnitLabel(entry.unitId):'';
      const detached=planned.has(part.itemId)?'':' · ancienne partie du planning';
      label.append(input,document.createTextNode(entry.name+quantity+detached));
      groups.get(part.mealId).append(label);
      inputs.push({input,mealId:part.mealId,itemId:part.itemId});
    }
    if(!available.length)details.append(document.createTextNode('Aucune partie planifiée.'));
    updateSummary();
    list.append(details);
    choices.push({personId:person.id,revision:saved?.revision??null,existing,inputs});
  }
  message.textContent=choices.length?'':'Aucune partie de repas à confirmer.';
  button.disabled=!choices.length;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(button.disabled)return;
    const entries=choices.flatMap(({personId,revision,existing,inputs})=>{
      const selected=inputs.filter(({input})=>input.checked);
      if(revision&&selected.length===existing.size&&selected.every(({itemId})=>existing.has(itemId)))return [];
      return [{personId,revision,selections:consumptionSelections(selected)}];
    });
    if(!entries.length){dialog.close();return;}
    button.disabled=true;
    for(const {inputs} of choices)for(const {input} of inputs)input.disabled=true;
    try {
      await saveDailyConsumption(date,entries,householdId);
      if(activeView())dialog.close();
    } catch(error) {
      if(activeView()){
        message.textContent=dailyConsumptionError(error);button.disabled=false;
        for(const {inputs} of choices)for(const {input} of inputs)input.disabled=false;
      }
    }
  };
}

const dailySummaryFields = [
  ['Kcal','Énergie','energy','dailyEnergyKcal'],
  ['P','Protéines','protein','dailyProteinG'],
  ['G','Glucides','carbohydrate','dailyCarbohydrateG'],
  ['L','Lipides','fat','dailyFatG'],
  ['F','Fibres','fibre','dailyFibreG'],
];

function renderDailyEnergySummary(date,meals) {
  const footer=document.createElement('footer');footer.className='daily-energy-summary';
  const heading=document.createElement('strong');heading.textContent='Apports / objectifs à la maison';footer.append(heading);
  const planned=meals.filter(meal=>meal.mealDate===date), ordinary=planned.filter(meal=>!meal.isOccasion);
  const ratios=state.mealRatios??SLOT_RATIOS;
  let needsRebalance=false;
  for(const person of state.people.filter(person=>person.active!==false||planned.some(meal=>meal.attendees?.some(attendee=>attendee.id===person.id))||state.calendarConsumption?.has(date+':'+person.id))){
    const profile=latestProfile(person,date), share=homeBudgetShare(planned,person.id,date,ratios);
    const confirmed=state.calendarConsumption?.get(date+':'+person.id);
    const savings=state.calendarReserveOverview?.accounts?.find(account=>account.personId===person.id)?.savingsPlans
      ?.find(plan=>plan.startsOn<=date&&plan.endsOn>=date);
    const group=document.createElement('section');group.className='daily-energy-person';
    const title=document.createElement('div'), name=document.createElement('strong'), status=document.createElement('small');
    title.className='daily-energy-heading';
    name.textContent=person.displayName;
    status.textContent=confirmed?'Confirmé':'Prévu';
    if(share<1)status.title=format(share*100)+' % des objectifs pour les repas à la maison';
    title.append(name,status);
    const metrics=document.createElement('dl');
    group.append(title,metrics);
    for(const [short,label,key,targetKey] of dailySummaryFields){
      const target=key==='protein'?dailyProteinTarget(person,state.proteinTargets,date):profile?.[targetKey];
      const reference=target!=null?target*share:null;
      let amount=confirmed?.[key]??plannedMacro(key==='energy'?ordinary:planned,person.id,date,CONSUMPTION_NUTRIENTS[key]);
      if(key==='energy'){
        const exception=calculateDailyEnergy(planned.filter(meal=>meal.isOccasion&&meal.attendees?.some(entry=>entry.id===person.id)),person.id,date);
        if(!confirmed&&exception.hasPlan){
          const known=amount.grams!=null||exception.kcal!=null;
          amount={grams:known?(amount.grams??0)+(exception.kcal??0):null,incomplete:amount.incomplete||exception.incomplete};
        }
        const saving=savings?.dailyKcal??0;
        const scheduled=confirmed?calculateDailyEnergy(planned,person.id,date).kcal:amount.grams;
        needsRebalance ||= reference>saving&&scheduled>reference-saving;
      }
      const term=document.createElement('dt'), value=document.createElement('dd');
      term.textContent=short;term.title=label;
      const total=amount.grams==null?'—':(amount.incomplete?'≥ ':'')+format(amount.grams);
      const unit=key==='energy'?'':' g';
      value.textContent=total+' / '+(reference==null?'—':format(reference))+unit;
      if(amount.incomplete){value.classList.add('incomplete');value.title='Données incomplètes';}
      if(key==='energy'&&reference!=null&&amount.grams>reference+1e-6)value.classList.add('over-target');
      if(key==='protein'&&reference!=null&&amount.grams!=null&&!amount.incomplete)
        value.classList.add(amount.grams>=reference?'protein-sufficient':'protein-low');
      if(key==='energy'&&savings&&reference!=null)value.title='Budget avec épargne : '+format(Math.max(0,reference-savings.dailyKcal))+' kcal';
      metrics.append(term,value);
    }
    footer.append(group);
  }
  if(needsRebalance){
    const button=document.createElement('button');button.type='button';button.className='secondary daily-rebalance-button';
    button.textContent='Rééquilibrer la journée';button.addEventListener('click',()=>openDailyRebalance(date));footer.append(button);
  }
  return footer;
}

let dailyRebalancePreview=null;
let dailyRebalanceRequest=0;
const rebalanceReasons={
  'minor-profile':'Profil adolescent : quantités conservées.',
  'age-missing':'Date de naissance manquante : aucun ajustement automatique.',
  'target-missing':'Objectif quotidien manquant.',
  'inactive-profile':'Profil inactif.',
  'incomplete-nutrition':'Données nutritionnelles incomplètes : quantités conservées.',
  'cannot-fully-rebalance':'Un dépassement reste affiché : les réductions supplémentaires éloigneraient davantage de la cible, ou les éléments restants sont protégés. Le plat principal est conservé ; le compte épargne affiche l’écart.',
};
async function openDailyRebalance(date) {
  const request=++dailyRebalanceRequest;
  $('#rebalance-dialog h2').textContent=`Rééquilibrer le ${displayDate(date)}`;
  dailyRebalancePreview=null;$('#rebalance-dialog').showModal();$('#apply-rebalance').disabled=true;
  $('#rebalance-preview').replaceChildren(emptyMessage('Calcul des nouvelles quantités…'));$('#rebalance-message').textContent='';
  try {
    const preview=await api(`/api/planning/rebalance-preview?householdId=${encodeURIComponent(state.household.id)}&date=${date}`);
    if(request!==dailyRebalanceRequest || !$('#rebalance-dialog').open)return;
    dailyRebalancePreview=preview;
    const root=$('#rebalance-preview');root.replaceChildren();
    for(const person of [...preview.results].sort((a,b)=>Number(Boolean(a.reason))-Number(Boolean(b.reason)) || a.name.localeCompare(b.name,'fr'))) {
      const section=document.createElement('section');section.className='rebalance-person';
      const heading=document.createElement('strong');heading.textContent=`${person.name} : ${format(person.beforeKcal)} → ${format(person.afterKcal)} / ${person.targetKcal==null?'—':format(person.targetKcal)} kcal`;section.append(heading);
      if(person.targetKcal!=null){const impact=document.createElement('p');impact.className='muted';impact.textContent=`Dépassement journalier : ${format(Math.max(0,person.beforeKcal-person.targetKcal))} → ${format(Math.max(0,person.afterKcal-person.targetKcal))} kcal · effet estimé sur l’épargne : +${format(person.beforeKcal-person.afterKcal)} kcal`;section.append(impact);}
      for(const change of preview.changes.filter(change=>change.personId===person.personId).sort((a,b)=>MEAL_ORDER.indexOf(a.slot)-MEAL_ORDER.indexOf(b.slot))) {
        const line=document.createElement('p');line.textContent=`${slotLabels[change.slot]} · ${change.recipeName} : ${formatQty(change.before)} → ${formatQty(change.after)} ${change.unitId}`;section.append(line);
      }
      if(person.reason){const note=document.createElement('p');note.className='muted';note.textContent=rebalanceReasons[person.reason] ?? person.reason;section.append(note);}
      root.append(section);
    }
    if(!preview.changes.length)showMessage($('#rebalance-message'),'Aucune réduction automatique proposée.');
    $('#apply-rebalance').disabled=!preview.changes.length;
  }catch(error){if(request===dailyRebalanceRequest)showMessage($('#rebalance-message'),`Calcul impossible : ${error.body?.error ?? error.message}`);}
}
$('#rebalance-dialog').addEventListener('close',()=>{dailyRebalanceRequest++;dailyRebalancePreview=null;});
$('#close-rebalance').addEventListener('click',()=>$('#rebalance-dialog').close());
$('#apply-rebalance').addEventListener('click',async()=>{
  if(!dailyRebalancePreview)return;
  const button=$('#apply-rebalance');button.disabled=true;
  try {
    await api('/api/planning/rebalance',{method:'POST',body:JSON.stringify({householdId:state.household.id,date:dailyRebalancePreview.date,token:dailyRebalancePreview.token})});
    $('#rebalance-dialog').close();await Promise.all([refreshCalendar(),refreshDashboard()]);
  }catch(error){showMessage($('#rebalance-message'),error.body?.error==='rebalance-preview-stale'?'Le planning ou un profil a changé depuis le calcul. Ferme cette fenêtre et relance le rééquilibrage.':`Application impossible : ${error.body?.error ?? error.message}`);}
});

function mealCalories(meal) {
  if(meal.isOccasion)return (meal.occasionEnergy??[]).reduce((sum,entry)=>sum+Number(entry.kcal||0),0);
  if (!meal.attendees?.length || !meal.items?.length) return 0;
  return meal.items.reduce((sum, item) => {
    const recipe = item.recipe;
    const kcal = recipe?.nutrition?.perYieldUnit?.energyKcal;
    if (kcal == null) return sum;
    return sum + item.amounts.reduce((subtotal, amount) => subtotal + (amount.quantity * kcal), 0);
  }, 0);
}

function mealStatusLabel(meal) {
  if (meal.preparedAt) return 'Préparé ✓';
  if (meal.stockUsedAt) return meal.usedItemIds?.length === meal.items?.length
    ? 'Portions utilisées ✓' : `Stock utilisé pour ${meal.usedItemIds?.length ?? 0} préparation(s) sur ${meal.items?.length ?? 0}`;
  if (meal.stockReady) return 'Prêt ✓ — portions réservées';
  if (meal.readyItemIds?.length) return `${meal.readyItemIds.length} préparation(s) prête(s) sur ${meal.items?.length ?? 0}`;
  if(meal.isOccasion)return 'Repas exceptionnel';
  if(meal.items?.length&&meal.items.every(item=>item.recipe?.productionType==='none'))return 'Préparation à confirmer';
  return 'À préparer';
}

async function changeMealPreparation(meal, value, button, status, dialog=$('#meal-details-dialog')) {
  button.disabled = true;
  try {
    await api(`/api/planning/meals/${meal.id}/prepared`, {method:'PUT',body:JSON.stringify({householdId:state.household.id,prepared:value})});
    await Promise.all([refreshCalendar(),refreshShopping(),refreshDashboard()]);
    if(dialog.open)dialog.close();
  } catch (error) {
    const body = error.body ?? {};
    const explanations = {
      'prepared-batch-insufficient':'Cette recette de batch n’a pas assez de portions produites. Enregistre d’abord sa production dans Courses & stocks.',
      'prepared-component-insufficient':`Prépare d’abord ${body.name} : ${formatQty(body.requiredQuantity)} ${body.unitId} nécessaires, ${formatQty(body.availableQuantity)} disponibles.`,
      'ingredient-stock-insufficient':`Stock insuffisant pour ${body.name} : ${formatQty(body.requiredG)} g nécessaires, ${formatQty(body.availableG)} g disponibles.`,
      'ingredient-conversion-missing':`Conversion en grammes manquante pour ${body.name}. Complète la fiche de cet aliment.`,
    };
    status.textContent = explanations[body.error] ?? `Préparation non enregistrée : ${body.error ?? error.message}`;
    button.disabled = false;
  }
}

function openMealDetails(meal) {
  const dialog = $('#meal-details-dialog'), body = $('#meal-details-body'), actions = $('#meal-details-actions');
  $('#meal-details-title').textContent = `${slotLabels[meal.slot]} · ${displayDate(meal.mealDate)}`;
  $('#meal-details-message').textContent = '';
  body.replaceChildren(); actions.replaceChildren();
  recipeReviews.renderMeal(body,meal);
  const status = document.createElement('p'); status.className = 'meal-details-status'; status.textContent = mealStatusLabel(meal); body.append(status);
  for (const person of meal.attendees ?? []) {
    const section = document.createElement('section'); section.className = 'meal-details-person';
    const title = document.createElement('h3'); title.textContent = person.displayName; section.append(title);
    if (meal.isOccasion) {
      const energy = meal.occasionEnergy?.find(entry => entry.personId === person.id)?.kcal;
      const line = document.createElement('p'); line.textContent = `${meal.occasionTitle || 'Repas exceptionnel'}${energy == null ? '' : ` · ${format(energy)} kcal estimées`}`; section.append(line);
    } else {
      const portions = document.createElement('ul');
      for (const item of mealNutritionForPerson(meal,person.id).items) {
        const line = document.createElement('li');
        const served=item.unit==='g'&&(item.recipe?.parentRecipeId||item.recipe?.choiceOrigin?.adaptedFrom);
        line.textContent = `${item.name} : ${formatServicePortion(item.recipe,item.canonicalQuantity)}${served?' servis':''}`; portions.append(line);
      }
      if (!portions.childElementCount) { const empty = document.createElement('p'); empty.textContent = 'Aucune portion prévue.'; section.append(empty); }
      else section.append(portions);
    }
    body.append(section);
  }
  if (meal.notes) { const note = document.createElement('p'); note.className = 'meal-details-note'; note.textContent = meal.notes; body.append(note); }
  if (meal.autoStockDisabled && !meal.preparedAt && !meal.stockUsedAt) {
    const note = document.createElement('p'); note.className = 'muted'; note.textContent = 'Retrait automatique annulé pour ce repas.'; body.append(note);
  }
  if (!meal.preparedAt && !meal.stockUsedAt) {
    const edit = document.createElement('button'); edit.type='button'; edit.className='secondary'; edit.textContent='Modifier le repas';
    edit.addEventListener('click',async()=>{
      edit.disabled=true;
      try{dialog.close();await openMealEditor(meal.mealDate,meal.slot,meal);}
      catch(error){
        console.error('Unable to open meal editor',error);
        if(!dialog.open)dialog.showModal();
        showMessage($('#meal-details-message'),'Impossible d’ouvrir le repas : '+(error.body?.error??error.message));
      }finally{edit.disabled=false;}
    }); actions.append(edit);
  }
  if (!meal.isOccasion) {
    const prepared = document.createElement('button'); prepared.type='button'; prepared.className='primary';
    prepared.textContent = meal.preparedAt ? 'Annuler la préparation' : meal.stockUsedAt ? 'Annuler l’utilisation du stock' : meal.stockReady ? 'Utiliser les portions maintenant' : 'Marquer préparé';
    prepared.addEventListener('click',()=>changeMealPreparation(meal,!(meal.preparedAt||meal.stockUsedAt),prepared,$('#meal-details-message'))); actions.append(prepared);
    if (meal.stockUsedAt && !meal.preparedAt && meal.usedItemIds?.length < meal.items?.length) {
      const finish = document.createElement('button'); finish.type='button'; finish.className='secondary'; finish.textContent='Marquer le reste préparé';
      finish.addEventListener('click',()=>changeMealPreparation(meal,true,finish,$('#meal-details-message'))); actions.append(finish);
    }
  }
  dialog.showModal();
}

$('#close-meal-details').addEventListener('click',()=>$('#meal-details-dialog').close());

function renderMealCard(meal) {
  const card = document.createElement('article'); card.className = 'planned-meal-card';
  const heading=document.createElement('div');heading.className='planned-meal-heading';
  const photoRecipe=mealPhotoRecipe(meal);
  heading.append(recipeImageElement(photoRecipe,'planned-meal-photo'));
  const details = document.createElement('button'); details.type = 'button';
  details.textContent = calendarMealTitle(meal,state.recipes);
  details.setAttribute('aria-label',`Voir les portions du repas : ${details.textContent}`);
  details.addEventListener('click',()=>openMealDetails(meal));heading.append(details);card.append(heading);
  const printItems = document.createElement('div'); printItems.className = 'print-meal-items';
  if (meal.isOccasion) {
    const line = document.createElement('p'); line.textContent = meal.occasionTitle || 'Repas exceptionnel'; printItems.append(line);
  } else {
    for (const item of meal.items ?? []) {
      if (!item.recipe) continue;
      const row = document.createElement('div'); row.className = 'print-meal-item';
      const recipeName = document.createElement('strong'); recipeName.textContent = item.recipe.name;
      const quantities = document.createElement('ul');
      for (const amount of item.amounts ?? []) {
        const person = meal.attendees?.find((entry) => entry.id === amount.personId) ?? state.people.find((entry) => entry.id === amount.personId);
        if (!person) continue;
        const quantity = document.createElement('li');
        quantity.textContent = `${person.displayName} : ${formatServicePortion(item.recipe,amount.quantity)}`;
        quantities.append(quantity);
      }
      row.append(recipeName, quantities); printItems.append(row);
    }
  }
  card.append(printItems);
  const status=document.createElement('small');status.className='stock-status';status.textContent=mealStatusLabel(meal);
  if(meal.stockReady&&!meal.preparedAt)status.title='Les portions restent en stock pendant le jour du repas et seront retirées après cette journée (heure de Paris).';
  card.append(status);
  if(!meal.isOccasion&&meal.items?.length){const cook=document.createElement('button');cook.type='button';cook.className='secondary calendar-cook';cook.textContent='Cuisiner';cook.setAttribute('aria-label','Cuisiner le repas du '+meal.mealDate+' '+slotLabels[meal.slot]);cook.addEventListener('click',()=>recipePlanning.cook(meal,state.recipes));card.append(cook);}
  const duplicate=document.createElement('button');duplicate.type='button';duplicate.className='text-button';duplicate.textContent='Dupliquer';duplicate.addEventListener('click',()=>openMealDuplication(meal));card.append(duplicate);
  return card;
}

$('#print-calendar')?.addEventListener('click', () => window.print());

function renderCalendarEnergyAlerts(meals,people,weekStart){
  const root=$('#calendar-energy-alerts');
  const entries=[];
  for(const person of people.filter(person=>person.active!==false||meals.some(meal=>meal.attendees?.some(attendee=>attendee.id===person.id)))){
    const weeklyTarget=calculateWeeklyEnergyTarget(person,weekStart,latestProfile,addDays).kcal;
    let weekKcal=0;
    let incomplete=false;
    for(let index=0;index<7;index++){
      const date=addDays(weekStart,index);
      const day=calculateDailyEnergy(meals,person.id,date);
      const target=Number(latestProfile(person,date)?.dailyEnergyKcal);
      weekKcal+=day.kcal??0;
      incomplete||=day.incomplete;
      if(target>0&&day.kcal>target+1e-6){
        entries.push(`${person.displayName} · ${displayDate(date)} · +${format(day.kcal-target)} kcal${day.incomplete?' au minimum':''}`);
      }
    }
    if(weeklyTarget!=null&&weekKcal>weeklyTarget+1e-6)
      entries.push(`${person.displayName} · semaine · +${format(weekKcal-weeklyTarget)} kcal${incomplete?' au minimum':''}`);
  }
  root.hidden=!entries.length;
  root.replaceChildren();
  if(!entries.length)return;
  const title=document.createElement('strong');title.textContent='Dépassements prévus';
  const list=document.createElement('ul');
  for(const message of entries){const item=document.createElement('li');item.textContent=message;list.append(item);}
  root.append(title,list);
}

function renderCalendarSummary(meals, people, weekStart) {
  const summary = $('#calendar-summary');
  summary.replaceChildren();
  const title = document.createElement('h3'); title.textContent = 'Prévisions par personne'; summary.append(title);
  people=people.filter(person=>person.active!==false||meals.some(meal=>meal.attendees?.some(attendee=>attendee.id===person.id)));
  if (!people.length) { summary.append(emptyMessage('Ajoute les personnes du foyer dans Profils.')); return; }
  for (const person of people) {
    const row = document.createElement('article'); row.className = 'person-forecast';
    const name = document.createElement('strong'); name.textContent = person.displayName;
    const total = document.createElement('span');
    let totalKcal = 0; let incomplete = false; let daysPlanned = 0; let daysWithMissingSlots=0;
    const ratios=state.mealRatios??SLOT_RATIOS;
    const expectedSlots=Object.keys(ratios).filter(slot=>ratios[slot]>0);
    for (let i = 0; i < 7; i++) {
      const date = addDays(weekStart, i); let daily = 0; let hasPlan = false;
      const dailyMeals=meals.filter(entry=>entry.mealDate===date&&entry.attendees.some(p=>p.id===person.id));
      const plannedSlots=new Set(dailyMeals.map(meal=>meal.slot));
      if(expectedSlots.some(slot=>!plannedSlots.has(slot)))daysWithMissingSlots++;
      for (const meal of dailyMeals) {
        if(meal.isOccasion){const entry=meal.occasionEnergy?.find(value=>value.personId===person.id);hasPlan=true;if(entry)daily+=Number(entry.kcal);else incomplete=true;continue;}
        for (const item of meal.items) {
          const amount = item.amounts.find((entry) => entry.personId === person.id);
          if (!amount) continue;
          hasPlan = true;
          const nutrition = item.recipe?.nutrition;
          const energy = nutrition?.perYieldUnit?.energyKcal;
          if (energy == null || !nutrition.complete) incomplete = true;
          if (energy != null) daily += energy * amount.quantity;
        }
      }
      if (hasPlan) { totalKcal += daily; daysPlanned++; }
    }
    total.textContent = daysPlanned ? `${format(totalKcal)} kcal prévues sur 7 jours · ${daysPlanned}/7 jours planifiés${incomplete ? ' · données incomplètes' : ''}` : 'Aucun repas planifié';
    row.append(name, total);
    const weeklyTarget = calculateWeeklyEnergyTarget(person, weekStart, latestProfile, addDays);
    if (weeklyTarget.kcal != null) {
      if(totalKcal>weeklyTarget.kcal+1e-6){
        const excess=document.createElement('small');excess.className='energy-overage';
        excess.textContent=`Dépassement hebdomadaire : +${format(totalKcal-weeklyTarget.kcal)} kcal${incomplete?' au minimum':''}`;row.append(excess);
      }
      const target = document.createElement('small'); target.textContent = `Repère hebdomadaire : ${format(weeklyTarget.kcal)} kcal`; row.append(target);
    } else if (weeklyTarget.daysWithTarget) {
      const target = document.createElement('small'); target.textContent = `Repère hebdomadaire partiel : ${format(weeklyTarget.partialKcal)} kcal (${weeklyTarget.daysWithTarget}/7 jours renseignés)`; row.append(target);
    } else {
      const target = document.createElement('small'); target.className = 'muted'; target.textContent = 'Repère hebdomadaire non renseigné'; row.append(target);
    }
    if(daysWithMissingSlots){
      const gaps=document.createElement('small');gaps.textContent=`Créneaux non renseignés sur ${daysWithMissingSlots} j / 7`;row.append(gaps);
    }
    const reserve=state.calendarReserveOverview?.accounts?.find(account=>account.personId===person.id);
    if(reserve){const balance=document.createElement('b');balance.textContent=`Épargne 30 j : ${format(reserve.balanceKcal)} kcal`;if(reserve.balanceKcal<0)balance.classList.add('reserve-negative');row.append(balance);}
    summary.append(row);
  }
  const note = document.createElement('p'); note.className = 'muted'; note.textContent = 'Estimations prévues à partir des recettes. Les données inconnues restent visibles; ce récapitulatif ne représente pas une consommation réelle.'; summary.append(note);
}

function isIndividualRole(role) { return role !== 'main'; }
function isIndividualMealItem(item) {
  return isIndividualRole(item.role) && !linkedPlanningRecipe(item.recipeId,item.role);
}
function individualDefaultQuantity(recipe, role) {
  if(recipe?.recipeType?.startsWith('custom-'))return 1;
  if(role==='sauce')return sauceDefaultQuantity(recipe);
  return role === 'dessert' && ['g','ml'].includes(recipe?.yield?.unitId) ? recipe.yield.amount : 1;
}
function currentFormAmounts() {
  const output = {};
  $$('.planned-item-editor', $('#planned-items')).forEach((row, index) => {
    const categoryId = $('select[name="role"]', row)?.value ?? 'main';
    const category=typeof mealAdditionById==='function'?mealAdditionById(categoryId):null;
    const role = row.dataset?.role??(categoryId==='main'?'main':category?mealAdditionRole(categoryId):(categoryId));
    if (isIndividualRole(role) && !row.dataset.linkedRecipeId) {
      const assignments = {};
      $$('.beverage-person', row).forEach((personRow) => {
        const personId = personRow.dataset.personId;
        const recipeId = $('select[data-person-recipe]', personRow)?.value ?? '';
        const quantity = servingInputValue($('input[data-person-id]', personRow));
        if (recipeId) assignments[personId] = { recipeId, quantity };
      });
      output[index] = { recipeId: '', role, categoryId, assignments };
      return;
    }
    const assignments = {};
    $$('.beverage-person', row).forEach((personRow) => {
      const recipeId = $('select[data-person-recipe]', personRow)?.value ?? '';
      if (recipeId) assignments[personRow.dataset.personId] = { recipeId, quantity: servingInputValue($('input[data-person-id]', personRow)) };
    });
    const recipeId = $('select[name="recipeId"]', row)?.value || Object.values(assignments)[0]?.recipeId || '';
    const amounts = {};
    if (Object.keys(assignments).length) Object.entries(assignments).forEach(([personId, assignment]) => { amounts[personId] = assignment.quantity; });
    else $$('input[data-person-id]', row).forEach((input) => { amounts[input.dataset.personId] = servingInputValue(input); });
    output[index] = { recipeId, role, categoryId, amounts };
  });
  return output;
}

function renderOccasionEnergy() {
  const root=$('#occasion-energy');if(!root)return;
  const attendees=$$('#meal-attendees input:checked').map(input=>input.value);
  const previous={...state.mealOccasionEnergy};
  root.replaceChildren(...attendees.map(personId=>{
    const person=state.people.find(entry=>entry.id===personId);const label=document.createElement('label');label.textContent=`${person?.displayName??'Personne'} · kcal estimées`;
    const input=document.createElement('input');input.type='number';input.min='0';input.max='100000';input.step='1';input.required=true;input.dataset.personId=personId;input.value=previous[personId]??'';input.placeholder='Ex. 1200';input.setAttribute('aria-label',`Kcal estimées pour ${person?.displayName??'personne'}`);input.addEventListener('input',()=>{state.mealOccasionEnergy[personId]=input.value;});label.append(input);return label;
  }));
}

function updateMealType() {
  const isOccasion=$('#meal-form').elements.isOccasion.checked;
  renderPlannedAdditionActions();
  const slot=$('#meal-form').elements.slot.value;
  $('#add-planned-item').classList.toggle('hidden',['breakfast','snack'].includes(slot)&&state.mealAdditions.some(category=>category.slots.includes(slot)));
  $('#planned-addition-actions').classList.toggle('hidden',isOccasion);
  $('#occasion-fields').classList.toggle('hidden',!isOccasion);
  $('#regular-meal-fields').classList.toggle('hidden',isOccasion);
  $$('#regular-meal-fields input, #regular-meal-fields select, #regular-meal-fields button').forEach(control=>control.disabled=isOccasion);
  $('#meal-form').elements.occasionTitle.required=isOccasion;
  $$('#occasion-energy input').forEach(input=>input.required=isOccasion);
  if(isOccasion)renderOccasionEnergy();
}

function applyAutomaticPortions(items, attendeeIds, {date: selectedDate, slot: selectedSlot, quiet=false, energyBudget, capAttendeeIds=attendeeIds, savedMeal} = {}) {
  const date = selectedDate ?? $('#meal-form').elements.mealDate.value;
  const slot = selectedSlot ?? $('#meal-form').elements.slot.value;
  const selectedItems = Object.values(items).filter((item) => item.recipeId || (isIndividualMealItem(item) && Object.keys(item.assignments ?? {}).length));
  const messages = new Set();
  const commonProteinG=state.commonProteinG;
  const slotRatios=state.mealRatios ?? SLOT_RATIOS;
  const strictEnergy=slot==='snack'||slot==='evening_snack';
  const fixedProteinCaps=commonProteinG && Object.fromEntries(['eggs','starch','vegetables'].map(key=>[
    key,Math.min(...capAttendeeIds.map(id=>effectiveServingCaps(state.servingCaps?.[id])[key])),
  ]));
  for (const personId of attendeeIds) {
    const selectedForPerson = selectedItems.filter((item) => {
      if (isIndividualMealItem(item)) {
        const assignment = item.assignments?.[personId];
        return assignment?.recipeId && Number(assignment.quantity) !== 0;
      }
      const quantity = item.amounts?.[personId];
      return quantity == null || quantity === '' || Number(quantity) !== 0;
    });
    const commonCount=selectedForPerson.filter(item=>!isIndividualMealItem(item)).length||1;
    const person = state.people.find((entry) => entry.id === personId);
    const profile = person && latestProfile(person, date);
    const proposals = [];
    for (const item of selectedForPerson) {
      const role = item.role ?? 'main';
      const individual=isIndividualMealItem(item);
      const assignment = individual ? item.assignments?.[personId] : null;
      const recipeId = individual ? assignment?.recipeId : item.recipeId;
      if (!recipeId) continue;
      const recipe = allPlanningRecipes().find((entry) => entry.id === recipeId);
      const kcal = recipe?.nutrition?.perYieldUnit?.energyKcal;
      const recipeUnit = recipe?.yield.unitId ?? 'portion';
      const step = recipeUnit === 'piece' ? 1 : recipeUnit === 'g' ? 10 : 0.5;
      if (individual) {
        const quantity = Number(assignment?.quantity);
        proposals.push({ item, assignment, personId, role, quantity: Number.isFinite(quantity) && quantity >= 0 ? quantity : 0, step, recipeKcal: Number(kcal), proteinG: recipe?.nutrition?.perYieldUnit?.proteinG == null ? null : Number(recipe.nutrition.perYieldUnit.proteinG), maxQuantity: Infinity,recipeUnit,countStep:recipe?.eggServingStep??recipe?.servingDisplay?.gramsPerUnit,servedGramsPerUnit:servedGramsPerUnit(recipe),servingLoad:recipe?.servingLoad });
        if (kcal == null) messages.add(`${recipe?.name ?? (role === 'sauce' ? 'Une sauce' : 'Une boisson')} : calories inconnues, le respect du budget ne peut pas être vérifié.`);
        continue;
      }
      const effectiveTarget=energyBudget!=null&&slotRatios[slot]>0
        ? (strictEnergy?Math.min(energyBudget/slotRatios[slot],profile?.dailyEnergyKcal):energyBudget/slotRatios[slot])
        : profile?.dailyEnergyKcal;
      const suggestion = suggestQuantity({
        dailyTargetKcal: effectiveTarget,
        slot,
        recipeKcal: kcal,
        recipeUnit,
        recipeCount:commonCount,
        budgetShare:1,
        slotRatios,
        preserveWholePiece:role==='main'&&!strictEnergy,
        preserveMealTarget:true,
      });
      item.amounts ??= {};
      const fallbackQuantity = suggestion.quantity == null && ['daily-target-missing', 'recipe-energy-missing'].includes(suggestion.reason)
        ? (recipeUnit === 'g' ? 10 : 1)
        : null;
      const parentRecipe=state.recipes.find(parent=>parent.id===recipe?.parentRecipeId);
      const breakfastPiece=slot==='breakfast'&&role==='main'&&suggestion.reason!=='no-slot-budget'
        ? breakfastPieceQuantity(recipe,parentRecipe) : null;
      const proposedQuantity = breakfastPiece ?? suggestion.quantity ?? fallbackQuantity;
      const maxQuantity=Math.min(saladServingLimit(recipe),slot==='breakfast' && role==='main'?breakfastServingLimit(recipe,parentRecipe):Infinity);
      const quantity=proposedQuantity==null?null:Math.min(proposedQuantity,maxQuantity);
      if (Number.isFinite(maxQuantity) && proposedQuantity > maxQuantity) {
        messages.add(`${recipe?.name ?? 'La préparation'} : portion proposée plafonnée à ${maxQuantity} ${recipeUnit} par personne; tu peux toujours l’ajuster.`);
      }
      if (suggestion.reason === 'daily-target-missing') messages.add(`${person?.displayName ?? 'Une personne'} : besoin quotidien manquant, une quantité par défaut est proposée.`);
      else if (suggestion.reason === 'recipe-energy-missing') messages.add(`${recipe?.name ?? 'Une recette'} : calories inconnues, la quantité par défaut ne peut pas garantir le budget.`);
      else if (suggestion.reason === 'daily-budget-used') messages.add(`${person?.displayName ?? 'Une personne'} : enveloppe quotidienne déjà atteinte.`);
      else if (suggestion.reason === 'no-natural-portion-fits') messages.add(`${recipe?.name ?? 'Une recette'} : aucune portion entière ou demi-portion ne tient dans le budget restant.`);
      else if (suggestion.reason === 'whole-piece-exceeds-budget')messages.add(`${recipe?.name ?? 'Une recette'} : la pièce entière est conservée malgré le dépassement du créneau.`);
      else if (suggestion.reason === 'no-slot-budget') messages.add('Ce créneau est réglé à 0 % du budget. Tu peux ajuster la répartition dans Administration.');
      const parent=state.recipes.find(parent=>parent.id===recipe?.parentRecipeId);
      let minimumMainQuantity = null, fallbackMainQuantity = null;
      if (recipe && role === 'main' && (slot === 'lunch' || slot === 'dinner')) {
        if (['piece','portion','slice'].includes(recipeUnit)) minimumMainQuantity = 1;
        else if (recipe.servingDisplay?.gramsPerUnit > 0) minimumMainQuantity = recipe.servingDisplay.gramsPerUnit;
        else if (parent?.yield?.amount > 0 && ['piece','slice','portion'].includes(parent.yield.unitId)) {
          fallbackMainQuantity = recipe.yield.amount / parent.yield.amount;
        } else if (suggestion.quantity > 0) fallbackMainQuantity = quantity;
      }
      proposals.push({ item, personId, role, quantity, minimumMainQuantity, fallbackMainQuantity, reason: suggestion.reason, step, recipeKcal: Number(kcal), proteinG: recipe?.nutrition?.perYieldUnit?.proteinG == null ? null : Number(recipe.nutrition.perYieldUnit.proteinG), maxQuantity, slotBudgetKcal: suggestion.slotBudgetKcal, assignment,
        parentRecipeId:recipe?.parentRecipeId,servingPart:recipe?.servingPart,recipeUnit,
        servedGramsPerUnit:servedGramsPerUnit(recipe),servingLoad:recipe?.servingLoad,fixedProteinEligible:!['dessert','beverage','sauce'].includes(recipe?.recipeType),
        countStep:breakfastPiece??recipe?.eggServingStep??recipe?.servingDisplay?.gramsPerUnit,breakfastPiece,plateParts:parent?.servingParts?.map(part=>part.servingPart),budgetFraction:1/commonCount });
    }
    const dailyEnergy = Number(profile?.dailyEnergyKcal);
    const budget = strictEnergy && dailyEnergy > 0
      ? Math.min(dailyEnergy * slotRatios[slot],energyBudget??Infinity)
      : proposals.find(proposal => Number.isFinite(proposal.slotBudgetKcal))?.slotBudgetKcal;
    if (proposals.length) {
      const caps=commonProteinG ? {...state.servingCaps?.[personId],commonProteinG,fixedProteinCaps} : state.servingCaps?.[personId];
      const result=cappedMealPortions(proposals,budget,state.plateRatios,caps,{strictEnergy});
      if (savedMeal && result.incompatibleConstraints) {
        let correctedMain=false;
        for (const [index,proposal] of proposals.entries()) {
          const recipeId=proposal.assignment?.recipeId??proposal.item.recipeId;
          const previous=savedMeal.items.find(item=>item.recipeId===recipeId && item.role===proposal.role &&
            (item.categoryId??item.role)===(proposal.item.categoryId??proposal.role));
          const amount=previous?.amounts.find(entry=>entry.personId===personId);
          if (!amount) continue;
          // A side-portion conflict must not restore a superseded fixed main quantity.
          // Keep the other saved quantities for manual review; never reduce them here.
          const recalculated=result.proposals[index];
          const canCorrect=recalculated.fixedProteinServing && recalculated.quantity>0 &&
            recalculated.quantity<Number(amount.quantity)-1e-5 &&
            !result.volume.conflicts.some(code=>code!=='unknown-served-weight');
          const quantity=canCorrect?recalculated.quantity:amount.quantity;
          if(canCorrect)correctedMain=true;
          if (proposal.assignment) proposal.assignment.quantity=String(quantity);
          else proposal.item.amounts[personId]=String(quantity);
        }
        messages.add(correctedMain
          ? `${person?.displayName??'Convive'} : portion principale recalculée ; autres portions enregistrées conservées. Vérifie les garnitures : contraintes incompatibles.`
          : `${person?.displayName??'Convive'} : contraintes de portion incompatibles. Les portions enregistrées sont conservées.`);
        continue;
      }
      result.warnings.forEach(message=>messages.add(message));
      for (const row of result.restoredMainServings) {
        const name = allPlanningRecipes().find(recipe => recipe.id === row.item.recipeId)?.name ?? 'Plat principal';
        messages.add((person?.displayName ?? 'Une personne')+' · '+name+' : une portion minimale est conservée. Vérifie les plafonds et le dépassement affiché.');
      }
      if(result.proportionsApplied)messages.add('Proportions d’Administration au départ, puis ajustement des accompagnements dans les plafonds par personne.');
      result.proposals.forEach((proposal) => {
        if (proposal.assignment) proposal.assignment.quantity = String(proposal.quantity??0);
        else proposal.item.amounts[personId] = proposal.quantity == null ? '' : String(proposal.quantity);
      });
      if (!result.withinBudget) messages.add(`${person?.displayName ?? 'Une personne'} : dépassement de ${format(result.estimatedKcal-budget)} kcal après ajustement des portions.`);
      if (!result.proteinKnown) messages.add(`${person?.displayName ?? 'Une personne'} : données protéiques incomplètes ; l’apport reste informatif.`);
    }
  }
  if(quiet)return [...messages];
  const notice = document.createElement('details');
  const title = document.createElement('summary');title.textContent = 'Détails du calcul des portions';
  const explanation = document.createElement('p');explanation.className = 'form-message';
  explanation.textContent = messages.size ? [...messages].join(' ') : 'Portions proposées selon les kcal du créneau. Les protéines sont affichées à titre informatif et les quantités restent ajustables.';
  notice.append(title,explanation);
  $('#planned-items').replaceChildren(notice);
}

function mealProteinSummary(items, attendeeIds) {
  const root=document.createElement('div');root.id='meal-protein-summary';root.className='meal-person-summary';root.setAttribute('role','status');
  const meal={items:Object.values(items).flatMap(item=>{
    if(isIndividualMealItem(item)) return Object.entries(item.assignments??{}).map(([personId,assignment])=>({
      recipe:allPlanningRecipes().find(recipe=>recipe.id===assignment.recipeId),amounts:[{personId,quantity:Number(assignment.quantity)}],
    }));
    return [{recipe:allPlanningRecipes().find(recipe=>recipe.id===item.recipeId),amounts:Object.entries(item.amounts??{}).map(([personId,quantity])=>({personId,quantity:Number(quantity)}))}];
  })};
  const preferred=['bibinette','lapinou','bibou','titus'];
  const rank=id=>{const name=state.people.find(person=>person.id===id)?.displayName?.toLocaleLowerCase('fr');const index=preferred.indexOf(name);return index<0?preferred.length:index;};
  for(const personId of [...attendeeIds].sort((a,b)=>rank(a)-rank(b))){
    const person=state.people.find(person=>person.id===personId),result=calculatePersonProtein(meal,personId);
    const row=document.createElement('div');row.className='meal-person-row';
    const name=document.createElement('strong');name.textContent=`${person?.displayName??'Personne'} :`;
    const tag=document.createElement('span');tag.className=`protein-tag ${!result.known?'protein-unknown':''}`;
    tag.textContent=`Prot : ${result.known?format(result.grams)+' g':'—'} (information)`;
    if(!result.known)tag.title='Quantités ou données protéiques à compléter';
    const energy=calculatePersonEnergy(meal,personId);
    const form=$('#meal-form'),profile=person && latestProfile(person,form.elements.mealDate.value);
    const daily=Number(profile?.dailyEnergyKcal),ratio=(state.mealRatios ?? SLOT_RATIOS)[form.elements.slot.value];
    const objective=Number.isFinite(daily) && daily>0 && Number.isFinite(ratio) ? daily*ratio : null;
    const energyTag=document.createElement('span');
    energyTag.className=`protein-tag ${!energy.known || objective==null?'protein-unknown':energy.kcal<=objective?'protein-sufficient':'protein-low'}`;
    energyTag.textContent=`Kcal : ${energy.known?format(energy.kcal):'—'} / ${objective==null?'—':format(objective)}`;
    energyTag.title=objective==null?'Objectif quotidien à renseigner dans le profil':`Objectif du repas : ${ratio*100} % du besoin quotidien. Les portions proposées utilisent l’objectif du repas. ${['snack','evening_snack'].includes(form.elements.slot.value)?'Le calcul automatique plafonne la collation à cet objectif.':'Un minimum ou l’arrondi peut entraîner un dépassement.'}`;
    if(energy.known&&objective!=null&&energy.kcal>objective+1e-6)
      energyTag.textContent+=' (+'+format(energy.kcal-objective)+' kcal)';
    row.append(name,energyTag,tag);root.append(row);
  }
  return root;
}
function updateMealProteinSummary() {
  $('#meal-protein-summary')?.replaceWith(mealProteinSummary(currentFormAmounts(),$$('#meal-attendees input:checked').map(input=>input.value)));
}

function allPlanningRecipes() { return state.recipes.flatMap(recipe => [recipe,...(recipe.servingParts ?? []),...(recipe.archivedServingParts??[])]); }
function linkedParentRecipeId(item) {
  const ids=[item?.recipeId,...Object.values(item?.assignments??{}).map(assignment=>assignment.recipeId)];
  return ids.map(id=>linkedPlanningRecipe(id,item?.role)?.parentRecipeId).find(Boolean)??null;
}
function linkedPlanningRecipe(id,role) {
  if(!id)return null;
  const recipes=allPlanningRecipes();
  const recipe=recipes.find(entry=>entry.id===id);
  const origin=recipe?.choiceOrigin;
  if(origin?.adaptedFrom && (origin.part||recipes.find(entry=>entry.id===origin.adaptedFrom)?.servingParts?.length>1)){
    return {...recipe,parentRecipeId:origin.adaptedFrom,servingPart:origin.part??'main'};
  }
  if(!recipe?.parentRecipeId)return null;
  const parent=recipes.find(entry=>entry.id===recipe.parentRecipeId);
  if(isIndividualRole(role)&&parent?.servingParts?.length===1&&parent.servingParts[0].id===id&&recipe.servingPart==='main')return null;
  return recipe;
}
function removeLinkedRecipeGroup(items,parentRecipeId) {
  for(const [key,item] of Object.entries(items))if(linkedParentRecipeId(item)===parentRecipeId)delete items[key];
}
function sauceDefaultQuantity(recipe) { return ['g','ml'].includes(recipe?.yield?.unitId) ? 30 : 1; }
function plannedItemRoleOptions(currentCategoryId,slot) {
  const options=[['main','Plat principal · partagé']];
  for(const category of state.mealAdditions.filter(item=>item.slots.includes(slot)||item.id===currentCategoryId))options.push([category.id,`${category.label} · ${category.sharedSlots?.includes(slot)?'commun':'choix individuel'}`]);
  if(currentCategoryId&&!options.some(([id])=>id===currentCategoryId))options.push([currentCategoryId,`${mealAdditionLabel(currentCategoryId)} · choix individuel`]);
  return options;
}
function recipesForPlanning(slot, role, selectedIds = [], requiredRecipeType = null) {
  const selected = new Set(selectedIds.filter(Boolean));
  const eligible = allPlanningRecipes().filter((recipe) => {
    if(recipe.recipeArchived||recipe.choiceInstance)return false;
    const moments = recipe.mealMoments ?? [];
    if (moments.length && !moments.includes(slot === 'evening_snack' ? 'snack' : slot)) return false;
    if (recipe.recipeType) {
      const configuredRoles=state.mealAdditions.filter(category=>category.recipeType===recipe.recipeType).map(category=>category.role??roleForRecipeType(category.recipeType));
      const planningTypeRole=configuredRoles[0]??recipe.recipeType;
      if(requiredRecipeType&&recipe.recipeType!==requiredRecipeType)return false;
      if (!requiredRecipeType&&isIndividualRole(role) && recipe.recipeType !== role && !(role==='accompaniment'&&recipe.recipeType==='salad')) return false;
      if (!requiredRecipeType && role === 'sauce' && recipe.recipeType !== 'sauce') return false;
      if (!requiredRecipeType && role === 'accompaniment' && !['accompaniment','salad'].includes(recipe.recipeType)) return false;
      if (role === 'main' && ['beverage', 'accompaniment', 'sauce'].includes(planningTypeRole)) return false;
      if (role === 'main' && planningTypeRole === 'dessert' && !['breakfast', 'snack', 'evening_snack'].includes(slot)) return false;
    }
    if (recipe.parentRecipeId) return false;
    return true;
  });
  const kept = new Set(eligible.map((recipe) => recipe.id));
  for (const id of selected) {
    if (!kept.has(id)) {
      const recipe = allPlanningRecipes().find((entry) => entry.id === id);
      if (recipe) eligible.push(recipe);
    }
  }
  return eligible;
}

function renderPlannedItems(existing = {}, { autoSuggest = false, preserveSaved = false } = {}) {
  $('#meal-composition-preview')?.replaceChildren();
  const root = $('#planned-items');
  const source = existing;
  const attendees = $$('#meal-attendees input:checked').map((input) => input.value);
  if (autoSuggest) applyAutomaticPortions(source, attendees, {savedMeal:preserveSaved?state.duplicationMeal:null});
  const rows = Object.entries(source);
  const suggestionNotice = autoSuggest ? root.firstChild : null;
  const editorRows = rows.map(([index, item], rowIndex) => {
    const row = document.createElement('div'); row.className = 'planned-item-editor'; row.dataset.itemKey=String(rowIndex);
    const linkedRecipeId=item.recipeId||Object.values(item.assignments??{}).find(assignment=>assignment.recipeId)?.recipeId;
    const linkedRecipe=linkedPlanningRecipe(linkedRecipeId,item.role);
    const select = document.createElement('select'); select.name = 'recipeId'; select.setAttribute('aria-label', 'Recette');
    select.add(new Option('Choisir une recette', ''));
    const slot = $('#meal-form').elements.slot.value;
    const categoryId=item.categoryId??item.role??'main';
    const role = document.createElement('select'); role.name = 'role'; role.setAttribute('aria-label', 'Catégorie de l’ajout');
    plannedItemRoleOptions(categoryId,slot).forEach(([value, label]) => role.add(new Option(label, value)));
    role.value=categoryId;row.dataset.role=item.role??(categoryId==='main'?'main':(mealAdditionById(categoryId)?mealAdditionRole(categoryId,slot):'accompaniment'));
    if(linkedRecipe){
      role.hidden=true;
      const partLabel={main:'Protéines / plat',vegetables:'Légumes',starch:'Féculents'}[linkedRecipe.servingPart]??'Composant';
      const linkedLabel=document.createElement('span');linkedLabel.className='muted linked-recipe-part';linkedLabel.textContent=`${partLabel} · ${linkedRecipe.parentRecipeName??linkedRecipe.name.split(' — ')[0]}${linkedRecipe.servingPartActive===false?' · ancienne composition conservée':''}`;
      row.dataset.linkedRecipeId=linkedRecipe.id;
      row.dataset.linkedLabel=linkedLabel.textContent;
    }
    const activeCategory=mealAdditionById(categoryId);
    const categoryRecipeType=activeCategory?.recipeType??(row.dataset.role==='accompaniment'?null:row.dataset.role);
    const currentRole=row.dataset.role;
    recipesForPlanning(slot,currentRole,[item.recipeId],activeCategory?categoryRecipeType:null).forEach((recipe) => select.add(new Option(recipePlanningLabel(recipe), recipe.id)));
    select.value = item.recipeId ?? '';
    role.addEventListener('change', () => {
      const data=currentFormAmounts();const selectedId=role.value;const nextRole=selectedId==='main'?'main':mealAdditionById(selectedId)?mealAdditionRole(selectedId,slot):(item.role??'accompaniment');
      data[index]={recipeId:'',role:nextRole,categoryId:selectedId,...(isIndividualRole(nextRole)?{assignments:{}}:{amounts:{}})};
      renderPlannedItems(data,{autoSuggest:nextRole!=='dessert'});
    });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-line'; remove.textContent = '×'; remove.setAttribute('aria-label', 'Retirer cette recette');
    remove.addEventListener('click', () => { const data = currentFormAmounts();const parentId=linkedParentRecipeId(data[index]);if(parentId)removeLinkedRecipeGroup(data,parentId);else delete data[index];renderPlannedItems(data); });
    const top = document.createElement('div'); top.className = 'planned-item-top'; top.append(select, role, remove);
    if(linkedRecipe){const linkedLabel=document.createElement('span');linkedLabel.className='muted linked-recipe-part';linkedLabel.textContent=row.dataset.linkedLabel;top.insertBefore(linkedLabel,remove);}
    const quantities = document.createElement('div'); quantities.className = 'planned-amounts';
    if (isIndividualRole(currentRole) && !linkedRecipe) {
      select.hidden = true;
      quantities.classList.add('beverage-amounts');
      for (const personId of attendees) {
        const person = state.people.find((entry) => entry.id === personId);
        const assignment = item.assignments?.[personId] ?? {};
        const personRow = document.createElement('label'); personRow.className = 'beverage-person'; personRow.dataset.personId = personId;
        const caption = document.createElement('span'); caption.textContent = person?.displayName ?? 'Personne';
        const choiceLabel=activeCategory?.label??mealAdditionLabel(categoryId);
        const personSelect = document.createElement('select'); personSelect.dataset.personRecipe = 'true'; personSelect.setAttribute('aria-label', `${choiceLabel} pour ${person?.displayName ?? 'personne'}`);
        personSelect.add(new Option(`Aucun${choiceLabel.toLowerCase().startsWith('accompagnement')?' accompagnement':` ${choiceLabel.toLowerCase()}`}`, ''));
        recipesForPlanning(slot,currentRole,[assignment.recipeId??linkedRecipe?.id],categoryRecipeType).forEach((recipe) => personSelect.add(new Option(recipePlanningLabel(recipe), recipe.id)));
        personSelect.value = assignment.recipeId ?? (linkedRecipe?.id??'');
        const recipe = allPlanningRecipes().find((entry) => entry.id === personSelect.value);
        const unit = servingUnit(recipe);
        const unitLabel=servingUnitLabel(unit);
        if(recipe)caption.textContent+=` · ${unitLabel}`;
        const step = ['g','ml'].includes(unit) ? 'any' : ['piece','slice'].includes(unit) ? '1' : '0.5';
        const input = document.createElement('input'); input.type = 'number'; input.min = '0'; input.step = step; input.dataset.personId = personId;
        input.value = assignment.quantity == null || assignment.quantity === '' ? (personSelect.value ? String(individualDefaultQuantity(recipe,currentRole)) : '0') : assignment.quantity;
        input.placeholder = '0 = aucun';
        input.setAttribute('aria-label', `Quantité de ${choiceLabel.toLowerCase()} pour ${person?.displayName ?? 'personne'} (${unitLabel})`);
        setServingInput(input,recipe,input.value);
        input.addEventListener('input',updateMealProteinSummary);
        if (!personSelect.value) input.disabled = true;
        personSelect.addEventListener('change', async () => {
          const template=state.recipes.find(recipe=>recipe.id===personSelect.value);
          let chosen;try{chosen=await chooseRecipeCombination(template);}catch{showMessage($('#meal-message'),'Impossible de charger cette combinaison.');personSelect.value=assignment.recipeId??'';return;}
          if(template?.choiceGroups?.length&&!chosen){personSelect.value=assignment.recipeId??'';return;}
          const data = currentFormAmounts();
          if(template?.choiceGroups?.length){data[index]={recipeId:'',role:currentRole,categoryId,assignments:Object.fromEntries(attendees.map(id=>[id,{recipeId:chosen.id,quantity:String(individualDefaultQuantity(chosen,currentRole))}]))};renderPlannedItems(data);return;}
          const rowData = data[index] ?? { recipeId: '', role: currentRole, categoryId, assignments: {} };
          rowData.assignments ??= {};
          const recipeId = personSelect.value;
          if (recipeId) {
            const quantity = servingInputValue(input);
            rowData.assignments[personId] = {
              recipeId,
              quantity: assignment.recipeId === recipeId && quantity !== '' ? quantity : String(individualDefaultQuantity(allPlanningRecipes().find(recipe=>recipe.id===recipeId),currentRole)),
            };
          } else {
            delete rowData.assignments[personId];
          }
          data[index] = rowData;
          renderPlannedItems(data);
        });
        input.addEventListener('change', () => renderPlannedItems(currentFormAmounts()));
        personRow.append(caption, personSelect, input); quantities.append(personRow);
      }
      top.classList.add('beverage-item-top');
    } else {
      if(linkedRecipe && linkedRecipe.servingPart!=='main')select.hidden=true;
      for (const personId of attendees) {
        const person = state.people.find((entry) => entry.id === personId);
        const label = document.createElement('label'); label.textContent = `${person?.displayName ?? 'Personne'} · ${servingUnitLabel(servingUnit(allPlanningRecipes().find((recipe) => recipe.id === item.recipeId)))}`;
        const recipe = allPlanningRecipes().find((entry) => entry.id === item.recipeId);
        const unit = recipe?.yield.unitId ?? 'portion';
        const step = unit === 'piece' ? '1' : unit === 'g' ? '10' : '0.5';
        const input = document.createElement('input'); input.type = 'number'; input.min = '0'; input.step = ['g','ml'].includes(unit) ? 'any' : step; input.required = true; input.dataset.personId = personId;
        input.value = item.amounts?.[personId] ?? ''; input.placeholder = '0 = aucun'; input.setAttribute('aria-label', `Quantité pour ${person?.displayName ?? 'personne'}`);
        setServingInput(input,recipe,item.amounts?.[personId]??'');
        let previousQuantity=servingInputValue(input);
        input.addEventListener('input',()=>{
          const next=servingInputValue(input);
          let accepted=!recipe?.servingDisplay || next==='0' || previousQuantity==='0';
          if(!accepted && next!=='' && previousQuantity!=='' && Number.isFinite(Number(next)) && Number(next)>0){
            const data=currentFormAmounts();
            const result=compensateManualServing(data,allPlanningRecipes(),recipe.id,personId,Number(previousQuantity),
              {...state.servingCaps?.[personId],commonProteinG:state.commonProteinG});
            if(result.ok){
              accepted=true;
              const targetRow=$$('.planned-item-editor',root).find(entry=>entry.dataset.itemKey===result.itemKey);
              const target=$$('input[data-person-id]',targetRow).find(entry=>entry.dataset.personId===personId);
              if(target)target.value=String(result.quantity);
              $('#meal-message').textContent='Partie en grammes ajustée pour conserver les calories du repas avant ta modification.';
            }else if(result.reason)$('#meal-message').textContent=result.reason;
          }
          if(accepted && next!=='' && Number.isFinite(Number(next)))previousQuantity=next;
          updateMealProteinSummary();
        });
        label.append(input); quantities.append(label);
      }
      select.addEventListener('change', async () => {
        let recipe = state.recipes.find(recipe => recipe.id === select.value);
        try{recipe=await chooseRecipeCombination(recipe);}catch(error){showMessage($('#meal-message'),recipeCompositionMessage(error));select.value=item.recipeId??'';return;}
        if(!recipe){select.value=item.recipeId??'';return;}
        const data = currentFormAmounts();
        const previousParentId=linkedParentRecipeId(item);
        if(previousParentId)removeLinkedRecipeGroup(data,previousParentId);
        if (recipe?.servingParts?.length) {
          const main = recipe.servingParts.find(part => part.servingPart === 'main');
          const starch = recipe.servingParts.find(part => part.servingPart === 'starch');
          data[index] = {recipeId:main.id,role:currentRole,categoryId:'main',amounts:{}};
          if (starch) data[Math.max(-1,...Object.keys(data).map(Number))+1] = {recipeId:starch.id,role:'accompaniment',categoryId:'accompaniment',amounts:{}};
          const vegetables = recipe.servingParts.find(part => part.servingPart === 'vegetables');
          if (vegetables) data[Math.max(-1,...Object.keys(data).map(Number))+1] = {recipeId:vegetables.id,role:'accompaniment',categoryId:'accompaniment',amounts:{}};
        }else if(recipe)data[index]={recipeId:recipe.id,role:currentRole,categoryId:'main',amounts:{}};
        renderPlannedItems(data,{autoSuggest:true});
      });
    }
    const selectedRoot=state.recipes.find(r=>r.id===linkedRecipeId||r.servingParts?.some(p=>p.id===linkedRecipeId));
    const origin=selectedRoot?.choiceOrigin;
    const sharedDish=currentRole==='main';
    if(sharedDish&&origin?.adaptedFrom){
      const original=state.recipes.find(recipe=>recipe.id===origin.adaptedFrom&&!recipe.recipeArchived);
      if(original){
        const substitute=document.createElement('button');substitute.type='button';substitute.className='text-button';
        substitute.textContent='Choisir la recette originale';
        substitute.addEventListener('click',()=>{
          select.value=original.id;
          if(select.value!==original.id)return;
          $('#meal-form').elements.adaptComposition.checked=false;
          select.dispatchEvent(new Event('change'));
        });
        top.append(substitute);
      }
    }

    if((!linkedRecipe||linkedRecipe.servingPart==='main')&&(origin?.templateId||(sharedDish&&recipeCanBeComposed(selectedRoot)))){
      const change=document.createElement('button');
      change.type='button';change.className='text-button';
      change.textContent=origin?'Modifier les choix':'Choisir la composition';
      change.addEventListener('click',async()=>{
        change.disabled=true;
        try{
          const template=origin?.templateId?{id:origin.templateId}:selectedRoot;
          const chosen=await chooseRecipeCombination(template,origin?.selection,{required:true});
          if(!chosen)return;
          const data=currentFormAmounts();
          if(selectedRoot.servingParts?.length)removeLinkedRecipeGroup(data,selectedRoot.id);
          if(isIndividualRole(currentRole)&&!linkedRecipe){
            const quantity=String(individualDefaultQuantity(chosen,currentRole));
            const assignments=Object.fromEntries(attendees.map(id=>[id,{recipeId:chosen.id,quantity}]));
            data[index]={recipeId:'',role:currentRole,categoryId,assignments};
          }else if(chosen.servingParts?.length){
            for(const [position,part] of chosen.servingParts.entries()){
              const key=position===0?index:Math.max(-1,...Object.keys(data).map(Number))+1;
              const role=part.servingPart==='main'?'main':'accompaniment';
              data[key]={recipeId:part.id,role,categoryId:role,amounts:{}};
            }
          }else data[index]={recipeId:chosen.id,role:currentRole,categoryId,amounts:{}};
          renderPlannedItems(data,{autoSuggest:true});
        }catch(error){showMessage($('#meal-message'),recipeCompositionMessage(error));}
        finally{change.disabled=false;}
      });
      top.append(change);
    }
    row.append(top, quantities);
    if (allPlanningRecipes().find(recipe=>recipe.id===item.recipeId)?.parentRecipeId) {
      const estimate=document.createElement('small'); estimate.className='muted'; const counted=allPlanningRecipes().find(recipe=>recipe.id===item.recipeId)?.servingDisplay; estimate.textContent=counted ? '1 '+servingUnitLabel(counted.unitId)+' = '+formatQty(counted.gramsPerUnit)+' g selon la recette et ses équivalences. Le recalcul garde des unités entières et ajuste les accompagnements dans le budget disponible.' : 'Grammes estimés à partir des ingrédients et du coefficient de cuisson.'; row.append(estimate);
    }
    return row;
  });
  const summary=mealProteinSummary(source,attendees);
  if (suggestionNotice) root.replaceChildren(summary, suggestionNotice, ...editorRows);
  else root.replaceChildren(summary,...editorRows);
  if(mealEditorStock) annotatePlanningStock(root,mealEditorStock);
}

async function openMealEditor(date, slot, meal = null) {
  state.planningFromCatalogue=false;state.planningTargets=null;state.planningRequest=null;$('#planning-target-summary')?.remove();$('#meal-form').elements.mealDate.disabled=$('#meal-form').elements.slot.disabled=false;
  if(meal?.preparedAt||meal?.stockUsedAt)return;
  if (!state.people.length || !state.recipes.length) await refreshCalendar();
  mealEditorStock = null;
  state.calendarMealId = meal?.id ?? null;
  state.duplicationMeal = meal;
  const form = $('#meal-form'); form.reset();
  $('#meal-message').textContent = '';
  $('#meal-dialog-title').textContent = meal ? 'Modifier le repas' : 'Planifier un repas';
  form.elements.mealDate.value = date;
  const eveningOption=form.elements.slot.querySelector('option[value="evening_snack"]');
  eveningOption.disabled=eveningOption.hidden=meal?.slot!=='evening_snack';
  form.elements.slot.value = slot;
  form.elements.notes.value = meal?.notes ?? '';
  form.elements.isOccasion.checked=Boolean(meal?.isOccasion);
  form.elements.occasionTitle.value=meal?.occasionTitle??'';
  state.mealOccasionEnergy=Object.fromEntries((meal?.occasionEnergy??[]).map(entry=>[entry.personId,String(entry.kcal)]));
  $('#delete-meal').classList.toggle('hidden', !meal);
  $('#duplicate-meal').classList.toggle('hidden', !meal);
  const attendeeRoot = $('#meal-attendees');
  attendeeRoot.replaceChildren(...state.people.filter(person=>person.active!==false||meal?.attendees?.some(attendee=>attendee.id===person.id)).map((person) => {
    const label = document.createElement('label'); label.className = 'attendee-option';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.value = person.id; checkbox.checked = Boolean(meal?.attendees?.some((entry) => entry.id === person.id)); checkbox.addEventListener('change', () => {renderPlannedItems(currentFormAmounts(), { autoSuggest: true });updateMealType();});
    const name = document.createElement('span'); name.textContent = person.displayName+(person.active===false?' (archivé, déjà présent)':''); label.append(checkbox, name); return label;
  }));
  const items = {};
  let nextItemIndex = 0;
  const individualRows = {};
  for (const item of meal?.items ?? []) {
    if (isIndividualMealItem(item)) {
      const categoryId=item.categoryId??item.role;
      const groups=individualRows[categoryId]??=[];
      let individualRow=groups.find(group=>item.amounts.every(amount=>!group.assignments[amount.personId]));
      if(!individualRow){individualRow={recipeId:'',role:item.role,categoryId,assignments:{}};groups.push(individualRow);}
      for (const amount of item.amounts) {
        individualRow.assignments[amount.personId] = { recipeId: item.recipeId, quantity: String(amount.quantity) };
      }
    } else {
      items[nextItemIndex++] = {
        recipeId: item.recipeId, role: item.role ?? 'main', categoryId:item.categoryId??item.role??'main',
        amounts: Object.fromEntries([
          ...(meal.attendees ?? []).map(person=>[person.id,'0']),
          ...item.amounts.map(amount=>[amount.personId,String(amount.quantity)]),
        ]),
      };
    }
  }
  for(const groups of Object.values(individualRows))for(const row of groups)items[nextItemIndex++]=row;
  if (!Object.keys(items).length && (['lunch','dinner','evening_snack'].includes(slot)||!state.mealAdditions.some(category=>category.slots.includes(slot)))) items[0] = { recipeId: '', role:'main', categoryId:'main', amounts: {} };
  renderPlannedItems(items, { autoSuggest: !meal });
  updateMealType();
  $('#meal-dialog').showModal();
  void refreshMealEditorStock();
}

let duplicationSource=null, pendingDuplication=null;
function openMealDuplication(meal){
  duplicationSource=meal;pendingDuplication=null;
  const form=$('#duplicate-meal-form');form.reset();
  form.elements.startDate.value=addDays(meal.mealDate,1);form.elements.endDate.value=form.elements.startDate.value;form.elements.slot.value=meal.slot==='evening_snack'?'snack':meal.slot;
  $('#duplicate-source').textContent=`Repas du ${displayDate(meal.mealDate)} · ${slotLabels[meal.slot]}`;
  $('#duplicate-message').textContent='';$('#meal-dialog').close();updateDuplicationPreview();$('#duplicate-meal-dialog').showModal();
}
function duplicationDates(){
  const form=$('#duplicate-meal-form'),start=form.elements.startDate.value,end=form.elements.endDate.value;
  if(!start||!end||end<start||Number.isNaN(new Date(start).getTime())||Number.isNaN(new Date(end).getTime()))return [];
  const weekdays=new Set($$('input[name="weekday"]:checked',form).map(input=>Number(input.value))),dates=[];
  let date=start;
  for(let count=0;date<=end&&count<=366;count++,date=addDays(date,1)){
    if(weekdays.has(new Date(date+'T12:00:00').getDay()) && !(date===duplicationSource.mealDate&&form.elements.slot.value===duplicationSource.slot))dates.push(date);
  }
  if(date<=end||dates.length>62)return null;
  return dates;
}
function updateDuplicationPreview(){
  const dates=duplicationDates();$('#duplicate-preview').textContent=dates===null?'Choisis au maximum 62 dates sur une période d’un an.':dates.length?`${dates.length} repas à ajouter : ${dates.map(date=>displayDate(date,{day:'numeric',month:'short'})).join(' · ')}`:'Aucune date à copier. Choisis une période et des jours.';
}
$('#duplicate-meal').addEventListener('click',()=>{
  const meal=state.duplicationMeal;if(meal)openMealDuplication(meal);
});
$('#close-duplicate-meal').addEventListener('click',()=>$('#duplicate-meal-dialog').close());
$('#duplicate-meal-form').addEventListener('change',updateDuplicationPreview);
$('#duplicate-meal-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,button=$('button[type="submit"]',form),dates=duplicationDates();
  if(button.disabled)return;
  if(!dates?.length){showMessage($('#duplicate-message'),'Choisis de 1 à 62 dates valides.');return;}
  const payload={householdId:state.household.id,dates,slot:form.elements.slot.value},fingerprint=JSON.stringify(payload);
  if(pendingDuplication?.fingerprint!==fingerprint)pendingDuplication={fingerprint,requestId:newProductionRequestId()};
  button.disabled=true;showMessage($('#duplicate-message'),'Création des copies…');
  try{
    await api(`/api/planning/meals/${duplicationSource.id}/duplicate`,{method:'POST',body:JSON.stringify({...payload,requestId:pendingDuplication.requestId})});
    $('#duplicate-meal-dialog').close();state.calendarWeekStart=mondayOf(dates[0]);setView('calendar');await refreshCalendar();await refreshDashboard();
  }catch(error){showMessage($('#duplicate-message'),error.body?.error==='source-meal-not-found'?'Le repas source n’existe plus. Actualise le calendrier.'
    :error.body?.error==='attendee-not-in-household'?'Le repas source contient un profil archivé. Modifie ses convives avant de le dupliquer.'
    :error.body?.error==='recipe-archived'?'Le repas contient une recette archivée. Choisis une recette active pour le nouveau repas.'
    :'Copies non créées : '+(error.body?.error??error.message));}
  finally{button.disabled=false;}
});

$('#copy-calendar-week').addEventListener('click',()=>recipePlanning.copyPeriod(state.calendarWeekStart,7));
$('#previous-week').addEventListener('click', () => { state.calendarWeekStart = addDays(state.calendarWeekStart, -7); refreshCalendar(); });
$('#next-week').addEventListener('click', () => { state.calendarWeekStart = addDays(state.calendarWeekStart, 7); refreshCalendar(); });
$('#current-week').addEventListener('click', () => { state.calendarWeekStart = mondayOf(localDateValue()); refreshCalendar(); });
$('#manage-profiles').addEventListener('click', () => setView('profiles'));
$('#add-planned-item').addEventListener('click', () => {
  const items = currentFormAmounts(); items[Math.max(-1, ...Object.keys(items).map(Number)) + 1] = { recipeId: '', role:'main', categoryId:'main', amounts: {} }; renderPlannedItems(items);
});
$('#recalculate-portions').addEventListener('click', event => {
  const form=$('#meal-form');
  const items=currentFormAmounts();
  if(!form.elements.isOccasion.checked&&usesIndividualServicePreview(items,state.recipes,form.elements.slot.value)){
    form.elements.adaptComposition.checked=true;
  }
  if(form.elements.adaptComposition.checked) void saveMeal(event,{preview:true});
  else renderPlannedItems(items,{autoSuggest:true,preserveSaved:true});
});
$('#close-meal-dialog').addEventListener('click', () => $('#meal-dialog').close());
$('#cancel-meal').addEventListener('click', () => $('#meal-dialog').close());
$('#delete-meal').addEventListener('click', async () => {
  if (!state.calendarMealId || !state.household) return;
  try {
    await api(`/api/planning/meals/${state.calendarMealId}?householdId=${encodeURIComponent(state.household.id)}`, { method: 'DELETE' });
    $('#meal-dialog').close(); await Promise.all([refreshCalendar(),refreshDashboard()]);
  } catch (error) { showMessage($('#meal-message'), `Suppression impossible : ${error.body?.error ?? error.message}`); }
});
for (const field of ['mealDate', 'slot']) {
  $('#meal-form').elements[field].addEventListener('change', () => {renderPlannedItems(currentFormAmounts(), { autoSuggest: true });updateMealType();if(field==='mealDate')void refreshMealEditorStock();});
}

$('#meal-form').addEventListener('invalid', (event) => {
  const field = event.target.getAttribute('aria-label')
    ?? event.target.closest('label')?.textContent?.trim()
    ?? 'un champ obligatoire';
  showMessage($('#meal-message'), `Vérifie « ${field} » avant d’enregistrer le repas.`);
}, true);

function displayPortionWarnings(warnings=[],output=$('#calendar-portion-message')) {
  if(!output)return;
  const messages=new Set();
  for(const warning of warnings){
    if(warning.code==='individual-energy-deficit'){
      const name=state.people.find(person=>person.id===warning.personId)?.displayName??'Convive';
      messages.add(`${name} · ${warning.recipeName} · ${format(warning.kcal)} kcal restantes`);
    }else if(warning.code==='energy-target-exceeded'&&warning.personId){
      const name=state.people.find(person=>person.id===warning.personId)?.displayName??'Convive';
      messages.add(`${name} · ${warning.recipeName} · quantités fixes au-delà de la cible (${format(warning.kcal)} kcal)`);
    }else if(warning.code==='plate-ratio-limited'){
      const name=state.people.find(person=>person.id===warning.personId)?.displayName??'Convive';
      messages.add(`${name} · ${warning.recipeName} · proportions limitées par les plafonds, quantités fixes ou arrondis.`);
    }else if(warning.code==='cooking-factor-conflict'){
      messages.add(`${warning.recipeName} · Le coefficient de la recette a été conservé malgré un écart avec la fiche aliment.`);
    }else if(warning.code==='profile-protected-or-target-missing'){
      messages.add(`${warning.recipeName} · Quantités saisies conservées pour les profils protégés ou sans objectif daté.`);
    }else if(['different-service-attendees','multiple-main-items-or-missing-service'].includes(warning.code)){
      messages.add(`${warning.recipeName} · Quantités saisies conservées. Vérifie les plats et les convives des différents services.`);
    }
  }
  output.textContent=[...messages].join(' ');
}
function renderCompositionPreview(meal) {
  const panel=$('#meal-composition-preview');
  if(!panel)return;
  const title=document.createElement('h4');title.textContent='Portions calculées';
  const notice=document.createElement('p');notice.textContent='Enregistre le repas pour appliquer cet aperçu. Poids de service arrondis aux 5 g inférieurs ; ingrédients et calories calculés sur les quantités exactes.';
  const people=new Map();
  for(const item of meal.items){
    const recipe=item.recipe;
    const origin=recipe.choiceOrigin;
    const part=origin?.part??recipe.servingPart??'main';
    for(const {personId,quantity} of item.amounts){
      if(!people.has(personId))people.set(personId,[]);
      const row=document.createElement('li');
      const kcal=recipe.nutrition.perYieldUnit.energyKcal;
      const label=origin?.adaptedFrom?({main:'Plat principal',starch:'Féculents',vegetables:'Garniture'}[part]??recipe.name):recipe.name;
      row.textContent=label+' · '+formatServicePortion(recipe,quantity)+(kcal==null?'':' · '+format(quantity*kcal)+' kcal');
      if(origin?.adaptedFrom&&recipe.yield.amount>0){
        const ingredients=document.createElement('small');
        const factor=quantity/recipe.yield.amount;
        ingredients.textContent=recipe.lines.map(line=>`${line.foodName} : ${formatQty(line.quantity*factor)} ${servingUnitLabel(line.unitId)}`).join(' ; ');
        row.append(document.createElement('br'),ingredients);
      }
      people.get(personId).push(row);
    }
  }
  const blocks=[];
  for(const [personId,rows] of people){
    const heading=document.createElement('h5');heading.textContent=state.people.find(entry=>entry.id===personId)?.displayName??'Convive';
    const list=document.createElement('ul');list.append(...rows);blocks.push(heading,list);
  }
  const warnings=document.createElement('p');displayPortionWarnings(meal.portionWarnings,warnings);
  panel.replaceChildren(title,notice,...blocks,warnings);
  panel.scrollIntoView({block:'nearest'});
}
let lastCompositionPreview=null;
async function saveMeal(event,{preview=false}={}) {
  event.preventDefault();
  const form = $('#meal-form');
  if (!form.reportValidity()) {
    const invalid = form.querySelector(':invalid');
    if (invalid) {
      const field = invalid.getAttribute('aria-label') ?? invalid.closest('label')?.textContent?.trim() ?? 'un champ obligatoire';
      showMessage($('#meal-message'), `Vérifie « ${field} » avant d’enregistrer le repas.`);
      invalid.focus();
    }
    return;
  }
  const message = $('#meal-message');
  if (!state.household) {
    showMessage(message, 'Le foyer n’est pas chargé. Recharge la page puis réessaie.');
    message.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const attendeeIds = $$('#meal-attendees input:checked').map((input) => input.value);
  const isOccasion=form.elements.isOccasion.checked;
  const occasionEnergy=isOccasion?$$('#occasion-energy input').map(input=>({personId:input.dataset.personId,kcal:Number(input.value)})):[];
  const rows = $$('.planned-item-editor', $('#planned-items'));
  const items = isOccasion ? [] : rows.flatMap((row) => {
    const categoryId=$('select[name="role"]',row).value;
    const role=row.dataset?.role??(categoryId==='main'?'main':mealAdditionById(categoryId)?mealAdditionRole(categoryId):'accompaniment');
    if (role==='main' || row.dataset.linkedRecipeId) {
      const amounts=$$('input[data-person-id]', row).map(input=>({personId:input.dataset.personId,quantity:Number(servingInputValue(input))}));
      const recipeId=$('select[name="recipeId"]',row).value;
      return recipeId?[{recipeId,role,categoryId,amounts}]:[];
    }
    const byRecipe = new Map();
    $$('.beverage-person', row).forEach((personRow) => {
      const recipeId = $('select[data-person-recipe]', personRow).value;
      if (!recipeId) return;
      const quantity = Number(servingInputValue($('input[data-person-id]', personRow)));
      if (!Number.isFinite(quantity) || quantity <= 0) return;
      const amounts = byRecipe.get(recipeId) ?? [];
      amounts.push({ personId: personRow.dataset.personId, quantity });
      byRecipe.set(recipeId, amounts);
    });
    return [...byRecipe].map(([recipeId, amounts]) => ({ recipeId, role, categoryId, amounts }));
  });
  if (!attendeeIds.length) { showMessage($('#meal-message'), 'Sélectionne les personnes présentes pour ce repas.'); return; }
  if(!isOccasion && (!items.length || items.some((item) => !item.recipeId))) { showMessage($('#meal-message'), 'Choisis au moins une recette pour ce repas.'); return; }
  if(isOccasion && (!form.elements.occasionTitle.value.trim() || occasionEnergy.length!==attendeeIds.length || occasionEnergy.some(entry=>!Number.isFinite(entry.kcal)||entry.kcal<0))){showMessage($('#meal-message'),'Indique le nom de l’occasion et une estimation kcal pour chaque personne présente.');return;}
  if (items.some(item => item.amounts.some(amount => !Number.isFinite(amount.quantity) || amount.quantity < 0))) {
    showMessage($('#meal-message'), 'Indique une quantité positive ou 0 si la personne ne prend pas de cette recette.');
    return;
  }
  if (!isOccasion && !items.some(item => item.amounts.some(amount => amount.quantity > 0))) {
    showMessage($('#meal-message'), 'Indique au moins une portion servie pour enregistrer ce repas.');
    return;
  }
  const submitButton = $('#save-meal');
  const originalLabel = submitButton.textContent;
  submitButton.disabled = true;
  submitButton.textContent = preview?'Calcul…':'Enregistrement…';
  const payload = { householdId: state.household.id,...(state.planningFromCatalogue?{requireEmptySlot:true}:{}), mealDate: form.elements.mealDate.value, slot: form.elements.slot.value, notes: form.elements.notes.value, attendeeIds, items, isOccasion, ...(form.elements.adaptComposition?.checked?{adaptComposition:true}:{}), occasionTitle:form.elements.occasionTitle.value, occasionEnergy };
  const inputFingerprint=JSON.stringify([state.calendarMealId,payload]);
  try {
    if(preview){
      const {meal}=await api('/api/planning/composition-preview',{method:'POST',
        body:JSON.stringify({...payload,mealId:state.calendarMealId})});
      lastCompositionPreview={inputFingerprint,token:meal.compositionToken};
      renderCompositionPreview(meal);
      return;
    }
    if(state.planningFromCatalogue){
      const targets=state.planningTargets?.length>1?state.planningTargets:[{date:payload.mealDate,slot:payload.slot}],selection={householdId:state.household.id,meal:payload,targets},fingerprint=JSON.stringify(selection);
      if(state.planningRequest?.fingerprint!==fingerprint)state.planningRequest={fingerprint,requestId:newProductionRequestId()};
      await api('/api/planning/selection',{method:'POST',body:JSON.stringify({...selection,requestId:state.planningRequest.requestId})});
      showMessage($('#recipe-list-message'),targets.length+' repas ajouté(s) au planning : '+targets.map(t=>displayDate(t.date)+' · '+slotLabels[t.slot]).join(' ; ')+'.',true);
    }else {
      if(payload.adaptComposition && lastCompositionPreview?.inputFingerprint===inputFingerprint){
        payload.compositionToken=lastCompositionPreview.token;
      }
      const result=await api(state.calendarMealId ? `/api/planning/meals/${state.calendarMealId}` : '/api/planning/meals', {method:state.calendarMealId?'PUT':'POST',body:JSON.stringify(payload)});
      if(payload.adaptComposition) displayPortionWarnings(result?.meal?.portionWarnings);
    }
    state.planningFromCatalogue=false;$('#meal-dialog').close(); await Promise.all([refreshCalendar(),refreshDashboard()]);
  } catch (error) {
    showMessage(message,error.body?.error==='planning-slot-unavailable'?'Un créneau sélectionné vient d’être occupé. Ferme ce formulaire et choisis des créneaux libres avec Planifier. Aucun repas de cette sélection n’a été ajouté ni écrasé.'
      :error.body?.error==='composition-preview-stale'?'La composition a changé depuis l’aperçu. Recalcule les portions avant d’enregistrer.'
      :error.body?.warnings?.some(warning=>warning.code==='missing-conversion-or-energy')
        ?'Une conversion ou une valeur calorique manque sur la recette. Les portions enregistrées sont conservées.'
      :error.body?.error==='incompatible-portion-rules'?'Les quantités minimales ou fixes ne tiennent pas dans les plafonds. Le repas enregistré est conservé.':error.body?.error==='recipe-archived'?'Une recette a été archivée. Choisis une autre recette.'
      :`Enregistrement impossible : ${error.body?.error ?? error.message}`);
    message.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = originalLabel;
  }
}

$('#meal-form').addEventListener('submit', saveMeal);
$('#meal-form').addEventListener('input',()=>$('#meal-composition-preview')?.replaceChildren());
$('#save-meal').addEventListener('click', saveMeal);
$('#meal-form').elements.isOccasion.addEventListener('change',updateMealType);


// Refresh only when the date changes, rather than rebuilding the agenda every minute.
let agendaDay=localDateValue();
setInterval(()=>{
  const today=localDateValue();if(today===agendaDay||document.hidden)return;
  if(state.household&&!$('#calendar-view').classList.contains('hidden')&&!document.querySelector('dialog[open]')
    &&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){agendaDay=today;void refreshCalendar();}
},60000);

let bulkPortioningRequest=null,bulkPortioningBusy=false;
$('#bulk-portioning-dialog').addEventListener('cancel',event=>{if(bulkPortioningBusy)event.preventDefault();});
function resetBulkPortioningPreview() {
  bulkPortioningRequest=null;
  $('#bulk-portioning-preview').replaceChildren();
  $('#bulk-portioning-message').textContent='';
  $('#apply-bulk-portioning').disabled=true;
}

$('#open-bulk-portioning').addEventListener('click',()=>{
  const dialog=$('#bulk-portioning-dialog'), list=$('#bulk-portioning-recipes');
  resetBulkPortioningPreview();
  $('#bulk-portioning-mode').value='';
  list.replaceChildren(...filteredRecipeRows().map(recipe=>{
    const row=document.createElement('label'), box=document.createElement('input');
    box.type='checkbox';box.dataset.recipeId=recipe.id;box.dataset.recipeVersion=String(recipe.version);
    row.append(box,document.createTextNode(recipe.name+' · '+recipePortioningLabels[recipePortioningMode(recipe)]));
    return row;
  }));
  dialog.showModal();
});
$('#bulk-portioning-form').addEventListener('change',resetBulkPortioningPreview);

function renderBulkPortioningPreview(rows) {
  const list=document.createElement('ul');
  const conflicts={
    'counted-yield-required':'rendement en pièces ou tranches à renseigner',
    'starch-ingredients-required':'féculents à affecter',
    'vegetable-ingredients-required':'légumes à affecter',
    'invalid-serving-parts':'répartition incompatible avec ce mode',
    'invalid-portion-rule-reference':'une règle proportionnelle relie deux services distincts',
    'serving-weight-conversion-required':'équivalence en grammes manquante',
    'recipe-version-conflict':'fiche modifiée depuis la sélection',
    'recipe-not-found':'fiche indisponible',
  };
  const labels={main:'Plat ou protéines',starch:'Féculents',vegetables:'Légumes'};
  for(const entry of rows){
    const row=document.createElement('li');
    const title=document.createElement('strong');
    title.textContent=(entry.name??entry.recipeId)+' · '+(recipePortioningLabels[entry.current]??'')+' → '+recipePortioningLabels[entry.mode];
    row.append(title);
    if(entry.conflict||entry.unchanged||entry.versioned){
      const note=document.createElement('p');
      note.textContent=entry.conflict?(conflicts[entry.conflict]??entry.conflict):entry.unchanged?'Mode déjà utilisé.':'Nouvelle version de la recette. Les menus et lots existants gardent leur version.';
      row.append(note);
    }
    if(entry.servingWeights&&Object.keys(entry.servingWeights).length){
      const weights=document.createElement('p');
      weights.textContent=Object.entries(entry.servingWeights).map(([part,grams])=>labels[part]+' · '+formatQty(grams)+' g').join(', ');
      row.append(weights);
    }
    if(entry.assignments?.length){
      const details=document.createElement('p');
      details.textContent=entry.assignments.map(line=>(line.name??'Préparation liée')+' · '+labels[line.part]).join(', ');
      row.append(details);
    }
    list.append(row);
  }
  $('#bulk-portioning-preview').replaceChildren(list);
}

async function submitBulkPortioning(apply) {
  const button=$(apply?'#apply-bulk-portioning':'#preview-bulk-portioning');
  const message=$('#bulk-portioning-message'),dialog=$('#bulk-portioning-dialog');
  if(bulkPortioningBusy||(apply&&!bulkPortioningRequest))return;
  const mode=$('#bulk-portioning-mode').value;
  const changes=$$('#bulk-portioning-recipes input:checked').map(input=>({
    recipeId:input.dataset.recipeId,version:Number(input.dataset.recipeVersion),mode,
  }));
  const payload=apply?bulkPortioningRequest:{householdId:state.household.id,changes};
  if(!apply&&(!mode||!changes.length||changes.length>60)){
    message.textContent='Choisis un mode et sélectionne entre 1 et 60 recettes.';
    return;
  }
  if(!apply)resetBulkPortioningPreview();
  const controls=[...$('#bulk-portioning-form').elements].filter(control=>!control.disabled);
  for(const control of controls)control.disabled=true;
  message.textContent=apply?'Enregistrement…':'Vérification…';
  let canApply=false;bulkPortioningBusy=true;
  try{
    const result=await api('/api/recipes/portioning-bulk',{method:'POST',body:JSON.stringify(payload)});
    if(apply){
      dialog.close();
      await refreshRecipes();
      showMessage($('#recipe-list-message'),result.results.length+' recette(s) actualisée(s).',true);
    }else{
      renderBulkPortioningPreview(result.preview);
      canApply=Boolean(result.token&&result.preview.some(row=>!row.unchanged));
      if(canApply)bulkPortioningRequest={...payload,token:result.token};
      message.textContent=result.preview.some(row=>row.conflict)
        ?'Retire les fiches en conflit ou corrige-les avant de valider.'
        :canApply?'Vérifie les changements avant d’appliquer.':'Toutes les fiches ont déjà ce mode.';
    }
  }catch(error){
    if(error.body?.preview)renderBulkPortioningPreview(error.body.preview);
    message.textContent=error.body?.error==='bulk-portioning-preview-stale'
      ?'Une fiche a changé. Ferme la fenêtre et recharge la bibliothèque.'
      :'Modification impossible. Vérifie les fiches et relance l’aperçu.';
    bulkPortioningRequest=null;
  }finally{
    for(const control of controls)control.disabled=false;
    bulkPortioningBusy=false;
    button.disabled=apply;
    $('#apply-bulk-portioning').disabled=!canApply;
  }
}

$('#preview-bulk-portioning').addEventListener('click',()=>submitBulkPortioning(false));
$('#apply-bulk-portioning').addEventListener('click',()=>submitBulkPortioning(true));
