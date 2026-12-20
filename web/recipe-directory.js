import {recipeCatalogClass} from './recipe-categories.js';
import {servingScale,servingUnit,displayServingQuantity} from './serving-quantities.js';
const TYPE_LABELS = { dish: 'Plat', salad: 'Salade', sauce: 'Sauce', beverage: 'Boisson', accompaniment: 'Accompagnement', dessert: 'Dessert' };
const MOMENT_LABELS = { breakfast: 'Petit-déjeuner', lunch: 'Déjeuner', dinner: 'Dîner', snack: 'Collation' };

export function recipeMissingData(recipe) {
  const missing = [];
  if (!recipe?.nutrition?.complete) missing.push({ id: 'nutrition', label: 'Calcul nutritionnel incomplet' });
  if (!recipe?.instructions?.trim()) missing.push({ id: 'instructions', label: 'Instructions absentes' });
  if (!recipe?.imageAvailable) missing.push({ id: 'image', label: 'Photo absente' });
  return missing;
}

export function recipeEnergyBadge(recipe) {
  const kcal=recipe.nutrition?.batch?.energyKcal;
  if(recipe.energyKnown===false||!Number.isFinite(kcal)||kcal<0)return null;
  const {amount,unitId}=recipe.yield;
  const units={piece:'pièce',slice:'tranche'};
  for(const unit of new Set([unitId,'slice','piece'])){
    if(!Object.hasOwn(units,unit))continue;
    const label=units[unit];
    const count=unitId===unit?amount:recipe.outputUnits?.[unit];
    if(count>0)return {kcal:kcal/count,label,dense:kcal/count>=250};
  }
  if(recipe.servingWeightG>0){
    const energy=kcal*100/recipe.servingWeightG;
    return {kcal:energy,label:'100 g',dense:energy>=250};
  }
  return null;
}

export function filterRecipeDirectory(recipes, filters) {
  const query = normalize(filters.query ?? '');
  return recipes.filter(recipe => {
    if(filters.validation==='validated'&&!recipe.reviewValidated||filters.validation==='unvalidated'&&recipe.reviewValidated)return false;
    if (filters.service === 'original' && recipeServiceMode(recipe) !== 'original') return false;
    if (filters.service && filters.service !== 'original' && recipePortioningMode(recipe) !== filters.service) return false;
    if (filters.stockTracking === 'none' && (recipe.productionType ?? 'none') !== 'none') return false;
    if(filters.category||filters.subcategory){
      const classification=recipeCatalogClass(recipe,filters.categories);
      if(filters.category&&classification.categoryId!==filters.category||filters.subcategory&&classification.subcategoryId!==filters.subcategory)return false;
    }
    if (filters.type && (recipe.recipeType ?? 'dish') !== filters.type) return false;
    if (filters.moment === 'untagged' && recipe.mealMoments?.length) return false;
    if (filters.moment && filters.moment !== 'untagged' && !recipe.mealMoments?.includes(filters.moment)) return false;
    if (query && !normalize(recipe.name).includes(query)) return false;
    const missing = recipeMissingData(recipe);
    if (filters.missing === 'any' && !missing.length) return false;
    if (filters.missing && filters.missing !== 'any' && filters.missing !== 'nutrition-planned' && !missing.some(item => item.id === filters.missing)) return false;
    if (filters.missing === 'nutrition-planned') {
      const plannedIds = filters.plannedRecipeIds instanceof Set ? filters.plannedRecipeIds : new Set(filters.plannedRecipeIds ?? []);
      const isPlanned = plannedIds.has(recipe.id)
        || (recipe.parentRecipeId && plannedIds.has(recipe.parentRecipeId))
        || (recipe.servingParts ?? []).some(part => plannedIds.has(part.id));
      if (!isPlanned || !missing.some(item => item.id === 'nutrition')) return false;
    }
    return true;
  });
}

export function recipeCardForSource(recipes, sourceRecipeId) {
  const source = recipes.find(recipe => recipe.id === sourceRecipeId)
    ?? recipes.find(recipe => recipe.servingParts?.some(part => part.id === sourceRecipeId));
  if (!source) return null;
  return source.parentRecipeId
    ? recipes.find(recipe => recipe.id === source.parentRecipeId) ?? source
    : source;
}

