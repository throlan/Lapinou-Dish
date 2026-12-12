import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePortionRule, roundPortionQuantity} from '../src/domain/portion-quantity.mjs';

test('rounding rules inherit by ingredient kind and preparation unit with explicit overrides',()=>{
  const milk={ingredientKind:'milk',unitId:'ml'};
  assert.equal(resolvePortionRule(milk).roundingStep,5);
  assert.equal(resolvePortionRule({...milk,unitId:'g'}).roundingStep,null);
  assert.equal(resolvePortionRule({...milk,food:{roundingStep:10},ingredient:{roundingStep:1},profile:{roundingStep:null}}).roundingStep,null);
  assert.equal(resolvePortionRule({ingredientKind:'cucumber',unitId:'piece'}).roundingStep,0.25);
});

test('rounds within converted bounds and reports an interval without a feasible step',()=>{
  assert.equal(roundPortionQuantity({target:90,minimum:80/0.85,roundingStep:10}).quantity,100);
  assert.equal(roundPortionQuantity({target:155,maximum:155,roundingStep:10}).quantity,150);
  assert.equal(roundPortionQuantity({target:2.82,roundingStep:1}).quantity,3);
  assert.equal(roundPortionQuantity({target:0.31,roundingStep:0.1}).quantity,0.3);
  assert.deepEqual(roundPortionQuantity({target:95,minimum:94,maximum:99,roundingStep:10}),
    {quantity:null,conflict:'rounding-step-outside-bounds'});
  assert.deepEqual(roundPortionQuantity({target:95,minimum:100,maximum:90}),
    {quantity:null,conflict:'incompatible-bounds'});
});
