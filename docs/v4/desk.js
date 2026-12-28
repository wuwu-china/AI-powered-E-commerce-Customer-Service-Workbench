register({
  customerEvent:id=>{
    const c=conv(id)
    const options=['客户确认已解决','客户要求转人工','客户追问处理进度','客户反馈仍未解决']
    modal('模拟客户消息',`${field('客户',c.name)}${select('incoming','客户反馈',options)}${select('rating','模拟评价（仅确认解决时生效）',['5','4','3','2','1'])}${area('custom','自定义来信（选填，填写后优先于上方选项）','',2)}<p>将消息加入本地会话，更新接待状态与 AI 解析。自定义来信识别为「确认解决」时同样自动结案。已关闭的会话将自动重新打开。</p>`,'接收消息',async()=>{
      const custom=value('custom'),i=options.indexOf(value('incoming')),rating=Number(value('rating'))
      const msg=custom||['好的，问题已解决，谢谢你。','请帮我转人工客服。','请问现在处理到哪一步了？','问题还没解决，我已经等了很久了。'][i]
      let analysis=analyzeIncoming(c,msg)
      if(custom&&typeof llmAvailable==='function'&&llmAvailable()){
        try{toast('DeepSeek 正在解析来信…');analysis=await llmAnalyzeIncoming(c,msg)}catch(e){analysis=analyzeIncoming(c,msg);analysis.by='规则（DeepSeek 回退）'}
      }else analysis.by=analysis.by||'规则'
      const res=applyIncoming(c,{msg,custom,i,rating,analysis})
      if(res.error)return error(res.error)
      const route=typeof aiRouteIncoming==='function'?aiRouteIncoming(c,analysis,res):null
      log(`${c.name} · ${custom?'自定义来信':options[i]}`);navigate('desk',id)
      toast(route?.mode==='handoff'?`AI 已首响并自动转交${route.to}`:route?.mode==='auto'?'AI 已首轮接待，正在依据事实生成回复…':res.closedNow?'客户确认解决，已自动结案':'已收到客户反馈')
    })
  }
})
function autoClose(c){
  if(!c.confirmed||pendingService(c)||related(c).some(openTicket))return false
  if(!c.timeline.some(m=>m.type==='agent'||m.type==='ai'))return false
  c.outcome='客户确认解决';c.status='已关闭';c.owner=who();c.follow=null;c.negative=false
  eventLine(c,`客户确认解决 · 评分 ${c.rating||'—'} 星 · 自动结案`);log(c.name+' 自动结案');return true
}
const UNRESOLVED_RE=/(没解决|还没解决|未解决|还没好|没处理好|还是不行|没到账|还没到账|未到账|没收到|还没收到|没修好|没补发|不满意)/
function incomingSettled(analysis,custom,i,msg){
  if(custom)return analysis?.intent==='确认解决'&&!UNRESOLVED_RE.test(msg)
  return i===0
}
function applyIncoming(c,{msg,custom=false,i=0,rating=5,analysis}){
  analysis=analysis||analyzeIncoming(c,msg)
  if(!analysis.by)analysis.by='规则'
  const wasClosed=closed(c),settled=incomingSettled(analysis,custom,i,msg)
  if(settled&&(!['agent','ai'].includes(lastMessage(c)?.type)||pendingService(c)))return {error:'请先回复客户，完成在办服务并发送通知。'}
  if(wasClosed){delete c.rating;c.reopened=(c.reopened||0)+1;eventLine(c,'客户再次来访 · 已重开')}
  if(settled)c.rating=Number(rating)||5;else delete c.rating
  c.timeline.push({type:'customer',time:clock(),text:msg+(settled?' · 评价 '+c.rating+' 星':'')})
  c.updated=db.time;c.prev=msg;c.confirmed=settled
  c.negative=custom?/(投诉|没解决|等了|差评|骗|还没|怎么还|生气|垃圾)/.test(msg):i===3||i!==0&&c.negative
  if(settled)c.negative=false
  delete c.outcome;delete c.follow;delete c.handoff
  if(custom&&analysis.handoff)c.handoff=analysis.handoff
  if(analysis.switch){
    c.used=false;c.hidden=false;delete c.followup
    if(c.draft){c.draft='';c.from='';delete c.aiSnapshot;c.outdated=true}
    eventLine(c,'AI 识别到诉求变化：'+analysis.intent+'，旧方案与草稿已失效')
  }
  c.incoming=analysis;c.aiFirst=true;db.aiLive=true
  delete c.aiFirstHandoff
  if(c.transfer)transferBack(c,'客户有新消息，需重新确认交接')
  if(c.owner&&!wasClosed&&db.online)c.status='人工接待'
  else{c.owner='';c.status='待接待'}
  if(custom){
    if(analysis.handoff||analysis.switch||settled)eventLine(c,'AI 解析来信：'+analysis.intent+' · '+analysis.next+(analysis.handoff?' · '+analysis.handoff:''))
  }else{
    if(i===1||i===3)eventLine(c,i===1?'客户明确要求人工，暂停自动回复':'客户仍未解决，已升级为优先跟进')
    c.followup=i===0?'收到，谢谢您的反馈。如果还有问题，随时联系我们。':
      i===1?'您好，接下来由我为您人工跟进。':
      i===2?'': '抱歉让您久等了。我先核对最新处理记录，再向您回复。'
  }
  if(custom&&settled)c.followup='收到，谢谢您的反馈。如果还有问题，随时联系我们。'
  c.hidden=false;c.used=false;c.unread=1
  if(c.draft)c.outdated=true
  const closedNow=settled&&autoClose(c)
  return {settled,closedNow}
}
function analyzeIncoming(c,text){
  const t=text.trim(),bag=product(c.pid).category==='箱包',cur={1:'换货',2:'推荐',3:'容量',4:'搭配',5:'到货提醒',6:'改色',7:'价保',8:'退货退款',9:'补发配件',10:'退货退款',11:'退货退款',12:'退货退款',13:'寄修',14:'换货',15:'退货退款',16:'退货退款',17:'补发配件',18:'物流协查'}[c.k]
  const rules=[
    ['请求人工',/转人工|人工客服|找人工|要人工/,null,'客户明确要求人工，保留订单与已核实字段','按需求转接并保留上下文','客户明确要求人工，建议接管'],
    ['不满升级',/投诉|没解决|还没好|没处理好|没修好|还是不行|不满意|没到账|还没到账|未到账|没收到|还没收到|没补发|等了很久|差评|骗/,null,'客户情绪升级，需优先核对处理记录','先致歉并核对最新处理进度','客户情绪升级，建议人工介入'],
    ['确认解决',/谢谢|已解决|解决了|已经好了|没问题了|没事了/,null,'已获得客户确认','记录结果与评价后结案',''],
    ['进度催问',/进度|到哪一步|处理到哪|怎么样了|什么时候到账|到账了吗|处理好了吗/,null,(related(c).filter(openTicket).map(x=>x.id).join('、')||'暂无在办工单'),'同步最新处理节点',''],
    ['改色',/改色|改颜色|换颜色|换色|颜色改/,'改色','需核实仓库是否仍待出库与客户授权',c.order.status==='待出库'?'核对仓库回执与同码库存':'订单已出库，改色不可行，签收后走换货',''],
    ['退货退款',/退货|退款|退掉|不要了|退了/,'退货退款','需核对签收时效、订单行余额与吊牌状态','查看可退余额并按政策建售后单',''],
    ['换货换码',/换码|换一?个?码|换大|换小|尺码偏小|腰.{0,3}紧|偏紧/,'换货','需核对目标规格与吊牌状态','校验目标 SKU 库存并锁库',''],
    ['价保',/价保|退差|保价|便宜了|降价/,'价保','需核对下单时间与原活动价','按实付与活动价核算差额，提交主管审核',''],
    ['补发配件',/肩带|配件|补寄|补发|扣.{0,2}坏/,'补发配件',bag?'需核实款号、损坏部位与购买凭证':'当前商品为服装类目，不适用配件补发','改约换货或退货退款方案',''],
    ['寄修',/寄修|维修|修一下|轮.{0,2}卡|坏了/,'寄修',bag?'需核实购买凭证、受损照片与维修范围':'当前商品为服装类目，不支持寄修','转换货或退货退款方案',''],
    ['物流查询',/物流|快递|运单|几天到|什么时候到|包裹.{0,4}到哪|发到哪/,'物流协查','需核对运单与最新轨迹','查询承运商回执后同步客户',''],
    ['尺码推荐',/什么码|多大码|穿什么|尺码推荐|胸围|身高|体重/,'推荐',c.activity?`已收到净胸围 ${c.activity[0]} cm；期望松量 ${c.activity[1]} cm 待确认`:'缺少净胸围与期望松量，需先追问','用成衣围度加松量比对尺码',''],
    ['容量核验',/能放|装得下|放得下|电脑|内袋|容量/,'容量',c.activity?`已收到设备尺寸 ${c.activity.join(' × ')} cm`:'缺少设备长×高×厚，需先追问','按内袋净尺寸逐边比较并留余量',''],
    ['到货提醒',/到货|补货|有货吗|断码|缺货/,'到货提醒',available(selected(c))?'当前规格已有库存':'目标 SKU 缺货，补货时间未确认，不承诺日期','确认库存后登记提醒或通知到货',''],
    ['搭配推荐',/搭配|怎么配|配什么|下装/,null,'需了解场景与预算，并确认搭配款库存','筛选预算内有货单品','']
  ]
  const hit=rules.find(r=>r[1].test(t))
  if(!hit)return {text:t,at:clock(),intent:'待人工识别',missing:'未匹配到明确业务意图',next:'转人工补充核实，保留订单、商品与已核实字段',handoff:'无法识别具体诉求，转人工',switch:false}
  const [intent,,plan,missing,next,handoff]=hit
  return {text:t,at:clock(),intent,missing,next,handoff,switch:!!plan&&plan!==cur}
}

