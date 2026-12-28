function retailStats(){
  const orders=db.cs.filter(c=>!c.pre),total=orders.length
  const ratio=types=>(100*orders.filter(c=>related(c).some(t=>types.includes(t.type)&&t.status!=='已驳回')).length/total).toFixed(1)+'%'
  const ratings=db.cs.filter(c=>closed(c)&&c.confirmed&&c.rating)
  const metrics=[['已购订单',total],['退货申请率',ratio(['退货退款'])],['换货申请率',ratio(['换货','错发补正'])],['锁定库存',db.ts.filter(t=>t.lock).length],['满意度 / 5',ratings.length?(ratings.reduce((n,c)=>n+c.rating,0)/ratings.length).toFixed(1):'—']]
  const alerts=db.products.map(p=>({p,cases:db.cs.filter(c=>c.pid===p.id&&[1,8,9,12,15,16].includes(c.k))})).filter(x=>x.cases.length>=2)
  const intents=['尺码','起球','肩带','色差','维修','搭配']
  return `<div class="row"><h2>商品与服务分析</h2><small>导购成交 ${orders.filter(c=>c.converted).length} 笔 · 申请率按关联订单去重，剔除驳回 · 评价 ${ratings.length} 份</small></div>
    <div class="metrics">${metrics.map(([a,b])=>`<div>${a}<strong>${b}</strong></div>`).join('')}</div>
    <div class="charts"><div class="box"><h3>同款问题聚集</h3><small>同款尺码或质量反馈达 2 条，含已解决会话</small>
    ${alerts.map(({p,cases})=>btn('product',`${thumb(p,46)}<span>${p.name}<small>${cases[0].suggestion.intent} · ${cases.length} 条反馈</small></span>${icon('ChevronRight')}`,'choice catalog','',p.id)).join('')||empty('暂无聚集问题')}</div>
    <div class="box"><h3>重点诉求 · 会话数</h3>${intents.map(x=>{const n=db.cs.filter(c=>c.suggestion.intent.includes(x)).length;return `<div class="dist">${x}<meter min="0" max="${Math.max(5,n)}" value="${n}"></meter>${n} 条</div>`}).join('')}</div></div>`
}
const taskTypes=['待接待','审批超时','即将超时','待回访','待履约','待审核','到货提醒','待通知','待接手','履约异常','负向跟进','待补证']
function tasks(){
  expireTickets()
  let items=[]
  for(const c of db.cs){
    const add=(type,reason,due=Infinity,act='conversation')=>items.push({type,reason,due,act,id:c.id,name:c.name,owner:c.owner||'未指派'})
    if(c.status==='待接待'&&!c.arrived)add('待接待',c.prev)
    if(c.negative&&!closed(c)&&c.status!=='待接待'&&!c.transfer&&!c.follow)add('负向跟进',c.prev)
    if(c.transfer)add('待接手','等待 '+c.transfer.to,c.transfer.due-db.time)
    if(c.follow!=null)add('待回访',c.outcome,c.follow-db.time)
    if((c.converted||c.k===6)&&['待出库','运输中'].includes(c.order.status)&&!closed(c)&&!related(c).some(openTicket))add('待履约',c.order.no+' · '+c.order.status)
    if(c.arrived)add('到货提醒',product(c.pid).name+' · '+selected(c).label)
  }
  for(const t of db.ts){
    const type=t.failed||t.status==='验收异常'?'履约异常':remain(t)<=0?'审批超时':remain(t)<=60?'即将超时':t.status==='待补证'?'待补证':t.notice&&!t.notified?'待通知':reviewing(t)?'待审核':openTicket(t)?'待履约':null
    if(type)items.push({type,reason:t.id+' · '+t.status+' · '+t.reason,due:remain(t),act:'ticket',id:t.id,name:conv(t.cid).name,owner:t.owner})
  }
  return items.sort((a,b)=>a.due-b.due)
}
function board(){
  const all=tasks(),items=all.filter(x=>ui.task==='全部'||x.type===ui.task)
  const count=x=>all.filter(y=>y.type===x).length
  return `<div class="board scroll" id="board"><div class="wideWrap">
   <div class="row"><h1>服务看板</h1><small>实时待办 · ${clock()}</small>${btn('activity','操作记录','push','History')}</div>
   <div class="metrics">${['全部',...taskTypes.slice(0,4)].map(x=>`<button data-act="task" data-id="${x}" class="${ui.task===x?'selected':''}"><span>${x==='全部'?'当前待办':x}</span><strong class="${x==='审批超时'?'redText':''}">${x==='全部'?all.length:count(x)}</strong></button>`).join('')}</div>
   ${retailStats()}
   <div class="box"><div class="row"><h3>团队待办</h3>${badge(items.length)}<div class="grow"></div><select aria-label="待办类型" id="taskType">${['全部',...taskTypes].map(x=>`<option ${x===ui.task?'selected':''}>${x}</option>`).join('')}</select></div>
   ${items.length?'<div class="task head"><span>待办类型</span><span>客户</span><span>处理事项</span><span>响应时限</span><span>负责人</span><span>操作</span></div>':''}
   ${items.map(x=>`<div class="task">${badge(x.type,x.due<=0||x.type==='履约异常'?'red':'amber')}<b>${x.name}</b><span class="truncate" title="${esc(x.reason)}">${esc(x.reason)}</span><span class="${x.due<=0?'redText':''}">${x.due===Infinity?'—':x.due===0?'刚到期':x.due<0?`超时 ${-x.due} 分`:`剩余 ${x.due} 分`}</span>
    ${x.act==='ticket'?btn('assign',esc(x.owner),'link','UserRound',x.id):`<span>${esc(x.owner)}</span>`}
    ${btn(x.act,'处理','link','ArrowUpRight',x.id)}</div>`).join('')||empty('当前没有此类待办')}</div>
    <div class="box workload"><h3>接待负载</h3>${['王敏','李静','售后组','仓储组'].map(name=>`<div>${name}　<b>${db.cs.filter(c=>c.owner===name&&!closed(c)).length}</b> 会话 / <b>${db.ts.filter(t=>t.owner===name&&openTicket(t)).length}</b> 工单</div>`).join('')}</div>
    <div class="box"><h3>本地演示 · 结果追踪</h3>
    ${field('客户确认 / 无回应',db.cs.filter(c=>c.outcome==='客户确认解决').length+' / '+db.cs.filter(c=>c.outcome==='客户无回应').length)}
    ${field('客户回访重开',db.cs.reduce((n,c)=>n+(c.reopened||0),0)+' 次')}
    ${field('待验证问题样本',btn('page',String(db.samples.filter(s=>s.status!=='已解决').length)+' 条','link','ScanLine','quality'))}
    ${field('未完成工单',btn('page',String(db.ts.filter(openTicket).length)+' 单','link','ClipboardList','tickets'))}</div></div></div>`
}
register({task:id=>{ui.task=id;render();$('#taskType').scrollIntoView({block:'center'})},range:id=>{ui.range=id;render()}})
