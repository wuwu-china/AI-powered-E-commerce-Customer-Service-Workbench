const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const read=f=>fs.readFileSync(require('node:path').join(__dirname,f),'utf8')
const modules=['data','icons','engine','core','stock','desk','tickets','quality','board']
const script=modules.map(n=>read(n+'.js')).join('\n')
function check(name,run){
  test(name,()=>vm.runInNewContext(script+`
    const approve=(t,op='通过')=>assert.equal(advanceTicket(t,op,'凭证'+t.id),'')
    const changeSize=(c=conv('c1'),idx=2)=>requestTicket(c,'换货',1,product(1).variants[idx].sku,'腰围偏小','未洗，有吊牌')
    ;(${run})()
  `,{assert,structuredClone,document:{querySelector:()=>null}}))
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
test('V3 本地数据隔离且单文件资源完整',()=>{
  const html=read('../拾味时尚客服-v3.html')
  assert.match(html,/shiwei:fashion:v3/);assert.doesNotMatch(html,/<script src|<link rel="stylesheet"|url\((atlas|products)\.png\)|shiwei:desk:v2/)
  assert.equal(html.match(/data:image\/png;base64,/g).length,2)
  for(const n of [...modules,'app'])assert.ok(html.includes(read(n+'.js')),n)
})
