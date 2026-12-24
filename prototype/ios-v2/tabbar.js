// Browser equivalents of the iOS primary tab symbols, including GoldMoneyBagShape.
const tabSymbols={
  home:'<path d="M2 2v16h19M3 12l5-4 5 3 7-6"/><g fill="currentColor" stroke="none"><circle cx="8" cy="8" r="2.3"/><circle cx="13" cy="11" r="2.3"/><circle cx="20" cy="5" r="2.3"/></g>',
  holdings:'<path transform="translate(1) scale(.2)" stroke="none" fill="currentColor" d="M29 4 Q34 -1 50 5.5 Q66 -1.5 73 4 Q82 16 67 24 Q50 29 32 24 Q20 14 29 4 Z M32 33 Q50 37 68 33 C78 47 96 72 88 85 Q86 98 70 98 H30 Q14 98 12 85 C4 72 22 47 32 33Z"/>',
  calendar:'<rect x="1.5" y="1.5" width="19" height="17" rx="2.6"/><path d="M2 5h18"/>'+Array.from({length:11},(_,i)=>'<rect x="'+(4.7+(i+1)%4*3.6)+'" y="'+(7+Math.floor((i+1)/4)*3.3)+'" rx=".35" width="1.8" height="1.8" stroke="none" fill="currentColor"/>').join(''),
  user:'<path stroke="none" fill="currentColor" d="M11 .5a4.4 4.8 0 1 0 0 9.6 4.4 4.8 0 1 0 0-9.6M11 11.7C5.4 11.7 2 15.2 2 18q0 1.5 2 1.5h14q2 0 2-1.5c0-2.8-3.4-6.3-9-6.3"/>'
};
function floatingDock(page){
 const tabs=rootPages.map(key=>{
   const selected=key===page?'aria-current="page"':'';
   return `<button data-act="tab:${key}" ${selected}>
     ${selected?'<span class="selection"></span>':''}
     <svg width="22" height="20" viewBox="0 0 22 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">${tabSymbols[key]}</svg>
     ${labels[key]}</button>`;
 });
 return `<nav class="floatingDock" aria-label="主导航">
   <div class="floatingTabs">${tabs.join('')}</div>
   ${ib('go:edit','plus','添加黄金','floatingAdd')}
 </nav>`;
}
function slideSelection(el,previous,key){
 const delta=rootPages.indexOf(previous.slice(4))-rootPages.indexOf(key);
 if(!delta||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const pill=el.querySelector('.floatingTabs .selection');
 pill.animate([{transform:'translateX('+(100*delta)+'%)'},{transform:'translateX(0)'}],
   {duration:320,easing:'cubic-bezier(.2,.85,.28,1.07)'});
}
