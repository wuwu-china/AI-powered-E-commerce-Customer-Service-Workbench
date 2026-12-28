'use strict'
const $=s=>document.querySelector(s), dialog=$('#dialog'), app=$('#app')
const key='gewai:fashion:v4.3'
const roles={'客服坐席':'王敏','客服主管':'李静','AI 产品经理':'陈露'}
const pages={desk:['工作台','MessagesSquare'],tickets:['售后工单','ClipboardList'],stock:['商品库','PackageCheck'],kb:['知识库','BookOpen'],quality:['AI 质检','ScanLine'],board:['服务看板','ChartNoAxesCombined']}
const actions={}, register=obj=>Object.assign(actions,obj)
function fresh(){const d=initialState(structuredClone(SEED));return db&&typeof sealBaseline==='function'?sealBaseline(d):d}
let db
try{db=JSON.parse(localStorage.getItem(key))}catch{}
db??=fresh()
function repairDB(){
  for(const c of db.cs||[])if(c.llmPending!==undefined)delete c.llmPending
  if(!db.aiStats)db.aiStats={auto:0,blocked:0,retries:0,latency:0,tokens:0}
  if(db.aiLive===undefined)db.aiLive=false
}
repairDB()
const ui={page:'desk',cid:'c1',tid:'',pid:1,ps:'',dept:'全部',kid:'KB-101',sid:1,queue:'全部',oldest:false,mine:false,filter:'全部',cat:'全部',qs:'',ts:'',ks:'',sample:'全部',range:'7d',task:'全部',panel:false,side:'客户资料',lookupText:''}
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const icon=(name,size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||''}</svg>`
const pic=(i,size=38)=>`<span class="pic" style="--size:${size}px;background-position:${i%5*25}% ${Math.floor(i/5)*25}%"></span>`
const btn=(a,label,cls='',ic='',id='',attr='')=>`<button type="button" class="${cls}" data-act="${a}" data-id="${esc(id)}" ${attr}>${ic?icon(ic):''}${label}</button>`
const tool=(a,title,ic,id='')=>btn(a,'','tool',ic,id,`aria-label="${title}" title="${title}"`)
const badge=(s,style='')=>`<span class="badge ${style}">${esc(s)}</span>`
const empty=s=>`<div class="empty">${icon('Inbox',32)}<p>${esc(s)}</p></div>`
const tabs=(a,arr,current)=>`<div class="tabs">${arr.map(x=>btn(a,x,x===current?'active':'','',x,`aria-pressed="${x===current}"`)).join('')}</div>`
const search=(name,placeholder)=>`<label class="search">${icon('Search')}<input type="search" data-find="${name}" aria-label="${placeholder}" placeholder="${placeholder}" value="${esc(ui[name])}">${name==='lookupText'?'':'<kbd>/</kbd>'}</label>`
const field=(k,v)=>`<div class="field"><span>${k}</span><span>${v}</span></div>`
const input=(id,label,value='',placeholder='',attr='')=>`<label>${label}<input id="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${attr}></label>`
const area=(id,label,value='',rows=3)=>`<label>${label}<textarea id="${id}" rows="${rows}">${esc(value)}</textarea></label>`
const select=(id,label,opts,val)=>`<label>${label}<select id="${id}">${opts.map(o=>`<option ${val===o?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`
const check=(id,label,attr='')=>`<label class="check"><input type="checkbox" id="${id}" ${attr}>${esc(label)}</label>`
const value=id=>$('#'+id)?.value.trim()||''
const money=n=>'¥'+(n/100).toFixed(2), who=()=>roles[db.role], supervisor=()=>db.role==='客服主管', pm=()=>db.role==='AI 产品经理'
const conv=id=>db.cs.find(c=>c.id===id), doc=id=>db.docs.find(d=>d.id===id), ticket=id=>db.ts.find(t=>t.id===id)
const openTicket=t=>!['已完成','已驳回'].includes(t.status)
const related=c=>db.ts.filter(t=>t.cid===c.id)
const closed=c=>c.status==='已关闭'
const pad=n=>String(n).padStart(2,'0')
function clock(offset=0){
  let m=918+db.time+offset
  return (m>=1440?`+${Math.floor(m/1440)}天 `:'')+pad(Math.floor(m/60)%24)+':'+pad(m%60)
}
function log(text){db.log.unshift({name:who(),role:db.role,time:clock(),text})}
function eventLine(c,text){c.timeline.push({type:'system',text,time:clock()});c.updated=db.time}
let timeout
function toast(text){
  clearTimeout(timeout);$('#toast').textContent=text
  timeout=setTimeout(()=>$('#toast').textContent='',3500)
}
function save(){
  try{localStorage.setItem(key,JSON.stringify(db))}
  catch{toast('浏览器存储不可用，刷新后将丢失本次改动')}
}
function error(text){
  if(dialog.open){$('#error').textContent=text;$('#error').scrollIntoView({block:'nearest'})}
  else toast(text)
  return false
}
function modal(title,body,label,submit,wide=false){
  clearTimeout(timeout);$('#toast').textContent=''
  dialog.className=wide?'wide':''
  dialog.innerHTML=`<form><header><h2 id="modalTitle">${title}</h2>${tool('cancel','关闭','X')}</header><div class="formBody">${body}<div id="error" role="alert"></div></div>${label?`<footer>${btn('cancel','取消')}<button class="primary">${label}</button></footer>`:''}</form>`
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();if(label)submit()}
  if(!dialog.open)dialog.showModal()
  dialog.querySelector('.formBody').scrollTop=0
}
function finish(msg){
  dialog.close();render();if(msg)toast(msg)
}
function confirmStep(title,body,label,fn){modal(title,`<p>${body}</p>`,label,fn)}
function consumeFailure(){
  if(!db.fail)return false
  db.fail=false;save();error('模拟服务暂时不可用，内容已保留，请重试。');return true
}
function navigate(page,id='',replace=false){
  if(!Object.hasOwn(pages,page))page='desk'
  if(id&&({desk:conv,tickets:ticket,stock:product,kb:doc,quality:id=>db.samples.find(x=>x.id===Number(id))}[page])?.(id)==null){
    dialog.close();app.innerHTML=`<main class="empty" style="grid-column:1/-1">记录不存在，无法打开目标。${btn('page','返回工作台','primary','','desk')}</main>`;return
  }
  dialog.close()
  ui.page=page;ui.panel=false;ui.list=false;ui.side='客户资料';ui.lookupText=''
  if(id){
    if(page==='desk')Object.assign(ui,{cid:id,queue:closed(conv(id)||{})?'已关闭':'全部',qs:''})
    if(page==='stock')Object.assign(ui,{pid:Number(id),ps:'',dept:'全部'})
    if(page==='tickets')Object.assign(ui,{tid:id,filter:'全部',ts:''})
    if(page==='kb')Object.assign(ui,{kid:id,cat:'全部',ks:''})
    if(page==='quality')Object.assign(ui,{sid:Number(id),sample:'全部'})
  }
  const hash='#'+page+(id?'/'+id:'')
  if(location.hash!==hash)history[replace?'replaceState':'pushState']({...ui},'',hash)
  render()
}
function roleChoice(target,callback){
  modal('切换演示身份',`<p>使用同一份本地业务记录。客服主管可审批工单与发布知识，AI 产品经理可维护知识与运行评测。</p>
    ${Object.keys(roles).map((r,i)=>`<button class="choice" type="button" data-role="${r}">${pic(22+i)}<b>${roles[r]}</b>${r}<span class="grow"></span>${r===db.role?badge('当前','green'):icon('ChevronRight')}</button>`).join('')}`)
  dialog.querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>{
    db.role=b.dataset.role;log('切换演示身份')
    if(callback&&target===db.role)callback()
    else navigate({'客服主管':'board','客服坐席':'desk','AI 产品经理':'quality'}[db.role])
    toast(`当前身份为${db.role} ${who()}`)
  })
}
register({
  cancel:()=>dialog.close(),page:id=>navigate(id),roles:()=>roleChoice(),
  conversation:id=>navigate('desk',id),ticket:id=>navigate('tickets',id),article:id=>navigate('kb',id),
  list:()=>{ui.list=!ui.list;render()},panel:()=>showSide('客户资料',!ui.panel),
  back:()=>history.back(),
  activity:()=>modal('操作记录',db.log.map(x=>`<p><small>${x.time} · ${x.name} · ${x.role}</small><br>${esc(x.text)}</p>`).join('')||empty('暂时没有操作记录')),
  demo:()=>modal('演示控制',`<p>使用本地样例，不会向真实客户发信或执行交易。刷新保留操作，演示时钟只在这里推进。</p>
    ${field('业务时间','06-16 '+clock())}<div class="row">${btn('advance','推进 5 分钟','','Timer','5')}${btn('advance','推进 30 分钟','','Timer','30')}${btn('advance','推进 2 小时','','Timer','120')}</div>
    ${ui.page==='desk'&&conv(ui.cid)?btn('customerEvent','模拟客户消息','','MessageSquare',ui.cid):''}
    ${check('auto','确定性规则自动办理：非资金工单自动审批、履约并通知；资金类只保留主管审批',db.autoMode!==false?'checked':'')}
    ${check('autoReply','AI 首轮接待：顾客新来信先由 AI 安抚、回答已核实问题或收集信息；低风险售前与只读物流/进度查询自动答复，需审批、异常或投诉自动转交对应团队并提醒。基线样例已冻结、不调用模型；开启后新来信才实时调用 DeepSeek 并通过事实注入与发送前预检',aiAutoReply()?'checked':'')}
    ${check('fail','下一次发送、审批、履约或保存模拟失败')}
    <div class="row">${btn('low','切换当前会话置信度','','Gauge')}${btn('reset','重置演示','danger','RotateCcw')}</div>`,'保存设置',()=>{db.fail=$('#fail').checked;db.autoMode=$('#auto').checked;const replyOn=$('#autoReply').checked;db.autoReply=replyOn;finish(replyOn?(db.autoMode?'已启用规则自动办理与 AI 首轮接待':'已启用 AI 首轮接待（新来信实时生成，基线样例不消耗模型调用）'):'已关闭 AI 自动接待，回到建议确认模式')}),
  resetNow:()=>{dialog.close();try{localStorage.removeItem(key)}catch{};history.replaceState(null,'','#desk/c1');location.reload()},
  reset:()=>confirmStep('重置本地演示？','将丢弃此版本中的草稿、审批和知识改动，其他版本演示不受影响。','确认重置',()=>{db=fresh();Object.assign(ui,{queue:'全部',oldest:false,mine:false,filter:'全部',cat:'全部',sample:'全部',task:'全部',range:'7d',qs:'',ks:'',ts:'',pid:1,ps:'',dept:'全部',kid:'KB-101',tid:'',sid:1});for(const k of Object.keys(positions))delete positions[k];navigate('desk','c1',true);toast('已重置本地演示')}),
  low:()=>{
    const c=conv(ui.cid)
    if(!c||closed(c))return error('请先选择进行中的会话')
    c.low=!c.low;navigate('desk',c.id);toast(c.low?'已启用低置信度演示':'已恢复原始置信度')
  },
  advance:id=>{
    db.time+=Number(id)
    for(const c of db.cs)if(c.transfer&&c.transfer.due<=db.time)transferBack(c,'接单超时')
    const released=expireTickets()
    log(`推进 ${id} 分钟`);finish(released?`已推进，${released} 个超时未补证工单已释放锁定库存`:'待办和超时状态已更新')
  }
})
