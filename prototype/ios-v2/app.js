const pages={home,holdings,calendar,user,edit:formPage,calculator:formPage,profit,receipt,dispose,record,vault,
  insights,history:logPage,alerts,macro,indicator,knowledge,article,poster,login,settings,membership,feedback,welcome};
const overlays=['trends','filter','goal','basis','books'];
const lightStatus=['home','user','welcome'];
const fallbacks={trends:'home',filter:'holdings',goal:'vault',basis:'home',books:'holdings'};
const oldNames={home:'行情图表',holdings:'持有',calendar:'日历',user:'我的',edit:'记一笔',settings:'设置',vault:'攒金盒'};
const mobile=matchMedia('(max-width:680px)');
const [first,requested]=location.hash.slice(1).split('/');
let start=Object.hasOwn(labels,first)?first:'home';
const themes=document.body.classList.contains('themes');
const polish=document.body.classList.contains('polish');
const tabReview=document.body.classList.contains('tabReview');
const modes=$$('.modes button').map(button=>button.dataset.mode);
const defaultMobile=tabReview?'floating':'gold';
const initialMode=themes&&!polish?(mobile.matches?defaultMobile:'duo'):(mobile.matches?'single':'gallery');
let mode=modes.includes(requested)?requested:initialMode;
const paired=()=>mode==='compare'||mode==='duo';
const followers=screen=>mode==='duo'?screens.filter(other=>other!==screen):[];
let screens=[];
let focusedScreen;
const activeScreen=()=>polish&&mode==='gallery'&&screens.includes(focusedScreen)?focusedScreen:screens[0];
if(themes&&!polish){
 const choice=$('#plain');
 const applyStyle=()=>{
   document.body.classList.toggle('plain',choice.checked);
   const url=new URL(location.href);
   if(choice.checked)url.searchParams.delete('detail');
   else url.searchParams.set('detail','1');
   history.replaceState(null,'',url);
 };
 choice.checked=new URL(location.href).searchParams.get('detail')!=='1';
 choice.onchange=applyStyle;
 applyStyle();
}
$('#logo').innerHTML=mark;
$('#quick').innerHTML='<option value="" disabled>页面</option>'+Object.entries(labels).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('');
$('#quick').onchange=e=>{start=e.target.value;renderStage()};
$('#reset').insertAdjacentHTML('afterbegin',icon('reset',15));
document.body.insertAdjacentHTML('beforeend',metalDefs);

