// Illustrative chart paths. Each series has its own range and endpoint.
function series(s){
  const samples=[
    [901,903,901.7,902.2,900.7,900,901.1,898.33,900.5,900.1,901.8,901,902.1,905,904,906,904,904.8,903.2,903.8,902,903,902.2,903,905.4,904.5,906.4,906,908.1,907,909.68,908.5,909,906,906.5,905.7,907.53],
    [872,862,870,858,868,882,877,870,885,894,886,899,898,884,881,888,902,898,911,908],
    [804,820,813,852,832,848,860,875,874,824,830,847,850,868,888,870,911,915,906],
    [608,628,675,662,642,702,720,680,692,735,763,731,749,742,823,841,787,898,882,922,906],
    [386,375,391,382,410,468,445,466,514,513,555,567,590,570,594,666,651,741,756,826,798,905]
  ][s.range].slice();
  if(data.quote && !s.range) samples.splice(0,samples.length,912.12,914,915.85,913,914,910,911.4,909,912.5,912,914,912,910,911,907,906,908,904.98,908,910,909,910.26);
  samples[samples.length-1]=quote().value;
  const values=[];
  samples.forEach((a,i)=>{
    const count=Math.ceil(182/samples.length);
    if(i){
      for(let j=1;j<count;j++){
        const t=j/count, b=samples[i-1],noise=Math.sin((i*7.51+j*9.1)*i)*[.44,2.6,6,10,13][s.range];
        values.push(Math.max(Math.min(...samples),Math.min(Math.max(...samples),b+(a-b)*t+noise)));
      }
    }
    values.push(a);
  });
  return values;
}
function chart(s,uid){
  const v=series(s),end=v.length-1;
  const lo=Math.min(...v),hi=Math.max(...v),base=total().average;
  const reference=s.range? v[0]:quote().value-quote().change;
  const floor=s.overlay&&base&&!data.hidden?Math.min(base,lo):lo;
  const ceiling=s.overlay&&!data.hidden?Math.max(hi,base):hi;
  const x=i=>i*336/end, y=n=>158-131*(n-floor)/(ceiling-floor);
  const path=v.map((n,i)=>(i?'L':'M')+point(x(i),y(n))).join('');
  const axes=[['09:00','10:30','13:30','15:30'],['11/24','12/04','12/14','12/24'],['09/24','10/24','11/24','12/24'],['1月','4月','8月','12月'],['2022','2023','2025','2026']][s.range];
  const tag=(n,dy)=>{
    const xp=x(v.indexOf(n));
    return `<text class="extreme" x="${Math.min(310,Math.max(xp,24))}" y="${y(n)+dy}" text-anchor="middle">${num(n)}</text>`;
  };
  const avg=v.map((_,i)=>v.slice(Math.max(i-14,0),i+1)).map((a,i)=>(i?'L':'M')+point(x(i),y(a.reduce((a,b)=>a+b,0)/a.length))).join('');
  return `<div class="chart" data-plot data-low="${floor}" data-high="${ceiling}">
    <svg viewBox="0 0 350 206" role="img" aria-label="${rangeNames[s.range]}模拟金价，拖动查看价格">
      <defs><linearGradient id="tint${uid}" x2="0" y2="1"><stop stop-color="#f4c365" stop-opacity=".38"/><stop offset="1" stop-color="#dcb960" stop-opacity="0"/></linearGradient></defs>
      ${[28,71,114,157].map(n=>`<path d="M0 ${n}h350" stroke="#ffffff19" stroke-dasharray="2 4"/>`).join('')}
      <path class="reference" d="M0 ${y(reference)}h349" stroke="#d4dfcd70" stroke-dasharray="4 4"/>
      <path d="${path}V185H0Z" fill="url(#tint${uid})"/>
      ${s.chartStyle?`<path d="${avg}" fill="none" stroke="#f6f4e2" opacity=".7" stroke-width="1.2"/>`:''}
      <path d="${path}" stroke="#ffd881" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      ${tag(hi,-10)}${tag(lo,17)}
      ${s.overlay&&base&&!data.hidden?`<path d="M0 ${y(base)}h345" stroke="#90dcc4" stroke-dasharray="3 4"/><text x="186" y="${y(base)-7}">保本 ${num(base)}</text>`:''}
      <circle cx="336" cy="${y(v[end])}" r="9" fill="#ffdd8a47"/><circle cx="336" cy="${y(v[end])}" r="4.3" fill="#ffd376" stroke="#fff2c6" stroke-width="1.5"/>
      ${axes.map((a,i)=>`<text class="axis" x="${s.refined?i*112:i*116}" y="201" text-anchor="${['start','middle','middle','end'][i]}" opacity=".66">${a}</text>`).join('')}
    </svg>
    <div class="cursor" hidden><span></span></div></div>`;
}
function home(s,uid){
  const q=quote();
  return `<div class="marketHero dark">
    <div class="row top"><div class="inline">${mark}<h2>黄金行情</h2></div>
      <div class="inline">${ib('go:calculator','calculator','买前算一算')}${ib('go:alerts','bell','价格提醒','circle notice')}</div>
    </div>
    <div class="quoteHead row">
      <div class="inline">${btn('go:basis',q.name+icon('down',15),'basis')}<small>${q.code}</small></div>
      <small class="inline"><i class="live"></i>模拟 · 15:30</small>
    </div>
    <div class="price">${num(q.value)} <small>元 / 克</small></div>
    <div class="row"><div class="inline"><b class="delta ${trend(q.change)}">${icon(q.change>0?'up':'down',15)} ${signed(q.change)} &nbsp; ${signed(q.rate)}%</b><small>较昨收</small></div>
      ${btn('overlay',icon('layers',15)+(s.overlay?'保本线已开':'保本线'),'overlayBtn '+(s.overlay?'on':''))}
    </div>
    ${chart(s,uid)}
    <div class="periods">${chip('range',rangeNames,s.range,'range')}${ib('go:trends','filter','图表工具','ghost')}</div>
  </div>
  <div class="paper rise">
    ${metrics(['今开',num(q.open)],['最高',`<span class="up">${num(q.high)}</span>`],['最低',`<span class="down">${num(q.low)}</span>`],['昨收',num(q.value-q.change)])}
    ${sub('黄金温度',more('macro','宏观看板'))}
    ${go('macro',`<div><small>短期热度</small><div class="score">54.5° ${badge('均衡','light')}</div><small>长期环境 <b>偏支持</b></small></div>${gauge()}`,'gaugeCard')}
    ${sub('市场速览',more('indicator','查看指标'))}
    ${group(markets.slice(0,3).map((m,i)=>indicatorRow(m,i)).join(''))}
    ${sub('黄金课堂',more('knowledge'))}${articleRow(0)}
    ${hint('行情、温度和宏观指标均为固定示例，仅供界面预览。')}
  </div>`;
}
function gauge(){
  return `<svg viewBox="0 0 168 94" width="150" aria-label="模拟热度 54.5 度">
    ${Array.from({length:39},(_,i)=>`<path d="M84 9v${i%5===0?17:12}" transform="rotate(${i*4.6-87.4} 84 84)" stroke="${['#5895a5','#559e86','#e6bd63','#e19950','#de7253'][Math.floor(i/8)]}" stroke-width="3.2" stroke-linecap="round"/>`).join('')}
    <path d="m80 78 12-48-4 49z" fill="var(--needle,#153c35)"/><circle cx="84" cy="79" r="6" fill="var(--needle,#153c35)"/><circle cx="84" cy="79" r="2" fill="#ffe4a2"/>
  </svg>`;
}
const markets=[
 ['美元指数','99.38','−0.21%','反映美元相对一篮子货币的变化。'],
 ['美债实际利率','1.78%','+3 bp','扣除预期通胀后的国债收益率。'],
 ['美元兑人民币','7.1024','+0.12%','国际金价折算成人民币时使用的参考汇率。'],
 ['美国国债总额','36.20 万亿','+1.8%','美国联邦政府尚未偿还的债务总额，单位为美元。'],
 ['美国利息负担','18.4%','−0.1%','联邦利息支出与财政收入的比值。'],
 ['央行净购金','73.1 吨','+2.1%','统计期内央行购入与售出黄金的数量之差。'],
 ['黄金 ETF 持仓','936 吨','+0.3%','跟踪黄金的交易型基金持有的实物黄金数量。']
];
const miniLine=[5,4,7,5,6,4,7,6,11,9,12,11,15,13,14,17];
function indicatorRow(m,i){
  const isUp=m[2][0]==='+';
  return btn('indicator:'+i,`<b class="grow">${m[0]}</b>${spark(isUp?miniLine:miniLine.slice().reverse(),isUp?'var(--spark-up,#d96449)':'var(--spark-down,#108466)',67,24)}<div class="rightText"><b>${m[1]}</b><small class="${isUp?'up':'down'}">${m[2]}</small></div>${next}`,'item');
}
function macro(s){
  const indices=[[0,1,2],[3,4,1],[0,1,2,3,4,5,6]][s.section];
  return pageHead('宏观看板',`${chip('section',['黄金温度','美国国债','宏观全景'],s.section)}
    <div class="block gaugeCard"><div><small>${['短期热度','财政压力','长期环境'][s.section]}</small>
    <div class="score">${['54.5°','56.0','55.2'][s.section]}</div><small>2026.12.24 · 示例</small></div>${gauge()}</div>
    ${sub('相关指标')}${group(indices.map(i=>indicatorRow(markets[i],i)).join(''))}
    ${sub('指标解读')}${articleRow(1)}`);
}
function indicator(s){
  const m=markets[s.indicator];
  const values=miniLine.map((v,i)=>v+Math.sin(i*(s.indicatorRange+1))*4);
  return pageHead(m[0],`<div class="ticket dark">${engraving()}<small>最新观测 · 12 月 24 日</small><h1>${m[1]}</h1>${badge(m[2])}
    <div class="block">${spark(m[2][0]==='+'?values:values.reverse(),'#fed885',290,118)}</div>${chip('indicatorRange',['近一月','近三月','近一年'],s.indicatorRange,'range')}</div>
    ${sub('指标说明')}${group(`<p class="copy">${m[3]}</p>`)}
    ${sub('继续阅读')}${articleRow(1)}`);
}
const lessons=[
 ['黄金入门','国内金价和伦敦金价，差在哪里？','两个市场的计价单位不同。国内金通常以人民币每克报价，伦敦金通常以美元每金衡盎司报价。','对比前，先确认币种、重量单位以及报价时间。即使换算成同一单位，交易时段和市场供求也会使两者出现差异。'],
 ['宏观指标','怎样读懂黄金温度？','短期热度与长期环境采用不同时间窗口。前者展示近期市场表现，后者描述更长周期的宏观背景。','它们都只是对数据的整理。可以点开各项指标检查观测日期和单位，不能据此推断未来涨跌。'],
 ['持仓记账','金饰工费怎么记？','把购买时的金价和工费分别记下。按克收取的工费可以先换算成整件费用。','保存票据与实际付款金额，回收时再记录实际到账金额，更容易回顾整笔交易。'],
 ['图表工具','什么是移动平均线？','均线把一段时间内的价格取平均，并随着时间推移不断移除旧观测、加入新观测。','均线会减弱短时波动，也会相对最新报价产生滞后。']
];
function articleRow(i){
  const a=lessons[i];
  return btn('article:'+i,`<div class="grow"><small>${a[0]}　·　1 分钟</small><b>${a[1]}</b></div><span class="cover cover${i}">${[asset('金条',57),icon('globe',36),asset('金饰',48),icon('home',36)][i]}</span>`,'lesson');
}
function knowledge(s){
  return pageHead('黄金课堂',`<label class="search">${icon('search')}<input name="search" placeholder="搜索金价、工费、指标"></label>
    ${sub('主题阅读')}<div class="searchable">${lessons.map((_,i)=>articleRow(i)).join('')}</div><p class="empty" hidden>没有匹配的文章</p>`);
}
function article(s){
  const a=lessons[s.article];
  return pageHead('黄金课堂',`<div class="feature dark">${engraving()}${icon('read',30)}<small>${a[0]} / 1 分钟</small><h2>${a[1]}</h2></div>
    <article>${a.slice(2).map(t=>'<p>'+t+'</p>').join('')}</article>${sub('下一篇')}${articleRow((s.article+1)%lessons.length)}`);
}
