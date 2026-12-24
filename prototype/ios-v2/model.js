// Fixed fixtures only. Nothing is read from or written to a real account.
const labels = {home:'行情',holdings:'持有',calendar:'日历',user:'我的',edit:'记一笔',vault:'攒金盒',settings:'设置',
  calculator:'买前算一算',macro:'宏观看板',indicator:'指标详情',knowledge:'黄金课堂',article:'阅读文章',record:'持仓详情',profit:'盈亏拆解',
  dispose:'赠送与卖出',history:'赠卖记录',alerts:'价格提醒',books:'切换账本',receipt:'入库凭证',poster:'日历海报',login:'登录',
  membership:'会员权益',feedback:'意见反馈',welcome:'初次使用',trends:'图表工具',insights:'持仓分析',cloud:'云端同步',language:'语言',privacy:'隐私与数据',about:'关于记金'};
const rootPages=['home','holdings','calendar','user'];
const oldPages=[...rootPages,'edit','vault','settings'];
const rangeNames=['分时','近一月','近三月','近一年','五年'];
const quotes=[{name:'国内金',code:'Au99.99',value:907.53,change:7.53,rate:0.84,open:901.28,high:909.68,low:898.33},
  {name:'伦敦金',code:'XAU/USD',value:910.26,change:-3.72,rate:-0.41,open:912.12,high:915.85,low:904.98}];
const palette=['#105847','#deab52','#a3bda2','#b3754b','#586778'].map((color,i)=>`var(--asset-${i},${color})`);
const today='2026-12-24';
const initData=()=>({
  books:['我的账本','家庭账本'],book:0,hidden:false,quote:0,alerts:[920],goal:50,
  records:[
    {kind:'金豆',g:1,price:893,date:'2026-12-23',brand:'老凤祥',book:0,fee:0},
    {kind:'金饰',g:6.8,price:864,date:'2026-12-16',brand:'周大福',book:0,fee:480,note:'生日手链'},
    {kind:'积存金',g:8.5,price:852,date:'2026-12-06',brand:'工商银行',book:0,fee:0},
    {kind:'金条',g:20,price:793,date:'2026-09-22',brand:'中国黄金',book:0,fee:0},
    {kind:'金饰',g:10,price:852,date:'2026-12-10',brand:'周生生',book:1,fee:750}
  ],
  history:[{kind:'金条',g:2,date:'2026-12-20',action:'卖出',amount:1800},{kind:'金豆',g:1,date:'2026-12-17',action:'赠送',amount:0}],
  feedback:[], seen:false
});
let data=initData();
const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=v=>(v>0?'+':'')+num(v);
const cash=v=>data.hidden?'••••':num(v);
const grams=v=>data.hidden?'•••':Number(v.toFixed(3))+' g';
const trend=n=>n>0?'up':n<0?'down':'';
const pnl=n=>data.hidden?'••••':`<span class="${trend(n)}">${signed(n)}</span>`;
const cost=r=>r.g*r.price+r.fee;
const quote=()=>quotes[data.quote];
const records=()=>data.records.filter(r=>r.book===data.book&&r.g>0).sort((a,b)=>b.date.localeCompare(a.date));
const transfers=()=>data.history.filter(r=>(r.book??0)===data.book);
function total(list=records()){
  const g=list.reduce((sum,r)=>sum+r.g,0);
  const paid=list.reduce((sum,r)=>sum+cost(r),0);
  return {g,paid,worth:g*quote().value,profit:g*quote().value-paid,average:g?paid/g:0};
}
function state(page){
  return {page,stack:[],range:0,overlay:false,chartStyle:0,month:12,year:2026,day:24,period:0,heat:0,
    section:0,sort:0,kind:0,form:null,editing:null,indicatorRange:0,record:data.records.indexOf(records()[0]),category:0,indicator:0,article:0,login:0,action:0,plan:1,topic:0,tool:0};
}
const btn=(action,content,cls='',aria='')=>`<button type="button" data-act="${action}" class="${cls}" ${aria?'aria-label="'+esc(aria)+'"':''}>${content}</button>`;
const ib=(action,name,label,cls='circle')=>btn(action,icon(name),cls,label);
const next=icon('right',16);
const go=(key,content,cls='')=>btn('go:'+key,content,cls);
const title=(heading,tools='',lead='')=>`<div class="row title">${lead}<h2>${heading}</h2><div class="inline">${tools}</div></div>`;
const sub=(heading,more='')=>`<div class="row section"><h3>${heading}</h3>${more}</div>`;
const back=(heading,extra='')=>title(heading,extra,ib('back','left','返回'));
const more=(page,text='查看全部')=>go(page,text+next,'link');
const primary=(action,text)=>btn(action,text,'primary');
const chip=(key,items,current,cls='')=>`<div class="choice ${cls}">${items.map((name,i)=>btn('set:'+key+':'+i,name,i===current?'on':'')).join('')}</div>`;
const badge=(text,cls='')=>`<span class="badge ${cls}">${text}</span>`;
const eye=()=>ib('hide',data.hidden?'hidden':'eye',data.hidden?'显示金额':'隐藏金额','ghost');
const item=(action,ic,name,desc='',end=next)=>btn(action,`${ic?'<span class="tile">'+icon(ic,19)+'</span>':''}<span class="grow"><b>${name}</b>${desc?'<small>'+desc+'</small>':''}</span>${end}`,'item');
const field=(label,name,value='',suffix='',type='number',placeholder='0.00')=>`<label class="field"><span>${label}</span><input type="${type}" name="${name}" value="${esc(value)}" placeholder="${placeholder}" ${type==='number'?'min="0" max="9999999" step="any" inputmode="decimal"':'maxlength="32"'}>${suffix?'<small>'+suffix+'</small>':''}</label>`;
const kv=(label,value)=>`<div class="row kv"><span>${label}</span><b>${value}</b></div>`;
const stat=(label,value)=>`<div class="stat"><small>${label}</small><strong>${value}</strong></div>`;
const metrics=(...pairs)=>`<div class="metrics">${pairs.map(([l,v])=>stat(l,v)).join('')}</div>`;
const hint=txt=>`<p class="hint">${txt}</p>`;
const group=(body)=>`<div class="group">${body}</div>`;
const empty=(txt,page='edit',cta='记一笔')=>`<div class="empty">${icon('layers',34)}<p>${txt}</p>${go(page,cta,'soft')}</div>`;
const pad=body=>`<div class="pad">${body}</div>`;
const sheet=(name,body)=>`<div class="mask" data-act="back"></div><section class="sheet"><div class="grab"></div>${title(name,ib('back','close','关闭'))}${body}</section>`;
const pageHead=(name,body,action='')=>pad(back(name,action)+body);
const pct=v=>Math.max(0,Math.min(100,v));
const progress=v=>`<span class="progress"><i style="width:${pct(v)}%"></i></span>`;
const point=(x,y)=>x.toFixed(1)+','+y.toFixed(1);

function spark(values,color,width=132,height=43){
  const min=Math.min(...values),span=Math.max(...values)-min||1;
  const d=values.map((v,i)=>(i?'L':'M')+point(i*width/(values.length-1),3+(height-6)*(1-(v-min)/span))).join('');
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <path d="${d}V${height}H0Z" fill="${color}" opacity=".09"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