const queues=['全部','待接待','AI 接待','人工接待']
const lastMessage=c=>c.timeline.findLast(m=>m.type!=='system')
const autoActive=c=>!!(c&&c.lastAuto&&aiAutoReply()&&typeof llmSig==='function'&&c.lastAuto.sig===llmSig(c))
const AUTO_READONLY_INTENTS=['物流查询','进度催问']
function autoReplyCandidate(c){
  if(!c||!aiAutoReply()||closed(c)||c.transfer||c.confirmed||c.handoff||c.negative||c.followup)return false
  if(lastMessage(c)?.type!=='customer')return false
  if(c.pre){
    if(c.owner)return false
    const allowed=AUTO_REPLY_INTENTS[c.k]
    if(!allowed)return false
    if(c.incoming&&(c.incoming.switch||c.incoming.handoff||(c.incoming.intent&&!allowed.includes(c.incoming.intent))))return false
    return true
  }
  return AUTO_READONLY_INTENTS.includes(c.incoming?.intent)&&!c.incoming?.handoff
}
const autoFailed=c=>!!(c&&c.llm&&typeof llmSig==='function'&&c.llm.sig===llmSig(c)&&(c.llm.blocked||c.llm.error))
function autoProcessable(c){
  if(!aiAutoReply()||!db.online||typeof llmAvailable!=='function'||!llmAvailable())return false
  if(!autoReplyCandidate(c)||c.draft)return false
  if(!c.pre)return true
  if(c.status==='人工接待')return false
  if(score(c)<.6)return false
  const d=doc(c.suggestion.kb)
  return !!d&&d.ver===(c.checkedVer||'v1')
}
function displayStatus(c){
  if(closed(c))return '已关闭'
  if(autoActive(c))return 'AI 接待'
  if(autoProcessable(c)&&!autoFailed(c))return 'AI 处理中'
  return c.status==='AI 接待'?'待接待':c.status
}
const queueOf=c=>{const s=displayStatus(c);return s==='AI 处理中'?'AI 接待':s}
const queueLabel=q=>q==='待接待'?'待人工确认':q
const needsHuman=c=>{const s=displayStatus(c);return s!=='AI 接待'&&s!=='AI 处理中'&&s!=='已关闭'}
const myWork=c=>!pm()&&needsHuman(c)&&(!c.owner||c.owner===who())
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
  const pool=db.cs.filter(c=>!ui.mine||myWork(c)),mineN=db.cs.filter(myWork).length
  const filtered=pool.filter(c=>(ui.queue==='全部'?!closed(c):ui.queue==='风险会话'?c.negative&&!closed(c):queueOf(c)===ui.queue)&&[c.name,c.channel,c.order.no,product(c.pid).name,c.suggestion.intent,selected(c).sku,c.prev,lastMessage(c)?.text].join(' ').toLowerCase().includes(ui.qs.trim().toLowerCase())).sort(queueOrder)
  if(!filtered.some(c=>c.id===ui.cid))Object.assign(ui,{cid:filtered[0]?.id||'',side:'客户资料',panel:false,lookupText:''})
  return `<aside class="queue listSide">
    <div class="listTop"><div class="row"><h2>会话列表</h2>${badge(filtered.length)}<span class="grow"></span>${btn('mine',`我的 ${mineN}`,`plain mine ${ui.mine?'soft':''}`,'UserRound','','title="只看分配给我或待分配的人工会话" aria-pressed="'+!!ui.mine+'"')}${btn('sortQueue',ui.oldest?'久候优先':'最新优先','plain sortQueue','ChevronsUpDown','','title="切换最新消息与等待最久的未回复会话" aria-pressed="'+!!ui.oldest+'"')}${tool('queueFilter','更多筛选','ListFilter')}</div>
    ${search('qs','搜索客户、订单或商品')}</div>
    <div class="tabs qtabs">${queues.map((q,i)=>btn('queue',queueLabel(q)+(i>0?' '+pool.filter(c=>queueOf(c)===q).length:''),ui.queue===q?'active':'','',q)).join('')}</div>
    ${queues.includes(ui.queue)?'':btn('queue',ui.queue+' ×','soft','', '全部')}
    <div class="scroll" id="queue">${filtered.map(c=>`<button class="conv ${c.id===ui.cid?'selected':''}" data-act="choose" data-id="${c.id}">
      <span class="portrait">${pic(c.avatar,40)}<i class="channel ${c.channel}">${c.channel[0]}</i></span>
      <span class="grow"><span class="row"><strong>${c.name}</strong><small class="push">${lastMessage(c)?.time||''}</small></span>
      <span class="truncate preview">${previewText(c)}</span>
      <span class="row tags">${statusTag(c)}${badge(c.suggestion.intent)}${c.negative&&!closed(c)?badge('需关注','red'):''}${c.unread?`<i class="count push">${c.unread}</i>`:''}</span></span></button>`).join('')||empty('没有匹配的会话')}</div>
    <div class="footnote">${icon('CircleCheck',14)} ${ui.mine?'我的待办 · ':''}${filtered.length} 条会话${ui.queue==='全部'&&!ui.mine?'进行中':''} · ${btn('queue','已关闭 '+db.cs.filter(closed).length,'link','','已关闭')}</div></aside>`
}
function statusTag(c){
  const s=displayStatus(c)
  return badge(s==='待接待'?'待人工确认':s,({'待接待':'amber','AI 处理中':'pending','AI 接待':'sage','人工接待':'green','待接手':'amber','待跟进':'pending'})[s])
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
const answer=c=>c.followup||(typeof llmFor==='function'&&llmFor(c)?.reply)||recommendation(c)
const AUTO_REPLY_INTENTS={2:['尺码推荐'],3:['容量核验'],4:['搭配推荐'],5:['到货提醒']}
const aiStats=()=>db.aiStats??={auto:0,blocked:0,retries:0,latency:0,tokens:0}
function canAutoReply(c,res){
  if(!autoProcessable(c))return false
  if(!res||res.blocked||!res.reply)return false
  if(res.handoff&&res.handoff!=='无需接管')return false
  if(/(?:已经|已)(?:为您|帮您)?(?:下单|付款|登记|预留|锁定|锁库|改色|发货|退款|补发|换货|取消)/.test(res.reply))return false
  if(!c.pre){
    const evId=(String(res.evidence||'').match(/KB-\d+/)||[])[0]
    if(!evId||!doc(evId))return false
  }
  return !llmReplyIssue(res.reply,llmFacts(c))
}
function autoSendReply(c,res){
  const evidence=res.evidence||c.suggestion.kb,model=res.model||(typeof llmCfg!=='undefined'?llmCfg.model:''),source=`AI 自动回复 · DeepSeek ${model} · ${evidence}`
  const kind=c.pre?'低风险售前咨询':'只读查询/解释'
  c.timeline.push({type:'ai',time:clock(),text:res.reply,source})
  c.timeline.push({type:'system',text:`AI 自动接待 · ${kind} · 规则预检通过，已直接回复顾客`,time:clock()})
  c.updated=db.time;c.prev=res.reply;c.used=true;c.hidden=false;c.unread=0;c.confirmed=false;c.negative=false;delete c.handoff;delete c.followup;delete c.aiSnapshot;delete c.from;delete c.aiFirstHandoff
  c.status='AI 接待';c.owner=''
  delete c.llm;delete c.llmPending
  c.lastAuto={sig:llmSig(c),reply:res.reply,intent:res.intent||c.suggestion.intent,missing:res.missing||'—',evidence,next:res.next||'—',handoff:res.handoff||'无需接管',model,latency:res.latency||0,usage:res.usage||null,retries:res.retries||0,at:res.at||Date.now(),source}
  const st=aiStats();st.auto++;st.latency+=res.latency||0;st.tokens+=res.usage?.total_tokens||0;st.retries+=res.retries||0
  log(`${c.name} · AI 自动回复 · DeepSeek ${model} · ${evidence}`)
}
function aiRouteTeam(c,analysis={}){
  const intent=analysis.intent||c.incoming?.intent||c.suggestion.intent
  if(intent==='不满升级')return {to:'主管李静',reason:'情绪升级，需主管优先介入'}
  if(intent==='请求人工')return {to:'售后组',reason:'客户明确要求人工'}
  if(intent==='退货退款'||intent==='价保')return {to:'主管李静',reason:'涉及资金审批，需主管审核'}
  if(intent==='进度催问'){const t=related(c).find(openTicket)||related(c)[0];return {to:stageOwner[t?.status]||'售后组',reason:'同步工单节点并跟进回执'}}
  if(intent==='物流查询')return {to:'物流组',reason:'需向承运商核对物流回执'}
  if(['换货换码','换货','改色','补发配件','寄修'].includes(intent))return {to:'售后组',reason:'需核对库存、仓库或工单后办理'}
  if(c.negative)return {to:'主管李静',reason:'负向情绪，需主管优先介入'}
  return {to:'售后组',reason:'需人工核对后处理'}
}
function aiFirstText(c,analysis={},team){
  const intent=analysis.intent||c.incoming?.intent||c.suggestion.intent
  const t=related(c).find(openTicket)||related(c)[0]
  if(intent==='不满升级')return `很抱歉给您带来不便，您的反馈我已重点记录${t?`，当前${t.type}工单 ${t.id} 处于「${t.status}」阶段`:''}，已优先转交${team.to}处理，进展会在这里同步。`
  if(intent==='请求人工')return `好的，已为您转接${team.to}${t?`，您的${t.type}工单 ${t.id} 当前处于「${t.status}」阶段`:''}，请稍候。`
  if(intent==='退货退款')return `好的，收到您的退货退款诉求。${c.pre?'当前为售前咨询，尚未下单。':`已核对订单 ${c.order.no}，本件当前可退余额 ${money(balance(c))}；`}退货退款需核对商品完好并由主管审核，我已将诉求转交${team.to}跟进，审核结果会在这里同步给您。`
  if(intent==='价保')return `好的，收到您的价保诉求。${c.pre?'当前为售前咨询，尚未下单。':`本单可申请价差 ${money(priceDrop(c))}；`}价保需主管审核，我已将诉求转交${team.to}跟进。`
  if(intent==='换货换码'||intent==='换货')return `可以帮您申请换货。请确认目标规格、商品仅试穿未洗涤并保留吊牌，我已将诉求转交${team.to}核对库存后跟进。`
  if(intent==='改色')return `收到您的改色诉求。需核实仓库是否仍待出库及同码新颜色库存，我已转交${team.to}核对，结果会在这里同步。`
  if(intent==='补发配件')return `收到，您的配件补发诉求已记录。需核实款号、损坏位置与购买凭证，我已转交${team.to}审核后跟进。`
  if(intent==='寄修')return `收到，您的寄修诉求已记录。需核实购买凭证、受损照片与维修范围，我已转交${team.to}跟进。`
  if(intent==='物流查询')return `${orderLogisticsText(c)} 我已将查询转交${team.to}继续核对回执，有更新会在这里同步。`
  if(intent==='进度催问')return `${projectProgressText(c)} 我已将进度跟进转交${team.to}，有新的处理节点会在这里同步。`
  if(intent==='待人工识别')return `收到，您的问题我已记录，已转交${team.to}进一步核实后回复您。`
  if(c.pre)return `收到您的咨询，我已记录${c.suggestion.intent}需求，已转交${team.to}进一步核实后回复您。`
  return `收到您的反馈，我已记录并转交${team.to}进一步核实后回复您。`
}
function aiHandoffFirst(c,analysis={}){
  const intent=analysis.intent||c.incoming?.intent||c.suggestion.intent
  const team=aiRouteTeam(c,{...analysis,intent})
  const text=aiFirstText(c,{...analysis,intent},team)
  c.timeline.push({type:'ai',time:clock(),text,source:'AI 首轮接待 · 安抚与分流'})
  c.updated=db.time;c.prev=text;c.unread=1;c.used=false;c.hidden=false;delete c.followup
  c.aiFirstHandoff={to:team.to,reason:team.reason,intent}
  c.transfer={to:team.to,due:db.time+5,auto:true,reason:team.reason};c.owner='';c.status='待接手'
  delete c.llm;delete c.llmPending
  eventLine(c,`AI 首轮接待 · 已识别为「${intent}」 · 自动转交${team.to} · ${team.reason}`)
  log(`${c.name} · AI 首轮接待并自动转交${team.to}`)
  return {mode:'handoff',to:team.to}
}
function aiRouteIncoming(c,analysis,res={}){
  if(!c||!aiAutoReply()||!db.online||closed(c))return null
  if(res?.settled||res?.closedNow)return null
  if(autoProcessable(c))return {mode:'auto',to:''}
  return aiHandoffFirst(c,analysis||{intent:c.incoming?.intent||c.suggestion.intent})
}
function aiAutoFallback(c,res){
  if(!c||!aiAutoReply()||!db.online||closed(c))return null
  return aiHandoffFirst(c,{...c.incoming,intent:c.incoming?.intent||c.suggestion.intent,handoff:res?.reason||res?.handoff||'AI 自动回复未通过预检，转人工确认'})
}
function aiTrace(c){
  const s=c.suggestion,d=doc(s.kb),low=score(c)<.6,stale=d&&d.ver!==(c.checkedVer||'v1')
  const llm=typeof llmFor==='function'?llmFor(c):null
  if(llm)return {intent:llm.intent,missing:llm.missing||'—',evidence:llm.evidence||`${d?.id||''} ${d?.title||''}`,next:llm.next||'—',handoff:llm.handoff||'无需接管'}
  const t=related(c).find(x=>x.notice&&!x.notified)||related(c).find(openTicket)||related(c)[0]
  let missing='关键字段齐全'
  if(c.handoff)missing='有待核实信息，见接管原因'
  else if(t&&t.status==='待补证')missing='待补证：需补充洗标、洗护方式和问题部位近照'
  else if(t&&t.status==='验收异常')missing='验收异常：吊牌与原记录不一致，待主管复核'
  else if(t&&t.proof)missing=`已收核验记录：${t.proof}`
  else if(c.k===2)missing=c.activity?`净胸围 ${c.activity[0]} cm（客户提供）；松量 ${c.activity[1]} cm（${c.roomConfirmed?'客户确认':'样例默认，待确认'}）`:'缺少净胸围与期望松量，需先追问'
  else if(c.k===3)missing=c.activity?`设备尺寸 ${c.activity.join(' × ')} cm（客户提供）；已按内袋逐边比较`:'缺少设备长×高×厚，需先追问'
  else if(c.k===5&&!c.watch&&!c.arrived)missing='已核对目标 SKU 缺货；补货时间未确认，不承诺日期'
  else if(c.pre)missing=`咨询商品 ${product(c.pid).name} · ${selected(c).label}`
  let next
  if(c.handoff)next='人工核实后回复'
  else if(t&&t.notice&&!t.notified)next='带入工单回执通知客户'
  else if(t&&openTicket(t))next=`跟进工单 ${t.id} 至 ${t.status}`
  else if(c.confirmed)next='记录结果与评价后结案'
  else if(c.k===2||c.k===3)next='发送建议或调整测量值后重新比对'
  else if(c.k===4)next='确认搭配款规格与库存'
  else if(c.k===5)next=c.watch?'等待入库回执后通知':'登记到货提醒或查看库存'
  else if(c.k===6)next=c.changed?'核对改后规格':c.order.status==='运输中'?'包裹已交接，签收后走售后':'核实仓库状态再决定是否改色'
  else if(c.converted)next=`跟进订单 ${c.order.no} 履约`
  else next='核对订单与凭证后发起售后'
  const firstHandoff=c.aiFirstHandoff?`AI 已首响并转交${c.aiFirstHandoff.to}：${c.aiFirstHandoff.reason}`:'无需接管'
  const handoff=low?'置信度低于 0.60，需人工澄清或转人工':stale?`知识已更新至 ${d.ver}，需核对新版后才能发送`:c.handoff||firstHandoff
  const incoming=c.incoming?.switch?c.incoming:null
  return {intent:incoming?incoming.intent:s.intent,missing:incoming?`来信诉求：${incoming.missing}`:missing,evidence:`${d.id} ${d.title} ${d.ver}`,next:incoming?incoming.next:(c.handoff?'人工核实后回复':next),handoff}
}
function assistantCard(c){
  const s=c.suggestion,d=doc(s.kb),low=score(c)<.6
  if(!d)return ''
  const stale=d.ver!==(c.checkedVer||'v1'),trace=aiTrace(c)
  const llm=typeof llmFor==='function'?llmFor(c):null
  const waiting=typeof llmWaiting==='function'&&llmWaiting(c)
  const failed=!llm&&c.llm?.error&&typeof llmSig==='function'&&c.llm.sig===llmSig(c)
  const blocked=failed&&c.llm.blocked
  const auto=autoActive(c)?c.lastAuto:null
  const processing=!auto&&displayStatus(c)==='AI 处理中'
  if(auto&&!c.hidden){
    const autoDoc=doc(auto.evidence)||d
    return `<section class="copilot autoSent"><div class="row"><b>${icon('Sparkles',17)} AI 自动接待</b>${badge('已自动回复','green')}${auto.baseline?badge('基线样例','sage'):''}<span class="grow"></span>${tool('feedback','反馈问题','ThumbsDown')}</div>
    <div class="traceGrid">${[['意图',auto.intent],['缺项 / 已核实',auto.missing||'—'],['依据',auto.evidence],['下一步',auto.next||'—'],['接管判断',auto.handoff||'无需接管']].map(([k,v],i)=>`<div class="${i===4&&v!=='无需接管'?'warn':''}"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <div class="llmMeta">${icon('Sparkles',13)} ${auto.baseline?(auto.model==='规则模板'?'规则模板生成 · 不调用模型 · 规则预检通过 · 已直接回复顾客':`基线样例 · 冻结自 DeepSeek ${esc(auto.model||'')} 历史回复 · ${auto.latency||0} ms${auto.usage?.total_tokens?` · ${auto.usage.total_tokens} tokens`:''}${auto.retries?` · 规则预检自动重试 ${auto.retries} 次`:''} · 规则预检通过 · 已直接回复顾客`):`DeepSeek ${esc(auto.model||'')} · ${auto.latency||0} ms${auto.usage?.total_tokens?` · ${auto.usage.total_tokens} tokens`:''}${auto.retries?` · 规则预检自动重试 ${auto.retries} 次`:''} · 规则预检通过 · 已直接回复顾客`}</div>
    <div class="row cite">${btn('evidence',`${autoDoc.id} · ${autoDoc.title} ${autoDoc.ver}`,'link','BookOpen')}<span class="grow"></span><span class="autoNote">${auto.baseline?'基线样例不调用模型 · 顾客发来新消息后转为实时生成':(c.pre?'低风险售前咨询':'只读查询/解释')+' · 可随时点顶部「接管会话」转人工'}</span></div></section>`
  }
  if(processing&&!c.hidden)return `<section class="copilot autoPending"><div class="row"><b>${icon('Sparkles',17)} AI 自动接待</b>${badge('DeepSeek 处理中…','pending')}<span class="grow"></span>${tool('fold','收起建议','ChevronDown')}</div>
    <div class="traceGrid">${[['意图',trace.intent],['缺项 / 已核实',trace.missing],['依据',trace.evidence],['下一步','生成并通过发送前预检'],['接管判断','自动化边界内，无需人工']].map(([k,v],i)=>`<div class="${i===4&&v!=='无需接管'?'warn':''}"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <div class="llmMeta">${icon('Sparkles',13)} DeepSeek 正在依据订单与知识事实生成回复${c.llmPending?'（请求已发出）':'（排队中）'}，通过规则预检后直接回复顾客</div>
    <div class="row cite">${btn('evidence',`${d.id} · ${d.title} ${d.ver}`,'link','BookOpen')}<span class="grow"></span><span class="autoNote">${c.pre?'低风险售前咨询':'只读查询/解释'} · 可随时点顶部「接管会话」转人工</span></div></section>`
  if(c.hidden||c.used)return `<div class="fold">${icon('Sparkles')} ${c.hidden?'建议已收起':'本轮建议已处理'} ${btn('restore','查看建议','link')}</div>`
  return `<section class="copilot"><div class="row"><b>${icon('Sparkles',17)} AI 回复建议</b>${llm?badge('DeepSeek 已生成','green'):waiting?badge('DeepSeek 生成中…','sage'):badge(low?'低置信度':`置信度 ${score(c).toFixed(2)}`,low?'red':'sage')}<span class="grow"></span>${tool('feedback','反馈问题','ThumbsDown')}${tool('fold','收起建议','ChevronDown')}</div>
    <div class="traceGrid">${[['意图',trace.intent],['缺项 / 已核实',trace.missing],['依据',trace.evidence],['下一步',trace.next],['接管判断',trace.handoff]].map(([k,v],i)=>`<div class="${i===4&&v!=='无需接管'?'warn':''}"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    ${llm?`<div class="llmMeta">${icon('Sparkles',13)} DeepSeek ${esc(llm.model||'')} · ${llm.latency||0} ms${llm.usage?.total_tokens?` · ${llm.usage.total_tokens} tokens`:''}${llm.retries?` · 规则预检自动重试 ${llm.retries} 次`:''}</div>`:waiting?'<div class="llmMeta">已请求 DeepSeek，生成中；当前先显示本地规则建议</div>':failed?`<div class="llmMeta warn">${blocked?'DeepSeek 回复未通过发送前校验，已回退本地规则：':'DeepSeek 暂不可用，已回退本地规则：'}${esc(String(c.llm.error).slice(0,120))}${c.llm.retries?`（已自动重试 ${c.llm.retries} 次）`:''}</div>`:'<div class="llmMeta">本地规则基线建议 · 点击「DeepSeek 生成建议」可按已核算事实与知识实时生成</div>'}
    ${c.incoming?`<div class="incomingTrace"><b>来信解析${c.incoming.by==='DeepSeek'?' · DeepSeek':''} · ${esc(c.incoming.intent)}</b><small>${esc(c.incoming.missing)} · ${esc(c.incoming.next)}${c.incoming.handoff?' · 接管：'+esc(c.incoming.handoff):''}${c.incoming.switch?' · 诉求变化，旧草稿已失效':''}</small></div>`:''}
    <p>${esc(answer(c))}</p>
    <div class="row cite">${btn('evidence',`${d.id} · ${d.title} ${d.ver}`,'link','BookOpen')}<span class="grow"></span>
    ${btn('regen',llm?'重新生成':'DeepSeek 生成建议','link','Sparkles')}${btn('insert',low||stale?'人工核对':'插入回复','assistAction','CornerDownLeft')}</div>
    ${low||stale?`<div class="warning">${stale?'知识已更新，请打开依据并核对本轮建议。':'依据不足，请自行撰写核实问题或转人工。'}</div>`:''}${c.handoff?`<div class="warning">已转人工待核实：${esc(c.handoff)}</div>`:''}</section>`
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
    ${pm()?'<div class="locked">产品经理只读视图 · 切换客服身份后可接待</div>':frozen?`<div class="locked">${esc(c.transfer?'等待 '+c.transfer.to+' 接手 · '+clock(c.transfer.due-db.time)+' 前响应':(c.outcome||'已关闭')+' · 仅可查看')}</div>`:`${assistantCard(c)}
    <div class="composer"><div class="row shortcuts">${c.pre?btn('specs','查规格','plain','PackageCheck',c.pid):btn('logistics','查物流','plain','Truck',c.id)}${btn('macros','快捷回复','plain','Zap')}${btn('lookup','查知识','plain','BookOpen')}${btn('note','备注','plain','NotebookPen')}${btn('customerEvent','模拟来信','plain sim','MessageSquare',c.id,'title="模拟来信：以顾客身份发送自定义消息" aria-label="模拟来信"')} </div>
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
  ta.setRangeText(text,ta.selectionStart,ta.selectionEnd,'end');c.draft=ta.value;c.from=source;c.outdated=false;if(source==='AI')c.aiSnapshot=text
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
  db.samples.unshift({id:db.samples.length+1,cid:c.id,kb:s.kb,kind,snapshot:c.timeline.filter(m=>m.type==='customer').at(-1)?.text,intent:s.intent,confidence:score(c),original:autoActive(c)?c.lastAuto.reply:answer(c),source:`${s.kb||'人工接待'} ${doc(s.kb)?.ver||''}`,note,final,status:'待分析',time:clock()})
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
  if(c.handoff&&v===answer(c))return c.handoff+'，请人工核实后回复或转人工。'
  const s=c.suggestion,d=doc(s.kb),normalized=x=>x.replace(/[\s\p{P}]/gu,'')
  if((score(c)<.6||d?.ver!==(c.checkedVer||'v1'))&&normalized(v).includes(normalized(answer(c))))return '此建议需要人工核实，请重新撰写，不能直接发送原文。'
  if(c.arrivalSent&&v.includes('已到货'))return '已发送过本次到货通知。'
  if(c.from==='到货提醒'&&!c.arrived)return '请重新核对到货状态'
  if(c.from==='AI'&&c.aiSnapshot&&c.aiSnapshot!==answer(c))return '建议依据已变化，请清空旧草稿后重新核对。'
  if(BANNED_CLAIM_RE.test(v))return '请删除未经核实的尺码、库存或时效保证。'
  const llmReply=typeof llmFor==='function'?llmFor(c)?.reply:''
  if(llmReply&&v===llmReply){
    if(PROMISE_CLAIM_RE.test(promiseClaimText(v)))return '涉及履约承诺，请核对本单状态并使用工单回执或已核实的建议。'
    return ''
  }
  if(v===recommendation(c))return ''
  if(/(退款|退差|补发|赔付|到账|已锁|已预留|已改色|已发货|已换货|已安排|已寄出|已到货|已补货|已入库|已退|已通过|已完成)/.test(v))return '涉及履约承诺，请核对本单状态并使用工单回执或已核实的建议。'
  if(PROMISE_CLAIM_RE.test(promiseClaimText(v)))return '涉及履约承诺，请核对本单状态并使用工单回执或已核实的建议。'
  return ''
}
function sendReply(c){
  const v=c.draft?.trim()||'',err=guard(c,v)
  if(err)return error(err)
  if(consumeFailure())return
  const llmUsed=typeof llmFor==='function'?llmFor(c):null
  const src=llmUsed&&v===llmUsed.reply?`DeepSeek ${llmUsed.model||llmCfg.model} · ${llmUsed.evidence||c.suggestion.kb}`:c.from==='AI'?`${c.suggestion.kb} ${doc(c.suggestion.kb).ver} · ${v===answer(c)?'原样采纳':'人工改写'}`:c.from||'人工撰写'
  if(c.from==='AI'&&v!==answer(c))addSample(c,'人工改写','核查改动原因',v)
  c.timeline.push({type:'agent',name:who(),time:clock(),text:v,source:src})
  take(c);c.used=true;delete c.aiSnapshot;delete c.handoff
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
    case 'regen':
      if(typeof queueLLM!=='function'||typeof llmAvailable!=='function'||!llmAvailable())return toast('DeepSeek 未连接，继续使用本地规则建议')
      db.aiLive=true;delete c.llm;delete c.llmPending;queueLLM(c.id,{force:true});break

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
  mine:()=>{ui.mine=!ui.mine;render();toast(ui.mine?`只看我的待办 · ${db.cs.filter(myWork).length} 个会话`:'已显示全部会话')},
  queue:id=>{ui.queue=id;ui.side='客户资料';ui.panel=false;ui.qs='';ui.cid='';finish()},
  sortQueue:()=>{ui.oldest=!ui.oldest;render();$('#queue').scrollTop=0;toast(ui.oldest?'优先显示等待最久、尚未收到回复的会话':'已按最新消息时间排序')},
  queueFilter:()=>modal('筛选会话',['全部','待接手','待跟进','风险会话','已关闭'].map(x=>btn('queue',x,'choice','Filter',x)).join('')),
  online:()=>{db.online=!db.online;finish(db.online?'已上线':'已暂停接待，新消息保留在队列')}
})

