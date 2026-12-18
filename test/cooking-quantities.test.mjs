import test from 'node:test';
import assert from 'node:assert/strict';
import {roundCookingLines,cookingAdjustments,applyCookingAdjustments,formatKitchenFraction} from '../web/cooking-quantities.js';
const food=(id,q,unitId,foodCategory,extra={})=>({foodId:id,unitId,foodCategory,scaledQuantity:q,...extra});
test('kitchen rounding changes only raw weights and keeps very small quantities',()=>{
 const source=[food('rice',201.74,'g','Féculents'),food('veg',409.19,'g','Légumes'),food('oil',10.23,'g','Huiles'),food('spice',1.48,'tsp','Épices'),food('tiny',.01,'tsp','Épices'),food('garlic',1.02,'piece','Herbes',{foodName:'Ail, cru'}),food('exact',409.19,'g','Légumes',{foodPortionRule:{roundingStep:null}})];
 const rounded=roundCookingLines(source,'dish');
 assert.deepEqual(rounded.map(l=>l.scaledQuantity),[200,410,10,1.5,.01,1,409.19]);
 assert.equal(source[0].scaledQuantity,201.74);
 assert.equal(roundCookingLines(source,'cake')[0].scaledQuantity,201.74);
 assert.equal(formatKitchenFraction(1.25),'1 ¼');assert.equal(formatKitchenFraction(.5),'½');assert.equal(formatKitchenFraction(.23),null);
});
test('adjustments aggregate across services and server rejects stale or excessive weights',()=>{
 const source=[food('rice',101.2,'g','Féculents'),food('rice',101.2,'g','Féculents')];
 const adjustments=cookingAdjustments(roundCookingLines(source,'dish'));
 assert.deepEqual(adjustments,[{foodId:'rice',unitId:'g',expectedQuantity:202.4,quantity:200}]);
 const raw=source.map(l=>({...l,quantity:l.scaledQuantity}));
 assert.equal(applyCookingAdjustments(raw,adjustments)[0].quantity,200);
 assert.equal(applyCookingAdjustments(raw,adjustments).length,1);
 assert.equal(applyCookingAdjustments(raw,[{...adjustments[0],expectedQuantity:203}]),null);
 assert.equal(applyCookingAdjustments(raw,[{...adjustments[0],quantity:100}]),null);
 assert.equal(applyCookingAdjustments(raw,[{...adjustments[0],foodId:'unknown'}]),null);
 assert.deepEqual(applyCookingAdjustments(raw,[]),raw);
});
