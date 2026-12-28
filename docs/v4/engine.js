const flows={
  换货:['待取件','退回在途','待验收','待出库','待签收'],
  错发补正:['待取件','退回在途','待验收','待出库','待签收'],
  退货退款:['待取件','退回在途','待验收','待退款'],
  寄修:['待取件','退回在途','待验收','维修中','待出库','待签收'],
  补发配件:['待出库','待签收'],价保:['待退款'],物流协查:['待核实']
}
const route=t=>['待审核',...flows[t.type],'已完成']
const reviewing=t=>t.status==='待审核'
const stageSla={待审核:120,待补证:120,验收异常:240,待取件:1440,退回在途:2880,待验收:1440,维修中:2880,待出库:1440,待签收:2880,待退款:1440,待核实:1440}
const stageOwner={待审核:'客服主管',待补证:'客服坐席',验收异常:'客服主管',待取件:'售后组',退回在途:'客户',待验收:'仓储组',维修中:'售后组',待出库:'仓储组',待签收:'物流组',待退款:'财务组',待核实:'物流组'}
const stageNext={待审核:'主管审核方案',待补证:'补证后重新送审',验收异常:'主管复核并重验',待取件:'预约取件并登记退回运单',退回在途:'仓库签收入库',待验收:'仓库验收并记录处置',维修中:'登记维修结果',待出库:'登记出库运单',待签收:'确认客户签收',待退款:'登记退款流水',待核实:'以承运商回执核实'}
const remain=t=>{
  if(!['待审核','待补证','验收异常'].includes(t.status)&&!openTicket(t))return Infinity
  if(['待审核','待补证','验收异常'].includes(t.status))return t.due-db.time
  return (t.stageAt??0)+(stageSla[t.status]||0)-db.time
}
const notifyRemain=t=>t.notice&&!t.notified?(t.completedAt??0)+240-db.time:Infinity
const refunds=t=>['退货退款','价保'].includes(t.type)
const product=id=>db.products.find(p=>p.id===Number(id))
const restrictedPlans=['寄修','补发配件']
const plansFor=pid=>Object.keys(flows).filter(t=>!restrictedPlans.includes(t)||product(pid)?.category==='箱包')
const lineOf=(c,pid=c.pid)=>c.order.lines.find(l=>l.pid===pid)
const variant=sku=>db.products.flatMap(p=>p.variants).find(v=>v.sku===sku)
const held=sku=>db.ts.filter(t=>t.lock===sku).length
const available=v=>v.stock-held(v.sku)
const selected=c=>variant(lineOf(c).sku)
const priceDrop=c=>c.k===7?5000:0
function balance(c,pid=c.pid){
  if(c.pre)return 0
  const l=lineOf(c,pid)
  return l.paid-l.refunded-related(c).filter(t=>t.pid===pid&&refunds(t)&&openTicket(t)).reduce((n,t)=>n+t.cents,0)
}
function initialState(seed){
  for(const [i,c] of seed.cs.entries()){
    if(!c.stage)continue
    const l=c.order.lines[0],p=seed.products[c.pid-1],type=c.plan,status=c.stage
    const target=type==='换货'?p.variants[2].sku:type==='错发补正'?l.sku:''
    const t={id:'SH-'+seed.seq++,cid:c.id,pid:c.pid,order:c.order.no,owner:c.owner,type,status,reason:c.suggestion.intent,kb:c.suggestion.kb,
      version:'v1',source:l.sku,target,cents:type==='价保'?priceDrop(c):type==='退货退款'?l.paid:0,proof:status==='待补证'?'':c.prev+' · 平台记录已核对',due:i===6?-26:i===8?18:100+i,stageAt:0,trace:[]}
    const path=route(t),idx=path.indexOf(status==='验收异常'?'待验收':status)
    t.trace.push({t:'06-16',x:'平台申请 · '+t.reason})
    for(const step of path.slice(0,idx))t.trace.push({t:'06-16',x:step+' · 已处理'})
    if(idx>0)t.approvedBy='李静'
    if(idx>path.indexOf('待取件')&&path.includes('待取件'))t.inbound='RT'+t.id.slice(3)
    if(status==='验收异常')t.exception='吊牌与原记录不一致'
    if(status!=='已完成'&&status!=='已驳回')t.lock=target
    if(status==='待签收'||status==='已完成'&&target)t.outbound='SF900'+i
    if(idx>path.indexOf('待验收')&&['换货','退货退款','错发补正'].includes(type)&&path.includes('待验收')){
      if([8,14,15,16].includes(c.k))t.quarantine=true
      else{t.restocked=true;const back=seed.products[c.pid-1].variants.find(v=>v.sku===l.sku);if(back)back.stock++}
    }
    if(status==='已完成'){
      if(target)l.sku=target
      l.refunded=t.cents;t.notified=true;t.ref='RC'+i
      c.order.status=target?'换货已签收':'退款完成'
    }
    c.order.nodes.unshift({t:'06-16',x:type+' · '+status})
    seed.ts.push(t)
  }
  return seed
}
function requestTicket(c,type,pid,target,reason,proof){
  const l=lineOf(c,pid)
  if(!l||!flows[type]||c.pre||closed(c)||c.transfer||pm()||!db.online)return '请先以在线客服身份打开有效订单'
  if(!plansFor(pid).includes(type))return `${product(pid)?.name||'该商品'}为${product(pid)?.category||'其他'}类目，不支持「${type}」`
  if(!reason||!proof)return '请补全诉求和核验记录'
  if(related(c).some(t=>t.pid===pid&&(openTicket(t)||t.notice&&!t.notified)))return '同一商品已有待处理工单，请先处理原单'
  if(c.order.status==='待出库'||(c.order.status==='运输中')!==(type==='物流协查'))return '当前物流状态不支持此方案'
  if(balance(c,pid)<=0)return '该商品的可退余额已用完'
  if(['换货','退货退款'].includes(type)&&![8,14,15,16].includes(c.k)&&db.time>(c.order.signedAt!=null?c.order.signedAt+7*1440:c.k===7?7*1440-318:5*1440-303))return '普通退换已超过本店演示时效，请转人工核查质量或平台例外'
  if(type==='价保'&&(!priceDrop(c)||l.refunded||db.time>6*1440-238))return '无有效价差、已补差或超出本店价保期限'
  if(type==='换货'&&(!product(pid).variants.some(v=>v.sku===target)||target===l.sku))return '请选同款的其他规格'
  if(type==='错发补正')target=l.sku
  if(!['换货','错发补正'].includes(type))target=''
  if(target&&available(variant(target))<1)return '目标规格缺货，请换其他规格，或与客户确认退货'
  if(db.fail){consumeFailure();return '模拟建单失败，记录已保留，请重试'}
  const cents=type==='价保'?priceDrop(c):type==='退货退款'?balance(c,pid):0
  const kb=kbNo(({换货:1,价保:7,补发配件:9,寄修:13,错发补正:14,物流协查:18})[type]||([8,10,11,12,15,16].includes(c.k)?c.k:21))
  const t={id:'SH-'+db.seq++,cid:c.id,pid,order:c.order.no,type,reason,source:l.sku,target,lock:target,proof,kb,version:doc(kb).ver,cents,owner:who(),status:'待审核',due:db.time+120,stageAt:db.time,trace:[]}
  db.ts.unshift(t);take(c);c.confirmed=false;c.used=true;delete c.followup
  if(c.incoming)c.incoming.switch=false
  syncTicket(t,'客户确认 · '+type+(target?' · 锁定 '+target:''))
  if(autoMode()&&!refunds(t))autoDrive(t)
  return t
}
function syncTicket(t,note,actor=who()){
  const c=conv(t.cid),text=t.id+' · '+note+' → '+t.status
  t.trace.push({t:clock(),x:actor+' · '+note})
  c.order.nodes.unshift({t:clock(),x:t.type+' · '+t.status})
  c.confirmed=false;delete c.followup
  if(c.draft)c.outdated=true
  eventLine(c,text);log(text)
}
const autoMode=()=>db.autoMode!==false
const aiAutoReply=()=>db.autoReply!==false
const autoRef=t=>'AUTO-'+(t.id.split('-')[1]||'')+'-'+({待取件:'PK',退回在途:'IN',待验收:'QC',维修中:'RP',待出库:'OUT',待签收:'SG',待退款:'RF',待核实:'DL'}[t.status]||'OK')
function autoDrive(t){
  if(!autoMode())return ''
  for(let i=0;i<12&&openTicket(t);i++){
    const state=t.status
    if(state==='待审核'){
      if(refunds(t))break
      if(advanceTicket(t,'通过','规则自动审核 · 标准方案',true))break
    }else if(route(t).includes(state)){
      if(advanceTicket(t,'通过','自动回执 '+autoRef(t),true))break
    }else break
  }
  if(t.status==='已完成'&&t.notice&&!t.notified)autoNotify(t)
  return ''
}
function autoNotify(t){
  const c=conv(t.cid)
  if(!t.notice||t.notified||closed(c)||c.transfer)return false
  t.notified=true;t.trace.push({t:clock(),x:'规则引擎 · 客户通知已自动发送'})
  c.timeline.push({type:'agent',name:'AI 自动通知',time:clock(),text:t.notice,source:t.id+' · 自动通知'})
  c.prev=t.notice;c.updated=db.time;c.used=true;delete c.followup;c.confirmed=false
  eventLine(c,t.id+' · 客户通知已自动发送');log(t.id+' · 自动通知客户')
  return true
}
function advanceTicket(t,op,ref,auto=false){
  const c=conv(t.cid),l=lineOf(c,t.pid),state=t.status
  if(!openTicket(t)||pm()||!ref)return '请填写有效的处理凭证或原因'
  if(!auto&&!supervisor()&&!(state==='待补证'&&op==='补证'))return '请由主管操作'
  const path=route(t)
  let next=path[path.indexOf(state)+1]
  if(op==='退回补证'&&reviewing(t)){next='待补证';t.due=db.time+120}
  else if(op==='补证'&&state==='待补证'){t.proof=ref;next='待审核';t.due=db.time+120}
  else if(op==='驳回'&&['待审核','待补证','待取件'].includes(state)){next='已驳回';t.lock='';c.follow=db.time+15;c.status='待跟进';c.outcome='驳回回访'}
  else if(op==='验收异常'&&state==='待验收'){next='验收异常';t.exception=ref;t.due=db.time+240}
  else if(op==='复核'&&state==='验收异常'){next='待验收';t.exception=''}
  else if(op==='通过'&&path.includes(state)){
    if(state==='待审核'){
      if(doc(t.kb).ver!==t.version)return '关联政策有更新，请先同步新版本'
      if(t.target&&t.lock!==t.target)return '未锁定目标库存'
      t.approvedBy=auto?'规则引擎':who()
    }
    if(state==='待取件')t.inbound=ref
    if(state==='待验收'&&['换货','退货退款','错发补正'].includes(t.type)){
      if([8,14,15,16].includes(c.k))t.quarantine=true
      else{variant(l.sku).stock++;t.restocked=true}
    }
    if(state==='待出库'){
      if(t.target){
        if(t.lock!==t.target||variant(t.target).stock<1)return '缺少库存，请人工核对'
        variant(t.target).stock--;t.lock=''
      }
      t.outbound=ref
    }
    if(state==='待签收'&&t.target)l.sku=t.target
    if(state==='待退款'){
      if(t.cents<=0||t.cents+l.refunded>l.paid)return '退款超过行实付'
      l.refunded+=t.cents
    }
    if(state==='待核实'){c.order.status='已签收';c.order.signedAt=db.time}
  }else return '当前阶段不支持该操作'
  t.status=next;t.failed=false;t.stageAt=db.time
  if(next==='已完成'){
    t.completedAt=db.time
    t.ref=ref
    const msg=refunds(t)?`${t.type} ${money(t.cents)} 已处理，流水号 ${ref}，到账以支付渠道为准。`:t.outbound?`${t.type}包裹 ${t.outbound} 显示已签收。`:`物流协查回执为「${ref}」。`
    t.notice=`您好，订单尾号 ${t.order.slice(-4)} 的${product(t.pid).name}，${msg}请问问题解决了吗？`
    if(t.type==='退货退款'&&c.order.lines.every(x=>x.paid===x.refunded))c.order.status='退款完成'
    else if(t.type==='换货')c.order.status='换货已签收'
  }
  syncTicket(t,state+' · '+op+' · '+ref,auto?'规则引擎':who())
  if(autoMode()&&!auto&&op==='通过'&&state==='待审核'&&refunds(t))autoDrive(t)
  return ''
}
function expireTickets(){
  let released=0
  for(const t of db.ts){
    if(t.status!=='待补证'||!t.lock||remain(t)>0)continue
    t.lock='';t.status='已驳回';t.expired=true
    const c=conv(t.cid);c.follow=db.time+15;c.status='待跟进';c.outcome='补证超时回访'
    syncTicket(t,'补证超时 · 自动释放目标库存')
    released++
  }
  return released
}
