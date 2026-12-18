import {resolveIngredientCookingFactor} from '../../web/recipe-directory.js';
import {resolvePortionRule, roundPortionQuantity} from './portion-quantity.mjs';

const EPS=1e-7;
const adjustable=rule=>['adjust-calories','adjust-weight'].includes(rule.behavior);
const fixed=rule=>['fixed-per-person','fixed-per-preparation'].includes(rule.behavior);
const fail=(code,lineId,personId)=>({error:'incompatible-portion-rules',warnings:[{code,lineId,personId}]});

// Independent service portions: never distribute a heterogeneous plate by mass.
// Nutrients use preparation units; the cooked factor only determines served mass.
export function partitionIndividualServices(inputs,profiles,originalServings,plateShares=null) {
  if (!(originalServings>0)||!profiles.length) return fail('invalid-original-servings');
  const rows=[];
  for(const input of inputs){
    const rule=resolvePortionRule(input);
    const factor=resolveIngredientCookingFactor({...input,cookingFactor:input.ingredientCookingFactor},input.legacyCookingFactor,'adapted');
    const water=rule.retainedWaterGPerUnit??0;
    if(!(input.gramsPerUnit>0)||!Number.isFinite(input.kcalPerUnit)||input.kcalPerUnit<0||
       !(factor>0)||water<0||water>Math.max(0,input.gramsPerUnit*(1-factor))+EPS)
      return fail('missing-conversion-or-energy',input.id);
    const cooked=input.gramsPerUnit*factor+water;
    const loads={};
    const kind=input.ingredientKind;
    if(kind==='egg'){
      if(input.unitId!=='piece') return fail('missing-egg-piece-conversion',input.id);
      loads.eggs=1;
      rule.roundingStep=1;
    }else if(['meat','fish','tofu'].includes(kind)){
      const raw=input.cookingState==='already_cooked'
        ? input.gramsPerUnit/input.foodCookingFactor : input.gramsPerUnit;
      if(!(raw>0)||!Number.isFinite(raw)) return fail('missing-cooking-factor',input.id);
      loads[kind]=raw;
      loads.proteinMass=raw;
    }else if(kind==='starch'||['vegetable','frozenVegetable'].includes(kind)){
      loads[kind==='starch'?'starch':'vegetables']=cooked;
    }
    const min=rule.minimum??0,max=rule.maximum??Infinity;
    const target=rule.behavior==='fixed-per-preparation'?rule.target/profiles.length:
      rule.target??input.originalQuantity/originalServings;
    if(!Number.isFinite(target)||target<0||min>max) return fail('invalid-portion-rule',input.id);
    // Database stores five decimal places. Use a fine step for continuous quantities.
    const step=rule.roundingStep??0.00001;
    const bounds={minimum:fixed(rule)?Math.max(min,target):min,maximum:fixed(rule)?Math.min(max,target):max,roundingStep:step};
    const q=roundPortionQuantity({...bounds,target:adjustable(rule)&&!input.primaryProtein?min:target}).quantity;
    if(q===null)return fail('rounding-step-outside-bounds',input.id);
    rows.push({...input,rule,cooked,loads,bounds,q,target,step});
  }
  const byId=new Map(rows.map(row=>[row.id,row]));
  if(byId.size!==rows.length)return fail('duplicate-ingredient-id');
  const dependencies=[];
  const pending=new Set(rows.filter(row=>row.rule.behavior==='proportional'));
  while(pending.size){
    const ready=[...pending].filter(row=>byId.has(row.rule.referenceId)&&!pending.has(byId.get(row.rule.referenceId)));
    if(!ready.length)return fail('invalid-ingredient-dependencies');
    for(const row of ready){
      if(row.primaryProtein||!Number.isFinite(row.rule.ratio)||row.rule.ratio<0)
        return fail('invalid-ingredient-dependencies',row.id);
      pending.delete(row);dependencies.push(row);
    }
  }
  const sync=q=>{
    for(const row of dependencies){
      q.set(row.id,roundPortionQuantity({...row.bounds,target:q.get(row.rule.referenceId)*row.rule.ratio}).quantity);
    }
    return [...q.values()].every(value=>value!==null);
  };
  const totals=q=>{
    const t={weight:0,kcal:0};
    for(const row of rows){
      const amount=q.get(row.id);
      t.weight+=row.cooked*amount;t.kcal+=row.kcalPerUnit*amount;
      for(const [key,value] of Object.entries(row.loads))t[key]=(t[key]??0)+value*amount;
    }
    return t;
  };
  const fits=(t,profile)=>t.weight<=profile.maximumCookedG+EPS&&
    Object.entries(profile.servingCaps??{}).every(([key,cap])=>(t[key]??0)<=cap+EPS);
  const base=new Map(rows.map(row=>[row.id,row.q]));
  if(!sync(base))return fail('incompatible-bounds');
  // One shared protein allocation, including all sources. Preserve fixed rules;
  // scale adjustable reference amounts together against the strictest profile cap.
  for(const key of ['proteinMass','meat','fish','tofu','eggs']){
    const cap=Math.min(...profiles.map(profile=>profile.servingCaps?.[key]??Infinity));
    const total=totals(base)[key]??0;
    if(total<=cap+EPS)continue;
    const candidates=rows.filter(row=>row.primaryProtein&&!fixed(row.rule)&&row.loads[key]);
    const reducible=candidates.reduce((sum,row)=>sum+base.get(row.id)*row.loads[key],0);
    if(!(reducible>0)||total-reducible>cap+EPS)return fail('protein-cap-conflict');
    const ratio=(cap-total+reducible)/reducible;
    for(const row of candidates){
      const maximum=Math.min(row.bounds.maximum,base.get(row.id)*ratio);
      const q=roundPortionQuantity({...row.bounds,target:maximum,maximum}).quantity;
      if(q===null)return fail('protein-cap-conflict',row.id);
      base.set(row.id,q);
    }
    if(!sync(base))return fail('incompatible-bounds');
  }

  const preparations=[];
  for(const profile of profiles){
    const q=new Map(base);
    if(!fits(totals(q),profile))return fail('preparation-exceeds-profile-cap',undefined,profile.id);
    // In a three-service recipe the two independently served sides share the remaining
    // capacity by the household's configured served-weight proportions, not by a
    // sequential calorie fill. Fixed amounts and all explicit minima remain reserved.
    let ratioLimited=false;
    const sideParts=['starch','vegetables'];
    const proportioned=sideParts.every(part=>plateShares?.[part]>0&&rows.some(row=>row.part===part));
    if(proportioned){
      const denominator=plateShares.starch+plateShares.vegetables;
      const shares=Object.fromEntries(sideParts.map(part=>[part,plateShares[part]/denominator]));
      const initial=new Map(q);
      const partWeight=(quantities,part)=>rows.filter(row=>row.part===part).reduce((sum,row)=>sum+row.cooked*quantities.get(row.id),0);
      const mutable=Object.fromEntries(sideParts.map(part=>[part,rows.filter(row=>row.part===part&&adjustable(row.rule)&&!row.primaryProtein)]));
      const initialWeight=Object.fromEntries(sideParts.map(part=>[part,partWeight(initial,part)]));
      const energyLimit=Math.max(profile.targetKcal,totals(initial).kcal);
      let high=Math.max(0,profile.maximumCookedG-(totals(initial).weight-initialWeight.starch-initialWeight.vegetables));
      for(const part of sideParts){
        const maximum=mutable[part].reduce((sum,row)=>sum+(row.bounds.maximum-initial.get(row.id))*row.cooked,initialWeight[part]);
        high=Math.min(high,maximum/shares[part]);
      }
      const tryAt=scale=>{
        for(const [id,quantity] of initial)q.set(id,quantity);
        for(const part of sideParts){
          const extra=Math.max(0,scale*shares[part]-initialWeight[part]);
          const candidates=mutable[part];
          // Preserve the recipe's relative ingredient weights inside each side.
          const weights=candidates.map(row=>Math.max(0,row.originalQuantity??0)*row.cooked);
          const sum=weights.reduce((a,b)=>a+b,0);
          for(const [index,row] of candidates.entries()){
            const share=sum>0?weights[index]/sum:1/candidates.length;
            const maximum=Math.min(row.bounds.maximum,initial.get(row.id)+extra*share/row.cooked);
            const quantity=roundPortionQuantity({...row.bounds,target:maximum,maximum}).quantity;
            if(quantity===null)return false;
            q.set(row.id,quantity);
          }
        }
        return sync(q)&&fits(totals(q),profile)&&totals(q).kcal<=energyLimit+EPS;
      };
      let low=0;
      if(!tryAt(high)){
        for(let i=0;i<48&&high-low>1e-10;i++){
          const mid=(low+high)/2;
          if(tryAt(mid))low=mid;else high=mid;
        }
        if(!tryAt(low))return fail('incompatible-portion-rules',undefined,profile.id);
      }
      const starch=partWeight(q,'starch'),veg=partWeight(q,'vegetables');
      const tolerance=1+sideParts.reduce((sum,part)=>sum+mutable[part].reduce((n,row)=>n+Math.min(row.step*row.cooked,profile.maximumCookedG),0),0);
      ratioLimited=Math.abs(veg-starch*shares.vegetables/shares.starch)>tolerance;
    }else{
      // Reserve all explicit minima and all fixed/common ingredients first.
      // Increase sides only within both remaining profile capacity and configured
      // energy budget, with dependent ingredients included in each trial.
      for(const behavior of ['adjust-calories','adjust-weight']){
        for(const row of rows.filter(row=>row.rule.behavior===behavior&&!row.primaryProtein)){
          const initial=q.get(row.id),t=totals(q);
          const limit=Math.max(profile.targetKcal,t.kcal);
          let low=initial,high=Math.min(row.bounds.maximum,initial+Math.max(0,profile.maximumCookedG-t.weight)/row.cooked);
          const tryAt=maximum=>{
            q.set(row.id,roundPortionQuantity({...row.bounds,target:maximum,maximum}).quantity??initial);
            return sync(q)&&fits(totals(q),profile)&&totals(q).kcal<=limit+EPS;
          };
          if(!tryAt(high)){
            for(let i=0;i<48&&high-low>1e-10;i++){
              const mid=(low+high)/2;
              if(tryAt(mid))low=mid;else high=mid;
            }
            tryAt(low);
          }
        }
      }
  
    }
    const total=totals(q);
    if(!fits(total,profile))return fail('preparation-exceeds-profile-cap',undefined,profile.id);
    for(const part of ['main','starch','vegetables']){
      const lines=rows.filter(row=>row.part===part&&q.get(row.id)>0).map(row=>({
        id:row.id,unitId:row.unitId,quantity:q.get(row.id),cookedG:q.get(row.id)*row.cooked,kcal:q.get(row.id)*row.kcalPerUnit,
      }));
      const cookedG=Number(lines.reduce((sum,line)=>sum+line.cookedG,0).toFixed(5));
      if(!cookedG){if(part==='main')return fail('empty-main-service',undefined,profile.id);continue;}
      const kcal=lines.reduce((sum,line)=>sum+line.kcal,0);
      preparations.push({part:part==='main'?undefined:part,preparation:{lines,cookedG,kcal,warnings:[]},
        amounts:[{personId:profile.id,quantity:cookedG}]});
    }
    if(ratioLimited)preparations.at(-1).preparation.warnings.push({code:'plate-ratio-limited',personId:profile.id});
    if(total.kcal>profile.targetKcal+1)preparations.at(-1).preparation.warnings.push({
      code:'energy-target-exceeded',personId:profile.id,kcal:total.kcal-profile.targetKcal});
  }
  return {preparations};
}
