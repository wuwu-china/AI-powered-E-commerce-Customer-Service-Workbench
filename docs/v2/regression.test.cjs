const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8')
const logic=['data','core','desk','tickets','quality','board'].map(name=>read(name+'.js')).join('\n')
function check(title,code){
  test(title,()=>vm.runInNewContext(logic+'\n'+code,{assert,structuredClone,document:{querySelector:()=>null}}))
}
check('所有工单与订单和客户一致，待审与逾期独立计算',`
  assert.equal(new Set(db.ts.map(t=>t.id)).size,db.ts.length)
  for(const t of db.ts){
    const c=conv(t.cid)
    assert.equal(c.order.no,t.order)
    assert.equal(c.name,t.customer)
    assert.ok(t.cents<=c.order.paid)
  }
  assert.equal(db.ts.filter(reviewing).length,5)
  assert.equal(tasks().filter(x=>x.type==='审批超时').length,2)
  assert.equal(remain(ticket('SH-2406-0173')),-41)
  db.time+=34
  assert.equal(tasks().filter(x=>x.type==='审批超时').length,3)
`)
check('在办退款占用余额，补发不占用，驳回释放额度',`
  assert.equal(balance(conv('c1')),0)
  ticket('SH-2406-0181').status='已驳回'
  assert.equal(balance(conv('c1')),15980)
  assert.equal(balance(conv('c3')),6380)
  assert.equal(balance(conv('c2')),3420)
`)
check('原承诺、无凭证日期、低置信度原文均被拦截，可安全询问',`
  const c=conv('c1'),f=conv('c6')
  assert.ok(guard(c,'已同步给品控'))
  assert.ok(guard(c,'同意退款并补发一袋'))
  assert.ok(guard(f,answer(f)))
  assert.ok(guard(f,'保质期 12 个月'))
  assert.equal(guard(f,'请提供批次照片'),'')
  for(const item of db.cs.filter(x=>!closed(x)&&score(x)>=.6))assert.equal(guard(item,answer(item)),'',item.id)
  c.low=true
  assert.ok(guard(c,answer(c)))
`)
check('无回执不能承诺补发，完成后只允许本单确切回执',`
  const t=ticket('SH-2406-0173'),msg='已补发一袋'
  t.notice=msg
  assert.ok(guard(conv('c3'),msg))
  t.status='已完成'
  assert.equal(guard(conv('c3'),msg),'')
  assert.ok(guard(conv('c1'),msg))
`)
check('知识禁用说明不误报，删除关键条款或新增越权断言不通过',`
  for(const d of db.docs)assert.ok(checkKnowledge(d,d.text).tests.every(x=>x.ok),d.id)
  const d=doc('KB-104')
  for(const text of [d.text.replaceAll('品控',''),d.text+'。绝对安全'])assert.ok(checkKnowledge(d,text).tests.some(x=>!x.ok))
`)
check('只检索渠道已生效的知识，本轮引用优先，忽略候选稿',`
  const c=conv('c2')
  assert.equal(findSources(c)[0].id,c.suggestion.kb)
  assert.ok(findSources(c).every(d=>d.platforms.includes(c.channel)))
  ui.lookupText=' KB-311 '
  assert.equal(findSources(c).length,0)
  ui.lookupText=' kb-104 '
  assert.equal(findSources(c)[0].id,'KB-104')
  doc('KB-104').draft='尚未发布的内部文本'
  ui.lookupText='尚未发布的内部文本'
  assert.equal(findSources(c).length,0)
`)
check('队列预览同步最新消息，内部事件不覆盖，草稿按会话隔离且转义',`
  const c=conv('c1')
  assert.equal(lastMessage(c).time,'14:04')
  const before=previewText(c)
  eventLine(c,'内部事件')
  assert.equal(previewText(c),before)
  c.draft='<i>本单草稿</i>'
  assert.match(previewText(c),/&lt;i&gt;/)
  assert.doesNotMatch(previewText(conv('c2')),/本单草稿/)
  c.draft=''
  assert.equal(previewText(c),before)
`)
check('最新与久候排序忽略内部事件，跨天时间正确，已回复对话排在等待者之后',`
  const a=conv('c1'),b=conv('c3')
  assert.ok(queueOrder(a,b)<0)
  ui.oldest=true
  assert.ok(queueOrder(a,b)>0)
  eventLine(b,'已分派')
  assert.ok(queueOrder(a,b)>0)
  b.timeline.push({type:'agent',time:'10:25',text:'您好'})
  assert.ok(queueOrder(a,b)<0)
  b.timeline.push({type:'customer',time:'+1天 01:00',text:'还在吗'})
  assert.equal(messageMinutes(b),1500)
  assert.ok(queueOrder(a,b)<0)
`)
test('交付 HTML 不依赖本地服务或远程资源',()=>{
  const html=read('../拾味客服-v2.html')
  assert.match(html,/<title>拾味 · 智能客服工作台/)
  assert.doesNotMatch(html,/<script src|<link rel="stylesheet"|url\(atlas\.png\)/)
  assert.ok(html.includes('data:image/png;base64,'))
  for(const name of ['data','icons','core','desk','tickets','quality','board','app'])assert.ok(html.includes(read(name+'.js')))
})
