const views={desk,stock:stockView,tickets:ticketView,kb:kbView,quality:qualityView,board}
const currentId=()=>({desk:ui.cid,stock:ui.pid,tickets:ui.tid,kb:ui.kid,quality:ui.sid}[ui.page]||'')
const positions={}
let lastView='',lastChat=''
const narrow=matchMedia('(max-width:1130px)')
function syncDrawer(){
  const overlay=narrow.matches&&ui.panel&&$('.customer.visible')
  for(const el of app.querySelectorAll('nav,.bar,.queue,.chat'))el.inert=!!overlay
}
narrow.addEventListener('change',syncDrawer)
function render(){
  for(const el of document.querySelectorAll('.scroll[id]'))positions[lastView+el.id]=el.scrollTop
  const editor=$('#reply')
  const selection=editor&&[editor.selectionStart,editor.selectionEnd]
  const focus=document.activeElement
  const body=views[ui.page]()
  const nums={desk:db.cs.filter(c=>displayStatus(c)==='待接待').length,tickets:db.ts.filter(reviewing).length,kb:db.docs.filter(d=>d.review).length,quality:db.samples.filter(x=>x.status!=='已解决').length}
  app.innerHTML=`<nav aria-label="主导航"><div class="brand" title="格外">${'<svg width="28" height="28" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10a4 4 0 1 1 6 3.45L16 15v2L3 24q-1 2 1 2h24q2 0 1-2L16 17"/></svg>'}</div>
    ${Object.entries(pages).map(([id,[label,ic]])=>btn('page',`${icon(ic,22)}${label}${nums[id]?`<i>${nums[id]}</i>`:''}`,id===ui.page?'navOn':'','',id,id===ui.page?'aria-current="page"':'')).join('')}
    <div class="grow"></div>${tool('activity','操作记录','History')}${tool('demo','演示控制','Settings2')}</nav>
    <div class="shell"><div class="bar"><div class="identity"><b>格外</b><span>快时尚服饰 · 智能客服</span></div>
    <span class="grow"></span>${btn('journeys','场景导航','plain guide','Play')}${btn('resetNow','重置演示','plain resetNow','RotateCcw')}${btn('llm',`<i class="dot ${llmState.online?'':'off'}"></i>DeepSeek ${llmState.online?'在线':'未连接'}`,'plain llm','Sparkles')}${btn('online',`<i class="dot ${db.online?'':'off'}"></i>${db.online?'在线接待':'已离线'}`,'plain online')}
    ${btn('demo','演示控制','plain demo','SlidersHorizontal')}
    ${btn('roles',`${pic(22+Object.keys(roles).indexOf(db.role),33)}<span>${who()}<small>${db.role}</small></span>${icon('ChevronsUpDown',14)}`,'role','','','aria-label="'+who()+' '+db.role+'"')}</div>${body}</div>`
  syncDrawer()
  if(selection&&lastView===ui.page+currentId())$('#reply')?.setSelectionRange(...selection)
  lastView=ui.page+currentId()
  for(const el of document.querySelectorAll('.scroll[id]')){
    const c=conv(ui.cid)
    if(el.id==='messages'){
      const sig=[ui.cid,c.timeline.length].join('/')
      el.scrollTop=lastChat===sig?positions[lastView+el.id]??el.scrollHeight:el.scrollHeight;lastChat=sig
    }else el.scrollTop=positions[lastView+el.id]||0
  }
  const chosen=document.querySelector('.listSide .selected')
  if(chosen&&chosen.closest('.scroll'))chosen.scrollIntoView({block:'nearest'})
  const frag='#'+ui.page+(currentId()?'/'+currentId():'')
  history.replaceState({...ui},'',frag)
  if(focus?.dataset?.act){
    const equivalent=Array.from(app.querySelectorAll('button[data-act]')).find(x=>x.dataset.act===focus.dataset.act&&x.dataset.id===focus.dataset.id&&x.offsetWidth)
    equivalent?.focus({preventScroll:true})
  }
  save()
  if(typeof queueLLM==='function')queueLLM()
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]')
  if(!b)return
  const {act,id}=b.dataset
  if(pm()&&['newTicket','checkout','deliver','arrival','unwatch','match','verifySource','step','fit','watch','recolor','outfit','restock','assign','proof','note','take','transfer','end','online','notify','customerEvent'].includes(act)){
    roleChoice('客服坐席',()=>finish('已切换坐席，请核对后继续操作'));return
  }
  if(actions[act])actions[act](id)
  else deskAction(act,id)
  if(act==='demo'&&$('#fail'))$('#fail').checked=db.fail
})
app.addEventListener('input',e=>{
  const el=e.target
  if(el.id==='reply'){
    const c=conv(ui.cid);c.draft=el.value;c.outdated=false;if(!el.value){c.from='';delete c.aiSnapshot}
    updatePreview(c);save()
  }
  if(el.dataset.find&&!e.isComposing){
    const name=el.dataset.find,start=el.selectionStart
    ui[name]=el.value
    if(name==='lookupText')$('#sources').scrollTop=0
    else ui.list=true
    render()
    const newInput=$(`[data-find="${name}"]`)
    newInput.focus();newInput.setSelectionRange(start,start)
  }
})
app.addEventListener('compositionend',e=>{if(e.target.dataset.find)e.target.dispatchEvent(new Event('input',{bubbles:true}))})
app.addEventListener('change',e=>{if(e.target.id==='taskType')actions.task(e.target.value)})
app.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&e.target.id==='reply'){
    e.preventDefault();if(!e.repeat)sendReply(conv(ui.cid))
  }
  if(e.key==='Escape'&&!e.isComposing&&ui.panel){
    if(e.target.dataset.find==='lookupText'&&e.target.value)return
    e.preventDefault()
    actions.backChat()
  }
})
document.addEventListener('keydown',e=>{
  if(e.key!=='/'||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||dialog.open||e.target.matches('input,textarea,select,[contenteditable]'))return
  if(narrow.matches&&ui.panel)return
  const el=$('.listSide [data-find]')
  if(!el)return
  e.preventDefault()
  if(!el.offsetWidth||ui.panel){ui.list=true;ui.panel=false;render()}
  $('.listSide [data-find]').select()
})
function restore(){
  const [p,id]=location.hash.slice(1).split('/')
  if(history.state?.page&&pages[history.state.page]){
    Object.assign(ui,history.state);dialog.close();render()
  }else navigate(p,id,true)
}
window.addEventListener('popstate',restore)
restore()
if(typeof llmHealth==='function')llmHealth()
