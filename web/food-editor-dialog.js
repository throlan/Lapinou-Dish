// Compact food editor. Tabs only change presentation; inputs stay in the same form.
export function createFoodEditorDialog(doc=document){
  const form=doc.querySelector('#food-form'),body=form.querySelector('.food-editor-body');
  const tabs=[...form.querySelectorAll('[data-food-tab]')];
  const panels=[...form.querySelectorAll('[data-food-panel]')];
  let active='general',invalidPending=false;
  const available=()=>tabs.filter(tab=>!tab.hidden);
  function select(key,{focus=false}={}){
    const target=available().find(tab=>tab.dataset.foodTab===key);
    if(!target)return false;
    active=key;
    for(const tab of tabs){
      const selected=tab===target;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex=selected?0:-1;
    }
    for(const panel of panels)panel.hidden=panel.dataset.foodPanel!==key;
    body.scrollTop=0;
    if(focus)target.focus({preventScroll:true});
    return true;
  }
  function setAvailable(key,enabled){
    const tab=tabs.find(item=>item.dataset.foodTab===key);
    if(!tab)return;
    tab.hidden=!enabled;
    if(!enabled&&active===key)select('general');
  }
  function reveal(field){
    const panel=field?.closest('[data-food-panel]');
    return panel?select(panel.dataset.foodPanel):false;
  }
  for(const tab of tabs){
    tab.addEventListener('click',()=>select(tab.dataset.foodTab));
    tab.addEventListener('keydown',event=>{
      const choices=available(),index=choices.indexOf(tab);
      const positions={ArrowRight:(index+1)%choices.length,ArrowLeft:(index+choices.length-1)%choices.length,Home:0,End:choices.length-1};
      if(Object.hasOwn(positions,event.key)){
        event.preventDefault();
        select(choices[positions[event.key]].dataset.foodTab,{focus:true});
      }
    });
  }
  // Native form validation still sees inputs from all tabs. Reveal the first
  // invalid input before the browser tries to focus it.
  form.addEventListener('invalid',event=>{
    if(invalidPending)return;
    invalidPending=true;
    reveal(event.target);
    queueMicrotask(()=>{invalidPending=false;});
  },true);
  select('general');
  return {select,setAvailable,reveal};
}
