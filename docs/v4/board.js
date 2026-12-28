const returnTypes=['退货退款','换货','错发补正']
const hasReturn=c=>related(c).some(t=>returnTypes.includes(t.type)&&t.status!=='已驳回')
function retailStats(){
  const orders=db.cs.filter(c=>!c.pre),total=orders.length
  const ratio=types=>(100*orders.filter(c=>related(c).some(t=>types.includes(t.type)&&t.status!=='已驳回')).length/total).toFixed(1)+'%'
  const ratings=db.cs.filter(c=>closed(c)&&c.confirmed&&c.rating)
  const closedCs=db.cs.filter(closed),confirmedCs=closedCs.filter(c=>c.confirmed),noReply=closedCs.filter(c=>c.outcome==='客户无回应')
  const dist=[5,4,3,2,1].map(star=>[star,ratings.filter(c=>c.rating===star).length]),maxStar=Math.max(1,...dist.map(x=>x[1]))
  const metrics=[['已购订单',total],['退货申请率',ratio(['退货退款'])],['换货申请率',ratio(['换货','错发补正'])],['锁定库存',db.ts.filter(t=>t.lock).length],['满意度 / 5',ratings.length?(ratings.reduce((n,c)=>n+c.rating,0)/ratings.length).toFixed(1):'—']]
  const alerts=db.products.map(p=>({p,cases:db.cs.filter(c=>c.pid===p.id&&[1,8,9,12,15,16].includes(c.k))})).filter(x=>x.cases.length>=2)
  const intents=['尺码','起球','肩带','色差','维修','搭配']
  const channels=['天猫','京东','抖音'].map(ch=>{
    const os=orders.filter(c=>c.channel===ch),ap=os.filter(hasReturn)
    return `<div class="drill"><span>${ch}</span><meter min="0" max="${Math.max(1,os.length)}" value="${ap.length}"></meter><small>${ap.length}/${os.length} 单 · ${os.length?(100*ap.length/os.length).toFixed(1)+'%':'—'}</small></div>`
  }).join('')
  const skuMap={}
  for(const c of orders){const s=lineOf(c).sku;skuMap[s]??={name:product(c.pid).name,label:variant(s).label,orders:0,apps:0};skuMap[s].orders++;if(hasReturn(c))skuMap[s].apps++}
  const skuRows=Object.values(skuMap).filter(x=>x.apps>0).sort((a,b)=>b.apps-a.apps||b.orders-a.orders).slice(0,4)
  const reasonMap={}
  for(const t of db.ts){if(!returnTypes.includes(t.type)||t.status==='已驳回')continue;reasonMap[t.reason]=(reasonMap[t.reason]||0)+1}
  const reasonRows=Object.entries(reasonMap).sort((a,b)=>b[1]-a[1]).slice(0,4)
  return `<div class="row"><h2>商品与服务分析</h2><small>导购成交 ${orders.filter(c=>c.converted).length} 笔 · 申请率按关联订单去重，剔除驳回 · 评价 ${ratings.length} 份</small></div>
    <div class="metrics">${metrics.map(([a,b])=>`<div>${a}<strong>${b}</strong></div>`).join('')}</div>
    <div class="charts"><div class="box"><h3>同款问题聚集</h3><small>同款尺码或质量反馈达 2 条，含已解决会话</small>
    ${alerts.map(({p,cases})=>btn('product',`${thumb(p,46)}<span>${p.name}<small>${cases[0].suggestion.intent} · ${cases.length} 条反馈</small></span>${icon('ChevronRight')}`,'choice catalog','',p.id)).join('')||empty('暂无聚集问题')}</div>
    <div class="box"><h3>重点诉求 · 会话数</h3>${intents.map(x=>{const n=db.cs.filter(c=>c.suggestion.intent.includes(x)).length;return `<div class="dist">${x}<meter min="0" max="${Math.max(5,n)}" value="${n}"></meter>${n} 条</div>`}).join('')}</div></div>
    <div class="charts"><div class="box"><h3>评价覆盖与分布</h3><small>仅计已关闭且确认解决的有评分会话，样本不代表整体</small>
    ${dist.map(([s,n])=>`<div class="dist">${s} 星<meter min="0" max="${maxStar}" value="${n}"></meter>${n} 份</div>`).join('')}
    ${field('评价覆盖',ratings.length+' / '+closedCs.length+' 已关闭会话')}${field('确认解决 / 无回应',confirmedCs.length+' / '+noReply.length)}</div>
    <div class="box"><h3>退换申请下钻</h3><small>按当前已购订单去重，剔除驳回；支持按渠道、SKU 与原因定位</small>
    <h4>按渠道</h4>${channels}
    <h4>按 SKU（有申请）</h4>${skuRows.map(x=>`<div class="drill"><span class="truncate" title="${esc(x.name+' · '+x.label)}">${esc(x.name)} · ${esc(x.label)}</span><meter min="0" max="${x.orders}" value="${x.apps}"></meter><small>${x.apps}/${x.orders} 单</small></div>`).join('')||'<small>暂无申请记录</small>'}
    <h4>按原因</h4>${reasonRows.map(([r,n])=>`<div class="drill"><span class="truncate" title="${esc(r)}">${esc(r)}</span><meter min="0" max="${reasonRows[0][1]}" value="${n}"></meter><small>${n} 单</small></div>`).join('')||'<small>暂无申请记录</small>'}</div></div>`
}
const taskTypes=['待人工确认','审批超时','即将超时','待回访','待履约','待审核','到货提醒','待通知','待接手','履约异常','负向跟进','待补证']
const aiReplied=c=>autoActive(c)
function aiPanel(){
  const active=db.cs.filter(c=>!closed(c)),total=active.length,st=aiStats()
  const autos=active.filter(aiReplied)
  const baselineN=autos.filter(c=>c.lastAuto?.baseline).length,liveAutos=autos.filter(c=>c.lastAuto&&!c.lastAuto.baseline)
  const pendingConfirm=db.cs.filter(c=>displayStatus(c)==='待接待').length
  const humanReceiving=db.cs.filter(c=>displayStatus(c)==='人工接待').length
  const transferred=active.filter(c=>!aiReplied(c)&&needsHuman(c)).length
  const firstCovered=active.filter(c=>c.aiFirst).length,firstRate=total?Math.round(100*firstCovered/total):100
  const preEligible=db.cs.filter(c=>c.pre).length,preAuto=active.filter(c=>c.pre&&aiReplied(c)).length
  const preRate=preEligible?Math.round(100*preAuto/preEligible):0
  const traceable=autos.filter(c=>/^AI 自动回复 · (?:DeepSeek .+|基线样例) · KB-\d+/.test(String(c.lastAuto?.source||''))).length
  const lat=liveAutos.map(c=>c.lastAuto?.latency||0).filter(Boolean),avg=lat.length?Math.round(lat.reduce((a,b)=>a+b,0)/lat.length):0
  const others=Math.max(0,transferred-pendingConfirm-humanReceiving)
  return `<div class="box aiPanel"><div class="row"><h3>AI 协作 · 首轮漏斗与护栏</h3><small>全部进行中会话先经 AI 接待，仅需拍板或异常转人工</small></div>
    <div class="aiKpis">
      <div><span>AI 首轮接待覆盖</span><strong>${firstRate}%</strong><small>进行中 ${total} 条 · AI 首轮已接待 ${firstCovered}/${total}</small></div>
      <div><span>AI 独立接待</span><strong>${autos.length}</strong><small>基线样例 ${baselineN} · 实时生成 ${liveAutos.length}${avg?` · 实时平均 ${avg} ms`:''}</small></div>
      <div><span>转人工处理</span><strong>${transferred}</strong><small>人工接待 ${humanReceiving} · 待人工确认 ${pendingConfirm}${others?` · 待接手/跟进 ${others}`:''}</small></div>
      <div><span>预检拦截 / 重试</span><strong>${st.blocked} / ${st.retries}</strong><small>发送前规则护栏 · 低风险售前自理 ${preRate}%（${preAuto}/${preEligible}）</small></div>
      <div><span>AI 回复可追溯</span><strong>${traceable}/${autos.length}</strong><small>模型 / 基线样例 + 知识编号</small></div>
    </div></div>`
}
function tasks(){
  expireTickets()
  let items=[]
  for(const c of db.cs){
    const add=(type,reason,due=Infinity,act='conversation')=>items.push({type,reason,due,act,id:c.id,name:c.name,owner:c.owner||'未指派',group:'',next:''})
    if(displayStatus(c)==='待接待'&&!c.arrived)add('待人工确认',c.prev)
    if(c.negative&&!closed(c)&&displayStatus(c)!=='待接待'&&!c.transfer&&!c.follow)add('负向跟进',c.prev)
    if(c.transfer)add('待接手','等待 '+c.transfer.to,c.transfer.due-db.time)
    if(c.follow!=null)add('待回访',c.outcome,c.follow-db.time)
    if((c.converted||c.k===6)&&['待出库','运输中'].includes(c.order.status)&&!closed(c)&&!related(c).some(openTicket))add('待履约',c.order.no+' · '+c.order.status)
    if(c.arrived)add('到货提醒',product(c.pid).name+' · '+selected(c).label)
  }
  for(const t of db.ts){
    const r=remain(t),nr=notifyRemain(t)
    let type=null
    if(t.failed||t.status==='验收异常')type='履约异常'
    else if(['待审核','待补证'].includes(t.status)&&r<=0)type='审批超时'
    else if(reviewing(t)&&r<=60)type='即将超时'
    else if(t.status==='待补证')type='待补证'
    else if(t.notice&&!t.notified)type='待通知'
    else if(reviewing(t))type='待审核'
    else if(openTicket(t))type=r<=0?'履约异常':'待履约'
    if(type)items.push({type,reason:t.id+' · '+t.status+' · '+t.reason,due:type==='待通知'?nr:r,act:'ticket',id:t.id,name:conv(t.cid).name,owner:t.owner,group:stageOwner[t.status]||'',next:type==='待通知'?'发送客户通知':stageNext[t.status]||''})
  }
  return items.sort((a,b)=>a.due-b.due)
}
function board(){
  const all=tasks(),items=all.filter(x=>ui.task==='全部'||x.type===ui.task)
  const count=x=>all.filter(y=>y.type===x).length
  return `<div class="board scroll" id="board"><div class="wideWrap">
   <div class="row"><h1>服务看板</h1><small>实时待办 · ${clock()}</small>${btn('activity','操作记录','push','History')}</div>
   <div class="metrics">${['全部',...taskTypes.slice(0,4)].map(x=>`<button data-act="task" data-id="${x}" class="${ui.task===x?'selected':''}"><span>${x==='全部'?'当前待办':x}</span><strong class="${x==='审批超时'?'redText':''}">${x==='全部'?all.length:count(x)}</strong></button>`).join('')}</div>
   ${aiPanel()}
   ${retailStats()}
   <div class="box"><div class="row"><h3>团队待办</h3>${badge(items.length)}<div class="grow"></div><select aria-label="待办类型" id="taskType">${['全部',...taskTypes].map(x=>`<option ${x===ui.task?'selected':''}>${x}</option>`).join('')}</select></div>
   ${items.length?'<div class="task head"><span>待办类型</span><span>客户</span><span>处理事项</span><span>响应时限</span><span>负责人</span><span>操作</span></div>':''}
   ${items.map(x=>`<div class="task">${badge(x.type,x.due<=0||x.type==='履约异常'?'red':'amber')}<b>${x.name}</b><span class="taskReason truncate" title="${esc(x.reason)}"><span>${esc(x.reason)}</span>${x.next?`<small>下一步：${esc(x.next)}</small>`:''}</span><span class="${x.due<=0?'redText':''}">${x.due===Infinity?'—':x.due===0?'刚到期':x.due<0?`超时 ${-x.due} 分`:`剩余 ${x.due} 分`}</span>
    <span class="taskOwner">${x.act==='ticket'?btn('assign',esc(x.owner),'link','UserRound',x.id):`<span>${esc(x.owner)}</span>`}${x.group?`<small>${esc(x.group)}</small>`:''}</span>
    ${btn(x.act,'处理','link','ArrowUpRight',x.id)}</div>`).join('')||empty('当前没有此类待办')}</div>
    <div class="box workload"><h3>接待负载</h3><div class="mineLine">${icon('UserRound',14)} 当前身份 <b>${esc(who())}</b> · 我的待办 <b>${db.cs.filter(myWork).length}</b> 会话 · 团队需人工处理 <b>${db.cs.filter(needsHuman).length}</b> 会话</div>${['王敏','李静','售后组','仓储组'].map(name=>`<div>${name}　<b>${db.cs.filter(c=>c.owner===name&&!closed(c)).length}</b> 会话 / <b>${db.ts.filter(t=>t.owner===name&&openTicket(t)).length}</b> 工单</div>`).join('')}</div>
    <div class="box"><h3>本地演示 · 结果追踪</h3>
    ${field('客户确认 / 无回应',db.cs.filter(c=>c.outcome==='客户确认解决').length+' / '+db.cs.filter(c=>c.outcome==='客户无回应').length)}
    ${field('客户回访重开',db.cs.reduce((n,c)=>n+(c.reopened||0),0)+' 次')}
    ${field('待验证问题样本',btn('page',String(db.samples.filter(s=>s.status!=='已解决').length)+' 条','link','ScanLine','quality'))}
    ${field('未完成工单',btn('page',String(db.ts.filter(openTicket).length)+' 单','link','ClipboardList','tickets'))}</div></div></div>`
}
register({task:id=>{ui.task=id;render();$('#taskType').scrollIntoView({block:'center'})},range:id=>{ui.range=id;render()}})
