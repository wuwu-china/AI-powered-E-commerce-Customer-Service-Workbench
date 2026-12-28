const taskTypes=['待接待','审批超时','即将超时','待回访','品质风险','待通知','待接手','履约异常','负向跟进','待补证']
function tasks(){
  let items=[]
  for(const c of db.cs){
    const add=(type,reason,due=Infinity,act='conversation')=>items.push({type,reason,due,act,id:c.id,name:c.name,owner:act==='qc'?(c.qc?'品控组':'未指派'):c.owner||'未指派'})
    if(c.status==='待接待')add('待接待',c.prev)
    if(c.negative&&!closed(c)&&c.status!=='待接待'&&!c.transfer&&!c.follow)add('负向跟进',c.prev)
    if(c.transfer)add('待接手','等待 '+c.transfer.to,c.transfer.due-db.time)
    if(c.follow!=null)add('待回访',c.outcome,c.follow-db.time)
    if(c.id==='c1'&&c.qc!=='已完成')add('品质风险',`批号 20240518-A3 · ${c.qc||'未提交核查'}`,Infinity,'qc')
  }
  for(const t of db.ts){
    const type=remain(t)<=0?'审批超时':remain(t)<=60?'即将超时':t.status==='待补证'?'待补证':t.status==='执行失败'?'履约异常':t.notice&&!t.notified?'待通知':null
    if(type)items.push({type,reason:t.id+' · '+t.reason,due:remain(t),act:'ticket',id:t.id,name:t.customer,owner:t.owner})
  }
  return items.sort((a,b)=>a.due-b.due)
}
function board(){
  const all=tasks(),items=all.filter(x=>ui.task==='全部'||x.type===ui.task)
  const k=db.kpiSets[ui.range],trend=db.trend[ui.range]
  const count=x=>all.filter(y=>y.type===x).length
  const hist={'7d':['近 7 天',34.2,21.5,16.8,12.4,8.6,6.5],today:['今日',31,19,23,14,8,5],'30d':['近 30 天',35,22,14,11,10,8]}[ui.range]
  return `<div class="board scroll" id="board"><div class="wideWrap">
   <div class="row"><h1>服务看板</h1><small>实时待办 · ${clock()}</small>${btn('activity','操作记录','push','History')}</div>
   <div class="metrics">${['全部',...taskTypes.slice(0,4)].map(x=>`<button data-act="task" data-id="${x}" class="${ui.task===x?'selected':''}"><span>${x==='全部'?'当前待办':x}</span><strong class="${x==='审批超时'?'redText':''}">${x==='全部'?all.length:count(x)}</strong></button>`).join('')}</div>
   <div class="box"><div class="row"><h3>团队待办</h3>${badge(items.length)}<div class="grow"></div><select aria-label="待办类型" id="taskType">${['全部',...taskTypes].map(x=>`<option ${x===ui.task?'selected':''}>${x}</option>`).join('')}</select></div>
   ${items.length?'<div class="task head"><span>待办类型</span><span>客户</span><span>处理事项</span><span>响应时限</span><span>负责人</span><span>操作</span></div>':''}
   ${items.map(x=>`<div class="task">${badge(x.type,x.due<=0||x.type==='品质风险'?'red':'amber')}<b>${x.name}</b><span class="truncate" title="${esc(x.reason)}">${esc(x.reason)}</span><span class="${x.due<=0?'redText':''}">${x.due===Infinity?'—':x.due===0?'刚到期':x.due<0?`超时 ${-x.due} 分`:`剩余 ${x.due} 分`}</span>
    ${x.act==='ticket'?btn('assign',esc(x.owner),'link','UserRound',x.id):`<span>${esc(x.owner)}</span>`}
    ${btn(x.act,'处理','link','ArrowUpRight',x.id)}</div>`).join('')||empty('当前没有此类待办')}</div>
    <div class="box workload"><h3>接待负载</h3>${['王敏','李静','售后组','品控组'].map(name=>`<div>${name}　<b>${db.cs.filter(c=>c.owner===name&&!closed(c)).length}</b> 会话 / <b>${db.ts.filter(t=>t.owner===name&&openTicket(t)).length}</b> 工单</div>`).join('')}</div>
    <div class="row"><h2>服务分析</h2><small>历史样例 · 截至 06-16 15:00</small><div class="grow"></div>
      <div class="tabs">${['today','7d','30d'].map(i=>btn('range',{today:'今日','7d':'近 7 天','30d':'近 30 天'}[i],ui.range===i?'active':'','',i)).join('')}</div></div>
    <div class="metrics">${[['会话量',k.conversations.toLocaleString()],['无人工关闭率',k.aiResolveRate+'%'],['转人工率',k.handoffRate+'%'],['首响中位数',k.firstReplyMedian+'s'],['满意度 / 5',k.csat]].map(([a,b])=>`<div>${a}<strong>${b}</strong></div>`).join('')}</div>
    <div class="charts"><div class="box"><h3>无人工关闭率 · ${hist[0]}</h3><small>未转人工的关闭会话占比，不等同客户确认解决。</small>
      <div class="bars">${trend.map(x=>`<div>${x.v}%<i style="height:${x.v*1.5}px"></i>${x.d}</div>`).join('')}</div></div>
    <div class="box"><h3>客户意图 · ${hist[0]}</h3>${['物流查询','口味与人群','品质异常','优惠与赠品','地址与发票','其他'].map((x,i)=>`<div class="dist">${x}<meter min="0" max="40" value="${hist[i+1]}"></meter>${hist[i+1]}%</div>`).join('')}</div></div>
    <div class="box"><h3>本地演示 · 结果追踪</h3>
    ${field('客户确认 / 无回应',db.cs.filter(c=>c.outcome==='客户确认解决').length+' / '+db.cs.filter(c=>c.outcome==='客户无回应').length)}
    ${field('客户回访重开',db.cs.reduce((n,c)=>n+(c.reopened||0),0)+' 次')}
    ${field('待验证问题样本',btn('page',String(db.samples.filter(s=>s.status!=='已解决').length)+' 条','link','ScanLine','quality'))}
    ${field('未完成工单',btn('page',String(db.ts.filter(openTicket).length)+' 单','link','ClipboardList','tickets'))}</div></div></div>`
}
register({task:id=>{ui.task=id;render()},range:id=>{ui.range=id;render()}})
