const thumb=(p,size=64)=>`<span class="pic product" style="--size:${size}px;background-position:${(p.id-1)%4*100/3}% ${Math.floor((p.id-1)/4)*25}%"></span>`
function orderSummary(c,pid=c.pid){
  const p=product(pid),l=lineOf(c,pid),v=variant(l.sku)
  return `<div class="row productRow">${thumb(p,72)}<div><strong>${p.name}</strong><div class="tiny">${v.label} · ${v.sku}</div><div class="price">${money(c.pre?p.price:l.paid)}</div></div></div>`
}
function stockGrid(p){
  return `<div class="stockGrid"><b>颜色 / 规格</b><b>${p.measure} cm</b><b>可用</b><b>锁定</b>${p.variants.map(v=>`<span>${v.label}<small>${v.sku}</small></span><span>${v.spec}</span><strong class="${available(v)?'':'redText'}">${available(v)}</strong><span>${held(v.sku)}</span>`).join('')}</div>`
}
function stockView(){
  const list=db.products.filter(p=>(ui.dept==='全部'||p.category===ui.dept)&&[p.name,p.fabric,...p.variants.map(v=>v.sku+' '+v.label)].join(' ').toLowerCase().includes(ui.ps.toLowerCase().trim()))
  if(!list.some(p=>p.id===ui.pid))ui.pid=list[0]?.id||0
  const p=product(ui.pid)
  const linked=db.ts.filter(t=>t.pid===ui.pid),cs=db.cs.filter(c=>c.order.lines.some(l=>l.pid===ui.pid))
  return `<div class="split ${ui.list||!p?'showList':''}"><aside class="listSide"><div class="listTop"><div class="row"><h2>商品库</h2>${badge(list.length)}</div>${search('ps','搜索商品、颜色、SKU')}</div>
  ${tabs('dept',['全部','服装','箱包'],ui.dept)}<div class="scroll" id="catalog">${list.map(x=>btn('product',`${thumb(x,56)}<span><b>${x.name}</b><small>${x.category} · ${x.variants.length} 个规格</small>${money(x.price)}</span>`,'conv catalog '+(p===x?'selected':''),'',x.id)).join('')||empty('没有匹配的商品')}</div></aside>
  ${p?`<main class="detail"><header><span class="backList">${tool('list','商品列表','ChevronLeft')}</span><h2 class="grow">${p.name}</h2>${badge(p.category)}</header><div class="scroll" id="item"><div class="wrap">
  <div class="row heroProduct">${thumb(p,132)}<div><small>SW${100+p.id}　·　${p.category}</small><h2>${p.name}</h2><p>${p.fabric}</p><b>${money(p.price)}</b></div></div>
  <div class="box"><div class="row"><h3>华东仓 · 规格与库存</h3>${!pm()?btn('restock','模拟到货','push','Plus',p.id):''}</div>${stockGrid(p)}<small>可用量已扣除在办换货锁定。${p.category==='箱包'?'内袋为长 × 高 × 厚。':'围度为成衣实测值。'}图片为款式示意。</small></div>
  <h3>关联会话 · ${cs.length}</h3>${cs.map(c=>btn('conversation',`${c.name} · ${c.suggestion.intent}${c.watch?' · 到货提醒 '+c.watch:''}`,'choice','MessagesSquare',c.id)).join('')||'<p>暂无相关会话</p>'}
  <h3>售后追踪 · ${linked.length}</h3>${linked.map(t=>btn('ticket',`${t.id} · ${esc(t.reason)} ${ticketTag(t)}`,'choice','ClipboardList',t.id)).join('')||'<p>暂无售后</p>'}</div></div></main>`:empty('请选择商品')}</div>`
}
function fitText(c){
  const p=product(c.pid),v=selected(c)
  if(c.k===2){
    const [n,room]=c.activity
    const pick=p.variants.find(x=>x.color===v.color&&x.spec>=n+room)
    return pick?`按净胸围 ${n} cm（客户提供）和期望松量 ${room} cm（${c.roomConfirmed?'客户确认':'样例默认，待确认'}），建议先比较 ${pick.size} 码（成衣胸围 ${pick.spec} cm）。${available(pick)?'可以再对照常穿上衣的平铺尺寸。':'当前该规格缺货，可以帮您查其他颜色。'}`:'现有尺码未达到期望松量，建议换个版型，我可以帮您比较。'
  }
  const fits=c.activity.every((n,i)=>n<Number(v.spec.split(' × ')[i]))
  const alt=p.variants.find(x=>x.spec.split(' × ').map(Number).every((n,i)=>n>c.activity[i])&&available(x)>0)
  return `这款${p.name}的内袋净尺寸为 ${v.spec} cm。对比带壳尺寸 ${c.activity.join(' × ')} cm（客户提供），${fits?'三边都留有余量，建议再确认开口和边角。':'至少一边余量不足，建议考虑加大款'+(alt?`：${alt.label} 内袋 ${alt.spec} cm，当前可用 ${available(alt)} 件`:'，当前其他规格也缺货')+'。'}`
}
function orderLogisticsText(c){
  const t=related(c).find(x=>x.type==='物流协查'&&openTicket(x))||related(c).find(x=>x.type==='物流协查')
  const n=c.order.nodes?.find(x=>!/^(?:换货|错发补正|退货退款|寄修|补发配件|价保|物流协查) · /.test(String(x.x)))
  return `您的订单 ${c.order.no} 当前物流状态为「${c.order.status}」${c.order.tracking?`，运单号 ${c.order.tracking}`:''}${n?`，最新轨迹：${n.t} ${n.x}`:''}${t?`；物流协查 ${t.id} 处于「${t.status}」阶段`:''}。`
}
function projectProgressText(c){
  const t=related(c).find(openTicket)||related(c)[0]
  if(t)return `您的${t.type}申请（${t.id}）目前处于「${t.status}」阶段${t.lock?`，已预留 ${variant(t.lock).label}`:''}${t.outbound?`，运单号 ${t.outbound}`:''}${t.cents?`，申请金额 ${money(t.cents)}，最终以处理回执为准`:''}。`
  return `您的订单 ${c.order.no} 当前状态为「${c.order.status}」，暂无在办售后工单。`
}
function baseRecommendation(c){
  if(!closed(c)&&c.incoming?.intent==='物流查询')return orderLogisticsText(c)
  if(!closed(c)&&c.incoming?.intent==='进度催问')return projectProgressText(c)
  const t=related(c).find(t=>t.notice&&!t.notified)||related(c).find(openTicket)||related(c)[0],p=product(c.pid),v=selected(c)
  if(c.confirmed)return '感谢您的确认，还有问题可以随时联系我。'
  if(t){
    if(t.notice&&!t.notified)return t.notice
    if(t.status==='已完成')return '本次处理已经完成，请问还需要什么帮助？'
    if(t.status==='待补证')return '为了核实情况，请提供洗标、洗护方式和问题部位近照，我会继续跟进。'
    if(t.status==='验收异常')return '退件验收存在差异，我会请专员复核，并在这里同步结果。'
    if(t.status==='已驳回')return '很抱歉，这次申请暂未通过，我会跟您核实原因并讨论其他方案。'
    return `您的${t.type}申请目前处于「${t.status}」阶段。${t.lock?'已为本单预留 '+variant(t.lock).label+'。':''}${t.outbound?'运单号为 '+t.outbound+'。':''}${t.cents?'本单申请金额为 '+money(t.cents)+'，最终以处理回执为准。':''}我会跟进后续进度。`
  }
  if(c.converted||c.k===6&&c.order.status!=='待出库')return `您的${p.name}（${v.label}）订单状态为${c.order.status}。${c.order.tracking?'运单号为 '+c.order.tracking+'。':''}${c.order.status==='已签收'?'请问收到的商品是否合适？':'我会继续为您跟进。'}`
  if(c.k===1)return `可以帮您申请换码。${available(p.variants[2])?'曜石黑 L 码腰围 74 cm，比 M 码宽 4 cm。目前有货，提交后才能预留。请确认只试穿过、未洗涤，并保留吊牌。':'曜石黑 L 码暂时缺货，可以帮您查其他颜色或申请退货。'}`
  if([2,3].includes(c.k))return fitText(c)
  if(c.k===4){
    const x=product(c.match||1)
    return x.variants.some(y=>available(y)>0)?`这件浅驼西装可以搭配${x.name}，售价 ${money(x.price)}，适合通勤。需要我帮您核对颜色和尺码吗？`:'搭配款已售罄，我可以再帮您选其他款式。'
  }
  if(c.k===5&&c.arrivalSent)return '到货消息已发给您。您还想了解这款的尺码或面料吗？'
  if(c.k===5)return available(v)?`${p.name} ${v.label} 已到货，库存随下单变化，请以下单页为准。`:c.watch?'已登记到货提醒，有货后会通知您。':'这个规格暂时缺货，还没有确定补货时间。可以为您登记到货提醒。'
  if(c.k===6)return c.changed?`仓库已确认订单规格为 ${v.label}，请核对。`:c.order.status==='运输中'?`仓库回执显示包裹已交接，订单已转运输中，改色未执行。${c.order.tracking?'运单号为 '+c.order.tracking+'。':'签收后如仍需换色可申请售后。'}`:'目前订单仍待出库，我会先和仓库核实米白 M 码库存，改色结果以仓库确认为准。'
  return '请补充订单和商品情况，我会核实后回复您。'
}
function recommendation(c){
  const d=doc(c.suggestion.kb),note=d&&d.history.length>0?`\n最新政策 ${d.id} ${d.ver}：${d.text}`:''
  if(c.incoming?.switch){
    const intent=c.incoming.intent,bag=product(c.pid).category==='箱包'
    let text=''
    if(intent==='退货退款')text=`好的，已核对订单 ${c.order.no}。本件当前可退余额 ${money(balance(c))}，退货需确认签收时效与商品完好，审核通过后按原路退回。请确认是否按退货退款继续。`
    else if(intent==='改色')text=c.order.status==='待出库'?'可以先帮您核对仓库是否仍待出库以及同码新颜色的库存；确认后按改色处理。':`订单当前为「${c.order.status}」，发货前改色已不可行；如颜色不合适，可为您申请换货或退货退款。`
    else if(intent==='换货换码')text='可以帮您申请换货。请确认目标规格与吊牌状态，提交后按当前库存预留目标尺码。'
    else if(intent==='价保')text=`可以帮您核对价保。本单可申请价差 ${money(priceDrop(c))}，提交后需主管审核。`
    else if(intent==='寄修')text=bag?'可以按寄修处理，请确认购买凭证、受损照片与维修范围。':'这款属于服装类目，暂不支持寄修，可以为您申请换货或退货退款，请确认更倾向哪种方案。'
    else if(intent==='补发配件')text=bag?'可以按配件补发处理，请确认款号、损坏位置与购买凭证。':'这款属于服装类目，暂不支持配件补发，可以为您申请换货或退货退款，请确认更倾向哪种方案。'
    else if(intent==='物流查询')text=orderLogisticsText(c)
    else if(intent==='进度催问')text=projectProgressText(c)
    if(text)return text+note
  }
  const base=baseRecommendation(c)
  return note&&!base.includes(d.text)?base+note:base
}
function caseAction(c){
  const t=related(c).find(t=>t.notice&&!t.notified)||related(c).find(openTicket)||related(c)[0]
  if(t)return btn('ticket',t.status+' · 处理','link','',t.id)
  if((c.converted||c.k===6)&&c.order.status==='已签收')return btn('newTicket','发起售后','link','',c.id)
  if(c.converted||c.k===6&&(c.changed||c.order.status==='运输中'))return commerceAction(c)
  if(c.k===2||c.k===3)return btn('fit',c.k===2?'尺码助手':'容量核验','link')
  if(c.k===4)return btn('outfit','选搭配','link')
  if(c.k===5&&c.watch)return btn('product','查看库存','link','',c.pid)+btn('unwatch','取消提醒','link')
  if(c.k===5&&c.arrived)return btn('arrival','带入通知','link')
  if(c.k===5)return c.watch||available(selected(c))?btn('product','查看库存','link','',c.pid):btn('watch','登记提醒','link')
  if(c.k===6)return c.changed?btn('logistics','仓库回执','link'):btn('recolor','修改颜色','link')
  return btn('newTicket','发起售后','link','',c.id)
}
function hint(c){
  const t=related(c).find(t=>t.notice&&!t.notified)||related(c).find(openTicket)||related(c)[0]
  if(c.outdated)return '进度已变化，请重新核对草稿'
  if(c.confirmed)return '客户确认解决 · 请记录结果与评价'
  if(t)return `${t.id} · ${t.type} · ${t.notice&&!t.notified?'待通知客户':t.status}${t.lock?' · 已锁定 '+variant(t.lock).label:''}`
  if(c.converted||c.k===6&&c.order.status!=='待出库')return c.order.no+' · '+c.order.status
  if(c.arrivalSent)return '已发送到货提醒 · 等待客户反馈'
  return ['','吊牌完好 · 同款换码 · 需确认未洗涤','结合成衣胸围与松量推荐','对比设备与内袋三边尺寸','通勤下装 · 预算 300 元',available(selected(c))?'已到货 · 请核对通知':c.watch?'已订阅 · 等待到货':'缺货 · 不承诺补货日期',c.changed?'仓库已回执 · '+selected(c).label:c.order.status==='运输中'?'仓库已交接 · 改色未执行，转运输中':'待出库 · 同款同码可申请改色'][c.k]
}
function arrivalDraft(c){
  c.draft=recommendation(c);c.from='到货提醒';c.outdated=false;dialog.close();actions.backChat()
}
function updateAdvice(c,note){
  c.used=c.hidden=false;delete c.followup;c.confirmed=false
  if(c.draft)c.outdated=true
  eventLine(c,note);log(c.name+' · '+note)
}
register({
  journeys:()=>modal('场景导航',`<p>选择客户进入当前进度。使用「模拟来信」确认解决，再记录评价结案。所有操作仅在本地演示。</p>`+
    ['售前导购','售中服务','售后履约'].map((name,i)=>`<h3>${name}</h3><div class="scenarioGrid">${db.cs.filter(c=>(c.pre?0:c.k===6||c.k===18||c.converted?1:2)===i).map(c=>btn('conversation',`<span><b>${c.suggestion.intent} · ${c.name}</b><small>${product(c.pid).name} · ${closed(c)?'已关闭':related(c)[0]?.status||c.status}</small></span>`,'choice','',c.id)).join('')}</div>`).join(''),'','',true),
  product:id=>navigate('stock',id),dept:id=>{ui.dept=id;ui.ps='';render()},
  specs:id=>{const p=product(id);modal(p.name,`${thumb(p,100)}<p>${p.fabric} · ${money(p.price)}</p>${stockGrid(p)}${btn('product','商品与售后记录','link','ArrowUpRight',p.id)}`)},
  fit:()=>{
    const c=conv(ui.cid),labels=c.k===2?['净胸围','期望松量']:['设备长','设备高','设备厚']
    modal(c.k===2?'尺码助手':'容量核验',`${orderSummary(c)}${labels.map((l,i)=>input('dim'+i,l+'（cm）',c.activity[i],'','type="number" step="0.1" min="0.1" max="200" required')).join('')}<small>经顾客同意后使用测量值，本地模拟数据。结果仅供试穿或试装参考。</small>`,'更新建议',()=>{
      const a=labels.map((l,i)=>Number(value('dim'+i)))
      if(a.some(n=>!Number.isFinite(n)||n<=0))return error('请输入有效尺寸')
      c.activity=a;if(c.k===2)c.roomConfirmed=true;updateAdvice(c,'已核对尺寸 · '+a.join(' / ')+' cm');finish('已更新 AI 建议')
    })
  },
  outfit:()=>modal('搭配下装 · 预算 300 元',[1,5,8].map(product).filter(p=>p.price<=30000&&p.variants.some(v=>available(v))).map(p=>btn('match',`${thumb(p)}${p.name} · ${money(p.price)}`,'choice','',p.id)).join('')||empty('暂时没有符合预算的在售下装')),
  match:id=>{const c=conv(ui.cid);c.match=+id;updateAdvice(c,'搭配 '+product(id).name);finish('建议已更新')},
  arrival:()=>{
    const c=conv(ui.cid)
    if(!c.arrived||!available(selected(c)))return error('请先确认到货状态')
    if(c.draft&&c.draft!==recommendation(c))return confirmStep('替换为到货通知？',esc(recommendation(c)),'替换草稿',()=>arrivalDraft(c))
    arrivalDraft(c)
  },
  unwatch:()=>{
    const c=conv(ui.cid)
    confirmStep('取消到货提醒？','仅取消 '+selected(c).label+' 的订阅。','确认取消',()=>{
      delete c.watch;updateAdvice(c,'顾客取消了到货提醒');finish('提醒已取消')
    })
  },
  watch:()=>{
    const c=conv(ui.cid),v=selected(c)
    modal('登记到货提醒',`${orderSummary(c)}${check('consent','客户同意仅就此规格接收到货提醒')}`,'确认订阅',()=>{
      if(!$('#consent').checked||available(v))return error('请确认订阅授权和缺货状态')
      c.watch=v.sku;updateAdvice(c,'到货提醒已登记 · '+v.sku);finish('已登记，可在商品库模拟到货')
    })
  },
  restock:id=>{
    const p=product(id),vs=[...p.variants].sort((a,b)=>available(a)-available(b))
    modal('模拟到货',`${select('sku','入库规格',vs.map(v=>v.label))}${input('units','件数',5,'','type="number" min="1" max="999"')}`,'确认入库',()=>{
      const v=vs.find(v=>v.label===value('sku')),n=Number(value('units'))
      if(!Number.isInteger(n)||n<1||n>999)return error('请核对入库数量')
      if(consumeFailure())return
      v.stock+=n;log(v.sku+' 入库 '+n)
      for(const c of db.cs.filter(c=>c.watch===v.sku)){
        delete c.watch;c.arrived=true;c.status='待接待';c.owner='';delete c.follow;delete c.outcome;delete c.transfer
        updateAdvice(c,'已到货 · 请通知订阅客户')
      }
      finish('入库成功，订阅会话已进入待接待')
    })
  },
  recolor:()=>{
    const c=conv(ui.cid),v=selected(c),x=product(c.pid).variants.find(y=>y.size===v.size&&y.color!==v.color)
    modal('发货前改色',`${orderSummary(c)}${field('改为',x.label)}${field('当前可用',available(x))}${select('checkWarehouse','模拟仓库返回',['仍待出库','包裹已交接'])}${check('consent','客户确认新规格，价格不变')}`,'提交改色',()=>{
      if(consumeFailure())return
      const e=recolorOrder(c,value('checkWarehouse'),!!$('#consent').checked)
      if(e)return error(e)
      finish(c.warehouseHandover?'已记录仓库回执：包裹已交接，订单转运输中，改色未执行':'已同步订单与库存')
    })
  }
})
function recolorOrder(c,warehouse,consent){
  const v=selected(c),x=product(c.pid).variants.find(y=>y.size===v.size&&y.color!==v.color)
  if(c.order.status!=='待出库')return '订单已不是待出库状态，改色入口已关闭'
  if(warehouse==='包裹已交接'){
    c.order.status='运输中';c.warehouseHandover=true
    c.order.nodes.unshift({t:clock(),x:'仓库回执 · 包裹已交接，改色未执行，转物流核实'})
    updateAdvice(c,'仓库已交接 · 改色未执行，订单转运输中')
    return ''
  }
  if(warehouse!=='仍待出库')return '请核对仓库回执'
  if(!x||!consent||available(x)<1||c.changed)return '请确认客户授权与当前库存'
  x.stock--;v.stock++;lineOf(c).sku=x.sku;c.changed=true
  c.order.nodes.unshift({t:clock(),x:'仓库确认改色 · '+x.label})
  updateAdvice(c,'改色成功 · '+x.label)
  return ''
}
function buy(c,pid,sku){
  const p=product(pid),v=p?.variants.find(x=>x.sku===sku)
  if(!c.pre||closed(c)||c.transfer||pm()||!db.online||![c.pid,c.k===4?c.match||1:c.pid].includes(pid))return '请核对当前咨询商品和接待状态'
  if(!v||available(v)<1)return '当前规格库存不足，未创建订单，请重新选择'
  if(!c.timeline.some(m=>m.type==='agent'))return '请先回复顾客的咨询'
  if(c.arrived||c.watch)return '请先完成到货通知'
  v.stock--
  const no='SW2606'+(20000+Number(c.id.slice(1)))
  c.originalPid=c.pid;c.pid=pid;c.pre=false;c.converted=true;c.plan='换货'
  c.order={no,created:clock(),status:'待出库',lines:[{pid,sku,price:p.price,discount:0,refunded:0,paid:p.price}],paid:p.price,nodes:[{t:clock(),x:'顾客已付款'}]}
  c.suggestion={kb:kbNo(6),intent:'订单跟进',confidence:.95,gap:'核对顾客付款与发货状态'}
  delete c.checkedVer
  take(c)
  c.prev=`已经下单了，帮我确认一下 ${p.name} ${v.label}。`
  c.timeline.push({type:'customer',text:c.prev,time:clock()})
  updateAdvice(c,`模拟成交 · ${no} · ${money(p.price)}`)
  return ''
}
function deliver(c,ref){
  const state=c.order.status
  if(!ref||pm()||!['待出库','运输中'].includes(state)||(!c.converted&&c.k!==6)||related(c).some(openTicket))return '需有效回执，且订单应处于待发货或运输中，无在办工单'
  const shipping=state==='待出库'
  c.order.status=shipping?'运输中':'已签收'
  if(shipping)c.order.tracking=ref
  else c.order.signedAt=db.time
  c.order.nodes.unshift({t:clock(),x:(shipping?'出库运单 ':'签收回执 ')+ref})
  c.suggestion={kb:kbNo(shipping?18:21),intent:shipping?'物流跟进':'签收回访',confidence:.94,gap:'跟进订单履约'}
  delete c.checkedVer
  updateAdvice(c,c.order.status+' · '+ref)
  return ''
}
function commerceAction(c){
  if(pm()||closed(c)||c.transfer)return ''
  if(c.pre&&(c.k!==5||available(selected(c)))&&!c.watch&&!c.arrived&&c.timeline.some(m=>m.type==='agent'))return btn('checkout','模拟顾客下单','link','PackageCheck',c.id)
  if((c.converted||c.k===6)&&['待出库','运输中'].includes(c.order.status)&&!related(c).some(openTicket))return btn('deliver',c.order.status==='待出库'?'模拟发货':'模拟签收','link','Truck',c.id)
  return ''
}
register({
  checkout:id=>{
    const c=conv(id),ids=c.k===4?[c.match||1,c.pid]:[c.pid]
    const choices=ids.flatMap(pid=>product(pid).variants.map(v=>({v,pid})))
    modal('模拟顾客下单',`<p>仅在本地记录模拟付款，扣减所选规格库存。</p><label>顾客选择<select id="choice">${choices.map(({v,pid})=>`<option value="${v.sku}" ${pid===ids[0]&&v.sku===selected(c).sku?'selected':''}>${product(pid).name} · ${v.label} · ${money(product(pid).price)} · 可用 ${available(v)}</option>`).join('')}</select></label>${check('agree','顾客已确认规格、价格并完成模拟付款')}`,'生成订单',()=>{
      if(!$('#agree').checked)return error('请核对模拟付款')
      const item=choices.find(x=>x.v.sku===value('choice'))
      if(consumeFailure())return
      const e=buy(c,item.pid,item.v.sku)
      if(e)return error(e)
      navigate('desk',id);toast('已关联新订单并扣减库存')
    },true)
  },
  deliver:id=>{
    const c=conv(id),ship=c.order.status==='待出库'
    modal(ship?'模拟发货':'模拟签收',orderSummary(c)+input('tracking',ship?'发货运单号':'签收回执号'),'登记回执',()=>{
      if(consumeFailure())return
      const e=deliver(c,value('tracking'))
      if(e)return error(e)
      navigate('desk',id);toast('订单已更新')
    })
  }
})
