register({
  customerEvent:id=>{
    const c=conv(id)
    const options=['客户确认已解决','客户要求转人工','客户追问处理进度','客户反馈仍未解决']
    modal('模拟客户消息',`${field('客户',c.name)}${select('incoming','客户反馈',options)}${select('rating','模拟评价（仅确认解决时生效）',['5','4','3','2','1'])}<p>将消息加入本地会话，更新接待状态与建议。已关闭的会话将自动重新打开。</p>`,'接收消息',()=>{
      const i=options.indexOf(value('incoming'))
      const msg=['好的，问题已解决，谢谢你。','请帮我转人工客服。','请问现在处理到哪一步了？','问题还没解决，我已经等了很久了。'][i]
      const wasClosed=closed(c)
      if(i===0&&(lastMessage(c)?.type!=='agent'||pendingService(c)))return error('请先回复客户，完成在办服务并发送通知。')
      if(wasClosed){delete c.rating;c.reopened=(c.reopened||0)+1;eventLine(c,'客户再次来访 · 已重开')}
      if(i===0)c.rating=Number(value('rating'));else delete c.rating
      c.timeline.push({type:'customer',time:clock(),text:msg+(i===0?' · 评价 '+c.rating+' 星':'')})
      c.updated=db.time;c.prev=msg;c.confirmed=i===0;c.negative=i===3||i!==0&&c.negative
      delete c.outcome;delete c.follow
      if(c.transfer)transferBack(c,'客户有新消息，需重新确认交接')
      if(c.owner&&!wasClosed&&db.online)c.status='人工接待'
      else{c.owner='';c.status='待接待'}
      if(i===1||i===3)eventLine(c,i===1?'客户明确要求人工，暂停自动回复':'客户仍未解决，已升级为优先跟进')
      c.followup=i===0?'收到，谢谢您的反馈。如果还有问题，随时联系我们。':
        i===1?'您好，接下来由我为您人工跟进。':
        i===2?'':
        '抱歉让您久等了。我先核对最新处理记录，再向您回复。'
      c.hidden=false;c.used=false;c.unread=1
      if(c.draft)c.outdated=true
      log(`${c.name} · ${options[i]}`);navigate('desk',id);toast('已收到客户反馈')
    })
  }
})

