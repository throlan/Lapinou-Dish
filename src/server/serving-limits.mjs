import {resolveIngredientCookingFactor} from '../../web/recipe-directory.js';
import {toGrams} from '../domain/foods.ts';

const types=new Map([
  ['viandes','meat'],['charcuteries','meat'],['produits a base de viande','meat'],
  ['legumes','vegetables'],['poissons','fish'],['oeufs','eggs'],['œufs','eggs'],
  ...['feculents','tubercules','pains','pates a tarte','cereales du petit-dejeuner','legumineuses'].map(name=>[name,'starch']),
]);
const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();

export function ingredientKind(food,part){
  const rawName=normalize(food.name),category=normalize(food.category);
  // Sauces and dairy are never principal proteins, even with an erroneous category.
  if(/^(?:skyr|fromage blanc|yaourt|yogourt|petit[- ]suisse|faisselle|jus de citron|sauce)\b/.test(rawName))return null;
  if(/^(?:tofu|tempeh|seitan|proteines? (?:de soja|vegetales?) texturees?|steak(?:s)? (?:vegg(?:ie|y)|vegetal|vegetaux|vegetariens?|de soja|de lentilles)|galette(?:s)? (?:vegetale|vegetales|de soja))\b/.test(rawName)||
    ['tofu','tempeh','seitan','substituts vegetaux de viande','alternatives vegetales a la viande'].includes(category))return 'tofu';
  const name=rawName.replace(/^(?:filet|blanc|escalope|steak|pave) (?:de |d['’])?/, '');
  if(/^(?:blanc|jaune) d['’](?:oeuf|œuf)|(?:oeuf|œuf), (?:blanc|jaune)/.test(rawName))return null;
  return types.get(category)??
    (/^(?:oeuf|œuf)s?\b/.test(name)?'eggs':
    /^(?:poulet|dinde|veau|boeuf|bœuf|porc|agneau|canard|lapin|mouton|viande)\b/.test(name)?'meat':
    /^(?:saumon|cabillaud|thon|truite|merlu|colin|dorade|sardine|maquereau|poisson)\b/.test(name)?'fish':
    /^(?:riz|pates|pain|semoule|quinoa|pommes? de terre|bagels?)\b/.test(name)||part==='starch'&&!food.category?'starch':part==='vegetables'&&!food.category?'vegetables':null);
}

// The portion rule cannot promote a non-protein food into the principal protein group.
const proteinKinds=new Set(['meat','fish','egg','tofu']);
export function partitionIngredientClassification(food,part,rule={}){
  const inferred=food?ingredientKind(food,part):null;
  const kind={eggs:'egg',vegetables:'vegetable'}[inferred]??inferred;
  const actualProtein=proteinKinds.has(kind);
  const requested=rule.ingredientKind;
  return {
    ingredientKind:actualProtein?kind:proteinKinds.has(requested)?kind:requested??kind,
    primaryProtein:actualProtein&&rule.primaryProtein!==false,
  };
}

export function suggestedIngredientService(food) {
  if (!food) return null;
  const kind = ingredientKind(food);
  if (kind === 'starch' || kind === 'vegetables') return kind;
  return null;
}

export function servingIngredientLoad(line,food,factors,part){
  if(!food||line.unitId==='pinch')return {};
  const kind=ingredientKind(food,part);
  if(!kind)return {};
  // An egg used for binding or breading is not a principal protein serving.
  // Its weight and nutrients remain in the recipe yield and nutrition.
  if(['meat','fish','tofu','eggs'].includes(kind)&&line.portionRule?.primaryProtein===false)return {};
  if(kind==='eggs'&&line.unitId==='piece')return {eggs:line.quantity};
  const grams=toGrams(line.quantity,line.unitId,food);
  const factor=resolveIngredientCookingFactor(line,factors?.[part]);
  if(kind==='eggs'){
    const piece=food.gramsPerUnit.piece;
    return {eggs:grams!=null&&piece>0?grams/piece:null};
  }
  const alreadyCooked=line.cookingState==='already_cooked'||kind!=='tofu'&&line.cookingState==='legacy'&&/\b(cuit|cuite|bouilli|roti|grille|appertise|fume)s?\b/.test(normalize(food.name));
  if(kind==='starch'||kind==='vegetables')return {[kind]:grams==null?null:line.cookingState==='served_raw'||alreadyCooked?grams:factor==null?null:grams*factor};
  return {[kind]:grams==null?null:alreadyCooked?line.foodCookingFactor>0?grams/line.foodCookingFactor:null:grams};
}

export function addServingLoad(total,load,scale=1){
  for(const [key,value] of Object.entries(load??{})){
    total[key]=value==null||total[key]===null?null:(total[key]??0)+value*scale;
  }
}


