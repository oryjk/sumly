function holdingRow(r){
  return btn('record:'+data.records.indexOf(r),`<span class="asset">${asset(r.kind,38)}</span>
    <div class="grow"><b>${esc(r.brand)} · ${r.kind}</b><small>${r.date.slice(5).replace('-','/')}　${grams(r.g)}</small></div>
    <div class="rightText"><b>${cash(r.g*quote().value)}</b><small>${pnl(r.g*quote().value-cost(r))}</small></div>`,'item holding');
}
function composition(){
  const t=total();
  return `<div class="bar">${kinds.map((kind,i)=>{
    const n=total(records().filter(r=>r.kind===kind)).g;
    return n?`<i style="background:${palette[i]};flex:${n}"></i>`:'';
  }).join('')}</div><div class="legend">${kinds.map((kind,i)=>{
    const n=total(records().filter(r=>r.kind===kind)).g;
    return n?`<span><i style="background:${palette[i]}"></i>${kind} <b>${Math.round(n*100/t.g)}%</b></span>`:'';
  }).join('')}</div>`;
}
function holdings(s){
  const t=total();
  const list=records().filter(r=>!s.sort||r.kind===kinds[s.sort-1]);
  return pad(`${title('我的黄金',btn('go:books',(s.refined?'<span class="bookName">'+esc(data.books[data.book])+'</span>':esc(data.books[data.book]))+icon('down',14),'book'))}
    <section class="ticket dark balance${t.worth>=100000?' large':''}">
      ${engraving()}${bullion()}
      <div class="inline">${s.refined?'预计到手（元）':'现在卖预计到手（元）'} ${eye()}
        ${s.refined?btn('go:basis',quote().name+' '+num(quote().value)+icon('down',12),'valuation'):''}</div>
      <div class="amount">${cash(t.worth)}</div>
      ${go('profit',s.refined?profitSummary(t):`真实盈亏　${pnl(t.profit)} ${next}`,'inline gain')}
      ${metrics(['总持有',grams(t.g)],['累计投入',cash(t.paid)],['保本价 / 克',cash(t.average)])}
    </section>
    <div class="shortcuts">${[['calculator','calculator','算一算'],['insights','ring','持仓分析'],['history','history','赠卖记录'],['alerts','bell','价格提醒']].map(([p,ic,l])=>go(p,icon(ic,22)+l)).join('')}</div>
    ${go('vault',`<div class="row"><div class="inline"><span class="medal">${icon('trophy',18)}</span><b>攒金盒</b></div><span>${grams(t.g)} / ${data.goal} g ${next}</span></div>
      ${progress(data.hidden?0:t.g*100/data.goal)}<div class="row"><small>${data.hidden?'隐私保护中':t.g>=data.goal?'目标已达成':('距离目标还差 '+grams(data.goal-t.g))}</small>
      <div class="miniAssets">${kinds.filter(k=>records().some(r=>r.kind===k)).map(k=>asset(k,24)).join('')}</div></div>`,'saving')}
    ${sub('持仓明细'+(s.refined?'<small>'+list.length+' 笔</small>':''),s.refined?btn('go:filter','筛选'+icon('filter',16),'link'):ib('go:filter','filter','筛选持仓','ghost'))}
    ${s.sort?btn('set:sort:0',kinds[s.sort-1]+icon('close',14),'soft'):''}
    ${list.length?group(list.map(holdingRow).join('')):empty('暂无此类记录')}
    ${hint('根据所选示例金价估算，实际到账以回收结算为准。')}`);
}
function vault(){
  const t=total();
  return pageHead('我的攒金盒',`<div class="feature dark centered">${engraving()}${bullion()}<h1>${grams(t.g)}</h1>
    <small>已收集 ${records().length} 笔黄金</small>${progress(data.hidden?0:100*t.g/data.goal)}
    ${btn('go:goal','目标 '+data.goal+' g '+icon('edit',15),'goal')}</div>
    ${sub('里程碑')}<div class="milestones">${[1,10,50,100,500,1000].map(g=>`<div class="${t.g>=g?'earned':''}">${icon('trophy',24)}<b>${g} g</b></div>`).join('')}</div>
    ${sub('藏品分布')}${group(composition())}${go('edit','再记一笔','primary')}`);
}
function insights(){
  const t=total();
  return pageHead('持仓分析',`<div class="block breakdown"><div class="donut" style="background:${donut()}"><b>${grams(t.g)}</b></div>${composition()}</div>
    ${sub('按品类统计')}${group(kinds.map((k,i)=>{
      const a=total(records().filter(r=>r.kind===k));
      return a.g?item('byKind:'+(i+1),'',k+'　'+grams(a.g),'持有均价 '+cash(a.average),pnl(a.profit)+next):'';
    }).join('')||empty('暂无记录'))}${go('profit','查看真实盈亏','primary')}`);
}
function donut(){
  const g=total().g;
  let sum=0;
  return g?'conic-gradient('+kinds.map((k,i)=>{
    const start=sum;
    sum+=total(records().filter(r=>r.kind===k)).g/g*100;
    return palette[i]+' '+start+'% '+sum+'%';
  }).join(',')+')':'var(--soft)';
}
function record(s){
  const r=data.records[s.record]||records()[0];
  if(!r)return pageHead('持仓详情',empty('暂无持仓'));
  const t=total([r]);
  return pageHead('持仓详情',`<div class="ticket dark">${engraving()}
    <div class="inline">${asset(r.kind,60)}<div><h3>${esc(r.brand)} · ${r.kind}</h3><small>${r.date} 买入</small></div></div>
    ${metrics(['当前估值',cash(t.worth)],['真实盈亏',pnl(t.profit)])}</div>
    ${sub('买入信息')}${group(kv('买入克重',grams(t.g))+kv('单价',cash(r.price)+' 元/克')+kv('工费与其他费用',cash(r.fee))+kv('总投入',cash(t.paid))+kv('保本价 / 克',cash(t.average))+kv('备注',esc(r.note)||'无'))}
    ${group(item('go:alerts','bell','价格提醒')+item('go:receipt','read','入库凭证'))}
    <div class="actions">${btn('modify','编辑记录','soft')}${go('dispose','赠送 / 卖出','primary')}</div>`);
}
function profit(){
  const t=total(),fee=records().reduce((a,b)=>a+b.fee,0);
  return pageHead('真实盈亏',`<div class="ticket dark">${engraving()}<small>持有盈亏（元）</small><h1>${pnl(t.profit)}</h1>
    ${metrics(['按现价估算',cash(t.worth)],['实际投入',cash(t.paid)])}</div>
    ${sub('盈亏从哪里来')}${group(kv('金价变化',pnl(t.profit+fee))+kv('已付工费等',pnl(-fee))+kv('净盈亏',pnl(t.profit)))}
    ${sub('逐笔查看')}${group(records().map(holdingRow).join('')||empty('暂无记录'))}`);
}
function draft(s){
  if(!s.form)s.form={g:'',price:quote().value,fee:'',brand:'',note:'',date:today};
  return s.form;
}
function estimate(f,refined=false){
  const t=total([{g:+f.g||0,price:+f.price||0,fee:+f.fee||0}]);
  const ref=+f.ref||quote().value;
  if(refined&&!(t.g>0&&+f.price>0&&+f.fee>=0)){
    return kv('保本价 / 克','—')+kv('按参考价卖出','—')+kv('预计盈亏','—');
  }
  return (refined?'':kv('买入总成本',num(t.paid)+' 元'))+kv('保本价 / 克',num(t.average))+kv('按参考价卖出',num(ref*t.g)+' 元')+kv('预计盈亏',pnl(ref*t.g-t.paid));
}
function formPage(s){
  const calc=s.page==='calculator', f=draft(s);
  return pageHead(calc?'买前算一算':s.editing!=null?'编辑记录':'记一笔',`
    <div class="types">${kinds.map((k,i)=>btn('set:kind:'+i,asset(k,40)+k,s.kind===i?'chosen':'')).join('')}</div>
    <div class="entry dark">${engraving()}<label>买入克重
      <span><input name="g" inputmode="decimal" maxlength="10" placeholder="0.00" value="${esc(f.g)}"> g</span></label>
      <div class="inline">${[1,5,10,20,50].map(g=>btn('grams:'+g,g+'g')).join('')}</div>
    </div>
    ${group(field('买入单价','price',f.price,'元/克')+field('工费及其他费用','fee',f.fee,'元')+(calc?field('卖出参考价','ref',f.ref??quote().value,'元/克'):field('买入日期','date',f.date,'','date')))}
    ${calc?'':group(field('银行 / 品牌','brand',f.brand,'','text','选填')+field('备注','note',f.note,'','text','添加备注'))}
    ${sub(calc?'试算结果':s.refined?'按当前金价估算':'费用预览')}<div class="group" data-estimate>${estimate(f,s.refined)}</div>
    ${calc?`${sub('不同金价下的盈亏')}<div class="group" data-scenarios>${scenario(f)}</div>`:''}
    <div class="sticky">${s.refined?'<div class="orderTotal" aria-live="polite"></div>':''}${primary('save',calc?'记入示例账本':s.editing!=null?'保存修改':'确认入库')}</div>`);
}
function scenario(f){
  return [-5,0,5].map(n=>{const p=(+f.ref||quote().value)*(1+n/100);return kv((n>0?'+':'')+n+'%　'+num(p),pnl((p-f.price)*f.g-f.fee))}).join('');
}
function saveRecord(s){
  const f=draft(s),g=Number(f.g),price=Number(f.price),fee=Number(f.fee);
  if(!(g>0&&g<=100000&&/^\d*\.?\d{1,3}$/.test(f.g)))return '请输入有效克重，最多三位小数';
  if(!(price>0&&price<=100000&&fee>=0&&fee<10000000))return '请检查单价和费用';
  if(!f.date||f.date>today)return '日期不能晚于示例日期';
  const r={g,price,fee,kind:kinds[s.kind],date:f.date,brand:f.brand.trim()||'未标注品牌',note:f.note,book:data.book};
  if(s.editing!=null)data.records[s.editing]=r;
  else data.records.push(r);
  s.record=data.records.indexOf(r);
  s.editing=null;
  s.form=null;
  s.stack=[{page:'holdings',scroll:0}];
  s.page='receipt';
}
function receipt(s){
  const r=data.records[s.record]||records()[0];
  if(!r)return pageHead('入库凭证',empty('暂无记录'));
  return pageHead('入库凭证',`<div class="receipt"><div class="centered">${mark}<h3>记金 · 黄金入库</h3>
    ${asset(r.kind,96)}<h1>${grams(r.g)}</h1><p>${esc(r.brand)} · ${r.kind}</p></div><hr>
    ${kv('买入时间',esc(r.date))}${kv('买入单价',cash(r.price)+' 元/克')}${kv('实际投入',cash(cost(r))+' 元')}<hr>
    <div class="row"><small>仅为设计预览 · 示例凭证</small>${icon('check')}</div></div>
    ${primary('tab:holdings','返回持有')}`);
}
function dispose(s){
  const r=data.records[s.record]||records()[0];
  if(!r)return pageHead('赠送与卖出',empty('暂无记录'));
  return pageHead('赠送与卖出',`${chip('action',['卖出','赠送'],s.action)}
    ${sub('可用克重 '+grams(r.g))}${group(field('转出克重','weight',r.g,'g')+(s.action?field('受赠人','who','','','text','选填'):field('实际到账','proceeds',Number((r.g*quote().value).toFixed(2)),'元')))}
    ${hint('仅修改预览中的示例持仓，不会发生真实交易。')}${primary('transfer',s.action?'确认赠送':'确认卖出')}`);
}
function logPage(){
  return pageHead('赠卖记录',group(transfers().map(r=>`<div class="item">${asset(r.kind,42)}<div class="grow"><b>${r.action} · ${r.kind}</b><small>${r.date}</small></div><div class="rightText">${grams(r.g)}<small>${r.action==='卖出'?cash(r.amount)+' 元':esc(r.who||'赠送')}</small></div></div>`).join('')||hint('暂无赠卖记录')));
}
function alerts(){
  return pageHead('价格提醒',`<div class="feature dark">${engraving()}${icon('bell',26)}<small>${quote().name} · 示例现价</small><h1>${num(quote().value)} <small>元 / 克</small></h1></div>
    ${sub('我的提醒')}${group(data.alerts.map((p,i)=>item('removeAlert:'+i,'bell',num(p)+' 元/克','点按移除示例提醒',icon('close',16))).join('')||hint('还没有提醒'))}
    ${group(field('目标金价','target','','元/克'))}${primary('addAlert','添加提醒')}${hint('提醒仅在当前预览里展示，不会发送通知。')}`);
}
