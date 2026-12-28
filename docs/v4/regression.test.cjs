const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const read=f=>fs.readFileSync(require('node:path').join(__dirname,f),'utf8')
const modules=['data','icons','engine','core','llm','stock','desk','tickets','quality','board']
const script=modules.map(n=>read(n+'.js')).join('\n')
function check(name,run){
  test(name,()=>vm.runInNewContext(script+`
    const approve=(t,op='通过')=>assert.equal(advanceTicket(t,op,'凭证'+t.id),'')
    const changeSize=(c=conv('c1'),idx=2)=>requestTicket(c,'换货',1,product(1).variants[idx].sku,'腰围偏小','未洗，有吊牌')
    db.autoMode=false;
    ;(${run})()
  `,{assert,structuredClone,document:{querySelector:()=>null},localStorage:{getItem:()=>null,setItem(){},removeItem(){}}}))
}
function checkAsync(name,run){
  test(name,()=>vm.runInNewContext(script+`
    const approve=(t,op='通过')=>assert.equal(advanceTicket(t,op,'凭证'+t.id),'')
    db.autoMode=false;
    ;(${run})()
  `,{assert,structuredClone,document:{querySelector:()=>null},localStorage:{getItem:()=>null,setItem(){},removeItem(){}}}))
}
check('20 款、128 个唯一 SKU、24 人、48 笔历史成交、20 笔当前订单、18 单、30 条知识、15 个样本',()=>{
  assert.deepEqual([db.products.length,new Set(db.products.flatMap(p=>p.variants.map(v=>v.sku))).size,db.cs.length,new Set(db.cs.flatMap(c=>c.records.map(r=>r.no))).size,db.cs.filter(c=>!c.pre).length,db.ts.length,db.docs.length,db.samples.length].join(), '20,128,24,48,20,18,30,15')
  for(const t of db.ts){
    const c=conv(t.cid)
    assert.equal(c.order.no,t.order);assert.ok(doc(t.kb));assert.ok(variant(t.source))
    assert.ok(balance(c)>=0)
  }
  for(const c of db.cs){
    assert.equal(c.order.paid,c.pre?0:c.order.lines.reduce((n,l)=>n+l.paid,0))
    assert.ok(c.records.every(r=>variant(r.sku)))
    assert.equal(findSources(c)[0].id,c.suggestion.kb)
  }
})
check('全部会话、商品、售后、知识、质检及看板可渲染且无孤立数据',()=>{
  const good=s=>assert.doesNotMatch(s,/undefined|NaN|null 星|坚果|薯片|草莓|保质期/)
  for(const c of db.cs){ui.cid=c.id;ui.queue=closed(c)?'已关闭':'全部';good(desk());good(recommendation(c))}
  for(const p of db.products){ui.pid=p.id;good(stockView())}
  for(const d of db.docs){ui.kid=d.id;good(kbView())}
  for(const t of db.ts){ui.tid=t.id;good(ticketView())}
  for(const x of db.samples){ui.sid=x.id;good(qualityView())}
  good(board())
})
check('换货锁最后一件、阻止缺货及重复占用、驳回释放、主管权限',()=>{
  const v=product(1).variants[2]
  assert.equal(available(v),1)
  assert.match(changeSize(conv('c1'),3),/缺货/)
  const t=changeSize()
  assert.equal(available(v),0)
  const third=conv('c23');third.status='人工接待';lineOf(third).sku=product(1).variants[1].sku
  assert.match(changeSize(third),/缺货/)
  assert.match(changeSize(),/已有待处理工单/)
  assert.match(advanceTicket(t,'通过','凭证'),/主管/)
  db.role='客服主管'
  const other=conv('c19')
  approve(related(other)[0],'驳回')
  assert.equal(available(v),1)
  const t2=changeSize(other)
  assert.equal(available(v),0)
  approve(t2,'驳回');approve(t,'驳回');assert.equal(available(v),2)
})
check('验收异常停单，复核后重验，原件回库，出库核销，签收更新 SKU，通知前不可关闭',()=>{
  const c=conv('c1'),old=selected(c),n=old.stock,t=changeSize(),v=variant(t.target)
  db.role='客服主管'
  approve(t);approve(t);approve(t)
  approve(t,'验收异常');assert.equal(old.stock,n);assert.ok(advanceTicket(t,'通过','错误'))
  approve(t,'复核');approve(t);assert.equal(old.stock,n+1)
  approve(t);assert.equal(v.stock,1);assert.equal(available(v),0)
  assert.equal(selected(c),old);approve(t);assert.equal(selected(c),v)
  assert.ok(pendingService(c));assert.equal(guard(c,t.notice),'')
  t.notified=true;assert.ok(!pendingService(c));assert.ok(guard(c,t.notice))
  assert.ok(advanceTicket(t,'通过','重复签收'))
})
check('16 个未完成预置工单逐个走到终态，低置信度允许核实后的本单回执',()=>{
  db.role='客服主管'
  for(const t of db.ts.filter(openTicket)){
    for(let i=0;openTicket(t)&&i<10;i++)approve(t,({'验收异常':'复核','待补证':'补证'})[t.status]||'通过')
    assert.equal(t.status,'已完成',t.id);assert.ok(t.notice)
    const c=conv(t.cid)
    assert.equal(guard(c,t.notice),'',t.id)
    assert.ok(balance(c)>=0)
  }
  assert.equal(tasks().filter(x=>x.type==='待通知').length,16)
  assert.ok(db.products.every(p=>p.variants.every(v=>available(v)>=0)))
})
check('多件按分分摊与部分退款封顶，其他商品余额独立',()=>{
  const c=conv('c11'),t=related(c)[0]
  assert.equal(c.order.lines.reduce((n,l)=>n+l.discount,0),6000)
  assert.equal(t.cents,14729);assert.equal(balance(c),0)
  assert.equal(balance(c,2),8629)
  db.role='客服主管'
  while(openTicket(t))approve(t)
  t.notified=true
  assert.match(requestTicket(c,'退货退款',8,'','退货','已核对'),/余额/)
  assert.equal(requestTicket(c,'退货退款',2,'','退货','已核对').cents,8629)
})
check('价保仅退一次差额，补证重新计时，超时看板联动',()=>{
  const c=conv('c7'),t=related(c)[0]
  assert.ok(remain(t)<0);db.role='客服主管'
  approve(t,'退回补证');approve(t,'补证');assert.equal(remain(t),120)
  db.time+=121;assert.ok(tasks().some(x=>x.id===t.id&&x.type==='审批超时'))
  approve(t);approve(t);t.notified=true
  assert.equal(balance(c),44900)
  assert.match(requestTicket(c,'价保',9,'','再次价保','凭证'),/补差/)
})
check('尺码偏好和箱包内袋尺寸驱动推荐，缺货不承诺日期',()=>{
  const c=conv('c2'),b=conv('c3')
  assert.match(answer(c),/M 码/);c.activity=[88,14];assert.match(answer(c),/L 码/)
  assert.match(answer(b),/留有余量/);b.activity[0]=35;assert.match(answer(b),/余量不足/)
  assert.match(answer(conv('c5')),/缺货/);assert.ok(guard(c,'一定合身'))
  assert.ok(guard(conv('c1'),'已换货，已锁库存'))
  assert.ok(guard(conv('c8'),answer(conv('c8'))))
})
check('知识渠道隔离、禁用保证和新版本防误发',()=>{
  for(const d of db.docs)assert.ok(checkKnowledge(d,d.text).tests.every(x=>x.ok),d.id)
  const c=conv('c1'),d=doc('KB-101')
  assert.ok(!findSources(c).some(x=>x.id==='KB-130'))
  assert.ok(checkKnowledge(d,d.text.replace('库存','')).tests.some(x=>!x.ok))
  assert.ok(checkKnowledge(d,d.text+'保证到账').tests.some(x=>!x.ok))
  d.ver='v2';assert.ok(guard(c,answer(c)))
  c.checkedVer='v2';assert.equal(guard(c,answer(c)),'')
})
check('工作台时间与已读、草稿隔离、文本转义、人员转接超时退回',()=>{
  const c=conv('c1')
  c.draft='<b>测试</b>';assert.match(previewText(c),/&lt;b&gt;/)
  assert.doesNotMatch(previewText(conv('c2')),/测试/)
  c.transfer={to:'售后组',due:5};transferBack(c,'超时')
  assert.equal(c.status,'待接待');assert.equal(lastMessage(c).time,'15:16')
})
check('售前推荐转成交，库存与订单、发货、签收、再换码和看板联动',()=>{
  const c=conv('c2'),v=selected(c),before=v.stock
  assert.ok(buy(c,c.pid,v.sku))
  c.timeline.push({type:'agent',text:answer(c),time:clock()})
  assert.equal(buy(c,c.pid,v.sku),'');assert.equal(v.stock,before-1);assert.ok(buy(c,c.pid,v.sku))
  assert.match(board(),/导购成交 1 笔/)
  assert.equal(deliver(c,'SF201'),'');assert.equal(c.order.status,'运输中')
  assert.equal(deliver(c,'签收201'),'');assert.equal(c.order.status,'已签收')
  assert.ok(deliver(c,'重复签收'))
  assert.equal(requestTicket(c,'换货',2,product(2).variants[2].sku,'偏紧','完好').status,'待审核')
})
check('仓库回执已交接后改色落盘为运输中并关闭改色入口',()=>{
  const c=conv('c6'),old=lineOf(c).sku,before=selected(c).stock
  assert.equal(c.order.status,'待出库')
  assert.equal(recolorOrder(c,'包裹已交接',true),'')
  assert.equal(c.order.status,'运输中');assert.ok(c.warehouseHandover);assert.equal(lineOf(c).sku,old);assert.equal(selected(c).stock,before)
  assert.match(c.order.nodes[0].x,/交接/)
  assert.match(recolorOrder(c,'仍待出库',true),/不是待出库/)
  assert.equal(deliver(c,'SF600'),'');assert.equal(c.order.status,'已签收')
})
check('售后方案受商品类目约束：服装不可寄修或补发配件',()=>{
  assert.ok(!plansFor(1).includes('寄修'));assert.ok(!plansFor(1).includes('补发配件'))
  assert.ok(plansFor(13).includes('寄修'));assert.ok(plansFor(13).includes('补发配件'))
  assert.match(requestTicket(conv('c1'),'寄修',1,'','维修','凭证'),/不支持/)
  assert.match(requestTicket(conv('c1'),'补发配件',1,'','补配件','凭证'),/不支持/)
})
check('待补证超时自动释放目标库存并转入回访，验收异常有期限',()=>{
  const t=changeSize(conv('c1'))
  db.role='客服主管'
  approve(t,'退回补证');assert.equal(t.status,'待补证');assert.equal(remain(t),120);assert.ok(t.lock)
  db.time+=121
  assert.equal(expireTickets(),1)
  assert.equal(t.status,'已驳回');assert.ok(t.expired);assert.equal(t.lock,'');assert.ok(variant(t.target).stock-0>=0)
  assert.equal(conv('c1').outcome,'补证超时回访');assert.equal(conv('c1').status,'待跟进')
  const x=related(conv('c15'))[0];assert.equal(x.status,'验收异常');assert.ok(Number.isFinite(remain(x)))
})
check('否定关键条款的相反政策不能通过复测',()=>{
  const d=doc('KB-101')
  const bad=d.text.replace('先确认目标规格和吊牌状态，核对库存并锁定。验收通过才可换发','无需确认吊牌，也不要核对库存。未经验收也可先换发')
  assert.notEqual(bad,d.text)
  const r=checkKnowledge(d,bad)
  assert.ok(!r.tests.every(x=>x.ok));assert.equal(r.tests.filter(x=>!x.ok).length,4)
})
check('发送前检查拦截未兑现的语义承诺',()=>{
  const c=conv('c1')
  assert.ok(guard(c,'已经给您换好了，货明天发。'))
  assert.ok(guard(c,'退款明天到账'))
  assert.equal(guard(c,answer(c)),'')
})
check('预置已验收工单带处置记录且库存回补一致',()=>{
  assert.ok(related(conv('c22'))[0].restocked);assert.ok(related(conv('c23'))[0].restocked)
  assert.ok(related(conv('c24'))[0].quarantine);assert.ok(related(conv('c14'))[0].quarantine)
})
check('看板包含评价覆盖分布、渠道/SKU/原因下钻与全阶段 SLA',()=>{
  const b=board()
  for(const s of ['评价覆盖与分布','退换申请下钻','按渠道','按 SKU','按原因'])assert.ok(b.includes(s),s)
  assert.ok(!/undefined|NaN/.test(b))
  const p=related(conv('c10'))[0]
  assert.equal(p.status,'待取件');assert.equal(remain(p),1440)
  const item=tasks().find(x=>x.id===p.id)
  assert.equal(item.group,'售后组');assert.match(item.next,/预约取件/)
  const x=related(conv('c15'))[0]
  assert.ok(Number.isFinite(remain(x)))
})
check('AI 建议卡展示意图、缺项来源、依据、下一步与接管判断',()=>{
  const c=conv('c2'),t=aiTrace(c)
  assert.equal(t.intent,'尺码推荐');assert.match(t.missing,/样例默认，待确认/);assert.match(t.evidence,/KB-102/);assert.equal(t.handoff,'无需接管')
  c.low=true;assert.match(aiTrace(c).handoff,/置信度/)
  assert.match(answer(conv('c3')),/客户提供/)
  const b=conv('c3');b.activity[0]=35;assert.match(answer(b),/加大款.*内袋/)
})
check('AI 解析自定义来信：诉求变化同步建议与建单方案，未知来信转人工并保留字段',()=>{
  const c=conv('c1')
  const a=analyzeIncoming(c,'不想换码了，我要退货退款')
  assert.equal(a.intent,'退货退款');assert.ok(a.switch)
  c.incoming=a
  assert.match(recommendation(c),/退货退款/);assert.match(aiTrace(c).intent,/退货退款/);assert.match(aiTrace(c).missing,/来信诉求/)
  const x=analyzeIncoming(c,'随便问问你们老板在吗')
  assert.equal(x.intent,'待人工识别');assert.ok(x.handoff)
  c.incoming=null;c.handoff=x.handoff;c.outdated=false
  assert.ok(guard(c,answer(c)))
  assert.equal(analyzeIncoming(conv('c3'),'托特包能放下15寸电脑吗').intent,'容量核验')
  assert.ok(!analyzeIncoming(conv('c3'),'托特包能放下15寸电脑吗').switch)
})
check('规则自动办理：非资金工单自动审批履约并通知，资金类保留主管审批后自动完成与结案',()=>{
  db.autoMode=true
  const c=conv('c1'),v=product(1).variants[2],before=v.stock
  const t=changeSize(c,2)
  assert.equal(t.status,'已完成');assert.equal(t.approvedBy,'规则引擎');assert.ok(t.restocked);assert.ok(t.notified)
  assert.equal(selected(c),v);assert.equal(v.stock,before-1);assert.match(t.notice,/换货包裹/)
  assert.ok(t.trace.some(x=>x.x.includes('规则引擎')))
  c.confirmed=true;c.rating=5
  assert.ok(autoClose(c));assert.equal(c.status,'已关闭');assert.equal(c.outcome,'客户确认解决')
  db.role='客服主管'
  const t2=related(conv('c7'))[0]
  assert.equal(t2.status,'待审核');approve(t2)
  assert.equal(t2.status,'已完成');assert.ok(t2.notified);assert.equal(balance(conv('c7')),44900)
  const t3=related(conv('c10'))[0]
  assert.equal(t3.status,'待取件');autoDrive(t3)
  assert.equal(t3.status,'已完成');assert.ok(t3.notified);assert.match(t3.notice,/退货退款/)
})
check('知识发布后建议正文按生效版本重算，核对新版前不可直接发送',()=>{
  const c=conv('c1'),d=doc('KB-101')
  assert.ok(!recommendation(c).includes('最新政策'))
  d.history.unshift({text:d.text,ver:d.ver,time:'06-16'});d.ver='v2';d.text=d.text+' 出库前核对目标尺码。'
  const next=recommendation(c)
  assert.match(next,/最新政策 KB-101 v2/);assert.match(next,/出库前核对目标尺码/)
  assert.ok(guard(c,next));c.checkedVer='v2';assert.equal(guard(c,next),'')
})
test('V4 本地数据隔离且单文件资源完整',()=>{
  const html=read('../格外快时尚客服-v4.html')
  assert.match(html,/gewai:fashion:v4\.3/);assert.match(html,/格外/);assert.doesNotMatch(html,/拾味|shiwei:fashion:v3/);assert.doesNotMatch(html,/<script src|<link rel="stylesheet"|url\((atlas|products)\.png\)|shiwei:desk:v2/)
  assert.match(html,/resetNow/);assert.match(html,/确定性规则自动办理/);assert.match(html,/规则工具已核算事实/);assert.match(html,/回复未通过发送前校验/);assert.match(html,/基线样例已冻结/);assert.match(html,/DeepSeek 生成建议/);assert.match(html,/aiLive/)
  assert.match(html,/\/\^https\?:\$\//);assert.doesNotMatch(html,/sk-[A-Za-z0-9]{20,}/)
  assert.equal(html.match(/data:image\/png;base64,/g).length,2)
  for(const n of [...modules,'app'])assert.ok(html.includes(read(n+'.js')),n)
})
check('自定义来信确认解决自动评价结案，未解决或未到账表述不误结案',()=>{
  const c=conv('c1')
  c.timeline.push({type:'agent',name:'王敏',time:clock(),text:'可以帮您申请换码，请确认只试穿过、未洗涤，并保留吊牌。'})
  const msg='好的，问题已经解决了，谢谢',a=analyzeIncoming(c,msg)
  assert.equal(a.intent,'确认解决')
  assert.deepEqual(applyIncoming(c,{msg,custom:true,i:0,rating:4,analysis:a}),{settled:true,closedNow:true})
  assert.equal(c.status,'已关闭');assert.equal(c.confirmed,true);assert.equal(c.rating,4);assert.equal(c.outcome,'客户确认解决');assert.equal(c.negative,false)
  assert.ok(c.timeline.some(m=>m.type==='customer'&&/评价 4 星/.test(m.text)))
  for(const t of ['谢谢，但退款还没到账','还没解决，谢谢','谢谢，还是不行'])assert.ok(!incomingSettled(analyzeIncoming(conv('c7'),t),true,0,t),t)
  const d=conv('c7'),before=d.timeline.length,m='谢谢，已解决'
  assert.equal(applyIncoming(d,{msg:m,custom:true,i:0,rating:5,analysis:analyzeIncoming(d,m)}).error,'请先回复客户，完成在办服务并发送通知。')
  assert.ok(!d.confirmed);assert.ok(!closed(d));assert.equal(d.timeline.length,before)
})
check('DeepSeek 提示注入规则工具核算事实与规则基线建议',()=>{
  const c2=conv('c2'),f2=llmFacts(c2)
  assert.match(f2,/尺码助手核算/);assert.match(f2,/净胸围 88 cm/);assert.match(f2,/M 码（成衣胸围 98 cm）/);assert.match(f2,/规则引擎基线建议/)
  c2.activity=[88,14];assert.match(llmFacts(c2),/L 码/)
  const f3=llmFacts(conv('c3'))
  assert.match(f3,/容量核验核算/);assert.match(f3,/内袋净尺寸为 34 × 25 × 3 cm/);assert.match(f3,/加大.*38 × 28 × 5/)
  const f1=llmFacts(conv('c1'))
  assert.match(f1,/同款其他规格库存/);assert.match(f1,/本件可退余额：¥229\.00/);assert.match(f1,/服装类目不支持寄修、补发配件/)
  const f7=llmFacts(conv('c7'))
  assert.match(f7,/本单价保可补差：¥50\.00/);assert.match(f7,/SH-301 价保 状态 待审核 金额 ¥50\.00/);assert.match(f7,/已超时 26 分钟/)
  const f12=llmFacts(conv('c12'))
  assert.match(f12,/本件可退余额：¥0\.00/);assert.match(f12,/金额 ¥259\.00/);assert.match(f12,/待审核/)
  assert.match(llmContext(conv('c1')).docs,/KB-101/);assert.match(llmContext(conv('c5')).facts,/补货日期未确认/)
  c2.activity=[88,10];const sigA=llmSig(c2);c2.activity=[88,14];assert.notEqual(llmSig(c2),sigA)
})
check('LLM 回复发送前预检：拦截保证、履约承诺与编造金额，放行已登记到货提醒',()=>{
  const facts=llmFacts(conv('c1'))
  assert.equal(llmReplyIssue('可以帮您申请换码，曜石黑 L 码腰围 74 cm，目前有货，提交后才能预留。',facts),'')
  assert.match(llmReplyIssue('已经给您换好了，货明天发。',facts),/履约承诺/)
  assert.match(llmReplyIssue('这款一定合身，放心买。',facts),/保证/)
  assert.match(llmReplyIssue('可退 ¥88.00 元',facts),/金额 88 元/)
  assert.equal(llmReplyIssue('可退 229.00 元',facts),'')
  assert.equal(llmReplyIssue('本件可退余额 ¥229.00，价保补差 ¥0.00。',facts),'')
  assert.equal(guard(conv('c5'),'已为您登记到货提醒，有货后会通知您。'),'')
  assert.ok(guard(conv('c5'),'已经到货了，明天发出。'))
  assert.ok(guard(conv('c1'),'退款明天到账'))
})
check('建议卡展示 LLM 预检阻断警告与自动重试信息',()=>{
  llmState.online=true;llmCfg.enabled=true
  const c=conv('c1');c.hidden=false;c.used=false
  c.llm={sig:llmSig(c),error:'请删除未经核实的尺码、库存或时效保证。',blocked:true,retries:1,model:'mock',latency:10}
  let h=assistantCard(c)
  assert.match(h,/回复未通过发送前校验/);assert.match(h,/已自动重试 1 次/);assert.match(h,/请删除未经核实/)
  c.llm={sig:llmSig(c),reply:'可以帮您申请换码，请确认只试穿过、未洗涤，并保留吊牌。',intent:'换货换码',missing:'—',evidence:'KB-101',next:'核对库存',handoff:'无需接管',retries:1,model:'mock',latency:10,usage:{total_tokens:20}}
  h=assistantCard(c)
  assert.match(h,/DeepSeek 已生成/);assert.match(h,/规则预检自动重试 1 次/);assert.match(h,/可以帮您申请换码/)
  llmState.online=false
})
checkAsync('LLM 回复预检失败带反馈自动重试一次，仍不合规则标记阻断并回退规则',async()=>{
  const c=conv('c1'),calls=[]
  llmRequest=async(messages)=>{
    calls.push(messages)
    const bad=calls.length===1
    return {ok:true,model:'mock',latency:5,usage:{total_tokens:10},content:JSON.stringify(bad?{intent:'换货换码',reply:'已经给您换好了，货明天发。'}:{intent:'换货换码',reply:'可以帮您申请换码，请确认只试穿过、未洗涤，并保留吊牌。',evidence:'KB-101',next:'核对库存',handoff:'无需接管'})}
  }
  const r=await llmSuggest(c,'sig-ok')
  assert.equal(r.retries,1);assert.ok(!r.blocked);assert.match(r.reply,/可以帮您申请换码/);assert.equal(r.usage.total_tokens,20)
  assert.equal(calls.length,2)
  assert.match(calls[0][1].content,/规则工具已核算事实/);assert.match(calls[0][1].content,/本件可退余额：¥229\.00/);assert.match(calls[0][1].content,/规则引擎基线建议/)
  assert.match(calls[1].at(-1).content,/未通过发送前规则校验/);assert.match(calls[1].at(-1).content,/重新输出完整 JSON/)
  llmRequest=async()=>({ok:true,model:'mock',latency:1,usage:null,content:JSON.stringify({intent:'换货换码',reply:'明天一定给您退款。'})})
  const b=await llmSuggest(c,'sig-bad')
  assert.equal(b.blocked,true);assert.equal(b.retries,1);assert.ok(!b.reply);assert.match(b.reason,/保证/)
})
test('部署产物完整：Dockerfile、.dockerignore 白名单与生产代理保护',()=>{
  const proxy=read('deepseek-proxy.cjs'),docker=read('Dockerfile'),ignore=read('.dockerignore'),deploy=read('DEPLOY.md')
  assert.match(proxy,/NODE_ENV === 'production'/);assert.match(proxy,/RATE_LIMIT_PER_MIN/);assert.match(proxy,/不允许的跨站请求/);assert.match(proxy,/未配置 DeepSeek API Key/);assert.match(proxy,/MAX_BODY_BYTES/)
  assert.match(docker,/FROM node:22-alpine/);assert.match(docker,/USER node/);assert.match(docker,/HEALTHCHECK/);assert.match(docker,/NODE_ENV=production/)
  assert.match(ignore,/^\*$/m);assert.match(ignore,/!deepseek-proxy\.cjs/);assert.match(ignore,/!格外快时尚客服-v4\.html/);assert.doesNotMatch(ignore,/\.deepseek\.local/)
  assert.match(deploy,/DEEPSEEK_API_KEY/);assert.match(deploy,/8106:4174/);assert.match(deploy,/p6\.mitchell-wu\.cloud/);assert.match(deploy,/DNS only/)
  assert.doesNotMatch(proxy,/sk-[A-Za-z0-9]{20,}/)
})
test('云端代理生产模式：同源静态页、健康检查、跨站拒绝、无密钥 503 与限流',async t=>{
  const {spawn}=require('node:child_process')
  const port=44000+(process.pid%900),base='http://127.0.0.1:'+port
  const env={...process.env,PORT:String(port),NODE_ENV:'production',HOST:'127.0.0.1',DEEPSEEK_API_KEY:'',RATE_LIMIT_PER_MIN:'2',STATIC_DIR:'',ALLOW_ORIGINS:''}
  const child=spawn(process.execPath,[require('node:path').join(__dirname,'deepseek-proxy.cjs')],{env,stdio:['ignore','pipe','pipe']})
  t.after(()=>child.kill())
  let health=null
  for(let i=0;i<60&&!health;i++){
    try{const r=await fetch(base+'/api/health');if(r.ok)health=await r.json()}catch{}
    if(!health)await new Promise(r=>setTimeout(r,100))
  }
  assert.ok(health,'proxy did not start')
  assert.equal(health.ok,true);assert.equal(health.configured,false)
  const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(await page.text(),/格外 · 快时尚服饰智能客服工作台 V4/)
  const cross=await fetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.example'},body:'{}'})
  assert.equal(cross.status,403)
  const same=()=>fetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({messages:[{role:'user',content:'hi'}]})})
  assert.equal((await same()).status,503)
  assert.equal((await same()).status,503)
  const limited=await same();assert.equal(limited.status,429);assert.match((await limited.json()).error,/频繁/)
})
check('AI 基线样例冻结与分级边界：售前显示基线样例，关闭开关回落待人工确认，实时回复仍受预检约束',()=>{
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  const c2=conv('c2'),c3=conv('c3'),c4=conv('c4'),c5=conv('c5')
  assert.equal(c2.lastAuto.baseline,true);assert.equal(c2.lastAuto.sig,llmSig(c2));assert.equal(autoActive(c2),true)
  assert.equal(displayStatus(c2),'AI 接待');assert.match(statusTag(c2),/AI 接待/);assert.equal(queueOf(c2),'AI 接待');assert.equal(needsHuman(c2),false)
  assert.equal(lastMessage(c2).type,'ai');assert.match(lastMessage(c2).source,/AI 自动回复 · 基线样例 · KB-102/);assert.equal(lastMessage(c2).text,c2.lastAuto.reply)
  let html=assistantCard(c2)
  assert.match(html,/AI 自动接待/);assert.match(html,/已自动回复/);assert.match(html,/基线样例/);assert.match(html,/冻结自 DeepSeek deepseek-flash/);assert.doesNotMatch(html,/插入回复/)
  assert.equal(db.aiStats.auto,0);assert.equal(db.aiStats.tokens,0)
  assert.equal(needsHuman(conv('c1')),true);assert.equal(needsHuman(conv('c6')),true);assert.equal(needsHuman(conv('c23')),false);assert.equal(needsHuman(conv('c18')),false);assert.equal(db.cs.filter(needsHuman).length,17)
  db.autoReply=false
  assert.equal(autoActive(c2),false);assert.equal(displayStatus(c2),'待接待');assert.match(statusTag(c2),/待人工确认/);assert.equal(needsHuman(c2),true)
  html=assistantCard(c2)
  assert.match(html,/本地规则基线建议/);assert.match(html,/DeepSeek 生成建议/);assert.match(html,/插入回复/);assert.doesNotMatch(html,/AI 自动接待/)
  assert.equal(db.aiStats.auto,0)
  db.autoReply=true;assert.equal(displayStatus(c2),'AI 接待');assert.equal(db.aiStats.auto,0)
  c2.activity=[88,14]
  assert.equal(autoActive(c2),false);assert.equal(displayStatus(c2),'待接待');assert.match(assistantCard(c2),/本地规则基线建议/);assert.match(assistantCard(c2),/DeepSeek 生成建议/)
  c2.activity=[88,10];assert.equal(autoActive(c2),true);assert.equal(displayStatus(c2),'AI 接待')
  const strip=c=>{delete c.lastAuto;c.timeline=c.timeline.filter(m=>!/基线样例/.test(String(m.source||'')+String(m.text||'')));c.prev=c.timeline.filter(m=>m.type!=='system').at(-1).text;c.used=false;return c}
  strip(c3)
  assert.equal(displayStatus(c3),'AI 处理中');assert.match(statusTag(c3),/AI 处理中/);assert.equal(queueOf(c3),'AI 接待');assert.match(assistantCard(c3),/DeepSeek 处理中/);assert.doesNotMatch(assistantCard(c3),/插入回复/)
  const res={sig:llmSig(c3),reply:'这款托特包内袋净尺寸 34 × 25 × 3 cm，对比带壳设备 32 × 23 × 2 cm，三边都留有余量。',intent:'容量核验',missing:'已核实',evidence:'KB-103',next:'确认开口与边角',handoff:'无需接管',model:'mock',latency:100,usage:{total_tokens:100},retries:0,at:1}
  assert.equal(canAutoReply(c3,res),true)
  autoSendReply(c3,res)
  assert.equal(c3.status,'AI 接待');assert.equal(c3.owner,'');assert.equal(c3.used,true);assert.equal(c3.unread,0)
  assert.equal(c3.lastAuto.baseline,undefined);assert.equal(c3.lastAuto.sig,llmSig(c3))
  assert.equal(db.aiStats.auto,1);assert.equal(db.aiStats.tokens,100);assert.equal(db.aiStats.latency,100)
  assert.match(lastMessage(c3).source,/AI 自动回复 · DeepSeek mock · KB-103/);assert.equal(displayStatus(c3),'AI 接待')
  html=assistantCard(c3);assert.match(html,/已自动回复/);assert.doesNotMatch(html,/冻结自/);assert.doesNotMatch(html,/插入回复/)
  const msg='好的，问题解决了，谢谢',ana=analyzeIncoming(c3,msg)
  assert.deepEqual(applyIncoming(c3,{msg,custom:true,i:0,rating:5,analysis:ana}),{settled:true,closedNow:true})
  assert.equal(c3.status,'已关闭');assert.equal(c3.rating,5);assert.equal(c3.outcome,'客户确认解决')
  const c1=conv('c1');assert.equal(canAutoReply(c1,{...res,sig:llmSig(c1)}),false)
  strip(c4)
  assert.equal(canAutoReply(c4,res),true)
  c4.incoming={intent:'退货退款',switch:true};assert.equal(canAutoReply(c4,res),false);c4.incoming=null
  c4.owner='王敏';assert.equal(canAutoReply(c4,res),false);c4.owner=''
  c4.draft='人工正在写';assert.equal(canAutoReply(c4,res),false);c4.draft=''
  c4.low=true;assert.equal(canAutoReply(c4,res),false);c4.low=false
  assert.equal(canAutoReply(c4,{...res,handoff:'需人工核实尺码'}),false)
  strip(c5);assert.equal(canAutoReply(c5,{...res,reply:'已为您登记到货提醒，有货会通知您。'}),false)
  db.autoReply=false;assert.equal(canAutoReply(c4,res),false);assert.equal(displayStatus(c4),'待接待');db.autoReply=true
  llmState.online=false;assert.equal(displayStatus(c5),'待接待');assert.match(statusTag(c5),/待人工确认/);llmState.online=true
})
check('AI 基线样例数据完整：4 条售前与 1 条只读物流固定样例已封存且不产生模型统计',()=>{
  db=fresh();assert.equal(key,'gewai:fashion:v4.3')
  const map={c2:'KB-102',c3:'KB-103',c4:'KB-104',c5:'KB-105'}
  for(const [id,kb] of Object.entries(map)){
    const c=conv(id)
    assert.equal(c.lastAuto.baseline,true,id);assert.equal(c.lastAuto.evidence,kb,id);assert.equal(c.lastAuto.source,'AI 自动回复 · 基线样例 · '+kb,id)
    assert.equal(c.lastAuto.sig,llmSig(c),id);assert.equal(c.unread,0,id);assert.equal(c.prev,c.lastAuto.reply,id)
    assert.equal(lastMessage(c).type,'ai',id);assert.equal(lastMessage(c).text,c.lastAuto.reply,id)
    assert.ok(c.timeline.some(m=>m.type==='system'&&/基线样例/.test(m.text)),id)
    assert.match(assistantCard(c),/基线样例/,id);assert.match(assistantCard(c),/冻结自 DeepSeek/,id)
  }
  const c18=conv('c18')
  assert.equal(c18.lastAuto.baseline,true);assert.equal(c18.lastAuto.evidence,'KB-118');assert.equal(c18.lastAuto.source,'AI 自动回复 · 基线样例 · KB-118')
  assert.equal(c18.lastAuto.model,'规则模板');assert.equal(c18.lastAuto.sig,llmSig(c18));assert.equal(c18.status,'AI 接待');assert.equal(c18.owner,'');assert.equal(c18.unread,0)
  assert.equal(displayStatus(c18),'AI 接待');assert.equal(needsHuman(c18),false);assert.equal(lastMessage(c18).type,'ai');assert.equal(lastMessage(c18).text,c18.lastAuto.reply)
  assert.match(lastMessage(c18).text,/物流协查 SH-312 处于「待核实」阶段/);assert.match(lastMessage(c18).text,/华东转运中心/)
  assert.match(assistantCard(c18),/基线样例/);assert.match(assistantCard(c18),/规则模板生成/);assert.match(assistantCard(c18),/KB-118/);assert.doesNotMatch(assistantCard(c18),/插入回复/)
  const humans=['c1','c6','c7','c8','c9','c10','c11','c12','c13','c14','c15','c16','c17','c19','c20','c21','c22']
  assert.equal(humans.length,17)
  for(const id of humans){
    const c=conv(id)
    assert.equal(c.aiFirst,true,id)
    const msgs=c.timeline.filter(m=>m.type==='ai')
    assert.ok(msgs.length>=1,id)
    const first=msgs.at(-1)
    assert.match(first.source,/AI 首轮接待 · 规则模板 · KB-\d+/,id)
    assert.ok(first.text.length>=30,id)
    assert.match(first.text,/转交|已为您转接/,id)
    assert.equal(lastMessage(c).type,'ai',id)
    assert.ok(c.timeline.some(m=>m.type==='system'&&/AI 首轮接待 · 已识别为「.+」 · 已首响并转交.+ · /.test(m.text)),id)
    assert.match(assistantCard(c),/AI 回复建议/,id)
    assert.match(chat(c),new RegExp(first.text.slice(0,10)),id)
  }
  const c7=conv('c7')
  assert.match(lastMessage(c7).text,/可申请价差 ¥50\.00/);assert.match(lastMessage(c7).source,/KB-107/);assert.match(chat(c7),/已识别为「价保」 · 已首响并转交王敏 · 价保需主管审核/)
  const c11=conv('c11');assert.match(lastMessage(c11).text,/¥147\.29/);assert.match(lastMessage(c11).source,/KB-111/)
  const c15=conv('c15');assert.match(lastMessage(c15).text,/验收异常/);assert.match(lastMessage(c15).text,/暂不进入退款/)
  assert.equal(db.cs.filter(c=>!closed(c)&&c.aiFirst).length,22)
  assert.equal(db.aiStats.auto,0);assert.equal(db.aiStats.tokens,0);assert.equal(db.aiStats.retries,0);assert.equal(db.aiLive,false)
})
check('全部会话展示一致性审计：AI 气泡先于系统留痕、人工卡片接管判断与首响一致、关闭会话留痕完整',()=>{
  db=fresh()
  for(const c of db.cs){
    for(const m of c.timeline.filter(x=>x.type==='ai')){
      assert.ok(m.text&&m.text.length>10,`${c.id} ai text`)
      assert.match(m.source||'',/(?:基线样例|规则模板) · KB-\d+/,`${c.id} ai source`)
    }
  }
  const active=db.cs.filter(c=>!closed(c))
  assert.equal(active.length,22)
  for(const c of active){
    assert.equal(lastMessage(c).type,'ai',`${c.id} last ai`)
    const tail=c.timeline.slice(-2).map(m=>m.type).join(',')
    assert.equal(tail,'ai,system',`${c.id} order`)
    assert.ok(lastMessage(c).text.length>20&&/[\u4e00-\u9fa5]{4,}/.test(lastMessage(c).text),`${c.id} visible reply`)
  }
  for(const c of active.filter(c=>c.pre||c.id==='c18')){
    assert.match(c.timeline.at(-1).text,/AI 自动接待 · 基线样例/);assert.equal(c.lastAuto.baseline,true)
  }
  const humans=active.filter(c=>!c.pre&&c.id!=='c18')
  assert.equal(humans.length,17)
  for(const c of humans){
    assert.equal(lastMessage(c).source,`AI 首轮接待 · 规则模板 · ${c.aiFirstHandoff ? aiFirstReplies[c.id].evidence : ''}`,c.id)
    assert.ok(c.aiFirstHandoff&&c.aiFirstHandoff.to&&c.aiFirstHandoff.reason,c.id)
    assert.match(c.timeline.at(-1).text,new RegExp(`已首响并转交${c.aiFirstHandoff.to} · ${c.aiFirstHandoff.reason}`),c.id)
    const trace=aiTrace(c)
    if(score(c)>=.6)assert.equal(trace.handoff,`AI 已首响并转交${c.aiFirstHandoff.to}：${c.aiFirstHandoff.reason}`,c.id)
    else assert.match(trace.handoff,/置信度/,c.id)
    assert.ok(assistantCard(c).includes(esc(trace.handoff)),c.id)
    assert.doesNotMatch(assistantCard(c),/接管判断<\/span><b>无需接管/,c.id)
  }
  assert.match(aiTrace(conv('c22')).missing,/已收核验记录/);assert.doesNotMatch(aiTrace(conv('c22')).missing,/缺少设备/)
  assert.match(answer(conv('c22')),/待退款/);assert.match(answer(conv('c22')),/申请金额为 ¥299\.00/);assert.match(lastMessage(conv('c22')).text,/申请金额 ¥299\.00/)
  assert.match(aiTrace(conv('c8')).missing,/待补证/);assert.match(aiTrace(conv('c15')).missing,/验收异常/)
  for(const id of ['c23','c24']){
    const c=conv(id)
    assert.equal(displayStatus(c),'已关闭',id)
    assert.match(c.timeline.at(-1).text,/客户确认解决 · 评分 5 星 · 自动结案/,id)
    assert.ok(c.timeline.some(m=>m.type==='customer'&&/评价 5 星/.test(m.text)),id)
    assert.match(chat(c),/客户确认解决 · 仅可查看/,id)
  }
})
checkAsync('基线冻结零调用：进入工作台与切换开关不调用模型，顾客新来信才实时 AI 自动回复并覆盖基线',async()=>{
  const flush=async(n=200)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.cid='c1';ui.mine=false;ui.queue='全部'
  let requests=0
  llmRequest=async()=>{requests++;return {ok:true,model:'mock-live',latency:30,usage:{total_tokens:60},content:JSON.stringify({intent:'容量核验',reply:'这款托特包内袋净尺寸 34 × 25 × 3 cm，对比带壳设备 32 × 23 × 2 cm，三边都留有余量。',evidence:'KB-103',next:'确认开口和边角',handoff:'无需接管'})}}
  queueLLM();queueLLM();await flush(60)
  assert.equal(requests,0);assert.equal(conv('c1').llm,undefined);assert.equal(db.aiLive,false)
  for(const id of ['c2','c3','c4','c5']){const c=conv(id);assert.equal(c.lastAuto.baseline,true,id);assert.equal(c.lastAuto.sig,llmSig(c),id);assert.equal(displayStatus(c),'AI 接待',id);assert.equal(c.unread,0,id)}
  db.autoReply=false;assert.equal(displayStatus(conv('c2')),'待接待');assert.equal(autoActive(conv('c2')),false);db.autoReply=true;assert.equal(displayStatus(conv('c2')),'AI 接待');await flush(60);assert.equal(requests,0)
  const c3=conv('c3'),msg='这个托特包放带壳 32 × 23 × 2 cm 的电脑稳妥吗？',ana=analyzeIncoming(c3,msg)
  assert.equal(ana.intent,'容量核验');assert.equal(ana.switch,false)
  applyIncoming(c3,{msg,custom:true,i:0,rating:5,analysis:ana})
  assert.equal(db.aiLive,true);assert.equal(displayStatus(c3),'AI 处理中');assert.equal(queueOf(c3),'AI 接待');assert.equal(needsHuman(c3),false);assert.equal(lastMessage(c3).type,'customer')
  ui.cid='c3';queueLLM();await flush(320)
  assert.equal(requests,1)
  assert.ok(c3.lastAuto&&!c3.lastAuto.baseline);assert.equal(c3.lastAuto.sig,llmSig(c3));assert.equal(c3.status,'AI 接待');assert.equal(c3.unread,0);assert.equal(displayStatus(c3),'AI 接待')
  assert.match(lastMessage(c3).source,/AI 自动回复 · DeepSeek mock-live · KB-103/);assert.equal(db.aiStats.auto,1);assert.equal(db.aiStats.tokens,60)
  assert.match(assistantCard(c3),/已自动回复/);assert.doesNotMatch(assistantCard(c3),/冻结自/);assert.doesNotMatch(assistantCard(c3),/插入回复/)
  for(const id of ['c2','c4','c5']){const c=conv(id);assert.equal(c.lastAuto.baseline,true,id);assert.equal(displayStatus(c),'AI 接待',id)}
  assert.equal(requests,1)
})
checkAsync('售后需拍板新来信：AI 先首响安抚并自动转交，关闭自动接待后 DeepSeek 仅按需生成建议',async()=>{
  const flush=async(n=320)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.cid='c1';ui.mine=false;ui.queue='全部'
  let requests=0
  llmRequest=async()=>{requests++;return {ok:true,model:'mock-flash',latency:20,usage:{total_tokens:50},content:JSON.stringify({intent:'换货换码',reply:'可以帮您申请换码，请确认只试穿过、未洗涤，并保留吊牌。',evidence:'KB-101',next:'核对库存',handoff:'无需接管'})}}
  queueLLM();await flush(60);assert.equal(requests,0);assert.equal(conv('c1').llm,undefined)
  const c1=conv('c1'),msg='想换码，换成黑色 L 码可以吗？',ana=analyzeIncoming(c1,msg)
  assert.equal(ana.intent,'换货换码');assert.equal(ana.switch,false)
  applyIncoming(c1,{msg,custom:true,i:0,rating:5,analysis:ana})
  assert.equal(db.aiLive,true);assert.equal(autoProcessable(c1),false);assert.equal(displayStatus(c1),'待接待')
  const route=aiRouteIncoming(c1,ana,{})
  assert.equal(route.mode,'handoff');assert.equal(route.to,'售后组');assert.equal(c1.status,'待接手');assert.equal(c1.transfer.to,'售后组');assert.equal(c1.transfer.auto,true);assert.equal(c1.owner,'')
  assert.equal(lastMessage(c1).type,'ai');assert.equal(lastMessage(c1).source,'AI 首轮接待 · 安抚与分流');assert.match(lastMessage(c1).text,/我已将诉求转交售后组核对库存后跟进/)
  assert.match(chat(c1),/AI 首轮接待 · 已识别为「换货换码」 · 自动转交售后组/)
  queueLLM();await flush();assert.equal(requests,0);assert.equal(c1.llm,undefined);assert.equal(c1.lastAuto,undefined)
  db=fresh();db.autoReply=false;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.cid='c1';requests=0
  const m2='想换码，换成黑色 L 码可以吗？',a2=analyzeIncoming(conv('c1'),m2)
  applyIncoming(conv('c1'),{msg:m2,custom:true,i:0,rating:5,analysis:a2})
  assert.equal(aiRouteIncoming(conv('c1'),a2,{}),null);assert.equal(autoProcessable(conv('c1')),false);assert.equal(displayStatus(conv('c1')),'待接待')
  queueLLM();await flush()
  assert.equal(requests,1);assert.ok(conv('c1').llm&&!conv('c1').llm.blocked&&conv('c1').llm.sig===llmSig(conv('c1')));assert.equal(conv('c1').lastAuto,undefined);assert.equal(lastMessage(conv('c1')).type,'customer')
  assert.match(assistantCard(conv('c1')),/DeepSeek 已生成/);assert.match(assistantCard(conv('c1')),/插入回复/)
  deskAction('regen','');await flush()
  assert.equal(requests,2);assert.ok(conv('c1').llm&&conv('c1').llm.sig===llmSig(conv('c1')));assert.match(assistantCard(conv('c1')),/DeepSeek 已生成/)
})
checkAsync('尺码数据变化后基线失效不自动调用模型，手动「DeepSeek 生成建议」按需生成 L 码建议',async()=>{
  const flush=async(n=320)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.cid='c2';ui.mine=false;ui.queue='全部'
  let requests=0
  llmRequest=async()=>{requests++;return {ok:true,model:'mock-flash',latency:20,usage:{total_tokens:50},content:JSON.stringify({intent:'尺码推荐',reply:'按净胸围 88cm 和 14cm 松量，M 码成衣胸围 98cm 偏合身，建议看 L 码，确认后帮您核对库存。',evidence:'KB-102',next:'确认松量并核对 L 码库存',handoff:'无需接管'})}}
  const c2=conv('c2');c2.activity=[88,14]
  assert.equal(autoActive(c2),false);assert.equal(displayStatus(c2),'待接待');assert.equal(lastMessage(c2).type,'ai')
  queueLLM();await flush(80);assert.equal(requests,0);assert.equal(db.aiStats.auto,0)
  assert.match(assistantCard(c2),/L 码|L码/);assert.match(assistantCard(c2),/DeepSeek 生成建议/)
  deskAction('regen','');await flush()
  assert.equal(requests,1);assert.ok(c2.llm&&!c2.llm.blocked&&c2.llm.sig===llmSig(c2));assert.equal(db.aiStats.auto,0)
  assert.match(assistantCard(c2),/DeepSeek 已生成/);assert.match(assistantCard(c2),/L 码|L码/);assert.equal(displayStatus(c2),'待接待')
})
checkAsync('实时 AI 预检拦截：未通过校验时由 AI 首响兜底并自动转交，不直接发送且不重复自动请求',async()=>{
  const flush=async(n=220)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.cid='c2';ui.mine=false;ui.queue='全部'
  let requests=0
  llmRequest=async()=>{requests++;return {ok:true,model:'mock-guard',latency:10,usage:{total_tokens:20},content:JSON.stringify({intent:'尺码推荐',reply:'这款一定合身，您放心买。',evidence:'KB-102',next:'下单',handoff:'无需接管'})}}
  const c2=conv('c2'),msg='我净胸围 88，想稍微宽松一点，穿什么码？',ana=analyzeIncoming(c2,msg)
  assert.equal(ana.intent,'尺码推荐');assert.equal(ana.switch,false)
  applyIncoming(c2,{msg,custom:true,i:0,rating:5,analysis:ana})
  assert.equal(displayStatus(c2),'AI 处理中');assert.equal(c2.unread,1)
  queueLLM();await flush()
  assert.equal(requests,2);assert.equal(c2.llm,undefined);assert.equal(c2.lastAuto&&c2.lastAuto.baseline,true)
  assert.equal(c2.status,'待接手');assert.equal(c2.transfer.to,'售后组');assert.equal(c2.transfer.auto,true);assert.equal(c2.unread,1);assert.equal(displayStatus(c2),'待接手');assert.equal(autoActive(c2),false)
  assert.equal(lastMessage(c2).type,'ai');assert.equal(lastMessage(c2).source,'AI 首轮接待 · 安抚与分流');assert.match(lastMessage(c2).text,/已转交售后组进一步核实后回复您/)
  assert.equal(db.aiStats.auto,0);assert.equal(db.aiStats.blocked,1);assert.equal(db.aiStats.retries,1);assert.equal(db.cs.filter(needsHuman).length,18)
  assert.ok(!c2.timeline.some(m=>m.type==='ai'&&m.source.includes('DeepSeek')))
  queueLLM();await flush(120);assert.equal(requests,2)
})
checkAsync('实时 AI 接口异常兜底：模型不可用时由 AI 首响安抚并自动转交，不重复请求',async()=>{
  const flush=async(n=200)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.cid='c4';ui.mine=false;ui.queue='全部'
  let requests=0
  llmRequest=async()=>{requests++;throw new Error('mock network down')}
  const c4=conv('c4'),msg='这套西装怎么搭配？想再买一条 300 元以内的裤子。',ana=analyzeIncoming(c4,msg)
  assert.equal(ana.intent,'搭配推荐');assert.equal(ana.switch,false)
  applyIncoming(c4,{msg,custom:true,i:0,rating:5,analysis:ana})
  assert.equal(displayStatus(c4),'AI 处理中')
  queueLLM();await flush()
  assert.equal(requests,1);assert.equal(c4.llm,undefined)
  assert.equal(c4.status,'待接手');assert.equal(c4.transfer.to,'售后组');assert.equal(c4.unread,1);assert.equal(displayStatus(c4),'待接手');assert.equal(autoActive(c4),false)
  assert.equal(lastMessage(c4).type,'ai');assert.equal(lastMessage(c4).source,'AI 首轮接待 · 安抚与分流');assert.match(lastMessage(c4).text,/已转交售后组进一步核实后回复您/)
  assert.equal(db.aiStats.auto,0);assert.equal(db.aiStats.blocked,0)
  queueLLM();await flush(120);assert.equal(requests,1)
})
checkAsync('AI 只读查询独立接待：物流停滞与进度催问实时回复，不转人工',async()=>{
  const flush=async(n=360)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.mine=false;ui.queue='全部'
  let requests=0,lastPrompt=''
  const replies=[
    {intent:'物流查询',reply:'亲，抱歉让您久等。您的订单 SW260610368 目前运输中，06-14 12:20 到达华东转运中心等待转运；物流协查 SH-312 处于待核实阶段，物流组正在向承运商核对回执，有进展会在这里同步。',evidence:'KB-118',next:'向承运商核对回执后同步客户',handoff:'无需接管'},
    {intent:'进度催问',reply:'您的寄修工单 SH-307 目前处于待验收阶段，仓库验收后我会继续跟进并同步结果。',evidence:'KB-113',next:'跟进仓库验收与回寄',handoff:'无需接管'}
  ]
  llmRequest=async(messages)=>{const i=requests++;lastPrompt=messages.at(-1).content;return {ok:true,model:'mock-flash',latency:40,usage:{total_tokens:80},content:JSON.stringify(replies[i])}}
  const c18=conv('c18'),msg18='物流两天没动了，快递怎么说？',ana18=analyzeIncoming(c18,msg18)
  assert.equal(ana18.intent,'物流查询');assert.equal(ana18.switch,false)
  applyIncoming(c18,{msg:msg18,custom:true,i:0,rating:5,analysis:ana18})
  assert.equal(autoProcessable(c18),true);assert.equal(displayStatus(c18),'AI 处理中');assert.equal(needsHuman(c18),false)
  const r18=aiRouteIncoming(c18,ana18,{});assert.equal(r18.mode,'auto');assert.equal(c18.transfer,undefined);assert.equal(c18.aiFirst,true)
  ui.cid='c18';queueLLM();await flush()
  assert.equal(requests,1);assert.match(lastPrompt,/订单轨迹：.*06-14 12:20 华东转运中心/);assert.match(lastPrompt,/SH-312 物流协查 状态 待核实/);assert.match(lastPrompt,/退货退款、价保需主管审批/)
  assert.equal(c18.lastAuto.baseline,undefined);assert.equal(c18.lastAuto.sig,llmSig(c18));assert.equal(c18.status,'AI 接待');assert.equal(c18.owner,'');assert.equal(c18.transfer,undefined);assert.equal(c18.unread,0)
  assert.equal(displayStatus(c18),'AI 接待');assert.equal(needsHuman(c18),false);assert.match(lastMessage(c18).source,/AI 自动回复 · DeepSeek mock-flash · KB-118/)
  assert.equal(c18.timeline.slice(-2).map(m=>m.type).join(','),'ai,system');assert.match(c18.timeline.at(-1).text,/只读查询\/解释/)
  assert.match(assistantCard(c18),/已自动回复/);assert.doesNotMatch(assistantCard(c18),/基线样例/);assert.match(assistantCard(c18),/KB-118/);assert.match(chat(c18),/只读查询\/解释/)
  assert.equal(db.aiStats.auto,1);assert.equal(db.aiStats.tokens,80)
  const c13=conv('c13'),msg13='寄修到哪一步了？',ana13=analyzeIncoming(c13,msg13)
  assert.equal(ana13.intent,'进度催问')
  applyIncoming(c13,{msg:msg13,custom:true,i:0,rating:5,analysis:ana13})
  assert.equal(c13.owner,'王敏');assert.equal(autoProcessable(c13),true);assert.equal(displayStatus(c13),'AI 处理中')
  const r13=aiRouteIncoming(c13,ana13,{});assert.equal(r13.mode,'auto');assert.equal(c13.transfer,undefined)
  ui.cid='c13';queueLLM();await flush()
  assert.equal(requests,2);assert.match(lastPrompt,/SH-307 寄修 状态 待验收/);assert.match(lastPrompt,/订单轨迹：/)
  assert.equal(c13.lastAuto.sig,llmSig(c13));assert.equal(c13.status,'AI 接待');assert.equal(c13.owner,'');assert.equal(c13.transfer,undefined);assert.equal(c13.unread,0);assert.equal(needsHuman(c13),false)
  assert.match(lastMessage(c13).source,/AI 自动回复 · DeepSeek mock-flash · KB-113/);assert.equal(db.aiStats.auto,2);assert.equal(requests,2)
})
checkAsync('AI 首轮分流：退款/价保需主管拍板，投诉先安抚升主管，客户要求人工自动转交，均不自动发送',async()=>{
  const flush=async(n=80)=>{for(let i=0;i<n;i++)await Promise.resolve()}
  let requests=0
  llmRequest=async()=>{requests++;return {ok:true,model:'mock',latency:10,usage:{total_tokens:10},content:JSON.stringify({intent:'换货换码',reply:'可以帮您申请换码。',evidence:'KB-101',next:'核对',handoff:'无需接管'})}}
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  ui.page='desk';ui.mine=false;ui.queue='全部'
  const c1=conv('c1'),m1='我要退货退款',a1=analyzeIncoming(c1,m1)
  assert.equal(a1.intent,'退货退款')
  applyIncoming(c1,{msg:m1,custom:true,i:0,rating:5,analysis:a1})
  const r1=aiRouteIncoming(c1,a1,{});assert.equal(r1.mode,'handoff');assert.equal(r1.to,'主管李静')
  assert.equal(c1.status,'待接手');assert.equal(c1.owner,'');assert.equal(c1.transfer.to,'主管李静');assert.equal(c1.transfer.auto,true);assert.equal(displayStatus(c1),'待接手');assert.equal(needsHuman(c1),true)
  assert.equal(lastMessage(c1).type,'ai');assert.equal(lastMessage(c1).source,'AI 首轮接待 · 安抚与分流');assert.match(lastMessage(c1).text,/可退余额 ¥229\.00/);assert.match(lastMessage(c1).text,/主管审核/);assert.match(lastMessage(c1).text,/转交主管李静跟进/)
  assert.doesNotMatch(lastMessage(c1).text,/已退款|退款成功|已到账/);assert.equal(c1.lastAuto,undefined);assert.equal(c1.llm,undefined);assert.equal(db.aiStats.auto,0)
  assert.ok(c1.timeline.some(m=>m.type==='system'&&/自动转交主管李静/.test(m.text)))
  assert.ok(tasks().some(x=>x.type==='待接手'&&x.id==='c1'&&/主管李静/.test(x.reason)))
  ui.cid='c1';queueLLM();await flush();assert.equal(requests,0)

  const c6=conv('c6'),m6='我要投诉，问题一直没解决',a6=analyzeIncoming(c6,m6)
  assert.equal(a6.intent,'不满升级')
  applyIncoming(c6,{msg:m6,custom:true,i:0,rating:1,analysis:a6})
  const r6=aiRouteIncoming(c6,a6,{});assert.equal(r6.mode,'handoff');assert.equal(r6.to,'主管李静')
  assert.equal(c6.status,'待接手');assert.equal(c6.owner,'');assert.equal(c6.transfer.to,'主管李静');assert.equal(displayStatus(c6),'待接手');assert.equal(needsHuman(c6),true)
  assert.match(lastMessage(c6).text,/很抱歉给您带来不便/);assert.match(lastMessage(c6).text,/已优先转交主管李静处理/);assert.equal(lastMessage(c6).source,'AI 首轮接待 · 安抚与分流')
  assert.ok(c6.timeline.some(m=>m.type==='system'&&/已识别为「不满升级」.*自动转交主管李静/.test(m.text)))
  ui.cid='c6';queueLLM();await flush();assert.equal(requests,0)

  const c7=conv('c7'),m7='今天便宜了，我要价保',a7=analyzeIncoming(c7,m7)
  assert.equal(a7.intent,'价保')
  applyIncoming(c7,{msg:m7,custom:true,i:0,rating:5,analysis:a7})
  const r7=aiRouteIncoming(c7,a7,{});assert.equal(r7.mode,'handoff');assert.equal(r7.to,'主管李静')
  assert.equal(c7.status,'待接手');assert.equal(c7.owner,'');assert.equal(c7.transfer.to,'主管李静');assert.match(lastMessage(c7).text,/价差 ¥50\.00/);assert.match(lastMessage(c7).text,/价保需主管审核/);assert.equal(c7.lastAuto,undefined)
  ui.cid='c7';queueLLM();await flush();assert.equal(requests,0)

  const c9=conv('c9'),m9='请帮我转人工客服。',a9=analyzeIncoming(c9,m9)
  assert.equal(a9.intent,'请求人工')
  applyIncoming(c9,{msg:m9,custom:true,i:0,rating:5,analysis:a9})
  const r9=aiRouteIncoming(c9,a9,{});assert.equal(r9.mode,'handoff');assert.equal(r9.to,'售后组')
  assert.equal(c9.status,'待接手');assert.equal(c9.owner,'');assert.equal(c9.transfer.to,'售后组');assert.match(lastMessage(c9).text,/已为您转接售后组/);assert.match(lastMessage(c9).text,/SH-303/);assert.equal(c9.lastAuto,undefined)
  assert.equal(db.aiStats.auto,0);assert.equal(requests,0)
})
check('服务看板 AI 首轮漏斗：进行中 22 条全部 AI 首轮接待，5 条独立接待、17 条转人工，关闭开关同步变化',()=>{
  db=fresh();db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  assert.equal(aiReplied(conv('c2')),true);assert.equal(aiReplied(conv('c18')),true);assert.equal(aiReplied(conv('c1')),false)
  let h=board()
  assert.match(h,/AI 协作 · 首轮漏斗与护栏/);assert.match(h,/AI 首轮接待覆盖/)
  assert.match(h,/<strong>100%<\/strong><small>进行中 22 条 · AI 首轮已接待 22\/22<\/small>/)
  assert.match(h,/<strong>5<\/strong><small>基线样例 5 · 实时生成 0<\/small>/)
  assert.match(h,/<strong>17<\/strong><small>人工接待 16 · 待人工确认 1<\/small>/)
  assert.match(h,/<strong>0 \/ 0<\/strong><small>发送前规则护栏 · 低风险售前自理 100%（4\/4）<\/small>/)
  assert.match(h,/<strong>5\/5<\/strong><small>模型 \/ 基线样例 \+ 知识编号<\/small>/)
  const c2=conv('c2')
  autoSendReply(c2,{sig:llmSig(c2),reply:'按净胸围 88cm 和 10cm 松量，建议先比较 M 码（成衣胸围 98cm）。',intent:'尺码推荐',missing:'已核实',evidence:'KB-102',next:'确认',handoff:'无需接管',model:'mock',latency:100,usage:{total_tokens:200},retries:0,at:1})
  db.aiStats.blocked=1;db.aiStats.retries=2
  h=board()
  assert.match(h,/<strong>5<\/strong><small>基线样例 4 · 实时生成 1 · 实时平均 100 ms<\/small>/)
  assert.match(h,/<strong>17<\/strong><small>人工接待 16 · 待人工确认 1<\/small>/)
  assert.match(h,/<strong>1 \/ 2<\/strong><small>发送前规则护栏 · 低风险售前自理 100%（4\/4）<\/small>/);assert.match(h,/<strong>5\/5<\/strong>/)
  db.autoReply=false;h=board()
  assert.match(h,/<strong>0<\/strong><small>基线样例 0 · 实时生成 0<\/small>/)
  assert.match(h,/<strong>22<\/strong><small>人工接待 16 · 待人工确认 6<\/small>/)
  assert.match(h,/<strong>1 \/ 2<\/strong><small>发送前规则护栏 · 低风险售前自理 0%（0\/4）<\/small>/);assert.match(h,/<strong>0\/0<\/strong><small>模型 \/ 基线样例 \+ 知识编号<\/small>/)
  assert.match(h,/<strong>100%<\/strong><small>进行中 22 条 · AI 首轮已接待 22\/22<\/small>/)
  db.autoReply=true
})
check('我的待办与角色视角：按当前身份统计我的会话并支持只看我的筛选',()=>{
  db.autoReply=true;db.online=true;llmState.online=true;llmCfg.enabled=true
  db.role='客服坐席';ui.mine=false;ui.queue='全部';ui.qs='';ui.cid='c1'
  assert.equal(who(),'王敏');assert.equal(myWork(conv('c1')),true);assert.equal(myWork(conv('c6')),true)
  const li=db.cs.find(c=>c.owner==='李静'&&!closed(c));assert.ok(li);assert.equal(myWork(li),false)
  assert.equal(db.cs.filter(myWork).length,16);assert.equal(db.cs.filter(needsHuman).length,17)
  ui.mine=true;let h=conversationList()
  assert.match(h,/我的 16/);assert.match(h,/我的待办 · 16 条会话/);assert.ok(!h.includes(`data-id="${li.id}"`));assert.ok(h.includes('data-id="c1"'))
  ui.mine=false;h=conversationList();assert.ok(h.includes(`data-id="${li.id}"`));assert.match(h,/进行中/)
  db.role='客服主管';ui.mine=true;ui.cid='c1';h=conversationList()
  assert.equal(db.cs.filter(myWork).length,2);assert.equal(myWork(li),true);assert.match(h,/我的待办 · 2 条会话/)
  db.role='AI 产品经理';ui.mine=true;h=conversationList();assert.equal(db.cs.filter(myWork).length,0);assert.match(h,/我的待办 · 0 条会话/)
  ui.mine=false;ui.cid='c1';db.role='客服坐席'
  assert.match(board(),/当前身份 <b>王敏<\/b> · 我的待办 <b>16<\/b> 会话 · 团队需人工处理 <b>17<\/b> 会话/)
})
check('启动修复：清理持久化中的临时 llmPending 并补齐 AI 统计与实时开关结构',()=>{
  const c=conv('c2');c.llmPending='stale-sig';db.aiStats=undefined;db.aiLive=undefined;repairDB()
  assert.equal(c.llmPending,undefined);assert.ok(db.aiStats);assert.equal(db.aiStats.auto,0);assert.equal(db.aiStats.blocked,0);assert.equal(db.aiStats.retries,0);assert.equal(db.aiLive,false)
})
