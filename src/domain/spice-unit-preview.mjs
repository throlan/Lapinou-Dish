
const plain=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function spiceUnitPreview(row){
 const name=plain(row.foodName),category=plain(row.foodCategory);
 if(!['epices','herbes','sels'].includes(category)||/\b(frais|fraiche|fraiches|racine|gousse|feuille|clou|aliment moyen)\b/.test(name))return null;
 if(category==='herbes'&&!/seche|poudre|deshydrate/.test(name))return null;
 const grams=Number(row.quantity)*(row.unitId==='kg'?1000:1);
 if(!['g','kg'].includes(row.unitId)||!(grams>0))return null;
 const candidates=[];
 for(const unitId of ['tsp','tbsp']){
  const measure=Number(row.conversions?.[unitId]?.grams);
  if(!(measure>0))continue;
  const quantity=Math.round(grams/measure*4)/4;
  if(quantity<=0)continue;
  const equivalentG=quantity*measure,relativeError=Math.abs(equivalentG-grams)/grams;
  candidates.push({unitId,quantity,equivalentG,relativeError,source:row.conversions[unitId].source});
 }
 // Prefer cups/spoons only within a conservative tolerance; prefer simpler
 // practical quantities when both measures are equally close.
 candidates.sort((a,b)=>a.relativeError-b.relativeError||a.quantity-b.quantity);
 const proposed=candidates[0];
 return {...row,grams,status:proposed?.relativeError<=.05?'proposal':candidates.length?'keep-grams':'missing-or-too-small',...(proposed?{proposed}:{})};
}