export function recipeTypeLabel(type) { return TYPE_LABELS[type] ?? 'Recette'; }
export function recipePlanningLabel(recipe) {
  const unit = servingUnit(recipe);
  const rawEnergy = recipe.nutrition?.perYieldUnit?.energyKcal;
  const multiplier = ['g', 'ml'].includes(unit) ? 100 : 1;
  const energy = rawEnergy == null ? null : Number(rawEnergy) * multiplier * servingScale(recipe);
  const energyUnit = { piece: 'pièce', slice:'tranche', portion: 'portion', g: '100 g', ml: '100 ml' }[unit] ?? unit;
  const calories = energy != null && Number.isFinite(energy) && energy >= 0
    ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(energy)} kcal/${energyUnit}${recipe.nutrition?.complete ? '' : ' (calcul incomplet)'}`
    : 'kcal à compléter';
  const yieldLabel = recipe.servingParts?.length
    ? 'portions en grammes estimés'
    : `${displayServingQuantity(recipe,recipe.yield.amount)} ${{ slice: Number(displayServingQuantity(recipe,recipe.yield.amount)) === 1 ? 'tranche' : 'tranches', piece: Number(displayServingQuantity(recipe,recipe.yield.amount)) === 1 ? 'pièce' : 'pièces', portion: Number(displayServingQuantity(recipe,recipe.yield.amount)) === 1 ? 'portion' : 'portions', g: 'g', ml: 'ml' }[unit] ?? unit}`;
  const details=`${calories} · ${yieldLabel}`;
  if(!recipe.parentRecipeId)return `${recipe.name} · ${details}`;
  const partLabel={main:'Protéines / plat',vegetables:'Légumes',starch:'Féculents'}[recipe.servingPart]??'Composant';
  return `${recipe.parentRecipeName??recipe.name.split(' — ')[0]} · ${partLabel} · ${details}${recipe.servingPartActive===false?' · ancienne composition':''}`;
}
export function recipeMomentLabel(moment) { return MOMENT_LABELS[moment] ?? moment; }
// Adapted records are physical preparation snapshots, not extra recipe names.
export function calendarRecipeName(recipe,recipes=[]){
  if(!recipe)return 'Recette supprimée';
  const sourceId=recipe.choiceOrigin?.adaptedFrom;
  if(sourceId){
    const source=recipes.find(entry=>entry.id===sourceId);
    return source?.name??String(recipe.name??'Recette').replace(/ — (?:portions adaptées|féculents adaptés|légumes adaptés)$/u,'');
  }
  return recipe.parentRecipeId?recipe.parentRecipeName??recipe.name:recipe.name;
}
// The portion stored in the calendar is a yield quantity (served grams for
// split recipes). Raw protein mass is a separate, derived kitchen quantity.
export function calendarRawProteinMass(recipe,quantity){
  const origin=recipe?.choiceOrigin;
  if(recipe?.yield?.unitId!=='g'||(recipe.servingPart!=='main'&&!(origin?.adaptedFrom&&(origin.part??'main')==='main')))return null;
  const loads=['meat','fish','tofu'].filter(key=>Object.hasOwn(recipe.servingLoad??{},key)).map(key=>recipe.servingLoad[key]);
  if(!loads.length||loads.some(value=>!Number.isFinite(value)||value<0)||!(Number(quantity)>0))return null;
  const total=loads.reduce((sum,value)=>sum+value,0)*Number(quantity);
  return total>0?total:null;
}
export function calendarMealTitle(meal,recipes=[]){
  if(meal.isOccasion)return `✨ ${meal.occasionTitle || 'Repas exceptionnel'} · hors quotas`;
  const items=meal.items??[],main=items.filter(item=>['main','accompaniment'].includes(item.role??'main'));
  return [...new Set((main.length?main:items).map(item=>calendarRecipeName(item.recipe,recipes)))].join(' + ')||'Repas';
}
function normalize(value) { return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr'); }

export const recipeServiceChoices=[['original','Pièces / portions'],['whole','Ensemble · grammes estimés'],['separate','Viande et légumes + féculents'],['three','Protéines, légumes et féculents séparés']];
export function recipeServiceMode(recipe){
  return !recipe.separateStarch?'original':recipe.servingParts?.some(part=>part.servingPart==='vegetables')?'three':recipe.servingParts?.some(part=>part.servingPart==='starch')?'separate':'whole';
}

export const recipePortioningLabels = Object.freeze({
  piece: 'Pièce', whole: '1 service', separate: '2 services', three: '3 services', ambiguous: 'Mode à vérifier',
});

export function recipePortioningMode(recipe) {
  if (Object.hasOwn(recipePortioningLabels,recipe.portioningMode)) return recipe.portioningMode;
  const service = recipeServiceMode(recipe);
  if (service !== 'original') return service;
  const unit = recipe.yield?.unitId;
  if (unit === 'piece' || unit === 'slice' || recipe.outputUnits?.piece>0 || recipe.outputUnits?.slice>0) return 'piece';
  if (['g','kg','ml','l'].includes(unit)) return 'whole';
  return 'ambiguous';
}
export function recipeDisplayPreferences(value={}){
  return {view:value?.view==='list'?'list':'grid',columns:[1,2,3,4].includes(Number(value?.columns))?Number(value.columns):2,perPage:[12,24,48,96].includes(Number(value?.perPage))?Number(value.perPage):12};
}

export const cookingFactorChoices=[['1','Poids inchangé — ×1'],['2','Semoule — ×2'],['3','Riz — ×3'],['2.5','Pâtes sèches / pois chiches — ×2,5'],['1.25','Pâtes fraîches — ×1,25'],['1.5','Pâtes fraîches — ×1,5'],['2.4','Lentilles / haricots — ×2,4'],['2.3','Corail / pois cassés — ×2,3']];
// Single reference for an ingredient's served weight. Legacy yields are a
// compatibility fallback only; a catalogue value always wins.
export function resolveIngredientCookingFactor(line,legacyFactor=null,legacyMode="catalogue"){
  if(line.recipeId||['served_raw','already_cooked'].includes(line.cookingState))return 1;
  if(line.cookingState==='cooked_from_raw')return line.foodCookingFactor??null;
  // Archived/legacy lines must retain the resolver used by their original calculation.
  if(legacyMode==="stored")return line.cookingFactor??legacyFactor??1;
  if(legacyMode==="adapted")return line.cookingFactor??line.foodCookingFactor??legacyFactor??1;
  return line.foodCookingFactor??line.cookingFactor??legacyFactor??1;
}

export function ingredientCookingFactor(recipe,line){
  return resolveIngredientCookingFactor(line,recipe.separateStarch?recipe.cookingFactors?.[line.servingPart??'main']:null);
}
export function fillCookingFactorOptions(select,value,document,customChoices=[]){
  for(const [factor,label] of cookingFactorChoices){const option=document.createElement('option');option.value=factor;option.textContent=label;select.append(option);}
  for(const preset of customChoices){const factor=String(preset.factor),existing=[...select.options].find(option=>option.value===factor);if(existing){existing.textContent+=` · ${preset.targetFoodName}`;continue;}const option=document.createElement('option');option.value=factor;option.textContent=`${preset.targetFoodName} — ×${factor.replace('.',',')}`;select.append(option);}
  if(![...cookingFactorChoices.map(([factor])=>Number(factor)),...customChoices.map(preset=>Number(preset.factor))].some(factor=>factor===Number(value))){const option=document.createElement('option');option.value=String(value);option.textContent='×'+String(value).replace('.',',')+' — coefficient conservé';select.append(option);}
  select.value=String(value);
}

export function suggestRecipePortioning({yieldUnit,recipeType,name,instructions,ingredients}) {
  const text=normalize(instructions??'');
  const servings=ingredients.map(ingredient=>{
    if(ingredient.suggestedServingPart)return ingredient.suggestedServingPart;
    const label=normalize(ingredient.name??'');
    if(/^(riz|pates|quinoa|semoule|spaghettis?|penne|pommes? de terre)\b/.test(label))return 'starch';
    if(/^(courgettes?|carottes?|brocolis?|haricots verts|endives?|choux?|poireaux?|legumes)\b/.test(label))return 'vegetables';
    return 'main';
  });
  const result=mode=>({mode,parts:servings.map(part=>mode==='three'||mode==='separate'&&part==='starch'?part:'main')});
  if(['piece','slice'].includes(yieldUnit))return result('piece');
  if(['g','ml'].includes(yieldUnit)||/\b(one[ -]?pot|lasagnes?|gratins?)\b/.test(normalize(name??''))||
    /\b(dans la meme casserole|servir le tout ensemble|melanger tous les ingredients)\b/.test(text))return result('whole');
  if(['dish','salad'].includes(recipeType)&&servings.includes('main')&&servings.includes('starch')){
    if(servings.includes('vegetables')&&/\b(trois services|trois composants separes|servir chaque composant separement)\b/.test(text))return result('three');
    if(/\b(servir|presenter) (?:les |le )?(?:pates|riz|quinoa|feculents|semoule) (?:a part|separement)\b/.test(text))return result('separate');
  }
  return {mode:'ambiguous',parts:servings};
}

