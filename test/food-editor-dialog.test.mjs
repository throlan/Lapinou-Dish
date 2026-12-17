import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createFoodEditorDialog} from '../web/food-editor-dialog.js';

function setup(){
  const keys=['general','measures','portioning','shopping'];
  const body={scrollTop:99},handlers={};
  const tabs=keys.map(key=>({dataset:{foodTab:key},hidden:false,attrs:{},events:{},setAttribute(name,value){this.attrs[name]=value;},addEventListener(name,fn){this.events[name]=fn;},focus(){this.focused=true;}}));
  const panels=keys.map(key=>({dataset:{foodPanel:key},hidden:false}));
  const form={querySelector(){return body;},querySelectorAll(selector){return selector==='[data-food-tab]'?tabs:panels;},addEventListener(name,fn){handlers[name]=fn;}};
  const controller=createFoodEditorDialog({querySelector:()=>form});
  return {tabs,panels,body,handlers,controller};
}
test('food editor tabs retain every field, disable unavailable panels and support keyboard navigation',()=>{
  const {tabs,panels,body,controller}=setup();
  assert.deepEqual(panels.map(p=>p.hidden),[false,true,true,true]);
  tabs[1].events.click();
  assert.deepEqual(panels.map(p=>p.hidden),[true,false,true,true]);
  assert.equal(body.scrollTop,0);
  controller.setAvailable('portioning',false);
  tabs[1].events.keydown({key:'ArrowRight',preventDefault(){}});
  assert.equal(tabs[3].attrs['aria-selected'],'true');
  assert.equal(tabs[3].focused,true);
  controller.setAvailable('shopping',false);
  assert.equal(tabs[0].attrs['aria-selected'],'true');
  assert.equal(controller.select('shopping'),false);
});
test('correction focus and first native validation error reveal the relevant tab',async()=>{
  const {panels,handlers,controller}=setup();
  const field=index=>({closest:()=>panels[index]});
  controller.reveal(field(1));assert.equal(panels[1].hidden,false);
  handlers.invalid({target:field(3)});handlers.invalid({target:field(0)});
  assert.equal(panels[3].hidden,false);
  await Promise.resolve();
  handlers.invalid({target:field(0)});assert.equal(panels[0].hidden,false);
});
test('compact dialog retains existing named inputs, unique labelled panels and submit controls',async()=>{
  const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
  const dialog=html.slice(html.indexOf('<dialog id="food-dialog"'),html.indexOf('<dialog id="food-category-dialog"'));
  for(const field of ['name','foodCategory','brand','aliases','energyKcal','proteinG','carbohydrateG','fatG','fibreG','cookingFactor','gramsPerMillilitre','tspGrams','tbspGrams','scoopGrams','cupGrams','pieceGrams','purchaseMode','purchaseSingularLabel','purchasePluralLabel','purchaseCoveredQuantity','purchaseCoveredUnitId','purchaseEstimateNote','shoppingUnitId','shoppingGroupId','shoppingPackageQuantity','shoppingOrderLinkId']){
    assert.equal([...dialog.matchAll(new RegExp('name="'+field+'"','g'))].length,1,field);
  }
  for(const key of ['general','measures','portioning','shopping']){
    assert.ok(dialog.includes('aria-controls="food-panel-'+key+'"'));
    assert.ok(dialog.includes('aria-labelledby="food-tab-'+key+'"'));
  }
  assert.ok(dialog.includes('id="save-food"'));
  assert.ok(dialog.includes('id="find-external-nutrition"'));
  assert.ok(!dialog.includes('Comment les conversions sont utilisées'));
});

test('server serves both assets referenced by the compact editor',async()=>{
  const server=await readFile(new URL('../src/server/app.mjs',import.meta.url),'utf8');
  assert.ok(server.includes("['/food-editor-dialog.js', ['food-editor-dialog.js', 'text/javascript; charset=utf-8']]"));
  assert.ok(server.includes("['/food-editor-dialog.css', ['food-editor-dialog.css', 'text/css; charset=utf-8']]"));
});
