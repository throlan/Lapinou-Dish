import test from 'node:test';
import assert from 'node:assert/strict';
import {spiceUnitPreview} from '../src/domain/spice-unit-preview.mjs';
const row={foodName:'Paprika, poudre',foodCategory:'Épices',quantity:2.3,unitId:'g',conversions:{tsp:{grams:2.3,source:'reference'},tbsp:{grams:6.8,source:'reference'}}};
test('spice preview uses known individual weights and does not invent a conversion',()=>{
 const p=spiceUnitPreview(row);assert.equal(p.status,'proposal');assert.equal(p.proposed.unitId,'tsp');assert.equal(p.proposed.quantity,1);assert.equal(p.proposed.equivalentG,2.3);
 assert.equal(spiceUnitPreview({...row,quantity:.1}).status,'missing-or-too-small');
 assert.equal(spiceUnitPreview({...row,conversions:{}}).status,'missing-or-too-small');
 assert.equal(spiceUnitPreview({...row,foodName:'Gingembre, racine fraîche'}),null);
 assert.equal(spiceUnitPreview({...row,foodName:'Ail, cru',foodCategory:'Herbes'}),null);
 assert.equal(spiceUnitPreview({...row,unitId:'tsp'}),null);
});