function status(){
 return `<div class="status"><b>9:41</b><span></span>
 <svg width="68" height="14" viewBox="0 0 68 14" aria-hidden="true" fill="currentColor">
 <path d="M0 9h3v4H0zm5-2h3v6H5zm5-3h3v9h-3zm5-3h3v12h-3z"/>
 <path d="M23 5Q31-2 39 5M26 8q5-5 10 0m-7 3q2-2 4 0" fill="none" stroke="currentColor" stroke-width="2.6"/>
 <rect x="44" y="1" width="21" height="12" rx="3" fill="none" stroke="currentColor"/><rect x="46" y="3" width="17" height="8" rx="1.5"/><path d="M67 5h1v4h-1z"/></svg></div>`;
}
function dock(page){
 const links=rootPages.map(k=>btn('tab:'+k,icon(k,23)+labels[k],k===page?'active':''));
 links.splice(2,0,ib('go:edit','plus','记一笔','add'));
 return `<footer>${links.join('')}</footer>`;
}
function draw(screen,scroll=0){
 const {el,s,uid}=screen;
 const overlay=overlays.includes(s.page);
 const key=overlay?(s.stack.at(-1)?.page||fallbacks[s.page]):s.page;
 const body=(pages[key]||secondary)({...s,page:key,refined:screen.refined},uid);
 const top=lightStatus.includes(key)?' lightText':'';
 const main=rootPages.includes(key);
 const previous=el.querySelector('.floatingTabs [aria-current]')?.dataset.act;
 const bar=main?(screen.floating?floatingDock(key):dock(key)):'';
 el.className='frame'+top+(mobile.matches&&!paired()?' handheld':'');
 el.innerHTML=status()+`<div class="scroll ${main?'main':''}" ${overlay?'inert':''}>${body}</div>`+bar+
    (overlay?secondary(s):'')+'<div class="handle"></div><output role="status"></output>';
 if(screen.refined)refinePage(el,s,key);
 el.querySelector('.scroll').scrollTop=overlay?(s.stack.at(-1)?.scroll||0):scroll;
 if(screen.floating&&main&&previous)slideSelection(el,previous,key);
 let name='';
 if(polish){
   if(mode==='duo')name=screen.refined?'打磨后':'打磨前';
 }else if(tabReview)name=screen.floating?'悬浮底栏':'当前底栏';
 else if(themes)name=screen.gold?'黑金':'墨绿';
 else if(mode==='compare')name='新版';
 el.parentElement.querySelector('figcaption').innerHTML=(name?name+' · ':'')+'<b>'+labels[s.page]+'</b>';
}
function notify(screen,text){
 for(const target of [screen,...followers(screen)])showToast(target,text);
}
function showToast(screen,text){
 const out=screen.el.querySelector('output');
 out.textContent=text;
 clearTimeout(screen.timer);
 screen.timer=setTimeout(()=>{out.textContent=''},2200);
}
function shareState(screen,bookChanged){
 for(const other of screens){
   if(other===screen)continue;
   if(bookChanged&&['edit','calculator','record','receipt','dispose','books'].includes(other.s.page)){
     other.s=state('holdings');
   }else if(['edit','calculator','dispose','feedback','alerts','books'].includes(other.s.page))continue;
   draw(other,other.el.querySelector('.scroll').scrollTop);
 }
}
function syncIndex(){
 const key=activeScreen().s.page;
 $('#quick').value=key;
 if(mode==='compare'){
   const old=oldPages.includes(key)?key:oldPages.includes(screens[0].s.stack[0]?.page)?screens[0].s.stack[0].page:'home';
   const img=$('.old');
   img.src='../mini-preview/compare/ios/after/'+old+'.png';
   img.alt='上一版 iOS '+oldNames[old];
   img.parentElement.nextElementSibling.textContent='上一版 · '+oldNames[old]+(key!==old?'（参考）':'');
 }
 $$('#jump button').forEach(b=>b.classList.toggle('active',b.dataset.key===key));
 $('#jump select').value=key;
 if(!$('#jump select').value)$('#jump select').selectedIndex=0;
 history.replaceState(null,'','#'+key+'/'+mode);
}
// Mode switches retain the current page, unsubmitted fields and scroll position.
function switchView(nextMode){
 const current=activeScreen();
 start=current.s.page;
 mode=nextMode;
 renderStage(themes?{
   s:current.s,
   scroll:current.el.querySelector('.scroll').scrollTop,
   sheetScroll:current.el.querySelector('.sheet')?.scrollTop,
   fields:[...current.el.querySelectorAll('[name]')]
 }:null);
}
function renderStage(previous=null){
 const small=mobile.matches;
 if(small&&mode==='gallery')mode='single';
 if(mode==='compare'&&!oldPages.includes(start))start=screens[0]?.s.stack.findLast(x=>oldPages.includes(x.page))?.page||'home';
 document.body.classList.toggle('compare',paired());
 if(themes)$('#hint').textContent=mode==='duo'?'联动 · 示例数据':'示例数据';
 $$('.modes button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
 const menu=mode==='compare'?oldPages:Object.keys(labels);
 $('#jump').innerHTML=menu.slice(0,7).map(k=>`<button data-key="${k}">${labels[k]}</button>`).join('')+
    `<select aria-label="更多页面" ${mode==='compare'?'hidden':''}><option value="" disabled selected>更多页面</option>${menu.slice(7).map(k=>`<option value="${k}">${labels[k]}</option>`).join('')}</select>`;
 const n=mode==='gallery'?(innerWidth>=1150?3:2):1;
 const slots=[start,...rootPages.filter(k=>k!==start)].slice(0,n);
 if(mode==='gallery'&&rootPages.includes(start)){
   for(let i=0;i<n;i++)slots[i]=rootPages[(rootPages.indexOf(start)+i)%4];
 }
 if(mode==='compare')slots.unshift('old');
 if(mode==='duo')slots.push(start);
 const stage=$('#stage');
 stage.innerHTML=slots.map(k=>`<figure class="slot"><div class="frame">${k==='old'?'<img class="old" alt="上一版">':''}</div><figcaption></figcaption></figure>`).join('');
 screens=[];
 focusedScreen=null;
 const sharedPage=themes&&mode!=='gallery'?(previous?.s||state(start)):null;
 $$('.slot').forEach((figure,i)=>{
   if(slots[i]==='old')return;
   const el=figure.firstElementChild;
   const right=mode==='duo'&&i===1;
   const gold=polish||tabReview||mode==='gold'||right;
   const floating=polish||(tabReview&&(mode==='floating'||right));
   const refined=polish&&(mode!=='duo'||right);
   figure.classList.toggle('refined',refined);
   const screen={el,gold,floating,refined,s:sharedPage||(i===0&&previous?.s)||state(slots[i]),uid:i};
   if(themes)figure.dataset.theme=gold?'gold':'green';
   screens.push(screen);
   const restore=previous&&(mode!=='gallery'||i===0);
   draw(screen,restore?previous.scroll:0);
   if(restore){
     for(const field of previous.fields)copyInput(screen,field);
     const sheet=el.querySelector('.sheet');
     if(sheet)sheet.scrollTop=previous.sheetScroll||0;
   }
   if(mode==='duo')el.addEventListener('scroll',e=>{
     const selector=e.target.matches('.scroll')?'.scroll':e.target.matches('.sheet')?'.sheet':null;
     if(!selector)return;
     for(const other of followers(screen)){
       const mirror=other.el.querySelector(selector);
       if(!mirror)continue;
       if(polish){
         const fraction=e.target.scrollTop/Math.max(1,e.target.scrollHeight-e.target.clientHeight);
         const top=fraction*(mirror.scrollHeight-mirror.clientHeight);
         if(Math.abs(top-mirror.scrollTop)>1)mirror.scrollTop=top;
       }else if(mirror.scrollTop!==e.target.scrollTop)mirror.scrollTop=e.target.scrollTop;
     }
   },true);
   el.addEventListener('click',event=>{
     const button=event.target.closest('[data-act]');
     if(button)act(screen,button.dataset.act);
   });
   el.addEventListener('input',event=>{
     input(screen,event.target);
     for(const other of followers(screen))copyInput(other,event.target);
   });
   el.addEventListener('pointerdown',e=>{
     if(polish&&mode==='gallery'&&screen!==focusedScreen){focusedScreen=screen;syncIndex()}
     inspectPrice(e,screen);
   });
   el.addEventListener('pointermove',e=>{if(e.buttons===1)inspectPrice(e,screen)});
   for(const ev of ['pointerup','pointercancel'])el.addEventListener(ev,()=>{
     for(const target of [screen,...followers(screen)]){
       const cursor=target.el.querySelector('.cursor');
       if(cursor)cursor.hidden=true;
     }
   });
 });
 sizeFrames();
 syncIndex();
}
function sizeFrames(){
 if(mobile.matches&&!paired())return;
 const stage=$('#stage'), count=stage.childElementCount;
 const gap=parseFloat(getComputedStyle(stage).columnGap);
 const scale=Math.min(1,(innerWidth-(count-1)*gap-(mobile.matches?16:48))/(count*402),Math.max(.55,(stage.clientHeight-68)/874));
 $$('.slot').forEach(f=>{
    f.style.width=402*scale+'px';
    f.style.height=874*scale+'px';
    f.firstElementChild.style.transform='scale('+scale+')';
    f.lastElementChild.style.marginTop=(874*scale+14)+'px';
 });
}
function inspectPrice(e,screen){
 const plot=e.target.closest('[data-plot]');
 if(!plot)return;
 if(e.type==='pointerdown')plot.setPointerCapture(e.pointerId);
 const values=series(screen.s);
 const box=plot.getBoundingClientRect();
 const x=pct(100*(e.clientX-box.left)/box.width*350/336);
 for(const target of [screen,...followers(screen)]){
   const cursor=target.el.querySelector('.cursor');
   cursor.hidden=false;
   if(target.refined){
     showPoint(target.el,values,x,target.s.range);
     continue;
   }
   cursor.style.left=x*.96+'%';
   cursor.firstElementChild.style.transform='translateX('+-x+'%)';
   cursor.firstElementChild.textContent=num(values[Math.round(x/100*(values.length-1))])+' 元';
 }
}
function copyInput(screen,field){
 const mirror=screen.el.querySelector('[name="'+field.name+'"]');
 if(!mirror)return;
 mirror.value=field.value;
 input(screen,mirror);
}
function input({s,el,refined},field){
 if(field.name==='search'){
   let matches=0;
   el.querySelectorAll('.lesson').forEach(row=>{
      row.hidden=!row.textContent.includes(field.value.trim());
      if(!row.hidden)matches++;
   });
   el.querySelector('.empty').hidden=!!matches;
 }
 if(field.name==='message')s.message=field.value;
 if(s.page==='calculator'||s.page==='edit'){
   const f=draft(s);
   f[field.name]=field.value;
   el.querySelector('[data-estimate]').innerHTML=estimate(f,refined);
   if(refined)updateOrder(el,f);
   if(s.page==='calculator')el.querySelector('[data-scenarios]').innerHTML=scenario(f);
 }
}
function exportRows(){
 const rows=records().map(r=>[r.date,r.kind,r.g,r.price,r.fee].join(','));
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob(['\ufeff买入日期,形态,克重,单价,费用\n'+rows.join('\n')],{type:'text/csv'}));
 link.download='记金-示例账本.csv';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function act(screen,action){
 const {s,el}=screen;
 const [cmd,k,value]=action.split(':');
 const val=name=>el.querySelector('[name="'+name+'"]').value.trim();
 const toast=message=>notify(screen,message);
 const scroll=el.querySelector('.scroll').scrollTop;
 let position=scroll,shared=false;
 const previousBook=data.book;
 function open(key){
   s.stack.push({page:s.page,scroll,section:s.section});
   s.page=key;s.section=0;position=0;
   if(['edit','calculator'].includes(key)){
     s.editing=null;s.kind=0;s.form=null;
     if(s.stack.at(-1).page==='calendar'&&dateKey(s)<=today)s.form={...draft(s),date:dateKey(s)};
   }
 }
 function pop(){
   const prev=s.stack.pop();
   s.page=prev?.page||fallbacks[s.page]||'home';s.section=prev?.section||0;position=prev?.scroll||0;
 }
 function tab(page){Object.assign(s,state(page));position=0}
 switch(cmd){
   case 'tab':
     if(polish&&rootPages.includes(s.page)){
       if(s.page===k){position=0;break}
       const tabs=s.tabs||{};
       tabs[s.page]={scroll,range:s.range,overlay:s.overlay,chartStyle:s.chartStyle,
         month:s.month,year:s.year,day:s.day,heat:s.heat,period:s.period,sort:s.sort};
       tab(k);
       const {scroll:last=0,...saved}=tabs[k]||{};
       Object.assign(s,saved,{tabs});
       position=last;
     }else tab(k);
     break;
   case 'go':open(k);break;
   case 'back':pop();break;
   case 'hide':data.hidden=!data.hidden;shared=true;break;
   case 'overlay':if(data.hidden||!total().g)return toast('请先显示持仓金额并添加记录');s.overlay=!s.overlay;break;
   case 'average':s.chartStyle=!s.chartStyle;break;
   case 'set':s[k]=+value;break;
   case 'basis':data.quote=+k;shared=true;pop();break;
   case 'article':case 'indicator':case 'record':s[cmd]=+k;open(cmd);break;
   case 'grams':draft(s).g=k;break;
   case 'modify':{
     const r=data.records[s.record];open('edit');s.editing=s.record;
     s.kind=kinds.indexOf(r.kind);s.form={...r,g:String(r.g)};break;
   }
   case 'save':{
     const problem=saveRecord(s);
     if(problem)return toast(problem);
     position=0;shared=true;break;
   }
   case 'transfer':{
     const r=data.records[s.record],weight=Number(val('weight'));
     if(!r||!(weight>0&&weight<=r.g))return toast('请检查转出克重');
     const amount=s.action?0:Number(val('proceeds'));
     if(!s.action&&!(amount>0&&amount<100000000))return toast('请检查到账金额');
     const left=Number((r.g-weight).toFixed(3));
     r.fee=r.fee*left/r.g;r.g=left;
     data.history.unshift({book:data.book,kind:r.kind,action:s.action?'赠送':'卖出',who:s.action?val('who'):'',amount,g:weight,date:today});
     tab('holdings');open('history');shared=true;break;
   }
   case 'book':data.book=+k;shared=true;tab('holdings');break;
   case 'newBook':{
     const name=val('book');
     if(!name||data.books.includes(name))return toast('请输入新的账本名称');
     data.book=data.books.push(name)-1;shared=true;tab('holdings');break;
   }
   case 'byKind':if(s.page==='filter')pop();else tab('holdings');s.sort=+k;break;
   case 'goal':data.goal=+k;shared=true;pop();break;
   case 'month':{
     const d=new Date(s.year,s.month-1+Number(k),1);
     s.month=d.getMonth()+1;s.year=d.getFullYear();s.day=1;break;
   }
   case 'openMonth':s.month=+k;s.day=1;s.period=0;break;
   case 'today':s.year=2026;s.month=12;s.day=24;break;
   case 'addAlert':{
     const p=Number(val('target'));
     if(!(p>0&&p<1000000)||data.alerts.includes(p))return toast('请填写有效且不重复的价格');
     data.alerts.push(p);shared=true;break;
   }
   case 'removeAlert':data.alerts.splice(+k,1);shared=true;break;
   case 'send':if(!s.message?.trim())return toast('请输入内容');data.feedback.push(s.message);s.section=1;s.message='';break;
   case 'csv':exportRows();return;
   case 'demo':return toast('仅供预览，未执行'+k);
 }
 draw(screen,position);
 if(mode==='duo'){
   for(const other of followers(screen))draw(other,position);
 }else if(shared)shareState(screen,previousBook!==data.book);
 syncIndex();
}
$('.modes').onclick=e=>{
 const nextMode=e.target.dataset.mode;
 if(!nextMode)return;
 switchView(nextMode);
};
$('#jump').onclick=e=>{if(e.target.dataset.key){start=e.target.dataset.key;renderStage()}};
$('#jump').onchange=e=>{start=e.target.value;renderStage()};
$('#reset').onclick=()=>{data=initData();start='home';renderStage();notify(screens[0],'已还原示例数据')};
window.addEventListener('hashchange',()=>{
 const [page,view]=location.hash.slice(1).split('/');
 if(!Object.hasOwn(labels,page))return;
 start=page;
 if(modes.includes(view))mode=view;
 renderStage();
});
mobile.onchange=()=>switchView(mode);
matchMedia('(min-width:1150px)').onchange=()=>{
 if(mode==='gallery')switchView(mode)
};
window.addEventListener('resize',sizeFrames);
if(polish)document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 const screen=screens.find(item=>item.el.contains(document.activeElement))||screens[0];
 if(overlays.includes(screen.s.page))act(screen,'back');
});
renderStage();