const queues=['全部','待接待','AI 接待','人工接待']
const lastMessage=c=>c.timeline.findLast(m=>m.type!=='system')
function messageMinutes(c){
  const [day,hour,min]=/^(?:\+(\d+)天 )?(\d+):(\d+)$/.exec(lastMessage(c)?.time)?.slice(1)||[]
  return Number(day||0)*1440+Number(hour||0)*60+Number(min||0)
}
function queueOrder(a,b){
  const wait=c=>!closed(c)&&lastMessage(c)?.type==='customer'
  if(ui.oldest){
    if(wait(a)!==wait(b))return wait(a)?-1:1
    if(wait(a))return messageMinutes(a)-messageMinutes(b)
  }
  return messageMinutes(b)-messageMinutes(a)
}
const previewText=c=>c.draft?'<b class="accent">[草稿] </b>'+esc(c.draft):esc(lastMessage(c)?.text||c.prev)
function updatePreview(c){
  const preview=$('.conv.selected .preview')
  if(preview)preview.innerHTML=previewText(c)
}
function conversationList(){
  const filtered=db.cs.filter(c=>(ui.queue==='全部'?!closed(c):ui.queue==='风险会话'?c.negative&&!closed(c):ui.queue===c.status)&&[c.name,c.channel,c.order.no,product(c.pid).name,c.suggestion.intent,selected(c).sku,c.prev,lastMessage(c)?.text].join(' ').toLowerCase().includes(ui.qs.trim().toLowerCase())).sort(queueOrder)
  if(!filtered.some(c=>c.id===ui.cid))Object.assign(ui,{cid:filtered[0]?.id||'',side:'客户资料',panel:false,lookupText:''})
  return `<aside class="queue listSide">
    <div class="listTop"><div class="row"><h2>会话列表</h2>${badge(filtered.length)}<span class="grow"></span>${btn('sortQueue',ui.oldest?'久候优先':'最新优先','plain sortQueue','ChevronsUpDown','','title="切换最新消息与等待最久的未回复会话" aria-pressed="'+!!ui.oldest+'"')}${tool('queueFilter','更多筛选','ListFilter')}</div>
    ${search('qs','搜索客户、订单或商品')}</div>
    <div class="tabs qtabs">${queues.map((q,i)=>btn('queue',q+(i===1?' '+db.cs.filter(c=>c.status===q).length:''),ui.queue===q?'active':'','',q)).join('')}</div>
    ${queues.includes(ui.queue)?'':btn('queue',ui.queue+' ×','soft','', '全部')}
    <div class="scroll" id="queue">${filtered.map(c=>`<button class="conv ${c.id===ui.cid?'selected':''}" data-act="choose" data-id="${c.id}">
      <span class="portrait">${pic(c.avatar,40)}<i class="channel ${c.channel}">${c.channel[0]}</i></span>
      <span class="grow"><span class="row"><strong>${c.name}</strong><small class="push">${lastMessage(c)?.time||''}</small></span>
      <span class="truncate preview">${previewText(c)}</span>
      <span class="row tags">${statusTag(c)}${badge(c.suggestion.intent)}${c.negative&&!closed(c)?badge('需关注','red'):''}${c.unread?`<i class="count push">${c.unread}</i>`:''}</span></span></button>`).join('')||empty('没有匹配的会话')}</div>
    <div class="footnote">${icon('CircleCheck',14)} ${filtered.length} 条会话${ui.queue==='全部'?'进行中':''} · ${btn('queue','已关闭 '+db.cs.filter(closed).length,'link','','已关闭')}</div></aside>`
}
function statusTag(c){
  return badge(c.status,({'待接待':'amber','AI 接待':'sage','人工接待':'green','待接手':'amber','待跟进':'pending'})[c.status])
}
function findSources(c){
  const term=ui.lookupText.trim().toLowerCase()
  return db.docs.filter(d=>d.platforms.includes(c.channel)&&[d.id,d.title,d.text].join(' ').toLowerCase().includes(term))
    .sort((a,b)=>Number(b.id===c.suggestion.kb)-Number(a.id===c.suggestion.kb))
}
function sourceList(c){
  const list=findSources(c)
  return `${search('lookupText','搜索知识、编号或正文')}<small class="matches" role="status">${c.channel} · ${list.length} 条生效知识</small>
    <div class="scroll" id="sources">${list.map((d,i)=>`<details class="source" ${i===0?'open':''}>
      <summary>${esc(d.title)}</summary><small>${d.id} · ${d.ver}　${d.owner} ${d.id===c.suggestion.kb?badge('本轮依据','green'):''}</small>
      <p>${esc(d.text)}</p>${!pm()&&d.id===c.suggestion.kb&&d.ver!==(c.checkedVer||'v1')?btn('verifySource','核对新版','primary','Check',d.id):''}<div class="row">${btn('article','查看详情','link','BookOpen',d.id)}
      ${pm()?'':btn('note','引用到备注','push','NotebookPen',d.id)}</div></details>`).join('')||
      `<div class="empty">${icon('Search',24)}未找到适用知识${btn('lookup','清空搜索','link')}</div>`}</div>
      <div class="footnote">${btn('backChat',!pm()&&!closed(c)&&!c.transfer?'返回撰写':'返回会话','link','ChevronLeft')}</div>`
}
function showSide(side,open=true){
  ui.side=side;ui.panel=open;ui.lookupText=''
  if($('#sources'))$('#sources').scrollTop=0
  render()
  if(side==='知识检索')$('[data-find="lookupText"]').focus()
  else if(!open)($('#reply')||$('.chat [data-act="panel"]'))?.focus()
  else $('.customer .tabs .active')?.focus()
}
register({
  verifySource:id=>{
    const c=conv(ui.cid),d=doc(id)
    modal('核对新版与当前建议',`<p>${id} · ${d.ver}</p><div class="box">${esc(d.text)}</div><p>${esc(answer(c))}</p>${check('agree','已人工核对，本轮建议与新政策一致')}`,'确认核对',()=>{
      if(!$('#agree').checked)return error('若内容不符，请取消并反馈问题')
      c.checkedVer=d.ver;log(c.name+' · 核对 '+id+' '+d.ver);dialog.close();actions.backChat()
    })
  },
  side:showSide,lookup:()=>showSide('知识检索'),evidence:()=>showSide('知识检索'),
  backChat:()=>showSide('客户资料',false)
})
function details(c){
  const t=related(c)
  const head=`<aside class="customer ${ui.panel?'visible':''}"><header>${tabs('side',['客户资料','知识检索'],ui.side)}<span class="closePanel">${tool('panel','收起资料','X')}</span></header>`
  if(ui.side==='知识检索')return head+sourceList(c)+'</aside>'
  return `${head}<div class="scroll" id="profile"><section>
    <div class="row">${pic(c.avatar,44)}<div><strong>${c.name}</strong><div class="row tiny">${c.channel} ${badge(c.member)}</div></div>${btn('history','历史记录','link push','',c.id)}</div>
    ${field('历史成交',c.records.length+' 笔 · '+money(c.records.reduce((n,r)=>n+r.paid,0)))}</section>
    <section><div class="row"><h3>${c.pre?'正在咨询':'关联订单'}</h3><span class="push">${badge(c.order.status,'green')}</span></div>
    ${c.pre?'':`<div class="orderId">${c.order.no}${tool('copy','复制订单号','Copy',c.id)}</div>`}
    ${orderSummary(c)}${field(product(c.pid).measure,selected(c).spec+' cm')}${field('可用 / 已锁',available(selected(c))+' / '+held(selected(c).sku))}
    ${btn('specs','规格与库存','link','PackageCheck',c.pid)}
    ${c.pre?'':`${field('订单实付',money(c.order.paid))}${field('本件剩余可退',money(balance(c)))}${c.order.lines.length>1?btn('allocation','查看优惠分摊','link'):''}
    ${btn('logistics',`${esc(c.order.nodes[0]?.x||c.order.status)} ${icon('ChevronRight',14)}`,'shipment','Truck',c.id)}`}</section>
    <section><div class="row"><h3>${c.pre?'导购服务':'售后工单'}</h3>${c.pre?'':badge(t.length)}<div class="push">${!closed(c)&&!c.transfer&&!pm()?(c.pre?btn('product','查看商品','link','',c.pid):c.order.status==='待出库'?'':btn('newTicket','新建','link','Plus',c.id)):''}</div></div>
    ${t.map(x=>`<button class="record" data-act="ticket" data-id="${x.id}"><span class="row">${x.id} · ${x.type}<span class="push">${ticketTag(x)}</span></span><span class="row">${esc(x.reason)} ${icon('ChevronRight',14)}</span></button>`).join('')||`<p>${c.pre?c.suggestion.gap:'暂无关联工单'}</p>`}</section>
    <section><h3>跟进记录</h3>${(c.notes||[]).map(x=>`<p>${esc(x)}</p>`).join('')||'<p>暂无内部备注</p>'}${btn('note','添加备注','link','NotebookPen')}</section></div></aside>`
}
function timeline(c){
  return c.timeline.map(m=>{
    if(m.type==='system')return `<div class="system">${esc(m.text)}</div>`
    const own=m.type!=='customer',ai=m.type==='ai'
    return `<div class="message ${own?'own':''} ${ai?'bot':''}">${ai?`<span class="botAvatar">${icon('Bot',21)}</span>`:pic(own?(m.name==='李静'?23:22):c.avatar,34)}
    <div><small>${own?(ai?'AI 客服':esc(m.name||'王敏')):c.name}　${m.time}</small>
    <div class="bubble">${esc(m.text)}</div>${m.source?`<small>${icon('CheckCheck',13)} ${esc(m.source)}</small>`:''}</div></div>`
  }).join('')
}
const score=c=>c.low?0.48:c.suggestion.confidence
const answer=c=>c.followup||recommendation(c)
function assistantCard(c){
  const s=c.suggestion,d=doc(s.kb),low=score(c)<.6
  if(!d)return ''
  const stale=d.ver!==(c.checkedVer||'v1')
  if(c.hidden||c.used)return `<div class="fold">${icon('Sparkles')} ${c.hidden?'建议已收起':'本轮建议已处理'} ${btn('restore','查看建议','link')}</div>`
  return `<section class="copilot"><div class="row"><b>${icon('Sparkles',17)} AI 回复建议</b>${badge(low?'低置信度':`置信度 ${score(c).toFixed(2)}`,low?'red':'sage')}<span class="grow"></span>${tool('feedback','反馈问题','ThumbsDown')}${tool('fold','收起建议','ChevronDown')}</div>
    <p>${esc(answer(c))}</p>
    <div class="row cite">${btn('evidence',`${d.id} · ${d.title} ${d.ver}`,'link','BookOpen')}<span class="grow"></span>
    ${btn('insert',low||stale?'人工核对':'插入回复','assistAction','CornerDownLeft')}</div>
    ${low||stale?`<div class="warning">${stale?'知识已更新，请打开依据并核对本轮建议。':'依据不足，请自行撰写核实问题或转人工。'}</div>`:''}</section>`
}
function chat(c){
  const frozen=closed(c)||c.transfer
  const controls=pm()?btn('roles','切换身份','','UserRound'):c.transfer?`${btn('accept','模拟接手','primary')}${btn('decline','模拟拒接')}${btn('withdraw','撤销转接')}`:closed(c)?btn('reopen','重新打开','primary','RotateCcw'):
    `${c.status!=='人工接待'?btn('take','接管会话','primary','Headset'):''}${btn('transfer','转接','','ArrowRightLeft')}${btn('end',c.confirmed?'结案':'结束','plain','CircleCheckBig')}`
  const risk=hint(c)
  return `<main class="chat"><header><span class="backList">${tool('list','会话列表','ChevronLeft')}</span>
    <div class="grow"><div class="row"><h2 class="truncate">${c.name}</h2>${statusTag(c)}</div>
    <div class="sub truncate">${c.channel} · ${c.suggestion.intent} ${c.owner?' · '+esc(c.owner):''}</div></div>
    <div class="row controls">${controls}</div><span class="closePanel">${tool('panel','客户资料','PanelRightOpen')}</span></header>
    ${!pm()&&!frozen&&risk?`<div class="alert ${c.outdated?'':c.confirmed?'good':c.negative||score(c)<.6?'':'info'}">${icon(c.outdated||c.negative?'ShieldAlert':'ShieldCheck')}<span class="grow">${esc(risk)}</span>${caseAction(c)}${c.pre||c.k===6&&!c.changed&&c.order.status==='待出库'?commerceAction(c):''}</div>`:''}
    <div class="messages scroll" id="messages"><div class="date">会话记录</div>${timeline(c)}</div>
    ${pm()?'<div class="locked">产品经理只读视图 · 切换客服身份后可接待</div>':frozen?`<div class="locked">${esc(c.transfer?'等待 '+c.transfer.to+' 接手 · '+clock(c.transfer.due-db.time)+' 前响应':c.outcome||'已关闭 · 仅可查看')}</div>`:`${assistantCard(c)}
    <div class="composer"><div class="row shortcuts">${c.pre?btn('specs','查规格','plain','PackageCheck',c.pid):btn('logistics','查物流','plain','Truck',c.id)}${btn('macros','快捷回复','plain','Zap')}${btn('lookup','查知识','plain','BookOpen')}${btn('note','备注','plain','NotebookPen')}${btn('customerEvent','模拟来信','plain push','MessageSquare',c.id,'title="模拟来信" aria-label="模拟来信"')} </div>
    <textarea id="reply" aria-label="回复客户" placeholder="输入回复内容…">${esc(c.draft)}</textarea>
    <div class="row sendbar">${btn('preview','发送前检查','link','ShieldCheck')}<small class="push">Enter 发送，Shift + Enter 换行</small>${btn('send','发送','primary','SendHorizontal')}</div></div>`}
    </main>`
}
function desk(){
  const list=conversationList(),c=conv(ui.cid)
  return `<div class="workspace ${ui.list||!c?'showList':''}">${list}${c?chat(c)+details(c):empty('选择其他队列查看会话')}</div>`
}
function inject(text,source){
  const c=conv(ui.cid),ta=$('#reply')
  if(!ta)return
  ta.setRangeText(text,ta.selectionStart,ta.selectionEnd,'end');c.draft=ta.value;c.from=source;if(source==='AI')c.aiSnapshot=text
  updatePreview(c);save();dialog.close()
  if(ui.panel&&narrow.matches)actions.backChat()
  else ta.focus()
}
function transferBack(c,reason){
  eventLine(c,`${reason} · 交回${c.owner||'待接待队列'}`)
  c.status=c.owner?'人工接待':'待接待';delete c.transfer;log(`${c.name} ${reason}`)
}
function take(c,person=who()){
  c.status='人工接待';c.owner=person;c.unread=0;delete c.follow;delete c.transfer
}
function addSample(c,kind,note,final=''){
  const s=c.suggestion
  db.samples.unshift({id:db.samples.length+1,cid:c.id,kb:s.kb,kind,snapshot:c.timeline.filter(m=>m.type==='customer').at(-1)?.text,intent:s.intent,confidence:score(c),original:answer(c),source:`${s.kb||'人工接待'} ${doc(s.kb)?.ver||''}`,note,final,status:'待分析',time:clock()})
}
function guard(c,v){
  if(closed(c)||c.transfer)return '当前会话无法发送。'
  if(pm())return '请切换到客服坐席或主管身份回复客户。'
  if(!db.online)return '当前离线，请先切换为在线接待。'
  if(!v)return '请先输入回复内容。'
  if(c.outdated)return '客户有新消息，请先修改原草稿。'
  if(related(c).some(t=>t.notice===v&&t.notified))return '此回执已通知，请勿重复发送。'
  const bound=related(c).find(t=>t.notice===v&&t.status==='已完成'&&!t.notified)
  if(bound||c.arrived&&available(selected(c))&&v===recommendation(c))return ''
  const s=c.suggestion,d=doc(s.kb),normalized=x=>x.replace(/[\s\p{P}]/gu,'')
  if((score(c)<.6||d?.ver!==(c.checkedVer||'v1'))&&normalized(v).includes(normalized(answer(c))))return '此建议需要人工核实，请重新撰写，不能直接发送原文。'
  if(c.arrivalSent&&v.includes('已到货'))return '已发送过本次到货通知。'
  if(c.from==='到货提醒'&&!c.arrived)return '请重新核对到货状态'
  if(c.from==='AI'&&c.aiSnapshot&&c.aiSnapshot!==answer(c))return '建议依据已变化，请清空旧草稿后重新核对。'
  if(/一定合身|肯定能装|保证合身|肯定有货|保证到账|明天一定|保证明天|一定能穿|肯定补货|无条件退款/.test(v))return '请删除未经核实的尺码、库存或时效保证。'
  if(v===recommendation(c))return ''
  if(/(退款|退差|补发|赔付|到账|已锁|已预留|已改色|已发货|已换货|已安排|已寄出|已到货|已补货|已入库|已退|已通过|已完成)/.test(v))return '涉及履约承诺，请核对本单状态并使用工单回执或已核实的建议。'
  if(/(?:已经|已|刚刚|刚才|今天|明天|稍后|马上|这就|很快)[^，。；\n]{0,10}(?:换好|换发|发出|发货|寄出|寄到|到账|退回|退好|退款|补发|补好|修好|处理完成|处理好了|解决|通过|安排好了?|入库|到货)|(?:货|包裹|配件|退款|裙子|裤子)[^，。；\n]{0,6}(?:明天|今天|马上|稍后|很快)[^，。；\n]{0,4}(?:发|寄|到|退)/.test(v))return '涉及履约承诺，请核对本单状态并使用工单回执或已核实的建议。'
  return ''
}
function sendReply(c){
  const v=c.draft?.trim()||'',err=guard(c,v)
  if(err)return error(err)
  if(consumeFailure())return
  const src=c.from==='AI'?`${c.suggestion.kb} ${doc(c.suggestion.kb).ver} · ${v===answer(c)?'原样采纳':'人工改写'}`:c.from||'人工撰写'
  if(c.from==='AI'&&v!==answer(c))addSample(c,'人工改写','核查改动原因',v)
  c.timeline.push({type:'agent',name:who(),time:clock(),text:v,source:src})
  take(c);c.used=true;delete c.aiSnapshot
  if(c.arrived&&v===recommendation(c)){delete c.arrived;c.arrivalSent=true;log(c.name+' · 已发送到货提醒')}
  c.draft='';c.from='';c.updated=db.time;c.prev=v
  for(const t of related(c))if(t.notice===v){t.notified=true;t.trace.push({t:clock(),x:who()+' 已通知客户'})}
  log(`回复 ${c.name} · ${src}`);navigate('desk',c.id);toast('已发送，当前由您接待')
}
function deskAction(a,id){
  const c=conv(ui.cid)
  if(!c)return
  const d=doc(c.suggestion.kb)
  switch(a){
    case 'take':
      if(!db.online||pm())return error('请先切换为在线客服或主管')
      take(c);eventLine(c,who()+' 已接管 · AI 自动回复已暂停');navigate('desk',c.id);toast('已接管');break
    case 'transfer':
      modal('转接会话',`<div class="box">${c.name} · ${c.order.no||'售前'}<p>${esc(c.prev)}</p>${c.suggestion.intent} · ${c.negative?'负向':'中性'} · ${d?.id||'无引用'}<p>关联工单 ${related(c).map(t=>t.id).join('、')||'无'} · ${product(c.pid).name+' · '+selected(c).label}</p></div>
        ${select('to','接收组 / 成员',['售后组 · 2 人空闲','品控组 · 1 人空闲','主管李静','物流组 · 暂无人在线'])}
        ${select('reason','转接原因',['需要专员核实','品质风险','客户要求人工','升级主管'])}
        ${area('memo','交接备注（仅内部可见）',c.suggestion.gap,2)}<small>接手期限 5 分钟，超时或拒绝将退回。转接不重复创建售后单。</small>`,'确认转接',()=>{
          const to=value('to').split(' · ')[0]
          if(to==='物流组')return error('物流组暂无空闲人员，请改派或安排回访。')
          c.transfer={to,due:db.time+5};c.status='待接手'
          eventLine(c,`转给${to} · ${value('reason')} · ${value('memo')}`);log(`转接 ${c.name} 至${to}`);navigate('desk',c.id);toast('交接已发出，等待接手')
        });break
    case 'withdraw':case 'decline':transferBack(c,a==='withdraw'?'已撤销':'对方拒接');finish('已退回');break
    case 'accept':take(c,c.transfer.to);eventLine(c,`${c.owner} 已接手`);log(`${c.owner} 接手 ${c.name}`);finish('接手成功');break
    case 'end':
      modal('结束或跟进',`${select('outcome','本轮结果',['待客户补充','待内部处理','客户确认解决','客户无回应'],c.confirmed?'客户确认解决':undefined)}
        ${select('delay','跟进提醒（未解决时）',['15 分钟','30 分钟','60 分钟'])}${area('memo','处理摘要或客户确认依据','',2)}
        <small>无回应将单独统计，不计入确认解决。</small>`,'保存结果',()=>{
          const outcome=value('outcome'),note=value('memo'),done=outcome==='客户确认解决'
          if(!note)return error('请填写摘要或确认依据。')
          if((done||outcome==='客户无回应')&&pendingService(c))return error('仍有服务或客户通知未完成，请先安排跟进。')
          if(done&&!c.confirmed)return error('尚无客户确认，请先跟进或在会话中模拟客户确认。')
          if(done&&(!c.timeline.some(m=>m.type==='agent'||m.type==='ai')||related(c).some(openTicket)))return error('尚未回复或仍有未完成工单，请先安排跟进。')
          if(done)c.negative=false
          c.outcome=outcome;c.status=outcome.startsWith('待')?'待跟进':'已关闭';c.owner=who()
          c.follow=closed(c)?null:db.time+parseInt(value('delay'))
          eventLine(c,`${outcome} · ${note}${c.follow?' · '+clock(c.follow-db.time)+' 跟进':''}`);log(`${c.name} ${outcome}`);navigate('desk',c.id);toast(outcome)
        });break
    case 'reopen':take(c);c.confirmed=false;delete c.rating;delete c.followup;c.used=false;c.reopened=(c.reopened||0)+1;eventLine(c,'会话已重开');delete c.outcome;log('重开 '+c.name);navigate('desk',c.id);break
    case 'note':modal('内部备注',area('memo','仅团队可见',id&&doc(id)?`依据 ${id} ${doc(id).ver}《${doc(id).title}》\n`:''),'保存备注',()=>{
      if(!value('memo'))return error('请输入备注')
      ;(c.notes??=[]).unshift(`${clock()} ${who()} · ${value('memo')}`);finish('备注已保存')
    });break
    case 'logistics':modal('本单物流',`${orderSummary(c)}<p>${c.order.no} · ${c.order.status}</p>${c.order.nodes.map(n=>field(n.t,esc(n.x))).join('')}<small>订单样例 · 查询于 ${clock()}</small>`,closed(c)||c.transfer||pm()?'':'插入物流信息',()=>inject(`您好，您的订单当前状态为${c.order.status}。${c.order.nodes[0]?.x||''}`,'订单物流'));break
    case 'history':modal('客户历史',`${c.records.map(r=>`<div class="box">${r.d} · ${r.no}${field(product(r.pid).name,variant(r.sku).label)}${field('成交',money(r.paid))}</div>`).join('')}${related(c).map(t=>btn('ticket',t.id+' · '+t.status,'link','ClipboardList',t.id)).join('')}`);break
    case 'copy':navigator.clipboard.writeText(c.order.no).then(()=>toast('订单号已复制')).catch(()=>toast('请手动选择订单号复制'));break
    case 'macros':modal('快捷回复',['您好，很高兴为您服务！','很抱歉给您带来不便，我先核对一下。','方便提供吊牌和问题部位的照片吗？','还有其他需要我帮您处理的吗？'].map(x=>btn('macro',x,'choice','MessageSquare',x)).join(''));break
    case 'macro':inject(id,'快捷回复');break
    case 'insert':
      if(c.draft===answer(c))return toast('该建议已在回复框中')
      if(score(c)<.6||d.ver!==(c.checkedVer||'v1'))return actions.evidence()
      inject(answer(c),'AI');break

    case 'feedback':modal('反馈 AI 建议',`${select('kind','问题类型',['引用错误','知识缺失','政策冲突','工具失败','商品数据错误','措辞不当'])}${area('note','补充说明（选填）')}<small>关联本轮原建议、会话与知识版本，可在 AI 质检中处理。</small>`,'提交质检',()=>{
      addSample(c,value('kind'),value('note'));c.hidden=true;finish('已加入 AI 质检')
    });break
    case 'fold':case 'restore':c.hidden=a==='fold';c.used=false;render();break
    case 'send':sendReply(c);break
    case 'preview':modal('发送前检查',`${field('收件人',c.name+' · '+c.channel)}<div class="box lines">${esc(c.draft||'尚未输入回复')}</div><p>${guard(c,c.draft?.trim()||'')||'基础规则检查通过，请确认事实与收件人。'}</p>`,guard(c,c.draft?.trim()||'')?'返回编辑':'确认发送',()=>guard(c,c.draft?.trim()||'')?(dialog.close(),$('#reply')?.focus()):sendReply(c));break
  }
}
register({
  choose:id=>{conv(id).unread=0;ui.cid=id;ui.panel=false;ui.side='客户资料';ui.lookupText='';ui.list=false;render()},
  queue:id=>{ui.queue=id;ui.side='客户资料';ui.panel=false;ui.qs='';ui.cid='';finish()},
  sortQueue:()=>{ui.oldest=!ui.oldest;render();$('#queue').scrollTop=0;toast(ui.oldest?'优先显示等待最久、尚未收到回复的会话':'已按最新消息时间排序')},
  queueFilter:()=>modal('筛选会话',['全部','待接手','待跟进','风险会话','已关闭'].map(x=>btn('queue',x,'choice','Filter',x)).join('')),
  online:()=>{db.online=!db.online;finish(db.online?'已上线':'已暂停接待，新消息保留在队列')}
})

