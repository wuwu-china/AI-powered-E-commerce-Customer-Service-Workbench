const refunds=t=>t.type.includes('退款')
const reviewing=t=>t.status==='待审核'
const remain=t=>reviewing(t)?t.due-db.time:Infinity
const deadline=t=>!reviewing(t)?'':remain(t)<=0?`超时 ${-remain(t)} 分钟`:`剩余 ${remain(t)} 分钟`
const ticketTag=t=>badge(t.status,reviewing(t)?'amber':t.status==='已完成'?'green':t.status==='执行失败'?'red':'pending')
function balance(c,except){
  return Math.max(0,c.order.paid-related(c).reduce((sum,t)=>sum+(refunds(t)&&t!==except&&t.status!=='已驳回'?t.cents:0),0))
}
function trace(t,x){t.trace.push({t:clock(),x:who()+' · '+x});log(t.id+' '+x)}
function ticketView(){
  const list=db.ts.filter(t=>(ui.filter==='全部'||t.status===ui.filter||ui.filter==='超时'&&remain(t)<=0||ui.filter==='待履约'&&['处理中','执行失败'].includes(t.status))&&[t.id,t.customer,t.order,t.reason].join().includes(ui.ts)).sort((a,b)=>remain(a)-remain(b))
  if(!list.some(t=>t.id===ui.tid))ui.tid=list[0]?.id||''
  const t=ticket(ui.tid)
  return `<div class="split ${ui.list||!t?'showList':''}"><aside class="listSide"><div class="listTop"><div class="row"><h2>售后工单</h2>${badge(list.length)}${btn('filter','筛选','link push','ListFilter')}</div>${search('ts','搜索工单、客户或订单号')}</div>
    ${tabs('tf',['全部','待审核','超时','待履约'],ui.filter)}
    ${['全部','待审核','超时','待履约'].includes(ui.filter)?'':btn('tf',ui.filter+' ×','soft','','全部')}
    <div class="scroll" id="ticketList">${list.map(x=>`<button class="listItem ${x===t?'selected':''}" data-act="pickTicket" data-id="${x.id}">
      <span class="row"><b>${x.customer}</b>${ticketTag(x)}<small class="push ${remain(x)<=30?'redText':''}">${deadline(x)}</small></span>
      <span class="truncate">${x.type} · ${esc(x.reason)}</span><span class="row"><small>${x.id}</small><b class="push">${money(x.cents)}</b></span></button>`).join('')||empty('没有匹配的工单')}</div></aside>
    ${t?ticketDetail(t):empty('请调整工单筛选条件')}</div>`
}
function ticketDetail(t){
  const c=conv(t.cid),d=doc(t.kb),extra=t.extra?' + 额外补发一袋':''
  const audit=reviewing(t),active=openTicket(t),exec=['执行失败','处理中'].includes(t.status)
  return `<main class="detail"><header><span class="backList">${tool('list','工单列表','ChevronLeft')}</span><h2>${t.id}</h2>${ticketTag(t)}<span class="grow"></span>${btn('conversation','来源会话','','MessagesSquare',c.id)}</header>
  <div class="scroll" id="tDetail"><div class="wrap">
  <div class="row">${pic(c.avatar,42)}<div class="grow"><h3>${c.name} · ${t.type}${extra}</h3><small>${c.channel}　${t.order}　${t.created} 提交</small></div>${audit?badge(deadline(t),remain(t)<=0?'red':'amber'):''}</div>
  <div class="box"><div class="row"><h3>处理方案</h3>${active?btn('assign',esc(t.owner)+' · 指派','link push','UserRound',t.id):''}</div>
    ${orderSummary(c)}${field('售后原因',esc(t.reason))}${field(refunds(t)?'本次退款':'货品价值',money(t.cents))}
    ${t.extra?field('补发成本',money(7990))+field('合计','<b class="redText">'+money(t.cents+7990)+' · 超过 ¥200</b>'):''}
    ${field('客户最近消息',esc(c.timeline.filter(m=>m.type==='customer').at(-1)?.text))}
    ${field('已回复',esc(c.timeline.filter(m=>['agent','ai'].includes(m.type)).at(-1)?.text||'暂无'))}
    ${c.id==='c1'&&t.kb==='KB-104'?`<div class="row">${btn('qc',c.qc?'品控 · '+c.qc:'发起品控核查','link','ShieldCheck',c.id)}
    ${audit?btn('extra',t.extra?'撤销额外补发':'申请额外补发','link push',t.extra?'Minus':'Plus',t.id):''}</div>`:''}</div>
  <div class="box"><h3>审核依据</h3><p>${esc(t.ai)}</p>
  ${d?btn('article',`${d.id} ${t.version||d.ver} · ${d.title}`,'link','BookOpen',d.id):'由人工核对'}
  <p>${esc(t.policy||d?.text.split('\n')[1])}</p>
  ${active&&t.risk?`<p class="warning">${esc(t.risk)}</p>`:''}
  ${t.version&&t.version!==d?.ver?'<p class="warning">当前政策已更新，上方保留提报时的旧版依据，审批前请打开最新政策核对。</p>':''}${t.proof?`<p>补充证据　${esc(t.proof)}</p>`:''}
  ${audit?btn('proof','补充证据','','Paperclip',t.id):''}</div>
  <h3>处理轨迹</h3>${t.trace.slice().reverse().map(x=>`<p class="trace"><small>${x.t}</small> ${esc(x.x)}</p>`).join('')}
  </div></div><footer>
  ${audit?(supervisor()?`${btn('reject','驳回','danger')}${btn('request','退回补证')}${btn('approve','审核'+t.type,'primary','Check')}`:btn('supervise','切换主管审批','primary','UserRoundCheck')):
    t.status==='待补证'?btn('proof','补证并重新送审','primary','Paperclip',t.id):
    exec?(supervisor()?btn('execute',t.status==='执行失败'?'重试履约':'登记履约回执','primary','PackageCheck'):btn('supervise','切换主管处理','primary')):
    t.notice&&!t.notified&&!closed(c)?btn('notify','预览客户通知','primary','Send'):badge(t.notified?'已通知客户':t.status,'green')}
  </footer></main>`
}
function newTicket(id){
  const c=conv(id),active=related(c).filter(openTicket),left=balance(c)
  modal('发起售后',`${orderSummary(c)}<small>${c.name} · ${c.order.no}</small>
    ${active.length?`<div class="warning">已有在办工单，相同问题请追加证据。${active.map(t=>btn('ticket',t.id+' · '+esc(t.reason),'link','ChevronRight',t.id)).join('')}</div>`:''}
    ${select('type','另一个售后问题',['仅退款','退货退款','补发','换货'],c.id==='c3'?'补发':undefined)}
    ${input('reason','问题说明','','如实填写新诉求')}${input('amount',`退款金额 / 货品价值（可退 ${money(left)}）`,'','','type="number" step="0.01" min="0.01"')}
    ${input('goods','补发或换货商品与数量','','涉及发货时必填')}
    ${check('verified','已核实客户诉求、订单与商品，确认没有重复申请')}`,'提交审核',()=>{
      const type=value('type'),cents=Math.round(Number(value('amount'))*100),reason=value('reason')
      if(!reason||!Number.isSafeInteger(cents)||cents<=0||!$('#verified').checked)return error('请填写金额、原因并确认订单')
      if(refunds({type})&&cents>balance(c))return error('超出该订单剩余可退金额')
      if(!refunds({type})&&cents>c.order.paid)return error('货品价值超出原单金额，请主管另行核对')
      if(!refunds({type})&&!value('goods'))return error('请填写商品与数量')
      if(active.some(t=>t.reason===reason||t.type===type||refunds(t)&&refunds({type})||t.kb==='KB-311'&&/赠品|漏发|小样/.test(reason)))return error('有同类工单正在处理，请在原单追加证据。')
      if(consumeFailure())return
      const t={id:'SH-2406-'+String(db.seq++).padStart(4,'0'),cid:id,customer:c.name,order:c.order.no,cents,type,reason,owner:who(),created:clock(),status:'待审核',due:db.time+240,trace:[],ai:'新诉求，请人工核对凭证与政策',risk:'审批前核对订单、商品和客户确认',proof:value('goods')}
      db.ts.unshift(t);trace(t,'提报'+type+' · '+reason);eventLine(c,`已创建 ${t.id} · ${type}`);navigate('tickets',t.id);toast('已送审')
    })
}
function approval(t){
  if(!supervisor()||!reviewing(t))return error('请由主管审核待审工单')
  const c=conv(t.cid),ship=!refunds(t)||t.extra
  modal('确认'+t.type+'方案',`<h3>${t.customer} · ${t.id}</h3>${field('订单',t.order)}
    ${field(refunds(t)?'原路退款':'商品价值',money(t.cents))}
    ${t.extra?field('额外补发一袋后合计',money(t.cents+7990)):''}
    <p>${esc(t.risk)}</p>
    ${c.id==='c1'&&!c.qc?btn('qc','请先提交品控核查','link','ShieldAlert',c.id):''}
    ${ship?check('stock','已核对库存、商品数量与收货信息'):''}
    ${t.kb==='KB-311'?check('campaign','已核对直播场次、活动名单与重复补发记录'):''}
    ${check('verified','已核实凭证、处理政策与客户同意记录')}${input('reason','审批依据或核对结果')}`,'批准并交付执行',()=>{
      if(!supervisor()||!reviewing(t)||t!==ticket(ui.tid))return error('工单已变更，请重新打开')
      if(c.id==='c1'&&!c.qc)return error('需先发起批次核查')
      if(refunds(t)&&t.cents>balance(c,t))return error('超出可退余额')
      if(!value('reason')||dialog.querySelector('input[type=checkbox]:not(:checked)'))return error('请逐项核实，并填写审批依据')
      if(consumeFailure())return
      t.approvedBy=who();t.verified=value('reason');t.status='处理中';trace(t,`批准${t.type}${t.extra?'与额外补发':''} · ${value('reason')}`);eventLine(c,`${t.id} 已通过，等待履约回执`);navigate('tickets',t.id);toast('审批通过，尚未履约')
    })
}
register({
  newTicket,pickTicket:id=>{ui.tid=id;ui.list=false;render()},
  tf:id=>{ui.filter=id;ui.tid='';finish()},
  filter:()=>modal('工单状态',['全部','待审核','待补证','处理中','执行失败','已完成','已驳回','超时'].map(x=>btn('tf',x,'choice','ListFilter',x)).join('')),
  supervise:()=>roleChoice('客服主管',()=>navigate('tickets',ui.tid)),
  assign:id=>{
    const t=ticket(id)
    if(!supervisor())return roleChoice('客服主管',()=>actions.assign(id))
    modal('指派工单',`<p>${t.id}　${t.customer}</p>${select('person','负责人',['王敏','李静','售后组','品控组'],t.owner)}`,'确认指派',()=>{
      t.owner=value('person');trace(t,'指派给'+t.owner);finish('已更新负责人')
    })
  },
  extra:id=>{
    const t=ticket(id)
    confirmStep('调整补偿方案',t.extra?'仅保留原退款申请。':'额外补发一袋每日坚果，价值 ¥79.90。合计 ¥239.70，需主管明确审批。','更新待审方案',()=>{
      t.extra=!t.extra;trace(t,t.extra?'申请额外补发一袋':'撤销额外补发申请');finish('已更新原工单')
    })
  },
  proof:id=>{
    const t=ticket(id)
    modal('补充工单证据',`${field('工单',id)}${area('proof','凭证编号或核实记录',t.proof)}`,'保存并送审',()=>{
      if(!value('proof'))return error('请填写证据')
      if(!reviewing(t))t.due=db.time+240
      t.proof=value('proof');t.status='待审核';trace(t,'补充证据 · '+t.proof);navigate('tickets',id);toast('已保存')
    })
  },
  approve:()=>approval(ticket(ui.tid)),
  request:()=>returnTicket('待补证'),reject:()=>returnTicket('已驳回'),
  execute:()=>{
    const t=ticket(ui.tid),c=conv(t.cid),ship=!refunds(t)||t.extra
    modal('模拟履约回执',`${field('工单',t.id)}${field(t.type,money(t.cents))}${select('result','处理结果',['成功','失败'])}
      ${input('ref',refunds(t)?'退款流水号 / 失败原因':'仓库回执号 / 失败原因')}${ship?input('tracking','发货运单号'):''}`,'登记结果',()=>{
      const ok=value('result')==='成功'
      if(!value('ref')||ok&&ship&&!value('tracking'))return error('请补全执行结果')
      if(!supervisor()||!['执行失败','处理中'].includes(t.status))return error('当前状态不能重复执行')
      if(consumeFailure())return
      t.status=ok?'已完成':'执行失败'
      trace(t,`${t.status} · ${value('ref')} ${value('tracking')}`)
      eventLine(c,t.id+' '+t.status)
      if(ok)t.notice=`您好，订单尾号 ${t.order.slice(-4)} 的售后已处理。${refunds(t)?`退款 ${money(t.cents)} 已完成。`:''}${ship?`已安排${t.extra?'额外补发':t.type}，运单号 ${value('tracking')}。`:''}`
      navigate('tickets',t.id);toast(ok?'已完成，待通知客户':'履约失败，可重试')
    })
  },
  notify:()=>{
    const t=ticket(ui.tid),c=conv(t.cid)
    if(c.draft&&c.draft!==t.notice)return confirmStep('替换当前草稿？','会话已有草稿，替换后将使用本次履约回执。','替换草稿',()=>notice(t,c))
    notice(t,c)
  }
})
function notice(t,c){c.draft=t.notice;c.from=t.id;c.outdated=false;c.used=true;navigate('desk',c.id)}
function returnTicket(result){
  const t=ticket(ui.tid),c=conv(t.cid)
  modal(result==='待补证'?'退回补证':'驳回工单',`${field('工单',t.id)}${area('reason','处理原因')}`,'确认',()=>{
    if(!value('reason')||!supervisor()||!reviewing(t))return error('请核实权限与原因')
    t.status=result;trace(t,result+' · '+value('reason'));eventLine(c,t.id+' '+result+' · '+value('reason'))
    if(!closed(c)&&!c.transfer){c.status='待跟进';c.outcome=result+' · '+value('reason');c.follow=db.time+15;c.owner=c.owner||who()}
    navigate('tickets',t.id);toast('已记录，需人工跟进')
  })
}
