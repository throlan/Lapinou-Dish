import {bulkPortioning} from './bulk-portioning.mjs';
import {recipeRequirements} from './recipe-ingredients.mjs';
import {listHomeConsumption,readHomeConsumption,readHomeConsumptionDay,saveHomeConsumption,saveHomeConsumptionDay} from './home-consumption.mjs';
import {validateAutomaticProfile,saveAutomaticProfile,validateActivity,saveActivity,readAutomaticActivity,recalculateAutomatic,refreshAutomaticHousehold,parisToday} from './automatic-profile.mjs';
import {recipeReplacementRoutes} from './recipe-replacements.mjs';
import {validateNutritionTarget,addNutritionTarget} from './nutrition-targets.mjs';
import {planningCookingRoutes} from './planning-cooking.mjs';
import {validatePlanningCopy,previewPlanningCopy,copyPlanningPeriod,addPlanningSelection,addPlanningDay,previewPlanningDay} from './planning-copy.mjs';
import {recipeChoiceRoutes} from './recipe-choices.mjs';
import {communityRoutes} from './community.mjs';
import {accountGateway} from './accounts.mjs';
import { readServingCaps, saveServingCaps, validatePersonServingCap, savePersonServingCap } from './serving-cap-settings.mjs';
import { listCatalogueProposals } from './catalogue-review.mjs';
import {listCatalogueEstimates} from './catalogue-estimates.mjs';
import {readCatalogueReviewExclusions,saveCatalogueReviewExclusions} from './catalogue-review-exclusions.mjs';
import {countPreparationStock,validatePreparationCount} from './preparation-stock.mjs';
import {deleteExtraProduction,listExtraProductions,saveExtraProduction,validateExtraProduction} from './extra-productions.mjs';
import {listShoppingPreferences,saveShoppingPreference,validateShoppingPreference} from './shopping-products.mjs';
import { createServer } from 'node:http';
import { setMealPrepared } from './meal-preparation.mjs';
import { listFoodStores, saveFoodStores, validateFoodStores } from './food-stores.mjs';
import {readFoodShoppingSettings,saveFoodShoppingSettings,validateFoodShoppingSettings} from './food-shopping-settings.mjs';
import { exportToHomeAssistant } from './home-assistant-shopping.mjs';
import { deletePurchaseUnit,listPurchaseUnits,savePurchaseUnit,validatePurchaseUnit } from './purchase-units.mjs';
import { previewDailyRebalance, applyDailyRebalance } from './daily-rebalance.mjs';
import { readMealSettings, saveMealSettings, readPlateSettings, savePlateSettings } from './meal-settings.mjs';
import {readRecipeCategories,saveRecipeCategories} from './recipe-categories.mjs';
import { readMealAdditions, saveMealAdditions } from './meal-additions.mjs';
import { readProductionTypes, saveProductionTypes } from './production-types.mjs';
import { readProteinSettings, saveProteinSettings } from './protein-settings.mjs';
import { deleteFoodYieldConversion,listFoodYieldConversions,saveFoodYieldConversion,validateFoodYieldConversion } from './food-yield-conversions.mjs';
import { deleteSavingPlan, getEnergyReserveOverview, saveSavingPlan, validateSavingPlan } from './energy-reserve.mjs';
import { countProductInventory, listIngredientStock, recordPurchaseReceipt, saveIngredientStock, validateIngredientStock, validateProductCount, validatePurchaseReceipt } from './ingredient-stock.mjs';
import { randomUUID } from 'node:crypto';
import { bulkEditFoods, createFood, deleteFood, deleteFoods, fillMissingNutritionFromExternal, getFood, listCookingFactorConflicts, listFoodRecipeUsage, updateFood, validateBulkFoodEdit, validateFoodInput } from './foods.mjs';
import { exportFoodCatalog } from './food-export.mjs';
import { getOpenFoodFactsProduct, searchOpenFoodFacts } from './open-food-facts.mjs';
import { createRecipe, deleteRecipe, listRecipes, readRecipe, updateRecipe, updateRecipeSettings, validateRecipeInput, validateRecipeSettings, validateRecipeDeletion } from './recipes.mjs';
import { listImportDrafts, saveImportDrafts } from './recipe-imports.mjs';
import { extractRecipeWithOpenAI } from './openai-recipe-import.mjs';
import { generateRecipeImage, inspectRecipeImageStorage, readRecipeImage, removeRecipeImage, saveRecipeImage, validateRecipeImageUpload } from './recipe-images.mjs';
import { retrieveInstagramCaption, instagramPostUrl } from './instagram-caption.mjs';
import { addProfileHistory, addWeightEntry, addWeightGoal, createPerson, listPeople, listBreakfastDrinks, saveBreakfastDrink, validatePersonInput, validateProfileHistoryInput, validateWeightGoalInput, validateWeightInput } from './people.mjs';
import { deletePlannedMeal, duplicatePlannedMeal, listPlannedMeals, listPlannedRecipeIds, savePlannedMeal, validateMealDuplication, validatePlannedMeal } from './planning.mjs';
import { addStockLot, cancelStockLot, completeRoutine, deleteOrderLink, getRoutineSettings, listOrderLinks, listPreparationsToMake, listShoppingRequirements, listStock, saveOrderLink, saveRoutineSettings, saveShoppingLineState, validateOrderLinkInput, validateProductionInput, validateRoutineSettings, validateShoppingLineState } from './household-planning.mjs';
import { parseRecipeArchive, parseRecipeText } from '../domain/recipe-import.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import packageInfo from '../../package.json' with { type: 'json' };
import { fileURLToPath } from 'node:url';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web');
const staticFiles = new Map([
  ['/food-editor-dialog.js', ['food-editor-dialog.js', 'text/javascript; charset=utf-8']],
  ['/food-editor-dialog.css', ['food-editor-dialog.css', 'text/css; charset=utf-8']],
  ['/recipe-editor-dialog.js', ['recipe-editor-dialog.js', 'text/javascript; charset=utf-8']],
  ['/recipe-editor-dialog.css', ['recipe-editor-dialog.css', 'text/css; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/recipe-directory-refresh.css', ['recipe-directory-refresh.css', 'text/css; charset=utf-8']],
  ['/planning-periods.js', ['planning-periods.js', 'text/javascript; charset=utf-8']],
  ['/recipe-planning.js', ['recipe-planning.js', 'text/javascript; charset=utf-8']],
  ['/recipe-planning.css', ['recipe-planning.css', 'text/css; charset=utf-8']],
  ['/recipe-replacements.js', ['recipe-replacements.js', 'text/javascript; charset=utf-8']],
  ['/recipe-choices.js', ['recipe-choices.js', 'text/javascript; charset=utf-8']],
  ['/recipe-choices.css', ['recipe-choices.css', 'text/css; charset=utf-8']],
  ['/recipe-permissions.js', ['recipe-permissions.js', 'text/javascript; charset=utf-8']],
  ['/recipe-method.js', ['../src/domain/recipe-method.mjs', 'text/javascript; charset=utf-8']],
  ['/recipe-method-editor.js', ['recipe-method-editor.js', 'text/javascript; charset=utf-8']],
  ['/cooking-method-view.js', ['cooking-method-view.js', 'text/javascript; charset=utf-8']],
  ['/recipe-reviews.js', ['recipe-reviews.js', 'text/javascript; charset=utf-8']],
  ['/accounts-ui.js', ['accounts-ui.js', 'text/javascript; charset=utf-8']],
  ['/guided-nutrition-ui.js', ['guided-nutrition-ui.js', 'text/javascript; charset=utf-8']],
  ['/nutrition-recommendations.js', ['nutrition-recommendations.js', 'text/javascript; charset=utf-8']],
  ['/day-meals.js', ['day-meals.js', 'text/javascript; charset=utf-8']],
  ['/main-dish-cap.js', ['main-dish-cap.js', 'text/javascript; charset=utf-8']],
  ['/automatic-profile-ui.js', ['automatic-profile-ui.js', 'text/javascript; charset=utf-8']],
  ['/automatic-nutrition.js', ['automatic-nutrition.js', 'text/javascript; charset=utf-8']],
  ['/activity-model.js', ['activity-model.js', 'text/javascript; charset=utf-8']],
  ['/nutrition-goals.js', ['nutrition-goals.js', 'text/javascript; charset=utf-8']],
  ['/profile-dates.js', ['profile-dates.js', 'text/javascript; charset=utf-8']],
  ['/api-client.js', ['api-client.js', 'text/javascript; charset=utf-8']],
  ['/preparation-stock-filters.js', ['preparation-stock-filters.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/food-corrections.js', ['food-corrections.js', 'text/javascript; charset=utf-8']],
  ['/food-pagination.js', ['food-pagination.js', 'text/javascript; charset=utf-8']],
  ['/catalogue-review.js', ['catalogue-review.js', 'text/javascript; charset=utf-8']],
  ['/portion-planner.js', ['portion-planner.js', 'text/javascript; charset=utf-8']],
  ['/individual-services.js', ['individual-services.js', 'text/javascript; charset=utf-8']],
  ['/serving-quantities.js', ['serving-quantities.js', 'text/javascript; charset=utf-8']],
  ['/serving-compensation.js', ['serving-compensation.js', 'text/javascript; charset=utf-8']],
  ['/shopping-preferences.js', ['shopping-preferences.js', 'text/javascript; charset=utf-8']],
  ['/meal-config.js', ['meal-config.js', 'text/javascript; charset=utf-8']],
  ['/preparation-weeks.js', ['preparation-weeks.js', 'text/javascript; charset=utf-8']],
  ['/cooking-sheet.js', ['cooking-sheet.js', 'text/javascript; charset=utf-8']],
  ['/cooking-quantities.js', ['cooking-quantities.js', 'text/javascript; charset=utf-8']],
  ['/cooking-instagram.js', ['cooking-instagram.js', 'text/javascript; charset=utf-8']],
  ['/recipe-categories.js', ['recipe-categories.js', 'text/javascript; charset=utf-8']],
  ['/recipe-directory.js', ['recipe-directory.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/editorial.css', ['editorial.css', 'text/css; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json; charset=utf-8']],
  ['/install-app.js', ['install-app.js', 'text/javascript; charset=utf-8']],
  ['/icons/app-192.png', ['icons/app-192.png', 'image/png']],
  ['/icons/app-512.png', ['icons/app-512.png', 'image/png']],
  ['/icons/app-maskable-512.png', ['icons/app-maskable-512.png', 'image/png']],
  ['/icons/apple-touch-icon.png', ['icons/apple-touch-icon.png', 'image/png']],
  ['/icons/favicon-32.png', ['icons/favicon-32.png', 'image/png']],
]);

export function createApp(pool, { appPassword, recipeAI = {} } = {}) {
  return createServer((request,response)=>accountGateway(request,response,pool,appPassword,(req,res,scoped)=>handleRoutes(req,res,scoped,recipeAI),communityRoutes));
}

const activeRecipeImports = new Set();
const activeImageGenerations = new Set();

export async function handleRequest(request,response,pool,appPassword=null,recipeAI={}){
  if(appPassword&&!request.account)return accountGateway(request,response,pool,appPassword,(req,res,scoped)=>handleRoutes(req,res,scoped,recipeAI),communityRoutes);
  return handleRoutes(request,response,pool,recipeAI);
}

async function handleRoutes(request,response,pool,recipeAI={}) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const staticFile = staticFiles.get(url.pathname);
    if (request.method === 'GET' && staticFile) {
      try {
        const contents = await readFile(path.join(webRoot, staticFile[0]));
        response.setHeader('Content-Type', staticFile[1]);
        response.setHeader('Cache-Control', 'no-store, max-age=0, no-transform');
        response.writeHead(200);
        return response.end(url.pathname === '/'
          ? contents.toString('utf8').replace('{{APP_VERSION}}', packageInfo.version)
          : contents);
      } catch {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        return send(response, 500, { error: 'page-unavailable' });
      }
    }
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'same-origin');

    if (request.method === 'GET' && url.pathname === '/api/health') {
      try {
        await pool.query('SELECT 1');
        return send(response, 200, { status: 'ok' });
      } catch {
        return send(response, 503, { status: 'database-unavailable' });
      }
    }

    if ((url.pathname === '/api/planning/rebalance-preview' && request.method==='GET') || (url.pathname === '/api/planning/rebalance' && request.method==='POST')) {
      const body=request.method==='POST'?await readJson(request):null;
      if(body?.error)return send(response,body.status ?? 400,{error:body.error});
      const householdId=body?.value?.householdId ?? url.searchParams.get('householdId'),date=body?.value?.date ?? url.searchParams.get('date');
      if(!isUuid(householdId) || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date ?? '') || !Number.isFinite(Date.parse(date+'T00:00:00Z')) || new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)return send(response,400,{error:'invalid-rebalance-request'});
      if(request.method==='POST' && !/^[0-9a-f]{64}$/.test(body.value?.token ?? ''))return send(response,400,{error:'invalid-rebalance-request'});
      try {
        const result=request.method==='GET'?await previewDailyRebalance(pool,householdId,date):await applyDailyRebalance(pool,householdId,date,body.value.token);
        return send(response,result.error?409:200,result);
      }catch{return send(response,500,{error:'daily-rebalance-failed'});}
    }
    if (['/api/meal-settings','/api/plate-settings','/api/protein-settings','/api/serving-caps'].includes(url.pathname) && ['GET','PUT'].includes(request.method)) {
      const body=request.method === 'PUT' ? await readJson(request) : null;
      if(body?.error) return send(response,body.status ?? 400,{error:body.error});
      const householdId=request.method === 'PUT' ? body.value?.householdId : url.searchParams.get('householdId');
      if(!isUuid(householdId)) return send(response,400,{error:'invalid-household-id'});
      try {
        const readSettings=url.pathname==='/api/serving-caps'?readServingCaps:url.pathname==='/api/protein-settings'?readProteinSettings:url.pathname==='/api/plate-settings'?readPlateSettings:readMealSettings;
        const saveSettings=url.pathname==='/api/serving-caps'?saveServingCaps:url.pathname==='/api/protein-settings'?saveProteinSettings:url.pathname==='/api/plate-settings'?savePlateSettings:saveMealSettings;
        const result=request.method === 'GET' ? await readSettings(pool,householdId)
          : url.pathname==='/api/serving-caps' ? await saveServingCaps(pool,householdId,body.value?.caps,body.value?.commonProteinG)
          : await saveSettings(pool,householdId,url.pathname==='/api/protein-settings'?body.value?.targets:body.value?.ratios);
        if(!result || result.error === 'household-not-found') return send(response,404,{error:'household-not-found'});
        return send(response,result.error ? 400 : 200,result);
      } catch { return send(response,500,{error:'meal-settings-failed'}); }
    }
    if(url.pathname==='/api/recipe-categories'&&['GET','PUT'].includes(request.method)){
      const body=request.method==='PUT'?await readJson(request):null;
      if(body?.error)return send(response,body.status??400,{error:body.error});
      const householdId=request.method==='PUT'?body.value?.householdId:url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{
        const result=request.method==='GET'?await readRecipeCategories(pool,householdId):await saveRecipeCategories(pool,householdId,body.value?.categories);
        if(!result||result.error==='household-not-found')return send(response,404,{error:'household-not-found'});
        return send(response,result.error==='recipe-category-in-use'?409:result.error?400:200,result);
      }catch{return send(response,500,{error:'recipe-categories-failed'});}
    }
    if(url.pathname==='/api/meal-additions'&&['GET','PUT'].includes(request.method)){
      const body=request.method==='PUT'?await readJson(request):null;
      if(body?.error)return send(response,body.status??400,{error:body.error});
      const householdId=request.method==='PUT'?body.value?.householdId:url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{
        const result=request.method==='GET'?await readMealAdditions(pool,householdId):await saveMealAdditions(pool,householdId,body.value?.additions);
        if(!result||result.error==='household-not-found')return send(response,404,{error:'household-not-found'});
        return send(response,result.error?400:200,result);
      }catch{return send(response,500,{error:'meal-additions-failed'});}
    }
    if(url.pathname==='/api/production-types'&&['GET','PUT'].includes(request.method)){
      const body=request.method==='PUT'?await readJson(request):null;
      if(body?.error)return send(response,body.status??400,{error:body.error});
      const householdId=request.method==='PUT'?body.value?.householdId:url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{
        const result=request.method==='GET'?await readProductionTypes(pool,householdId):await saveProductionTypes(pool,householdId,body.value?.productionTypes);
        if(!result||result.error==='household-not-found')return send(response,404,{error:'household-not-found'});
        return send(response,result.error?409:200,result);
      }catch{return send(response,500,{error:'production-types-failed'});}
    }
    if(url.pathname==='/api/household-food-yields'&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,{conversions:await listFoodYieldConversions(pool,householdId)});}
      catch{return send(response,500,{error:'food-yields-read-failed'});}
    }
    if(url.pathname==='/api/household-food-yields'&&request.method==='PUT'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateFoodYieldConversion(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{const conversion=await saveFoodYieldConversion(pool,validation.data);return conversion?.error?send(response,404,conversion):send(response,200,{conversion});}
      catch(error){return send(response,error.code==='23505'?409:500,{error:error.code==='23505'?'food-yield-already-defined':'food-yield-save-failed'});}
    }
    if(url.pathname==='/api/household-food-yields'&&request.method==='DELETE'){
      const householdId=url.searchParams.get('householdId'),id=url.searchParams.get('id');
      if(!isUuid(householdId)||!isUuid(id))return send(response,400,{error:'invalid-food-yield-id'});
      try{return await deleteFoodYieldConversion(pool,householdId,id)?send(response,200,{deleted:true}):send(response,404,{error:'food-yield-not-found'});}
      catch{return send(response,500,{error:'food-yield-delete-failed'});}
    }
    if (url.pathname === '/api/energy-reserve' && request.method === 'GET') {
      const householdId=url.searchParams.get('householdId'),asOf=url.searchParams.get('asOf');
      if(!isUuid(householdId) || !isValidDate(asOf)) return send(response,400,{error:'invalid-energy-reserve-query'});
      try { const result=await getEnergyReserveOverview(pool,householdId,asOf);return send(response,result.error?400:200,result); }
      catch { return send(response,500,{error:'energy-reserve-read-failed'}); }
    }
    if (url.pathname === '/api/energy-reserve/plans' && request.method === 'POST') {
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateSavingPlan(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try { const result=await saveSavingPlan(pool,validation.data);return send(response,result.error?400:201,result); }
      catch { return send(response,500,{error:'saving-plan-save-failed'}); }
    }
    const savingPlanId=url.pathname.match(/^\/api\/energy-reserve\/plans\/([0-9a-f-]{36})$/i)?.[1];
    if(savingPlanId && request.method==='DELETE') {
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try { return await deleteSavingPlan(pool,householdId,savingPlanId)?send(response,200,{deleted:true}):send(response,404,{error:'saving-plan-not-found'}); }
      catch { return send(response,500,{error:'saving-plan-delete-failed'}); }
    }
    if (request.method === 'GET' && url.pathname === '/api/households') {
      try {
        const result = await pool.query('SELECT id, name FROM households ORDER BY created_at');
        return send(response, 200, { households: result.rows });
      } catch {
        return send(response, 500, { error: 'household-list-failed' });
      }
    }
    if (request.method === 'POST' && url.pathname === '/api/households') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const name = body.value?.name;
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) return send(response, 400, { error: 'invalid-household-name' });
      try {
        const result = await pool.query('INSERT INTO households (id, name) VALUES ($1, $2) RETURNING id, name', [randomUUID(), name.trim()]);
        return send(response, 201, { household: result.rows[0] });
      } catch {
        return send(response, 500, { error: 'household-create-failed' });
      }
    }

    if (request.method === 'GET' && url.pathname === '/api/people') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try { await refreshAutomaticHousehold(pool,householdId);return send(response, 200, { people: await listPeople(pool, householdId) }); }
      catch { return send(response, 500, { error: 'people-list-failed' }); }
    }
    if (request.method === 'POST' && url.pathname === '/api/people') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      if (!isUuid(body.value?.householdId)) return send(response, 400, { error: 'invalid-household-id' });
      const validation = validatePersonInput(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try { return send(response, 201, { person: await createPerson(pool, body.value.householdId, validation.data) }); }
      catch (error) { return send(response, error.code === '23505' ? 409 : 500, { error: error.code === '23505' ? 'person-already-exists' : 'person-create-failed' }); }
    }
    const automaticRead=url.pathname.match(/^\/api\/people\/([a-f0-9-]{36})\/automatic$/i);
    if(automaticRead&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{const data=await readAutomaticActivity(pool,automaticRead[1],householdId);return send(response,data?200:404,data??{error:'person-not-found'});}catch{return send(response,500,{error:'automatic-profile-read-failed'});}
    }
    const homeConsumption=url.pathname.match(/^\/api\/people\/([a-f0-9-]{36})\/home-consumption$/i);
    const wholeDayConsumption=url.pathname==='/api/planning/home-consumption';
    if((wholeDayConsumption||isUuid(homeConsumption?.[1])) && ['GET','POST'].includes(request.method)){
      const write=request.method==='POST';
      const body=write?await readJson(request):{value:Object.fromEntries(url.searchParams)};
      if(body.error)return send(response,body.status??400,{error:body.error});
      const {householdId,date,entries,selections,revision}=body.value??{};
      if(!isUuid(householdId)||!isValidDate(date)||date>parisToday())return send(response,400,{error:'invalid-home-consumption'});
      const personId=homeConsumption?.[1].toLowerCase();
      let updates;
      if(write){
        const proposed=wholeDayConsumption?entries:[{personId,selections,revision}];
        if(!Array.isArray(proposed)||!proposed.length||proposed.length>150||!proposed.every(validHomeConsumptionEntry))
          return send(response,400,{error:'invalid-home-consumption'});
        updates=proposed.map(entry=>({personId:entry.personId.toLowerCase(),revision:entry.revision?.toLowerCase()??null,
          selections:entry.selections.map(({mealId,itemId})=>({mealId:mealId.toLowerCase(),itemId:itemId.toLowerCase()}))}));
        if(new Set(updates.map(entry=>entry.personId)).size!==updates.length)return send(response,400,{error:'invalid-home-consumption'});
        if(request.account&&request.account.role!=='manager'&&updates.some(entry=>entry.personId!==request.account.personId))
          return send(response,403,{error:'household-manager-required'});
      }
      try{
        const result=wholeDayConsumption
          ? (write?await saveHomeConsumptionDay(pool,householdId,date,updates):await readHomeConsumptionDay(pool,householdId,date))
          : (write?await saveHomeConsumption(pool,householdId,personId,date,updates[0].selections,updates[0].revision)
            :await readHomeConsumption(pool,householdId,personId,date));
        return send(response,result.error==='person-not-found'?404:result.error?409:200,result);
      }catch{return send(response,500,{error:'home-consumption-unavailable'});}
    }
    const dailyMacros=url.pathname.match(/^\/api\/people\/([a-f0-9-]{36})\/daily-macros$/i);
    if(dailyMacros && isUuid(dailyMacros[1]) && ['GET','POST'].includes(request.method)){
      const body=request.method==='POST'?await readJson(request):{value:Object.fromEntries(url.searchParams)};
      if(body.error)return send(response,body.status??400,{error:body.error});
      const {householdId,date,carbohydrateG,fatG}=body.value??{};
      const validDate=typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
      if(!isUuid(householdId)||!validDate)return send(response,400,{error:'invalid-macro-date'});
      const values=[carbohydrateG,fatG];
      if(request.method==='POST'&&(date>parisToday()||values.some(value=>value!==null&&(typeof value!=='number'||!Number.isFinite(value)||value<0||value>10000))))
        return send(response,400,{error:'invalid-macro-values'});
      const personId=dailyMacros[1], params=[personId,date,householdId];
      try{
        if(request.method==='POST'){
          const found=await pool.query('SELECT 1 FROM people WHERE id=$1 AND household_id=$2',[personId,householdId]);
          if(!found.rows.length)return send(response,404,{error:'person-not-found'});
          if(values.every(value=>value===null)){
            await pool.query('DELETE FROM person_daily_macro_intake i USING people p WHERE p.id=i.person_id AND i.person_id=$1 AND i.intake_date=$2 AND p.household_id=$3',params);
          }else{
            await pool.query(`INSERT INTO person_daily_macro_intake(person_id,intake_date,carbohydrate_g,fat_g)
              SELECT id,$2::date,$4,$5 FROM people WHERE id=$1 AND household_id=$3
              ON CONFLICT(person_id,intake_date) DO UPDATE SET carbohydrate_g=excluded.carbohydrate_g,fat_g=excluded.fat_g`,[...params,...values]);
          }
        }
        const row=(await pool.query(`SELECT i.carbohydrate_g::float8 AS "carbohydrateG", i.fat_g::float8 AS "fatG"
          FROM person_daily_macro_intake i JOIN people p ON p.id=i.person_id WHERE i.person_id=$1 AND i.intake_date=$2 AND p.household_id=$3`,params)).rows[0];
        return send(response,200,{intake:row??null});
      }catch{return send(response,500,{error:'daily-macros-unavailable'});}
    }
    if(url.pathname==='/api/breakfast-drinks'&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,{drinks:await listBreakfastDrinks(pool,householdId)});}
      catch{return send(response,500,{error:'breakfast-drinks-unavailable'});}
    }
    const personAction = url.pathname.match(/^\/api\/people\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(weights|profile-history|weight-goals|nutrition-targets|automatic-profile|activity-plans|activity-sessions|serving-cap|breakfast-drink)$/i);
    if (personAction && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      if (!isUuid(body.value?.householdId)) return send(response, 400, { error: 'invalid-household-id' });
      const kind=personAction[2];
      if(kind==='breakfast-drink'){
        const id=body.value.recipeId;
        if(id!==null&&!isUuid(id))return send(response,400,{error:'invalid-breakfast-drink'});
        try{
          const result=await saveBreakfastDrink(pool,body.value.householdId,personAction[1],id);
          return send(response,result?.error?409:result?200:404,result??{error:'person-not-found'});
        }catch{return send(response,500,{error:'breakfast-drink-save-failed'});}
      }
      if(kind==='serving-cap'){
        const checked=validatePersonServingCap(body.value);if(checked.error)return send(response,400,checked);
        try{const result=await savePersonServingCap(pool,personAction[1],body.value.householdId,checked.data);return send(response,result?200:404,result??{error:'person-not-found'});}
        catch{return send(response,500,{error:'person-serving-cap-save-failed'});}
      }
      if(['automatic-profile','activity-plans','activity-sessions'].includes(kind)){
        const checked=kind==='automatic-profile'?validateAutomaticProfile(body.value):validateActivity(body.value,kind);
        if(checked.error)return send(response,400,{error:checked.error});
        try{const result=kind==='automatic-profile'?await saveAutomaticProfile(pool,personAction[1],body.value.householdId,checked.data):await saveActivity(pool,personAction[1],body.value.householdId,kind,checked.data);
          if(!result)return send(response,404,{error:'person-not-found'});if(result.error)return send(response,409,result);return send(response,201,result);
        }catch(error){return send(response,error.code==='23505'?409:500,{error:error.code==='23505'?'entry-already-exists-for-date':'automatic-profile-save-failed'});}
      }
      const isWeight = personAction[2] === 'weights';
      const isGoal = personAction[2] === 'weight-goals';
      const isNutrition=personAction[2]==='nutrition-targets';
      const validation = isNutrition?validateNutritionTarget(body.value):isWeight ? validateWeightInput(body.value) : isGoal ? validateWeightGoalInput(body.value) : validateProfileHistoryInput(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const result = isNutrition?await addNutritionTarget(pool,personAction[1],body.value.householdId,validation.data):isWeight
          ? await addWeightEntry(pool, personAction[1], body.value.householdId, validation.data)
          : isGoal ? await addWeightGoal(pool, personAction[1], body.value.householdId, validation.data)
          : await addProfileHistory(pool, personAction[1], body.value.householdId, validation.data);
        if (!result) return send(response, 404, { error: 'person-not-found' });
        return send(response, 201, { [isNutrition ? 'nutritionTargetEntry' : isWeight ? 'measurement' : isGoal ? 'weightGoalEntry' : 'profileHistoryEntry']: result });
      } catch (error) {
        if (error.code === '23505') return send(response, 409, { error: isWeight ? 'weight-entry-already-exists-for-date' : 'profile-entry-already-exists-for-date' });
        return send(response, 500, { error: isWeight ? 'weight-entry-create-failed' : isGoal ? 'weight-goal-create-failed' : 'profile-history-create-failed' });
      }
    }

    if (url.pathname === '/api/household-planning' && request.method === 'GET') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try {
        const [routines, stock, ingredients] = await Promise.all([getRoutineSettings(pool, householdId), listStock(pool, householdId), listIngredientStock(pool, householdId)]);
        return send(response, 200, { routines, stock, ingredients });
      } catch { return send(response, 500, { error: 'household-planning-read-failed' }); }
    }
    if (url.pathname === '/api/household-food-stores' && request.method === 'GET') {
      const householdId=url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,{assignments:await listFoodStores(pool,householdId)});}
      catch{return send(response,500,{error:'food-stores-read-failed'});}
    }
    if (url.pathname === '/api/household-food-stores' && request.method === 'PUT') {
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateFoodStores(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{const result=await saveFoodStores(pool,validation.data);return send(response,result.error?404:200,result);}
      catch{return send(response,500,{error:'food-stores-save-failed'});}
    }
    if(url.pathname==='/api/food-shopping-settings'&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId'),foodId=url.searchParams.get('foodId');
      if(!isUuid(householdId)||!isUuid(foodId))return send(response,400,{error:'invalid-food-shopping-settings'});
      try{return send(response,200,{settings:await readFoodShoppingSettings(pool,householdId,foodId)});}
      catch{return send(response,500,{error:'food-shopping-settings-read-failed'});}
    }
    if(url.pathname==='/api/food-shopping-settings'&&request.method==='PUT'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateFoodShoppingSettings(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{const result=await saveFoodShoppingSettings(pool,validation.data);return send(response,result.error?404:200,result);}
      catch{return send(response,500,{error:'food-shopping-settings-save-failed'});}
    }
    if (url.pathname === '/api/household-order-links' && request.method === 'GET') {
      const householdId=url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,{links:await listOrderLinks(pool,householdId)});}
      catch{return send(response,500,{error:'order-links-read-failed'});}
    }
    if (url.pathname === '/api/household-order-links' && request.method === 'POST') {
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateOrderLinkInput(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{const link=await saveOrderLink(pool,validation.data);return link?send(response,200,{link}):send(response,404,{error:'order-link-not-found'});}
      catch{return send(response,500,{error:'order-link-save-failed'});}
    }
    const orderLinkId=url.pathname.match(/^\/api\/household-order-links\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1];
    if(orderLinkId&&request.method==='DELETE'){
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return await deleteOrderLink(pool,householdId,orderLinkId)?send(response,200,{deleted:true}):send(response,404,{error:'order-link-not-found'});}
      catch{return send(response,500,{error:'order-link-delete-failed'});}
    }
    if (url.pathname === '/api/household-planning/ingredients' && request.method === 'PUT') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error:body.error });
      const validation = validateIngredientStock(body.value);
      if (validation.error) return send(response, 400, { error:validation.error });
      try {
        const result = await saveIngredientStock(pool,validation.data);
        if (result.error) return send(response,result.error === 'ingredient-stock-changed' ? 409 : 404,result);
        return send(response,200,result);
      } catch { return send(response,500,{error:'ingredient-stock-save-failed'}); }
    }
    if (url.pathname === '/api/household-planning/purchases' && request.method === 'POST') {
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validatePurchaseReceipt(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{
        const result=await recordPurchaseReceipt(pool,validation.data);
        return send(response,result.error?(result.error==='purchase-request-conflict'?409:result.error==='ingredient-conversion-missing'?422:404):201,result);
      }catch{return send(response,500,{error:'purchase-receipt-save-failed'});}
    }
    if (url.pathname === '/api/household-planning/ingredients/count' && request.method === 'PUT') {
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateProductCount(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{
        const result=await countProductInventory(pool,validation.data);
        return send(response,result.error?(result.error==='ingredient-stock-changed'?409:result.error==='ingredient-conversion-missing'?422:404):200,result);
      }catch{return send(response,500,{error:'product-count-save-failed'});}
    }
    if (url.pathname === '/api/household-planning/routines' && request.method === 'PUT') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      if (!isUuid(body.value?.householdId)) return send(response, 400, { error: 'invalid-household-id' });
      const validation = validateRoutineSettings(body.value?.routines);
      if (validation.error) return send(response, 400, { error: validation.error });
      try { return send(response, 200, { routines: await saveRoutineSettings(pool, body.value.householdId, validation.data) }); }
      catch { return send(response, 500, { error: 'household-routines-save-failed' }); }
    }
    if (url.pathname === '/api/household-planning/routines/complete' && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      if (!isUuid(body.value?.householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try {
        const routine = await completeRoutine(pool, body.value.householdId, body.value.routineId);
        return routine ? send(response, 200, { routine }) : send(response, 404, { error: 'routine-not-found' });
      } catch { return send(response, 500, { error: 'routine-complete-failed' }); }
    }
    if (url.pathname === '/api/household-planning/production' && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateProductionInput(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const lot = await addStockLot(pool, validation.data);
        if (lot?.error?.startsWith('ingredient-') || lot?.error?.startsWith('production-request-')) return send(response, 409, lot);
        if (lot?.error === 'recipe-not-for-production' || lot?.error === 'invalid-production-parts') return send(response, 400, { error: lot.error });
        if (lot?.error) return send(response, 404, { error: lot.error });
        return send(response, 201, { lot });
      } catch { return send(response, 500, { error: 'production-stock-save-failed' }); }
    }
    if(url.pathname==='/api/household-planning/extra-productions'&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId'),startDate=url.searchParams.get('startDate'),endDate=url.searchParams.get('endDate');
      if(!isUuid(householdId)||!isValidDate(startDate)||!isValidDate(endDate)||endDate<startDate)return send(response,400,{error:'invalid-extra-production-period'});
      try{return send(response,200,{productions:await listExtraProductions(pool,householdId,startDate,endDate)});}
      catch{return send(response,500,{error:'extra-productions-read-failed'});}
    }
    if(url.pathname==='/api/household-planning/extra-productions'&&request.method==='POST'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateExtraProduction(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{const production=await saveExtraProduction(pool,validation.data);return production?send(response,201,{production}):send(response,404,{error:'recipe-not-for-production'});}
      catch{return send(response,500,{error:'extra-production-save-failed'});}
    }
    const extraProductionId=url.pathname.match(/^\/api\/household-planning\/extra-productions\/([0-9a-f-]{36})$/i)?.[1];
    if(extraProductionId&&request.method==='DELETE'){
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return await deleteExtraProduction(pool,householdId,extraProductionId)?send(response,200,{deleted:true}):send(response,409,{error:'extra-production-not-pending'});}
      catch{return send(response,500,{error:'extra-production-delete-failed'});}
    }
    if(url.pathname==='/api/household-planning/stock/count'&&request.method==='PUT'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const checked=validatePreparationCount(body.value);if(checked.error)return send(response,400,{error:checked.error});
      try{
        const result=await countPreparationStock(pool,checked.data);
        return send(response,result.error?(result.error==='preparation-stock-changed'?409:404):200,result);
      }catch{return send(response,500,{error:'preparation-stock-count-failed'});}
    }
    const cancelledLotId = url.pathname.match(/^\/api\/household-planning\/production\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1];
    if (cancelledLotId && request.method === 'DELETE') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response,400,{error:'invalid-household-id'});
      try {
        const result = await cancelStockLot(pool,householdId,cancelledLotId);
        return send(response,result.error?(result.error==='production-already-used'?409:404):200,result);
      } catch { return send(response,500,{error:'production-lot-cancel-failed'}); }
    }
    if(url.pathname==='/api/shopping-preferences'&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,await listShoppingPreferences(pool,householdId));}
      catch{return send(response,500,{error:'shopping-preferences-read-failed'});}
    }
    if(url.pathname==='/api/shopping-preferences'&&request.method==='PUT'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validated=validateShoppingPreference(body.value);if(validated.error)return send(response,400,{error:validated.error});
      try{const result=await saveShoppingPreference(pool,validated.data);return send(response,result.error?400:200,result);}
      catch{return send(response,500,{error:'shopping-preferences-save-failed'});}
    }
    if (url.pathname === '/api/shopping-list' && request.method === 'GET') {
      const householdId = url.searchParams.get('householdId');
      const startDate = url.searchParams.get('startDate');
      const endDate = url.searchParams.get('endDate');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      if (!isValidDate(startDate) || !isValidDate(endDate) || endDate < startDate) return send(response, 400, { error: 'invalid-shopping-period' });
      if ((new Date(endDate) - new Date(startDate)) / 86400000 > 62) return send(response, 400, { error: 'shopping-period-too-long' });
      try { return send(response, 200, { items: await listShoppingRequirements(pool, householdId, startDate, endDate) }); }
      catch { return send(response, 500, { error: 'shopping-list-read-failed' }); }
    }
    if (url.pathname === '/api/household-planning/preparations' && request.method === 'GET') {
      const householdId=url.searchParams.get('householdId');
      const startDate=url.searchParams.get('startDate');
      const endDate=url.searchParams.get('endDate');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      if(!isValidDate(startDate)||!isValidDate(endDate)||endDate<startDate)return send(response,400,{error:'invalid-shopping-period'});
      if((new Date(endDate)-new Date(startDate))/86400000>62)return send(response,400,{error:'shopping-period-too-long'});
      const includeMenuRecipes=url.searchParams.get('includeMenuRecipes')==='1';
      try{return send(response,200,{preparations:await listPreparationsToMake(pool,householdId,startDate,endDate,{includeMenuRecipes})});}
      catch{return send(response,500,{error:'preparations-read-failed'});}
    }
    if(url.pathname==='/api/household-purchase-units' && request.method==='GET'){
      const householdId=url.searchParams.get('householdId');if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,{units:await listPurchaseUnits(pool,householdId)});}
      catch{return send(response,500,{error:'purchase-units-read-failed'});}
    }
    if(url.pathname==='/api/household-purchase-units' && request.method==='PUT'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validatePurchaseUnit(body.value);if(validation.error)return send(response,400,{error:validation.error});
      try{const saved=await savePurchaseUnit(pool,validation.data);return send(response,200,{saved:!!saved});}
      catch(error){return send(response,error.code==='23503'?404:500,{error:error.code==='23503'?'food-or-household-not-found':'purchase-unit-save-failed'});}
    }
    if(url.pathname==='/api/household-purchase-units' && request.method==='DELETE'){
      const householdId=url.searchParams.get('householdId'),foodId=url.searchParams.get('foodId');
      if(!isUuid(householdId)||!isUuid(foodId))return send(response,400,{error:'invalid-purchase-unit'});
      try{return send(response,200,{deleted:await deletePurchaseUnit(pool,householdId,foodId)});}
      catch{return send(response,500,{error:'purchase-unit-delete-failed'});}
    }
    if (url.pathname === '/api/shopping-list/export/home-assistant' && request.method === 'POST') {
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const {householdId,startDate,endDate,storeId}=body.value??{};
      if(!isUuid(householdId)||!isUuid(storeId)||!isValidDate(startDate)||!isValidDate(endDate)||endDate<startDate
        ||(new Date(endDate)-new Date(startDate))/86400000>62)return send(response,400,{error:'invalid-shopping-export'});
      if(!process.env.HOME_ASSISTANT_URL||!process.env.HOME_ASSISTANT_TOKEN)
        return send(response,503,{error:'home-assistant-not-configured'});
      try {
        const links=await listOrderLinks(pool,householdId),store=links.find(link=>link.id===storeId);
        if(!store)return send(response,404,{error:'store-not-found'});
        if(!store.homeAssistantEntityId)return send(response,400,{error:'home-assistant-list-not-configured'});
        const items=(await listShoppingRequirements(pool,householdId,startDate,endDate)).filter(item=>item.store?.id===storeId);
        const result=await exportToHomeAssistant(items,store.homeAssistantEntityId,
          {url:process.env.HOME_ASSISTANT_URL,token:process.env.HOME_ASSISTANT_TOKEN});
        return send(response,result.error?502:200,result);
      }catch{return send(response,500,{error:'shopping-export-failed'});}
    }
    if (url.pathname === '/api/shopping-list/state' && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateShoppingLineState(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const result = await saveShoppingLineState(pool, validation.data);
        if (result.error) return send(response, 404, { error: result.error });
        return send(response, 200, result);
      } catch { return send(response, 500, { error: 'shopping-list-state-save-failed' }); }
    }

    if (request.method === 'GET' && url.pathname === '/api/planning/recipe-stock') {
      const householdId = url.searchParams.get('householdId'), date = url.searchParams.get('date');
      const mealId = url.searchParams.get('mealId');
      if (!isUuid(householdId) || !isValidDate(date) || (mealId != null && !isUuid(mealId))) {
        return send(response, 400, {error:'invalid-stock-selection'});
      }
      try {
        const {availableStock} = await recipeRequirements(pool, householdId, '0001-01-01', '9999-12-31',
          {stockOn:date, excludeMealId:mealId});
        return send(response, 200, {stock:availableStock});
      } catch {
        return send(response, 500, {error:'planning-stock-unavailable'});
      }
    }
    if (request.method === 'GET' && url.pathname === '/api/planning/recipe-ids') {
      const householdId = url.searchParams.get('householdId');
      const fromDate = url.searchParams.get('fromDate');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      if (!isValidDate(fromDate)) return send(response, 400, { error: 'invalid-from-date' });
      try { return send(response, 200, { recipeIds: await listPlannedRecipeIds(pool, householdId, fromDate) }); }
      catch { return send(response, 500, { error: 'planning-list-failed' }); }
    }
    if (request.method === 'GET' && url.pathname === '/api/planning') {
      const householdId = url.searchParams.get('householdId');
      const weekStart = url.searchParams.get('weekStart');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      if (!isValidDate(weekStart) || new Date(`${weekStart}T00:00:00Z`).getUTCDay() !== 1) return send(response, 400, { error: 'invalid-week-start' });
      try { return send(response, 200, { meals: await listPlannedMeals(pool, householdId, weekStart),
        homeConsumption: await listHomeConsumption(pool, householdId, weekStart) }); }
      catch { return send(response, 500, { error: 'planning-list-failed' }); }
    }
    if (url.pathname === '/api/planning/composition-preview' && request.method === 'POST') {
      const body=await readJson(request);
      if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validatePlannedMeal({...body.value,adaptComposition:true});
      if(validation.error)return send(response,400,validation);
      const mealId=body.value?.mealId??null;
      if(mealId!==null&&!isUuid(mealId))return send(response,400,{error:'invalid-meal-id'});
      try {
        const meal=await savePlannedMeal(pool,mealId,validation.data,{preview:true});
        if(!meal)return send(response,404,{error:'planned-meal-not-found'});
        if(meal.error)return send(response,409,meal);
        return send(response,200,{meal});
      } catch {
        return send(response,500,{error:'composition-preview-failed'});
      }
    }
    if (url.pathname === '/api/planning/meals' && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validatePlannedMeal(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const meal = await savePlannedMeal(pool, null, validation.data);
        if (meal?.error) return send(response, meal.error==='planning-slot-unavailable'?409:400, { error: meal.error, ...(meal.warnings?{warnings:meal.warnings,recipeName:meal.recipeName}:{}) });
        return send(response, 201, { meal });
      } catch { return send(response, 500, { error: 'planning-save-failed' }); }
    }
    const duplicateSourceId=url.pathname.match(/^\/api\/planning\/meals\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/duplicate$/i)?.[1];
    if(duplicateSourceId && request.method==='POST'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateMealDuplication(body.value);if(validation.error)return send(response,400,validation);
      try{
        const result=await duplicatePlannedMeal(pool,duplicateSourceId,validation.data);
        return send(response,result.error?(result.error==='source-meal-not-found'?404:409):201,result);
      }catch{return send(response,500,{error:'meal-duplication-failed'});}
    }
    const preparedMealId=url.pathname.match(/^\/api\/planning\/meals\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/prepared$/i)?.[1];
    if(preparedMealId && request.method==='PUT'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      if(!isUuid(body.value?.householdId)||typeof body.value?.prepared!=='boolean')return send(response,400,{error:'invalid-meal-preparation'});
      try{
        const result=await setMealPrepared(pool,body.value.householdId,preparedMealId,body.value.prepared);
        return send(response,result.error?(result.error==='planned-meal-not-found'?404:409):200,result);
      }catch{return send(response,500,{error:'meal-preparation-failed'});}
    }
    const plannedMealId = url.pathname.match(/^\/api\/planning\/meals\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1];
    if (plannedMealId && request.method === 'PUT') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validatePlannedMeal(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const meal = await savePlannedMeal(pool, plannedMealId, validation.data);
        if (!meal) return send(response, 404, { error: 'planned-meal-not-found' });
        if (meal.error) return send(response, meal.error==='planning-slot-unavailable'?409:400, { error: meal.error, ...(meal.warnings?{warnings:meal.warnings,recipeName:meal.recipeName}:{}) });
        return send(response, 200, { meal });
      } catch { return send(response, 500, { error: 'planning-save-failed' }); }
    }
    if (plannedMealId && request.method === 'DELETE') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try { const result=await deletePlannedMeal(pool, plannedMealId, householdId);
        return result?.error?send(response,409,result):result?send(response,200,{deleted:true}):send(response,404,{error:'planned-meal-not-found'}); }
      catch { return send(response, 500, { error: 'planning-delete-failed' }); }
    }

    if(request.method==='POST'&&['/api/planning/copy-preview','/api/planning/copy','/api/planning/selection','/api/planning/day','/api/planning/day-preview'].includes(url.pathname)){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      try{
        let result;
        if(url.pathname==='/api/planning/day-preview')result=await previewPlanningDay(pool,body.value);
        else if(url.pathname==='/api/planning/day')result=await addPlanningDay(pool,body.value);
        else if(url.pathname==='/api/planning/selection')result=await addPlanningSelection(pool,body.value);
        else {const valid=validatePlanningCopy(body.value);if(valid.error)return send(response,400,valid);result=url.pathname.endsWith('copy-preview')?await previewPlanningCopy(pool,valid.data):await copyPlanningPeriod(pool,{...valid.data,requestId:body.value.requestId,fingerprint:body.value.fingerprint});}
        return send(response,result.error?409:url.pathname.endsWith('-preview')?200:201,result);
      }catch{return send(response,500,{error:'planning-copy-failed'});}
    }
    if(await planningCookingRoutes(request,response,pool,url))return;
    if(await recipeReplacementRoutes(request,response,pool,url))return;
    if(await recipeChoiceRoutes(request,response,pool,url))return;
    if(request.method==='POST'&&url.pathname==='/api/recipes/portioning-bulk'){
      const body=await readJson(request);
      if(body.error)return send(response,body.status??400,{error:body.error});
      try{
        const result=await bulkPortioning(pool,body.value);
        return send(response,result.error?(result.error==='invalid-bulk-portioning'?400:409):200,result);
      }catch{return send(response,500,{error:'bulk-portioning-failed'});}
    }

    if (request.method === 'POST' && url.pathname === '/api/recipes') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateRecipeInput(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const recipe = await createRecipe(pool, validation.data);
        if (recipe.error) return send(response, 400, { error: recipe.error });
        return send(response, 201, { recipe });
      } catch {
        return send(response, 500, { error: 'recipe-create-failed' });
      }
    }
    if (request.method === 'GET' && url.pathname === '/api/recipes') {
      const householdId = url.searchParams.get('householdId');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(householdId ?? '')) return send(response, 400, { error: 'invalid-household-id' });
      try {
        return send(response, 200, { recipes: await listRecipes(pool, householdId) });
      } catch {
        return send(response, 500, { error: 'recipe-list-failed' });
      }
    }
    const recipeImageRoute = url.pathname.match(/^\/api\/recipes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/image$/i);
    const recipeImageGenerationRoute = url.pathname.match(/^\/api\/recipes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/image\/ai$/i);
    if (recipeImageRoute && request.method === 'GET') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try {
        const result = await readRecipeImage(pool, recipeImageRoute[1], householdId);
        if (!result) return send(response, 404, { error: 'recipe-image-not-found' });
        response.setHeader('Content-Type', result.mediaType);
        response.setHeader('Cache-Control', 'private, max-age=300');
        return response.end(result.image);
      } catch { return send(response, 500, { error: 'recipe-image-read-failed' }); }
    }
    if (recipeImageRoute && request.method === 'PUT') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateRecipeImageUpload(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const result = await saveRecipeImage(pool, recipeImageRoute[1], validation.data);
        return result ? send(response, 200, result) : send(response, 404, { error: 'recipe-not-found' });
      } catch { return send(response, 500, { error: 'recipe-image-save-failed' }); }
    }
    if (recipeImageRoute && request.method === 'DELETE') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try {
        const result = await removeRecipeImage(pool, recipeImageRoute[1], householdId);
        return result === null ? send(response, 404, { error: 'recipe-not-found' }) : send(response, 200, { imageAvailable: false });
      } catch { return send(response, 500, { error: 'recipe-image-delete-failed' }); }
    }
    if (recipeImageGenerationRoute && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const householdId = body.value?.householdId;
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      const apiKey = recipeAI.apiKey ?? process.env.OPENAI_API_KEY;
      if (!apiKey) return send(response, 503, { error: 'openai-not-configured' });
      const key = `${householdId}:${recipeImageGenerationRoute[1]}`;
      if (activeImageGenerations.has(key)) return send(response, 429, { error: 'recipe-image-generation-in-progress' });
      activeImageGenerations.add(key);
      try {
        const owned = await pool.query('SELECT name FROM recipes WHERE id=$1 AND household_id=$2 AND parent_recipe_id IS NULL', [recipeImageGenerationRoute[1], householdId]);
        if (!owned.rowCount) return send(response, 404, { error: 'recipe-not-found' });
        const recipe = await readRecipe(pool, recipeImageGenerationRoute[1]);
        const ingredients = recipe.lines.map(line => line.foodName).filter(Boolean).slice(0, 30);
        const prompt = `Create a realistic, appetizing food photograph for a home-cooking recipe named “${recipe.name.slice(0, 200)}”. Main ingredients: ${ingredients.join(', ') || 'not specified'}. Show the finished dish naturally served on a simple plate, soft daylight, uncluttered background, no text, no labels, no people, no packaging. This is an illustrative image, not a nutrition or portion-size reference.`;
        const generated = await generateRecipeImage(prompt, { apiKey, model: recipeAI.imageModel, fetchImpl: recipeAI.imageFetch });
        if (generated.error) return send(response, generated.error === 'openai-not-configured' ? 503 : generated.error === 'openai-access-denied' || generated.error === 'openai-rate-limited' || generated.error === 'recipe-image-too-large' ? 422 : 502, generated);
        const saved = await saveRecipeImage(pool, recipeImageGenerationRoute[1], { householdId, ...generated.data });
        return saved ? send(response, 200, saved) : send(response, 404, { error: 'recipe-not-found' });
      } catch { return send(response, 502, { error: 'openai-image-generation-failed' }); }
      finally { activeImageGenerations.delete(key); }
    }
    if (request.method === 'GET' && url.pathname === '/api/recipe-imports/config') {
      const openaiEnabled = Boolean(recipeAI.apiKey ?? process.env.OPENAI_API_KEY);
      const imageStorage = await inspectRecipeImageStorage();
      return send(response, 200, { openaiEnabled, imageGenerationEnabled: openaiEnabled, imageStorage });
    }
    if (request.method === 'POST' && url.pathname === '/api/recipe-imports/ai') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const householdId = body.value?.householdId;
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      if (!(recipeAI.apiKey ?? process.env.OPENAI_API_KEY)) return send(response, 503, { error: 'openai-not-configured' });
      let text = body.value?.text ?? '';
      let sourceUrl = body.value?.sourceUrl || null;
      if (typeof text !== 'string' || text.length > 30_000) return send(response, 400, { error: 'invalid-recipe-text' });
      if (sourceUrl && !isSupportedRecipeUrl(sourceUrl)) return send(response, 400, { error: 'unsupported-source-url' });
      if (!text.trim() && !instagramPostUrl(sourceUrl)) return send(response, 400, { error: 'invalid-instagram-post-url' });
      if (activeRecipeImports.has(householdId)) return send(response, 429, { error: 'recipe-import-in-progress' });
      activeRecipeImports.add(householdId);
      try {
        const household = await pool.query('SELECT id FROM households WHERE id = $1', [householdId]);
        if (!household.rows.length) return send(response, 404, { error: 'unknown-household' });
        if (!text.trim()) {
          const caption = await retrieveInstagramCaption(sourceUrl, { fetchImpl: recipeAI.instagramFetch });
          if (caption.error) return send(response, 422, { error: caption.error });
          text = caption.text; sourceUrl = caption.sourceUrl;
        }
        const parsed = await extractRecipeWithOpenAI(text, sourceUrl, recipeAI);
        if (parsed.error) return send(response, 422, { error: parsed.error });
        const drafts = await saveImportDrafts(pool, householdId, [parsed.data]);
        if (drafts.error) return send(response, 400, { error: drafts.error });
        return send(response, 201, { drafts });
      } catch { return send(response, 500, { error: 'recipe-import-save-failed' }); }
      finally { activeRecipeImports.delete(householdId); }
    }
    if (request.method === 'GET' && url.pathname === '/api/recipe-imports') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try { return send(response, 200, { drafts: await listImportDrafts(pool, householdId) }); }
      catch { return send(response, 500, { error: 'recipe-import-list-failed' }); }
    }
    if (request.method === 'POST' && url.pathname === '/api/recipe-imports/text') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const householdId = body.value?.householdId;
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      const sourceUrl = body.value?.sourceUrl || null;
      if (sourceUrl && !isSupportedRecipeUrl(sourceUrl)) return send(response, 400, { error: 'unsupported-source-url' });
      const parsed = parseRecipeText(body.value?.text, sourceUrl);
      if (parsed.error) return send(response, 400, { error: parsed.error });
      try {
        const drafts = await saveImportDrafts(pool, householdId, [parsed.data]);
        if (drafts.error) return send(response, 400, { error: drafts.error });
        return send(response, 201, { drafts });
      } catch { return send(response, 500, { error: 'recipe-import-save-failed' }); }
    }
    if (request.method === 'POST' && url.pathname === '/api/recipe-imports/archive') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const householdId = body.value?.householdId;
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      const encoded = body.value?.archiveBase64;
      if (typeof encoded !== 'string' || encoded.length > 9_000_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) return send(response, 400, { error: 'invalid-archive' });
      try {
        const archive = parseRecipeArchive(Buffer.from(encoded, 'base64'));
        const drafts = await saveImportDrafts(pool, householdId, archive.recipes);
        if (drafts.error) return send(response, 400, { error: drafts.error });
        return send(response, 201, { imported: drafts.filter((draft) => !draft.duplicate).length, duplicates: drafts.filter((draft) => draft.duplicate).length, skipped: archive.skipped, drafts });
      } catch (error) {
        return send(response, 400, { error: ['unsupported-norish-archive', 'invalid-zip', 'invalid-zip-directory', 'invalid-zip-entry', 'unsupported-or-corrupt-zip-entry', 'no-recipes-found', 'too-many-recipes', 'archive-entry-too-large', 'archive-expands-too-large', 'too-many-archive-entries'].includes(error.message) ? error.message : 'invalid-recipe-archive' });
      }
    }
    const importDraftAction = url.pathname.match(/^\/api\/recipe-imports\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(converted|discarded)$/i);
    if (importDraftAction && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      if (!isUuid(body.value?.householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try {
        const state = importDraftAction[2];
        const result = await pool.query(`UPDATE recipe_import_drafts SET state = $3 WHERE id = $1 AND household_id = $2 AND state = 'draft' RETURNING id`, [importDraftAction[1], body.value.householdId, state]);
        return result.rowCount ? send(response, 200, { state }) : send(response, 404, { error: 'recipe-import-draft-not-found' });
      } catch { return send(response, 500, { error: 'recipe-import-update-failed' }); }
    }
    const recipeId = url.pathname.match(/^\/api\/recipes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1];
    if(recipeId && request.method==='DELETE'){
      const body=await readJson(request);
      if(body.error)return send(response,body.status??400,{error:body.error});
      const validation=validateRecipeDeletion(body.value);
      if(validation.error)return send(response,400,{error:validation.error});
      try{
        const result=await deleteRecipe(pool,recipeId,validation.data);
        if(!result)return send(response,404,{error:'recipe-not-found'});
        return send(response,result.error?409:200,result);
      }catch{return send(response,500,{error:'recipe-delete-failed'});}
    }
    if (recipeId && request.method === 'PATCH') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateRecipeSettings(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const recipe = await updateRecipeSettings(pool, recipeId, validation.data);
        if (!recipe) return send(response, 404, { error: 'recipe-not-found' });
        if (recipe.error) return send(response, 409, { error: recipe.error });
        return send(response, 200, { recipe });
      } catch { return send(response, 500, { error: 'recipe-settings-update-failed' }); }
    }
    if (recipeId && request.method === 'PUT') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateRecipeInput(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const recipe = await updateRecipe(pool, recipeId, validation.data);
        if (!recipe) return send(response, 404, { error: 'recipe-not-found' });
        if (recipe.error) return send(response, ['recipe-used-in-prepared-meal','recipe-replaced'].includes(recipe.error)?409:400, recipe);
        return send(response, 200, { recipe });
      } catch {
        return send(response, 500, { error: 'recipe-update-failed' });
      }
    }
    if (recipeId && request.method === 'GET') {
      try {
        const recipe = await readRecipe(pool, recipeId);
        return recipe ? send(response, 200, { recipe }) : send(response, 404, { error: 'recipe-not-found' });
      } catch {
        return send(response, 500, { error: 'recipe-read-failed' });
      }
    }

    if (url.pathname === '/api/foods/export' && request.method === 'GET') {
      const householdId = url.searchParams.get('householdId');
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      try {
        const csv = await exportFoodCatalog(pool, householdId);
        if (csv == null) return send(response, 404, { error: 'household-not-found' });
        response.setHeader('Content-Type', 'text/csv; charset=utf-8');
        response.setHeader('Content-Disposition', 'attachment; filename="lapinou-aliments.csv"');
        response.writeHead(200);
        return response.end(csv);
      } catch {
        return send(response, 500, { error: 'food-export-failed' });
      }
    }

    if (url.pathname === '/api/foods/recipe-usage' && request.method === 'GET') {
      const householdId = url.searchParams.get('householdId');
      const foodIds = [...new Set((url.searchParams.get('foodIds') ?? '').toLowerCase().split(','))];
      if (!isUuid(householdId)) return send(response, 400, { error: 'invalid-household-id' });
      if (!foodIds.length || foodIds.length > 100 || foodIds.some(id => !isUuid(id))) return send(response, 400, { error: 'invalid-food-ids' });
      try { return send(response, 200, { usage: await listFoodRecipeUsage(pool, householdId, foodIds) }); }
      catch { return send(response, 500, { error: 'food-recipe-usage-failed' }); }
    }

    if(url.pathname==='/api/foods/cooking-factor-conflicts'&&request.method==='GET'){
      const householdId=url.searchParams.get('householdId');
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{return send(response,200,{conflicts:await listCookingFactorConflicts(pool,householdId)});}
      catch{return send(response,500,{error:'food-cooking-conflicts-failed'});}
    }

    if (url.pathname === '/api/foods' && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateFoodInput(body.value, { creating: true });
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const food = await createFood(pool, validation.data);
        if (food.error) return send(response, 409, { error: food.error, matches: food.matches ?? [] });
        return send(response, 201, { food });
      } catch {
        return send(response, 500, { error: 'food-create-failed' });
      }
    }

    if(url.pathname==='/api/foods/bulk-delete'&&request.method==='POST'){
      const body=await readJson(request);if(body.error)return send(response,body.status??400,{error:body.error});
      if(typeof body.value?.dryRun!=='boolean'&&body.value?.dryRun!==undefined)return send(response,400,{error:'invalid-bulk-delete-request'});
      try{const result=await deleteFoods(pool,body.value?.foodIds,{dryRun:body.value?.dryRun===true});return send(response,result.error?400:200,result);}
      catch{return send(response,500,{error:'food-bulk-delete-failed'});}
    }

    if (url.pathname === '/api/foods/categories' && ['GET','POST'].includes(request.method)) {
      if (request.method === 'POST') {
        const body = await readJson(request);
        if (body.error) return send(response, body.status ?? 400, {error:body.error});
        const category = typeof body.value?.name === 'string' ? body.value.name.trim() : '';
        if (!category || category.length > 80 || category === '__none__' || /[\x00-\x1f\x7f]/.test(category)) return send(response,400,{error:'invalid-food-category'});
        try {
          const existing = await pool.query('SELECT food_category AS category FROM foods WHERE lower(food_category)=lower($1) ORDER BY food_category LIMIT 1',[category]);
          if (existing.rows.length) return send(response,200,{category:existing.rows[0].category,created:false});
          const result = await pool.query('INSERT INTO custom_food_categories(name) VALUES($1) ON CONFLICT DO NOTHING RETURNING name',[category]);
          if (result.rows.length) return send(response,201,{category:result.rows[0].name,created:true});
          const saved = await pool.query('SELECT name FROM custom_food_categories WHERE lower(name)=lower($1)',[category]);
          return send(response,200,{category:saved.rows[0].name,created:false});
        } catch { return send(response,500,{error:'food-category-create-failed'}); }
      }
      try {
        const result = await pool.query(`WITH used AS (
          SELECT food_category AS category,count(*)::integer AS count FROM foods WHERE food_category IS NOT NULL GROUP BY food_category
        ) SELECT category,count FROM used UNION ALL
          SELECT name,0 FROM custom_food_categories c WHERE NOT EXISTS(SELECT 1 FROM used WHERE lower(category)=lower(c.name))
          ORDER BY category`);
        const missing = await pool.query('SELECT count(*)::integer AS count FROM foods WHERE food_category IS NULL');
        return send(response, 200, { categories: result.rows, uncategorized: missing.rows[0].count });
      } catch { return send(response, 500, { error: 'food-categories-failed' }); }
    }
    if (url.pathname === '/api/foods/catalogue-review' && request.method === 'GET') {
      try { return send(response, 200, await listCatalogueProposals(pool)); }
      catch { return send(response, 500, { error: 'catalogue-review-failed' }); }
    }
    if (url.pathname === '/api/foods/catalogue-estimates' && request.method === 'GET') {
      try { return send(response, 200, await listCatalogueEstimates(pool)); }
      catch { return send(response, 500, { error: 'catalogue-estimates-failed' }); }
    }
    if (url.pathname === '/api/foods/catalogue-review-exclusions' && ['GET','PUT'].includes(request.method)) {
      const body=request.method==='PUT'?await readJson(request):null;
      if(body?.error)return send(response,body.status??400,{error:body.error});
      const householdId=request.method==='GET'?url.searchParams.get('householdId'):body.value?.householdId;
      if(!isUuid(householdId))return send(response,400,{error:'invalid-household-id'});
      try{
        const result=request.method==='GET'?await readCatalogueReviewExclusions(pool,householdId):
          await saveCatalogueReviewExclusions(pool,householdId,body.value?.exclusions);
        if(!result||result.error==='household-not-found')return send(response,404,{error:'household-not-found'});
        if(result.error)return send(response,400,{error:result.error});
        return send(response,200,result);
      }catch{return send(response,500,{error:'catalogue-exclusions-failed'});}
    }
    if (url.pathname === '/api/foods/bulk-edit/rows' && request.method === 'POST') {
      const body = await readJson(request); if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const ids = body.value?.foodIds;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 250 || ids.some(id => !isUuid(id))) return send(response, 400, { error: 'invalid-food-ids' });
      try {
        const result = await pool.query(`SELECT f.id,f.canonical_name AS name,f.version,f.food_category AS "foodCategory",f.cooking_factor AS "cookingFactor",f.grams_per_millilitre AS "gramsPerMillilitre",
          COALESCE((SELECT jsonb_object_agg(unit_id,grams_per_unit) FROM food_unit_conversions WHERE food_id=f.id),'{}'::jsonb) AS "gramsPerUnit",
          COALESCE((SELECT jsonb_object_agg(nutrient_id,value_per_100g) FROM food_nutrients WHERE food_id=f.id),'{}'::jsonb) AS nutrients
          FROM foods f WHERE f.id=ANY($1::uuid[]) ORDER BY lower(f.canonical_name)`, [ids]);
        return send(response, 200, { foods: result.rows });
      } catch { return send(response, 500, { error: 'food-bulk-rows-failed' }); }
    }
    if (url.pathname === '/api/foods/bulk-edit' && request.method === 'POST') {
      const body = await readJson(request); if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateBulkFoodEdit(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const result = await bulkEditFoods(pool, validation.data);
        return send(response, result.conflictCount ? 409 : 200, result);
      } catch { return send(response, 500, { error: 'food-bulk-edit-failed' }); }
    }

    const foodId = url.pathname.match(/^\/api\/foods\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1];
    const suggestionsMatch = url.pathname.match(/^\/api\/foods\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/nutrition-suggestions$/i);
    if (suggestionsMatch && request.method === 'GET') {
      try {
        const food = await getFood(pool, suggestionsMatch[1]);
        if (!food) return send(response, 404, { error: 'food-not-found' });
        const products = await searchOpenFoodFacts(food.name);
        return send(response, 200, { source: 'Open Food Facts', products });
      } catch {
        return send(response, 503, { error: 'external-nutrition-source-unavailable' });
      }
    }
    const completionMatch = url.pathname.match(/^\/api\/foods\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/complete-nutrition$/i);
    if (completionMatch && request.method === 'POST') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      if (body.value.source !== 'open-food-facts' || !/^\d{8,14}$/.test(body.value.sourceReference ?? '')) {
        return send(response, 400, { error: 'invalid-nutrition-source' });
      }
      try {
        const product = await getOpenFoodFactsProduct(body.value.sourceReference);
        if (!product) return send(response, 404, { error: 'external-product-not-found' });
        const result = await fillMissingNutritionFromExternal(pool, completionMatch[1], product);
        if (!result) return send(response, 404, { error: 'food-not-found' });
        if (result.error) return send(response, 400, { error: result.error });
        return send(response, 200, result);
      } catch {
        return send(response, 503, { error: 'external-nutrition-source-unavailable' });
      }
    }
    if (foodId && request.method === 'GET') {
      try {
        const food = await getFood(pool, foodId);
        return food ? send(response, 200, { food }) : send(response, 404, { error: 'food-not-found' });
      } catch {
        return send(response, 500, { error: 'food-read-failed' });
      }
    }
    if (foodId && request.method === 'DELETE') {
      try {
        const result = await deleteFood(pool, foodId);
        if (!result) return send(response, 404, { error: 'food-not-found' });
        if (result.error) return send(response, 409, result);
        return send(response, 200, result);
      } catch {
        return send(response, 500, { error: 'food-delete-failed' });
      }
    }
    if (foodId && request.method === 'PATCH') {
      const body = await readJson(request);
      if (body.error) return send(response, body.status ?? 400, { error: body.error });
      const validation = validateFoodInput(body.value);
      if (validation.error) return send(response, 400, { error: validation.error });
      try {
        const food = await updateFood(pool, foodId, validation.data);
        if (!food) return send(response, 404, { error: 'food-not-found' });
        if (food.error) return send(response, 409, { error: food.error, matches: food.matches ?? [] });
        return send(response, 200, { food });
      } catch {
        return send(response, 500, { error: 'food-update-failed' });
      }
    }

    if (request.method === 'GET' && url.pathname === '/api/foods') {
      const query = (url.searchParams.get('q') ?? '').trim();
      const unit = url.searchParams.get('unit') ?? '';
      const onlyIncomplete = url.searchParams.get('incomplete') === 'true';
      const sourceFilter = url.searchParams.get('source') === 'ciqual' ? 'ciqual' : '';
      const categoryFilter = (url.searchParams.get('category') ?? '').trim();
      if (categoryFilter.length > 80) return send(response, 400, { error: 'invalid-food-category' });
      const missingFilters = {
        foodCategory: 'f.food_category IS NULL', cookingFactor: 'f.cooking_factor IS NULL', gramsPerMillilitre: 'f.grams_per_millilitre IS NULL',
        tspGrams: "NOT EXISTS (SELECT 1 FROM food_unit_conversions c WHERE c.food_id=f.id AND c.unit_id='tsp')",
        tbspGrams: "NOT EXISTS (SELECT 1 FROM food_unit_conversions c WHERE c.food_id=f.id AND c.unit_id='tbsp')",
        pinchGrams: "NOT EXISTS (SELECT 1 FROM food_unit_conversions c WHERE c.food_id=f.id AND c.unit_id='pinch')",
        scoopGrams: "NOT EXISTS (SELECT 1 FROM food_unit_conversions c WHERE c.food_id=f.id AND c.unit_id='scoop')",
        pieceGrams: "NOT EXISTS (SELECT 1 FROM food_unit_conversions c WHERE c.food_id=f.id AND c.unit_id='piece')",
        energyKcal: "NOT EXISTS (SELECT 1 FROM food_nutrients n WHERE n.food_id=f.id AND n.nutrient_id='energy_kcal' AND n.value_per_100g IS NOT NULL)",
        proteinG: "NOT EXISTS (SELECT 1 FROM food_nutrients n WHERE n.food_id=f.id AND n.nutrient_id='protein_g' AND n.value_per_100g IS NOT NULL)",
        carbohydrateG: "NOT EXISTS (SELECT 1 FROM food_nutrients n WHERE n.food_id=f.id AND n.nutrient_id='carbohydrate_g' AND n.value_per_100g IS NOT NULL)",
        fatG: "NOT EXISTS (SELECT 1 FROM food_nutrients n WHERE n.food_id=f.id AND n.nutrient_id='fat_g' AND n.value_per_100g IS NOT NULL)",
        fibreG: "NOT EXISTS (SELECT 1 FROM food_nutrients n WHERE n.food_id=f.id AND n.nutrient_id='fibre_g' AND n.value_per_100g IS NOT NULL)",
      };
      const missingField = url.searchParams.get('missingField') ?? '';
      if (missingField && !Object.hasOwn(missingFilters, missingField)) return send(response, 400, { error: 'invalid-missing-field' });
      const missingPredicate = missingField ? missingFilters[missingField] : 'true';
      const limit = integerInRange(url.searchParams.get('limit'), 50, 1, 250);
      const offset = integerInRange(url.searchParams.get('offset'), 0, 0, 100000);
      if (query.length === 1) return send(response, 200, { foods: [], total: 0, limit, offset });
      const normalizedQuery = normalizeSearch(query);
      const ignoredSearchTokens = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'au', 'aux']);
      const searchTokens = [...new Set(normalizedQuery.split(' ').filter((token) => token.length > 1 && !ignoredSearchTokens.has(token))
        .map((token) => token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token))];
      try {
        const result = await pool.query(
          `SELECT f.id, f.canonical_name AS name, f.brand, f.source, f.food_category AS "foodCategory",
                  f.source_reference, f.source_note,
                  jsonb_object_agg(n.id, fn.value_per_100g ORDER BY n.sort_order)
                    FILTER (WHERE n.id IS NOT NULL) AS nutrients_per_100g
             FROM foods f
             LEFT JOIN food_nutrients fn ON fn.food_id = f.id
             LEFT JOIN nutrients n ON n.id = fn.nutrient_id
            WHERE ($8 = '' OR f.source = $8) AND ($9 = '' OR ($9 = '__none__' AND f.food_category IS NULL) OR f.food_category = $9)
              AND ${missingPredicate}
              AND ($7::boolean = false OR EXISTS (
                    SELECT 1 FROM nutrients required
                     WHERE required.is_required_for_recipe
                       AND NOT EXISTS (SELECT 1 FROM food_nutrients missing
                                        WHERE missing.food_id = f.id
                                          AND missing.nutrient_id = required.id
                                          AND missing.value_per_100g IS NOT NULL)
                  ))
              AND ($1 = '' OR lower(f.canonical_name) LIKE '%' || lower($1) || '%'
               OR EXISTS (
                    SELECT 1 FROM food_aliases a
                     WHERE a.food_id = f.id
                       AND a.normalized_alias LIKE '%' || $2 || '%'
                  )
               OR (cardinality($6::text[]) > 0 AND (
                    SELECT count(*) FROM unnest($6::text[]) AS search_token
                     WHERE lower(f.canonical_name) LIKE '%' || search_token || '%'
                        OR EXISTS (SELECT 1 FROM food_aliases a
                                    WHERE a.food_id = f.id
                                      AND a.normalized_alias LIKE '%' || search_token || '%')
                  ) >= GREATEST(1, ceil(cardinality($6::text[]) * 0.6)::integer)))
            GROUP BY f.id
            ORDER BY CASE WHEN
                       ($5 IN ('ml', 'l', 'tsp', 'tbsp', 'cup') AND f.grams_per_millilitre IS NOT NULL)
                       OR ($5 = 'piece' AND EXISTS (SELECT 1 FROM food_unit_conversions c WHERE c.food_id = f.id AND c.unit_id = 'piece'))
                       OR ($5 NOT IN ('ml', 'l', 'tsp', 'tbsp', 'cup', 'piece'))
                     THEN 0 ELSE 1 END,
                     CASE WHEN $1 <> '' AND lower(f.canonical_name) = lower($1) THEN 0
                          WHEN EXISTS (SELECT 1 FROM food_aliases a WHERE a.food_id = f.id AND a.normalized_alias = $2) THEN 0
                          WHEN EXISTS (SELECT 1 FROM food_aliases a WHERE a.food_id = f.id AND a.normalized_alias LIKE $2 || '%') THEN 1
                          ELSE 2 END,
                     (SELECT count(*) FROM unnest($6::text[]) AS search_token
                       WHERE lower(f.canonical_name) LIKE '%' || search_token || '%'
                          OR EXISTS (SELECT 1 FROM food_aliases a
                                      WHERE a.food_id = f.id
                                        AND a.normalized_alias LIKE '%' || search_token || '%')) DESC,
                     f.canonical_name
            LIMIT $3 OFFSET $4`,
          [query, normalizedQuery, limit, offset, unit, searchTokens, onlyIncomplete, sourceFilter, categoryFilter],
        );
        const count = await pool.query(
          `SELECT count(*)::integer AS total FROM foods f
            WHERE ($5 = '' OR f.source = $5) AND ($6 = '' OR ($6 = '__none__' AND f.food_category IS NULL) OR f.food_category = $6)
              AND ${missingPredicate}
              AND ($4::boolean = false OR EXISTS (
                    SELECT 1 FROM nutrients required
                     WHERE required.is_required_for_recipe
                       AND NOT EXISTS (SELECT 1 FROM food_nutrients missing
                                        WHERE missing.food_id = f.id
                                          AND missing.nutrient_id = required.id
                                          AND missing.value_per_100g IS NOT NULL)
                  ))
              AND ($1 = '' OR lower(f.canonical_name) LIKE '%' || lower($1) || '%'
               OR EXISTS (SELECT 1 FROM food_aliases a WHERE a.food_id = f.id AND a.normalized_alias LIKE '%' || $2 || '%')
               OR (cardinality($3::text[]) > 0 AND (
                    SELECT count(*) FROM unnest($3::text[]) AS search_token
                     WHERE lower(f.canonical_name) LIKE '%' || search_token || '%'
                        OR EXISTS (SELECT 1 FROM food_aliases a
                                    WHERE a.food_id = f.id
                                      AND a.normalized_alias LIKE '%' || search_token || '%')
                  ) >= GREATEST(1, ceil(cardinality($3::text[]) * 0.6)::integer)))`,
          [query, normalizedQuery, searchTokens, onlyIncomplete, sourceFilter, categoryFilter],
        );
        return send(response, 200, { foods: result.rows, total: count.rows[0].total, limit, offset });
      } catch {
        return send(response, 500, { error: 'food-search-failed' });
      }
    }

    return send(response, 404, { error: 'not-found' });
}

function send(response, status, body) {
  response.writeHead(status);
  response.end(JSON.stringify(body));
}

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
}

function integerInRange(value, fallback, min, max) {
  const parsed = value === null ? fallback : Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

async function readJson(request) {
  let raw = '';
  try {
    for await (const chunk of request) {
      raw += chunk;
      if (raw.length > 9_500_000) return { error: 'body-too-large', status: 413 };
    }
    return { value: JSON.parse(raw || '{}') };
  } catch {
    return { error: 'invalid-json' };
  }
}


function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function isUuid(value) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value); }

function validHomeConsumptionEntry(entry) {
  return isUuid(entry?.personId)&&(entry.revision===null||isUuid(entry.revision))&&
    Array.isArray(entry.selections)&&entry.selections.length<=300&&
    entry.selections.every(part=>isUuid(part?.mealId)&&isUuid(part?.itemId))&&
    new Set(entry.selections.map(part=>part.itemId.toLowerCase())).size===entry.selections.length;
}
function isSupportedRecipeUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && ['instagram.com', 'www.instagram.com', 'youtube.com', 'www.youtube.com', 'youtu.be', 'm.youtube.com'].includes(url.hostname.toLowerCase()); }
  catch { return false; }
}
