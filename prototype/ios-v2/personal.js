const exampleDays=[0,42,-86,52,108,0,0,-67,123,45,-52,31,0,0,127,-40,84,25,-92,0,0,86,-38,55,273.34];

const monthTitle=s=>s.year+'年'+s.month+'月';
const dateKey=s=>s.year+'-'+String(s.month).padStart(2,'0')+'-'+String(s.day).padStart(2,'0');
function exampleMonth(s){
  const current=s.year===2026&&s.month===12;
  const dayCount=new Date(s.year,s.month,0).getDate();
  const firstDay=(new Date(s.year,s.month-1,1).getDay()+6)%7;
  const values=Array.from({length:dayCount},(_,i)=>{
    if(current&&i>=24||((firstDay+i)%7)>4)return null;
    return current?exampleDays[i+1]:Math.round(160*Math.sin((i+1)*s.month*2.08)+40);
  });
  return {firstDay,values,sum:values.reduce((a,b)=>a+(b||0),0)};
}
function calendarValue(v,heat){
  return v==null?null:[v,Math.round(v/18),Math.round(Math.abs(v/5)+33)][heat];
}
function calendar(s){
  const current=s.year===2026&&s.month===12;
  const year=s.period===1;
  const stats=s.period===2;
  const {firstDay,values,sum}=exampleMonth(s);
  const monthly=year?Array.from({length:12},(_,i)=>exampleMonth({...s,month:i+1}).sum):[];
  const tx=records().filter(r=>r.date===dateKey(s));
  const recent=transfers().filter(r=>r.date===dateKey(s));
  const days=values.map((v,i)=>{
    const d=i+1,key=dateKey({...s,day:d});
    const active=records().some(r=>r.date===key)||transfers().some(r=>r.date===key);
    const val=calendarValue(v,s.heat);
    let tone=s.heat===2?'warm':trend(val);
    let detail=val==null?'':s.heat===2?val+'°':(val>0?'+':'')+Math.round(val);
    if(data.hidden&&s.heat===0){tone='';detail=''}
    return btn('set:day:'+d,`<b>${d}</b><span>${detail}</span>${active?'<i></i>':''}`,'day '+tone+(s.day===d?' selected':''),d+'日 '+detail);
  }).join('');
  const result=year?monthly.reduce((n,v)=>n+v,0):sum;
  const count=values.filter(v=>v>0).length;
  const head=title('攒金日历',eye()+ib('go:poster','share','日历海报'));
  const summary=`<div class="monthSummary row"><div><small>${year?s.year+' 年':'本月'}预计盈亏（元）</small>
       <h1>${pnl(result)}</h1><small>${year?'累计 12 个月':`<span class="up">盈 ${count} 天</span>　<span class="down">亏 ${values.filter(v=>v<0).length} 天</span>`}</small></div>
       ${data.hidden?'':spark(year?monthly:values.filter(v=>v!=null).map((n,i,a)=>a.slice(0,i+1).reduce((x,y)=>x+y,0)),s.refined?(result<0?'var(--down)':'var(--up)'):'#cf614b',127,58)}</div>`;
  const chooser=`<div class="row monthPick"><div class="inline">${ib('month:-1','left','上个月','ghost')}<b>${monthTitle(s)}</b>${current?'':ib('month:1','right','下个月','ghost')}</div>${btn('today','今天','soft')}</div>`;
  const selected=values[s.day-1];
  const dayInfo=s.refined?daySummary(s,selected):'';
  return pad(head+chip('period',['月历','年览','统计'],s.period)+(year?'':chooser)+summary+
    (year?`<div class="yearGrid">${monthly.map((v,i)=>btn('openMonth:'+(i+1),`${i+1} 月<b>${pnl(v)}</b>`,trend(v))).join('')}</div>`:
    stats?`${sub('本月概览')}${group(kv('盈利天数',count+' 天')+kv('单日最高',pnl(Math.max(...values)))+kv('单日最低',pnl(Math.min(...values))))}
       ${sub('持有分布')}${group(composition())}${more('insights','查看持仓分析')}`:
    `<div class="calGrid">${chip('heat',['盈亏','大盘','温度'],s.heat,'slim')}
      <div class="days">${'一二三四五六日'.split('').map(day=>'<small>'+day+'</small>').join('')}${'<div></div>'.repeat(firstDay)}${days}</div>
      <div class="row key"><small>● 有记录</small>${dayInfo}<small>${['元 · 估算','元 / 克 · 示例','黄金温度 · 示例'][s.heat]}</small></div></div>
      ${sub(s.month+' 月 '+s.day+' 日',dateKey(s)<=today?go('edit',icon('plus',15)+' 补记','link'):'')}
      ${group((selected!=null?kv('当日预计盈亏',pnl(selected)):'')+tx.map(holdingRow).join('')+recent.map(r=>kv(r.action+' · '+r.kind,grams(r.g))).join('')+(!tx.length&&!recent.length?hint('当日没有交易记录'):''))}`));
}
function poster(){
  const t=total();
  return pageHead('攒金海报',`<div class="feature poster dark centered">${engraving()}<div class="inline">${mark} 记金</div>${bullion()}
    <small>我的黄金收藏</small><h1>${grams(t.g)}</h1><p>和黄金一起，记录每一天</p><hr>
    ${metrics(['持有笔数',records().length+' 笔'],['目标进度',data.hidden?'•••':Math.floor(t.g/data.goal*100)+'%'])}
    <small>2026.12.24 · 预览样张</small></div>${btn('hide',data.hidden?'显示克重':'隐藏克重','primary')}`);
}
function user(s){
  const t=total();
  return `<div class="profile dark">${engraving()}${title('我的',ib('go:settings','settings','设置'))}
    ${go('login',`<div class="avatar">${mark}</div><div class="grow"><h2>登录 / 注册</h2><small>${s.refined?'游客模式 · 当前账本未同步':'本机游客 · 点击体验登录页'}</small></div>${next}`,'person')}
    ${metrics(['黄金持有',grams(t.g)],['持仓笔数',records().length+' 笔'],[s.refined?'攒金目标':'攒金陪伴',s.refined?grams(data.goal):'94 天'])}</div>
    <div class="paper profileBody">
      ${go('membership',`<div class="inline">${icon('crown',26)}<div><b>记金会员</b><small>查看会员权益</small></div></div><span>了解详情 ${next}</span>`,'member')}
      <div class="quickGrid">${[['vault','trophy','攒金盒'],['books','read','我的账本'],['alerts','bell','价格提醒'],['calculator','calculator','计算器']].map(([k,ic,l])=>go(k,icon(ic,24)+l)).join('')}</div>
      ${group(item('hide','hidden','隐私遮罩','',toggle(data.hidden))+item('go:cloud','cloud','账户与同步')+item('go:knowledge','read','黄金课堂'))}
      ${group(item('go:feedback','feedback','意见反馈')+item('go:privacy','secure','隐私与数据')+item('go:about','info','关于记金'))}
      ${hint('界面预览 · 示例账本仅在本次页面打开期间有效。')}
    </div>`;
}
const toggle=on=>`<i class="toggle ${on?'on':''}"></i>`;
const settings=()=>pageHead('设置',sub('账户')+group(item('go:cloud','cloud','云端同步','游客模式')+item('go:language','globe','语言','简体中文'))+sub('偏好')+group(item('hide','hidden','隐私遮罩','',toggle(data.hidden))+item('go:basis','home','默认行情',quote().name)+item('go:alerts','bell','价格提醒'))+sub('数据与支持')+group(item('go:privacy','secure','隐私与数据')+item('go:feedback','feedback','意见反馈')+item('go:about','info','关于记金')));
function login(s){
  return pageHead('登录 / 注册',`<div class="centered intro"><span class="avatar">${mark}</span><h2>欢迎使用记金</h2><p>登录后，可在不同设备上查看黄金账本。</p></div>
    ${chip('login',['手机号','邮箱'],s.login)}
    ${group(kv(s.login?'示例邮箱':'示例手机号',s.login?'demo@example.com':'+86  138 **** 0000')+kv('验证码','• • • • • •'))}
    ${primary('demo:登录','登录 / 注册')}${btn('demo:Apple 登录','通过 Apple 继续','outline')}
    ${hint('仅供预览，不收集账号信息，不发送验证码。')}${more('privacy','隐私说明')}`);
}
function membership(s){
  return pageHead('会员权益',`<div class="feature dark">${engraving()}${icon('crown',38)}<h1>记金会员</h1><small>收藏、观察和回顾你的黄金资产</small></div>
    ${sub('权益预览')}${group(item('go:macro','globe','宏观全景','查看宏观指标')+item('go:insights','ring','持仓分析','按资产形态查看分布'))}
    ${sub('选择方案')}${chip('plan',['月度','年度','终身'],s.plan)}
    ${primary('demo:会员购买','查看'+['月度','年度','终身'][s.plan]+'方案')}${hint('权益与方案为示例，预览页不发起购买。')}`);
}
function feedback(s){
  return pageHead('意见反馈',chip('section',['提交反馈','本次记录'],s.section)+(s.section?group(data.feedback.map(t=>'<p class="copy">'+esc(t)+'</p>').join('')||hint('本次预览暂无反馈记录')):`
    ${sub('反馈类型')}${chip('topic',['建议','异常','数据','其他'],s.topic)}
    <textarea name="message" placeholder="描述问题或建议，仅在当前预览可见" maxlength="300">${esc(s.message)}</textarea>${primary('send','保存到预览记录')}${hint('不会向开发者发送消息。')}`));
}
function welcome(){
  return `<div class="onboarding dark">${engraving()}<span class="inline">${mark} 记金</span>${bullion()}<h1>记下每一克<br>看见每一步</h1><p>把黄金行情、买入成本和攒金足迹，<br>收进自己的账本。</p>${primary('tab:home','开始体验 '+icon('arrow'))}${go('login','已有账户，去登录','goal')}</div>`;
}
function secondary(s){
  switch(s.page){
    case 'about':return pageHead('关于记金',`<div class="feature dark centered">${engraving()}${mark}<h1>记金</h1><small>iOS 设计预览 02</small></div>`+group(item('go:welcome','layers','重新查看欢迎页')+item('go:privacy','secure','隐私说明')+item('go:feedback','feedback','意见反馈')));
    case 'language':return pageHead('语言',group(['简体中文','English','Español','Français','Português','日本語'].map((l,i)=>item('demo:语言切换','',l,'',i?'':icon('check'))).join(''))+hint('设计稿仅提供简体中文。'));
    case 'privacy':return pageHead('隐私与数据',group(item('hide','hidden','隐藏持仓金额','',toggle(data.hidden))+item('csv','export','导出示例持仓 CSV'))+hint('所有数据均为演示用途，不会访问你的真实资产或账户。刷新页面即可清除修改。'));
    case 'cloud':return pageHead('账户与同步',`<div class="feature dark">${engraving()}${icon('cloud',36)}<h2>当前为本机游客</h2><small>预览期间不会同步到云端</small></div>`+group(item('go:login','user','登录 / 注册')+item('go:privacy','secure','隐私与数据')));
    case 'books':return sheet('我的账本',group(data.books.map((name,i)=>item('book:'+i,'read',esc(name),'',i===data.book?icon('check'):'')).join(''))+field('新账本','book','','','text','输入名称')+primary('newBook','新建账本'));
    case 'trends':return sheet('图表工具',group(item('overlay','layers','持仓保本线','',toggle(s.overlay))+item('average','home','均线 MA15','',toggle(s.chartStyle)))+hint('在走势图上按住并左右拖动，可以查看模拟报价。')+more('knowledge','了解图表'));
    case 'basis':return sheet('行情口径',group(quotes.map((q,i)=>item('basis:'+i,'globe',q.name+' · '+q.code,num(q.value)+' 元/克',i===data.quote?icon('check'):'')).join(''))+hint('国际金按示例汇率折算，切换后持仓估值同时更新。'));
    case 'filter':return sheet('筛选持仓',group(['全部',...kinds].map((k,i)=>item('byKind:'+i,'',k,'',s.sort===i?icon('check'):'')).join('')));
    case 'goal':return sheet('攒金目标',group([10,50,100,500,1000].map(g=>item('goal:'+g,'trophy',g+' g','',g===data.goal?icon('check'):'')).join('')));
  }
}
