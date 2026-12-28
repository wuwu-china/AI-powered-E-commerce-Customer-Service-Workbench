const pendingService=c=>c.arrived||c.watch||related(c).some(t=>openTicket(t)||t.notice&&!t.notified)
const ticketTag=t=>badge(t.failed?'履约失败':t.status,t.failed||t.status==='验收异常'?'red':reviewing(t)?'amber':t.status==='已完成'?'green':'pending')
const cmdLabels={'待审核':'批准方案','待取件':'登记取件','退回在途':'仓库收货','待验收':'验收通过','维修中':'维修完成','待出库':'登记出库','待签收':'确认签收','待退款':'登记退款','待核实':'确认已送达','验收异常':'复核重验','待补证':'提交补证'}
const refLabels={'待审核':'审核意见','待取件':'取件预约与退回运单','退回在途':'收货回执','待验收':'验收结论','维修中':'维修记录','待出库':'发货运单号','待签收':'签收凭证','待退款':'退款流水号','待核实':'承运商送达回执','验收异常':'复核依据','待补证':'补充证据摘要'}
function allocation(c){
  return `<div class="box"><h3>实付分摊 · ${money(c.order.paid)}</h3>${c.order.lines.map(l=>`<p>${product(l.pid).name} · ${variant(l.sku).label}</p>${field('原价 − 优惠',money(l.price)+' − '+money(l.discount))}${field('实付 / 已退 / 可退',[l.paid,l.refunded,balance(c,l.pid)].map(money).join(' / '))}`).join('')}<small>按原价比例分摊，尾差计入最后一件。可退已扣除在办申请。</small></div>`
}
function ticketControls(t){
  if(pm())return btn('supervise','切换主管处理','primary')
  if(t.notice&&!t.notified)return btn('notify','预览客户通知','primary','Send')
  if(!openTicket(t))return btn('conversation',t.notified?'回到会话 · 跟进':'回到会话','primary','MessagesSquare',t.cid)
  if(autoMode()&&!['待补证','验收异常'].includes(t.status)&&!(t.status==='待审核'&&refunds(t))&&route(t).includes(t.status)){
    const extra=supervisor()&&['待审核','待取件'].includes(t.status)?btn('step',t.status==='待取件'?'取消申请':'驳回','danger','','驳回'):''
    return `${extra}${btn('autoTicket',(t.failed?'重试 · ':'')+'规则自动办理','primary','Zap',t.id)}`
  }
  if(!supervisor()&&t.status!=='待补证')return btn('supervise','切换主管处理','primary','UserRoundCheck')
  if(reviewing(t)&&doc(t.kb).ver!==t.version)return btn('syncPolicy','复核新政策','primary')
  const op=t.status==='待补证'?'补证':t.status==='验收异常'?'复核':'通过'
  return `${supervisor()&&['待审核','待取件','待补证'].includes(t.status)?btn('step',t.status==='待取件'?'取消申请':'驳回','danger','','驳回'):''}
  ${reviewing(t)?btn('step','退回补证','','','退回补证'):''}${t.status==='待验收'?btn('step','验收异常','danger','','验收异常'):''}
  ${btn('step',(t.failed?'重试 · ':'')+cmdLabels[t.status],'primary','Check',op)}`
}
function ticketView(){
  const list=db.ts.filter(t=>(ui.filter==='全部'||ui.filter===t.status||ui.filter==='超时'&&remain(t)<=0||ui.filter==='履约中'&&openTicket(t)&&!reviewing(t)||ui.filter==='待通知'&&t.notice&&!t.notified)&&[t.id,conv(t.cid).name,t.reason,t.type,t.order,product(t.pid).name].join().toLowerCase().includes(ui.ts.toLowerCase().trim())).sort((a,b)=>remain(a)-remain(b))
  if(!list.some(t=>t.id===ui.tid))ui.tid=list[0]?.id||''
  const t=ticket(ui.tid),c=t&&conv(t.cid)
  return `<div class="split ${ui.list||!t?'showList':''}"><aside class="listSide"><div class="listTop"><div class="row"><h2>售后工单</h2>${badge(list.length)}${btn('ticketFilter',ui.filter,'link push','ListFilter')}</div>${search('ts','搜索客户、订单、工单或商品')}</div>
  <div class="scroll" id="ticketList">${list.map(x=>`<button class="listItem ${x===t?'selected':''}" data-act="pickTicket" data-id="${x.id}"><span class="row">${x.id} · ${conv(x.cid).name}<span class="push">${ticketTag(x)}</span></span><b>${x.type} · ${esc(x.reason)}</b><small>${product(x.pid).name}　${['待审核','待补证','验收异常'].includes(x.status)?remain(x)<=0?'已超时 '+(-remain(x))+' 分':'剩余 '+remain(x)+' 分':x.notice&&!x.notified?'待通知':x.owner}</small></button>`).join('')||empty('没有符合条件的工单')}</div></aside>
  ${t?`<main class="detail"><header><span class="backList">${tool('list','工单列表','ChevronLeft')}</span><h2>${t.id} · ${t.type}</h2>${ticketTag(t)}${btn('conversation','会话','plain push','MessagesSquare',c.id)}</header>
  <div class="scroll" id="ticketInfo"><div class="wrap"><div class="row"><h2>${c.name} · ${esc(t.reason)}</h2>${btn('assign',t.owner,'link push','UserRound',t.id)}</div>
  <p>${t.order}　${c.channel}　${c.order.created}</p>
  <div class="flow">${route(t).map(x=>`<span class="${x===t.status?'now':''}">${x}</span>`).join('')}</div>
  ${t.failed?'<div class="warning">上次操作失败，尚未推进，可重试。</div>':''}
  ${t.expired?'<div class="warning">补证超时，目标库存已自动释放并转入客户回访。</div>':''}
  ${t.exception?`<div class="warning">验收隔离 · ${esc(t.exception)}，待复核后重验</div>`:''}
  <div class="box">${orderSummary(c,t.pid)}
  ${field('原规格',variant(t.source).label)}${t.target?field('目标规格',variant(t.target).label+' · '+(t.lock?'已锁 1 件':t.outbound||t.ref?'已出库':'已释放')):''}
  ${t.type==='价保'?field('活动价',money(lineOf(c,t.pid).paid-priceDrop(c))):''}
  ${t.cents?field('本次金额',money(t.cents)):''}
  ${t.inbound?field('退回运单',esc(t.inbound)):''}${t.outbound?field('发货运单',esc(t.outbound)):''}
  ${t.quarantine?field('退件处理','隔离待检 · 未计入可售'):t.restocked?field('退件处理','已入可售库'):''}
  ${t.ref?field('最终回执',esc(t.ref)):''}${btn('product','查看商品库存','link','PackageCheck',t.pid)}</div>
  ${c.order.lines.length>1?allocation(c):''}
  <h3>核验依据</h3><div class="box"><p>${esc(t.proof||'待提交凭证')}</p>${btn('article',`${t.kb} · ${doc(t.kb).title} ${doc(t.kb).ver}`,'link','BookOpen',t.kb)}<p>${esc(doc(t.kb).text)}</p><small>建单或复核版本 ${t.version}</small></div>
  <h3>处理轨迹</h3>${t.trace.slice().reverse().map(x=>`<div class="trace"><small>${x.t}</small><span>${esc(x.x)}</span></div>`).join('')}</div></div><footer>${ticketControls(t)}</footer></main>`:empty('请选择其他工单')}</div>`
}
function newTicket(id){
  const c=conv(id)
  const lines=c.order.lines
  if(lines.length===1&&related(c).some(t=>openTicket(t)||t.notice&&!t.notified)){
    modal('已有在办申请',`<p>请在原单补证或处理进度，避免重复提交。</p>${related(c).map(t=>btn('ticket',t.id+' · '+t.status,'choice','ClipboardList',t.id)).join('')}`);return
  }
  const firstPlans=plansFor(lines[0].pid)
  const incomingPlan=c.incoming?.switch?({'退货退款':'退货退款','改色':'换货','换货换码':'换货','价保':'价保','补发配件':'补发配件','寄修':'寄修'}[c.incoming.intent]):null
  const defaultType=c.order.status==='运输中'?'物流协查':incomingPlan&&firstPlans.includes(incomingPlan)?incomingPlan:firstPlans.includes(c.plan)?c.plan:firstPlans.includes('退货退款')?'退货退款':firstPlans[0]
    modal('发起售后',`${orderSummary(c)}${lines.length>1?allocation(c):''}${select('item','申请商品',lines.map(l=>product(l.pid).name))}
    ${select('type','处理方案',firstPlans,defaultType)}<div id="options"></div>
    ${input('reason','客户诉求',c.converted?'':c.incoming?.switch?c.incoming.intent:c.suggestion.intent)}${area('proof','核验记录 · 可填写凭证编号与摘要','已核对商品状态、时效与运费，客户同意该方案','2')}
    <small>${c.incoming?.switch?'已按最新来信诉求「'+esc(c.incoming.intent)+'」预填方案。':'提交后由规则引擎核验；符合条件的非资金工单自动履约。'}</small>`,'确认建单',()=>{
    if(!value('proof'))return error('请先补充核验记录')
    const l=lines[$('#item').selectedIndex],v=product(l.pid).variants.find(x=>x.sku===value('target'))
    const result=requestTicket(c,value('type'),l.pid,v?.sku,value('reason'),value('proof'))
    if(typeof result==='string')return error(result)
    navigate('tickets',result.id);toast(result.status==='已完成'?'工单已自动履约并通知客户':result.lock?'工单已创建，目标库存已锁定':'工单已送审')
  })
  function refresh(){
    const l=lines[$('#item').selectedIndex],typeSel=$('#type'),prev=typeSel.value,allowed=plansFor(l.pid)
    typeSel.innerHTML=allowed.map(x=>`<option ${x===prev?'selected':''}>${esc(x)}</option>`).join('')
    if(!allowed.includes(prev))typeSel.value=allowed.includes('退货退款')?'退货退款':allowed[0]
    const type=typeSel.value
    const targets=product(l.pid).variants.filter(v=>v.sku!==l.sku)
    $('#options').innerHTML=type==='换货'?`<label>目标规格<select id="target">${targets.map(v=>`<option value="${v.sku}" ${v.sku===product(l.pid).variants[2].sku&&l.pid===1?'selected':''}>${v.label} · ${available(v)?'可用 '+available(v):'缺货'}</option>`).join('')}</select></label><small>缺货时可选择其他规格或退货退款。建单锁库，取消释放。</small>`:type==='退货退款'?field('本次退回',money(balance(c,l.pid))):type==='价保'?field('可申请价差',money(priceDrop(c))):''
    $('#options').innerHTML+='<small>方案已按商品类目与当前订单状态限制，服装类目不含寄修或配件补发。</small>'
  }
  $('#type').onchange=$('#item').onchange=refresh;refresh()
}
register({
  newTicket,allocation:()=>modal('优惠分摊',allocation(conv(ui.cid))),
  pickTicket:id=>{ui.tid=id;ui.list=false;render()},
  ticketFilter:()=>modal('筛选工单',['全部','待审核','超时','履约中','待通知',...Object.keys(cmdLabels).filter(x=>x!=='待审核'),'已完成','已驳回'].map(x=>btn('setTickets',x,ui.filter===x?'selected':'','',x)).join(' ')),
  setTickets:id=>{ui.filter=id;ui.ts='';finish()},
  supervise:()=>roleChoice('客服主管',()=>navigate('tickets',ui.tid)),
  assign:id=>{
    if(!supervisor())return roleChoice('客服主管',()=>actions.assign(id))
    const t=ticket(id)
    modal('指派工单',select('owner','负责人',['王敏','李静','售后组','仓储组'],t.owner),'确认指派',()=>{
      t.owner=value('owner');t.trace.push({t:clock(),x:'改派至 '+t.owner});log(id+' 改派至 '+t.owner);finish('已更新负责人')
    })
  },
  syncPolicy:()=>{
    const t=ticket(ui.tid),d=doc(t.kb)
    confirmStep('复核新政策',esc(d.text),'确认采用 '+d.ver,()=>{t.version=d.ver;syncTicket(t,'复核知识 '+d.ver);finish('请重新审核')})
  },
  autoTicket:id=>{
    const t=ticket(id)
    if(pm())return error('请切换客服身份办理')
    if(t.status==='待审核'&&refunds(t))return error('资金类工单需主管审批')
    if(db.fail){t.failed=true;render();consumeFailure();return}
    autoDrive(t)
    navigate('tickets',t.id);toast(t.status==='已完成'?(t.notified?'已自动完成并通知客户':'已自动完成，请通知客户'):'已自动推进至'+t.status)
  },
  step:op=>{
    const t=ticket(ui.tid),stage=t.status,ok=op==='通过'
    const title=ok?cmdLabels[stage]:op==='复核'?'复核重验':op
    const preset=!ok?'':({待审核:'同意按标准方案办理',待退款:'退款流水 AUTO-'+(t.id.split('-')[1]||''),待验收:'验收与申请一致',待签收:'签收凭证 AUTO-'+(t.id.split('-')[1]||'')}[stage]||'')
    modal(title,`<p>${t.id} · ${conv(t.cid).name} · ${product(t.pid).name}</p>
    ${t.cents?field('金额',money(t.cents)):''}${t.target?field('目标',variant(t.target).label):''}
    ${area('ref',ok||op==='复核'||op==='补证'?refLabels[stage]:'原因与后续安排',preset,2)}
    <small>${db.autoMode!==false&&ok?'提交后，规则确定的后续履约步骤将自动完成并通知客户。':'请核对本单资料及回执后再提交。'}</small>`,title.startsWith('确认')?title:'确认'+title,()=>{
      if(!value('ref'))return error('请填写处理意见或凭证')
      if(t.status!==stage)return error('工单状态已更新，请重新打开')
      if(db.fail){t.failed=true;log(t.id+' · '+title+'失败');render();consumeFailure();return}
      const e=advanceTicket(t,op,value('ref'))
      if(e)return error(e)
      navigate('tickets',t.id);toast(t.notice?'履约完成，请通知客户':'已更新至'+t.status)
    })
  },
  notify:()=>{
    const t=ticket(ui.tid),c=conv(t.cid)
    if(!t.notice||t.notified)return error('暂无待发送通知')
    if(c.transfer||closed(c))return error('请先回到会话完成接手或重开')
    modal('预览客户通知',`<p>${c.name} · ${t.order}</p><div class="box">${esc(t.notice)}</div>${c.draft?'<p class="warning">继续将替换当前草稿，请先核对。</p>':''}`,'带入会话',()=>{
      c.draft=t.notice;c.from=t.id;c.outdated=false;c.used=true;navigate('desk',c.id)
    })
  }
})
