// Catalogue classification is separate from the technical recipe type.
export const recipeCategoryRoles={dish:'Plat principal',salad:'Salade',accompaniment:'Accompagnement',dessert:'Dessert',beverage:'Boisson',sauce:'Sauce'};
const category=(id,label,recipeType,subs=[])=>({id,label,recipeType,subcategories:subs.map(([key,label])=>({id:id+'-'+key,label}))});
export const defaultRecipeCategories=[
 category('dish','Plats','dish',[['bowl','Bowls'],['gratin','Gratins'],['wok','Woks'],['pasta','Pâtes'],['stew','Mijotés']]),
 category('snacking','Snacking','dish',[['burrito','Burritos'],['wrap','Wraps'],['brick','Bricks'],['enchilada','Enchiladas'],['burger','Burgers'],['sandwich','Sandwichs'],['pizza','Pizzas'],['quiche','Quiches']]),
 category('salad','Salades','salad',[['mixed','Composées'],['raw','Crudités']]),
 category('accompaniment','Accompagnements','accompaniment',[['vegetables','Légumes'],['starch','Féculents']]),
 category('dessert','Desserts','dessert',[['cake','Gâteaux'],['muffin','Muffins'],['cream','Crèmes'],['compote','Compotes']]),
 category('sauce','Sauces','sauce',[['hot','Chaudes'],['cold','Froides']]),
 category('beverage','Boissons','beverage',[['smoothie','Smoothies'],['shake','Shakers'],['hot','Boissons chaudes']]),
];
const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const patterns=[
 ['snacking','burrito',/\bburritos?\b/],['snacking','wrap',/\bwraps?\b/],['snacking','brick',/\bbricks?\b/],['snacking','enchilada',/\benchiladas?\b/],['snacking','burger',/\b(?:burgers?|hamburgers?)\b/],['snacking','sandwich',/\bsandwich(?:s|es)?\b/],['snacking','pizza',/\bpizzas?\b/],['snacking','quiche',/\bquiches?\b/],
 ['dish','bowl',/\bbowls?\b/],['dish','gratin',/\bgratins?\b/],['dish','wok',/\bwoks?\b/],['dish','pasta',/\b(?:pates|pasta|spaghetti|lasagnes?|tagliatelles?|penne)\b/],['dish','stew',/\bmijotes?\b/],
 ['dessert','muffin',/\bmuffins?\b/],['dessert','cake',/\b(?:gateaux?|cakes?)\b/],['dessert','compote',/\bcompotes?\b/],
 ['beverage','smoothie',/\bsmoothies?\b/],['beverage','shake',/\b(?:shakes?|shakers?)\b/],
];
export function catalogCategories(saved, additions=[],types=[]){
 const result=structuredClone(saved??defaultRecipeCategories);
 for(const type of new Set([...types,...additions.map(a=>a.recipeType)])){
  if(!type||result.some(c=>c.recipeType===type))continue;
  const label=additions.find(a=>a.recipeType===type)?.label??recipeCategoryRoles[type]??type;
  result.push(category(type,label,type));
 }
 return result;
}
export function recipeCatalogClass(recipe,categories=defaultRecipeCategories){
 const type=recipe.recipeType??'dish',explicit=recipe.catalogClassification;
 if(explicit){
  const parent=explicit.subcategoryId?categories.find(c=>c.subcategories.some(s=>s.id===explicit.subcategoryId)):categories.find(c=>c.id===explicit.categoryId);
  if(parent&&parent.recipeType===type)return {categoryId:parent.id,subcategoryId:explicit.subcategoryId??null};
 }
 const name=normalize(recipe.name);
 if(!explicit)for(const [id,key,pattern] of patterns){
  const c=categories.find(c=>c.id===id&&c.recipeType===type);
  if(c&&pattern.test(name))return {categoryId:c.id,subcategoryId:c.subcategories.some(s=>s.id===id+'-'+key)?id+'-'+key:null};
 }
 const c=categories.find(c=>c.id===type&&c.recipeType===type)??categories.find(c=>c.recipeType===type);
 return {categoryId:c?.id??type,subcategoryId:null};
}
export function recipeCatalogLabel(recipe,categories){
 const classification=recipeCatalogClass(recipe,categories),c=categories.find(c=>c.id===classification.categoryId);
 return [c?.label??recipeCategoryRoles[recipe.recipeType]??recipe.recipeType,c?.subcategories.find(s=>s.id===classification.subcategoryId)?.label].filter(Boolean).join(' / ');
}
