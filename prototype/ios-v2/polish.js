// Presentation helpers for the refined preview only.
function profitSummary(t){
  const rate=data.hidden||!t.paid?'':`<span class="${trend(t.profit)}">${signed(t.profit*100/t.paid)}%</span>`;
  return `持有盈亏 ${pnl(t.profit)}${rate}${next}`;
}
function daySummary(s,value){
  const v=calendarValue(value,s.heat);
  const label=v==null?'—':s.heat===0?pnl(v):s.heat===1?signed(v):v+'°';
  return `<small class="reading">${s.month}/${s.day}　${label}</small>`;
}
function updateOrder(el,f){
  const g=Number(f.g),price=Number(f.price),fee=Number(f.fee);
  const paid=cost({g,price,fee});
  const total=g>0&&price>0&&fee>=0&&Number.isFinite(paid)?num(paid):'—';
  el.querySelector('.orderTotal').innerHTML=`<small>买入总成本（元）</small><b>${total}</b>`;
  const date=el.querySelector('.dateValue');
  if(date)date.innerHTML=(f.date?esc(f.date).replaceAll('-','.'):'选择日期')+icon('right',14);
  el.querySelectorAll('[data-act^="grams:"]').forEach(b=>{
    b.setAttribute('aria-pressed',+b.dataset.act.split(':')[1]===+f.g);
  });
}
function refinePage(el,s,key){
  const date=el.querySelector('[name=date]');
  if(date){
    date.max=today;
    date.insertAdjacentHTML('afterend','<b class="dateValue" aria-hidden="true"></b>');
  }
  if(el.querySelector('.orderTotal'))updateOrder(el,draft(s));
  if(key==='home'){
    const toggle=el.querySelector('.overlayBtn');
    const visible=s.overlay&&!data.hidden&&total().g>0;
    toggle.setAttribute('aria-pressed',visible);
    toggle.classList.toggle('on',visible);
    toggle.innerHTML=icon('layers',15)+(visible?'隐藏保本线':'保本线');
  }
  const sheet=el.querySelector('.sheet');
  if(sheet){
    sheet.setAttribute('role','dialog');
    sheet.setAttribute('aria-label',sheet.querySelector('h2').textContent);
    el.querySelector('.floatingDock')?.setAttribute('inert','');
  }
  el.querySelectorAll('.choice button,.types button,.day').forEach(b=>{
    b.setAttribute('aria-pressed',b.matches('.chosen,.on,.selected'));
  });
}

// Interpolate between the labels of the simulated trading session.
function pointTime(fraction,range){
  if(!range){
    const ticks=[540,630,810,930];
    const i=Math.min(2,Math.floor(fraction*3));
    const t=Math.round(ticks[i]+(ticks[i+1]-ticks[i])*(fraction*3-i));
    return [Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  const first=['','2026-11-24','2026-09-24','2026-01-01','2022-01-01'][range];
  const start=Date.parse(first);
  const date=new Date(start+Math.round((Date.parse(today)-start)*fraction/86400000)*86400000);
  return date.toISOString().slice(range===4?0:5,10).replaceAll('-','/');
}
function showPoint(el,values,percent,range){
  const plot=el.querySelector('[data-plot]');
  const cursor=plot.querySelector('.cursor');
  const i=Math.round(percent*(values.length-1)/100);
  const t=i/(values.length-1);
  const n=values[i];
  const {low,high}=plot.dataset;
  const y=158-131*(n-low)/(high-low);
  cursor.style.left=96*t+'%';
  cursor.style.setProperty('--point',100*y/206+'%');
  const readout=cursor.firstElementChild;
  readout.style.transform='translateX('+(-100*t)+'%)';
  readout.innerHTML=`<time>${pointTime(t,range)}</time>${num(n)}`;
}
