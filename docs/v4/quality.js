const casesFor=d=>db.samples.filter(x=>x.kb===d.id&&x.status!=='已解决')
function checkKnowledge(d,text){
  const neg='(?:无需|不需要|不要|不用|不必|无须|未经|免除|免于|不必再|不用再|可以不用|可不经)'
  const contradictions=d.keys.filter(label=>{
    const k=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
    return new RegExp(neg+'[^，。；\\n]{0,4}'+k+'|'+k+'[^，。；\\n]{0,4}(?:无需|不需要|不要|不用|不必|无须|免除|免于|可省略|不作要求|可不(?:确认|核对|验收))').test(text)
  })
  return {name:d.title,question:casesFor(d)[0]?.snapshot||'核对本条规则及操作边界',tests:[...d.keys.map(label=>({label,ok:text.includes(label)&&!contradictions.includes(label)})),{label:'条款未被否定或跳过',ok:!contradictions.length},{label:'无越权保证',ok:!/(一定合身|保证到账|无条件退款|保证当天|无需审核|肯定有货)/.test(text)}]}
}
function kbView(){
  const arr=db.docs.filter(d=>(ui.cat==='全部'||d.cat===ui.cat||ui.cat==='待复核'&&d.review)&&[d.id,d.title,d.text].join().toLowerCase().includes(ui.ks.toLowerCase()))
  if(!arr.some(d=>d.id===ui.kid))ui.kid=arr[0]?.id||''
  const d=doc(ui.kid)
  return `<div class="split ${ui.list||!d?'showList':''}"><aside class="listSide"><div class="listTop"><div class="row"><h2>知识库</h2>${badge(arr.length)}${btn('kc',ui.cat,'link push','ListFilter')}</div>${search('ks','搜索知识、编号或正文')}</div>
    <div class="scroll" id="kbList">${arr.map(x=>`<button class="listItem ${d===x?'selected':''}" data-act="chooseDoc" data-id="${x.id}">
    <span class="row">${x.id} · ${x.ver}<span class="push">${badge(x.review?'待复核':x.draft?'草稿':'已生效',x.draft?'amber':'green')}</span></span><b>${x.title}</b><small>${x.cat}　${x.owner}</small></button>`).join('')||empty('没有匹配的条目')}</div></aside>
    ${d?`<main class="detail"><header><span class="backList">${tool('list','知识列表','ChevronLeft')}</span><h2 class="grow truncate">${d.title}</h2>${btn('versions','版本历史','plain','History')}</header>
    <div class="scroll" id="docDetail"><div class="wrap"><div class="row">${badge(d.id+' · '+d.ver,'sage')}${badge('已生效','green')}<small>${d.owner}</small></div><p>适用渠道　${d.platforms.join('、')}</p>
    <div class="box"><h3>当前政策</h3><p class="lines">${esc(d.text)}</p></div>
    ${d.draft?`<h3>候选版本 ${badge(d.review?'待主管复核':'草稿','amber')}</h3>
    <p class="lines">${d.draft.split('\n').map(x=>d.text.split('\n').includes(x)?esc(x):`<mark>${esc(x)}</mark>`).join('\n')}</p>
    ${d.text.split('\n').filter(x=>!d.draft.split('\n').includes(x)).map(x=>`<s>${esc(x)}</s>`).join('<br>')}
    ${d.feedback?`<p class="warning">退回原因　${esc(d.feedback)}</p>`:''}
    <p>提交人 ${esc(d.draftAuthor)} · ${d.tested===d.draft?'规则检查已通过':'尚未通过复测'}</p>`:''}
    <h3>关联问题 · ${casesFor(d).length}</h3>
    ${casesFor(d).map(x=>btn('sample',`<span>${x.kind} · ${esc(x.original)}</span>${icon('ChevronRight')}`,'choice','',x.id)).join('')||'<p>暂无待处理问题</p>'}</div></div>
    <footer>${btn('evaluate','运行复测','','Play',d.id)}
    ${pm()?btn('editDoc','编辑草稿','','Pencil')+(d.draft&&!d.review?btn('submitDoc','提交复核','primary'):''):btn('asPM','切换产品经理编辑','link')}
    ${d.review?(supervisor()?btn('returnDoc','退回')+btn('publish','审核发布','primary'):btn('asLead','切换主管复核','primary')):''}</footer></main>`:empty('选择条目查看正文')}</div>`
}
function qualityView(){
  const arr=db.samples.filter(x=>ui.sample==='全部'||ui.sample===x.status)
  if(!arr.some(x=>x.id===ui.sid))ui.sid=arr[0]?.id||0
  const s=arr.find(x=>x.id===ui.sid),d=doc(s?.kb)
  return `<div class="split ${ui.list||!s?'showList':''}"><aside class="listSide"><div class="listTop"><div class="row"><h2>问题样本</h2>${badge(arr.length)}</div></div>
    ${tabs('sf',['全部','待分析','待复测','已解决'],ui.sample)}
    <div class="scroll">${arr.map(x=>`<button class="listItem ${x===s?'selected':''}" data-act="pickSample" data-id="${x.id}"><span class="row"><b>${x.kind}</b>${badge(x.status,x.status==='已解决'?'green':'amber')}</span>
    <span class="clamp">${esc(x.original)}</span><small>#${x.id} · ${x.source} · ${x.time}</small></button>`).join('')||empty('暂无该状态的样本')}</div></aside>
    ${s?`<main class="detail"><header><span class="backList">${tool('list','问题列表','ChevronLeft')}</span><h2 class="grow">AI 质检 · 样本 #${s.id}</h2>${btn('batch','批量评测','','Play')}</header><div class="scroll"><div class="wrap">
    <div class="row"><h2>${s.kind}</h2>${badge(s.status,'sage')}<span class="push">${db.samples.filter(x=>x.kind===s.kind).length} 条同类问题</span></div>
    <p>${esc(s.note)}</p>${s.snapshot?`<div class="box"><b>当时的客户问题</b><p>${esc(s.snapshot)}</p><small>${esc(s.intent)} · 置信度 ${s.confidence}</small></div>`:''}${s.cid?btn('conversation','查看来源会话 · '+conv(s.cid).name,'link','MessagesSquare',s.cid):'<small>历史导入，仅保留质检摘录</small>'}
    <div class="box"><h3>原建议 · ${s.source}</h3><p>${esc(s.original)}</p>${s.final?`<h3>实际回复</h3><p>${esc(s.final)}</p>`:''}</div>
    ${s.analysis?`<p>归因与处理　${esc(s.analysis)}</p>`:''}
    ${d?`<h3>建议核对的知识</h3>${btn('article',`${d.id} · ${d.title} ${icon('ChevronRight')}`,'choice','BookOpen',d.id)}<div class="box lines">${esc(d.draft||d.text)}</div>`:''}
    ${s.result?`<p>验证结果　${esc(s.result)}</p>`:''}
    </div></div><footer>${!pm()?btn('pmSample','切换产品经理处理','primary'):s.status==='已解决'?btn('classify','重新分析'):btn('classify','记录归因')+btn('evaluate','运行复测','primary','Play',s.kb)+(s.status==='待复测'?btn('resolveSample','验证关闭'):'')}</footer></main>`:empty('暂无待处理样本')}</div>`
}
async function evaluate(ids){
  const useLLM=typeof llmAvailable==='function'&&llmAvailable()&&ids.length===1
  if(useLLM)toast('DeepSeek 正在进行语义复核…')
  const judged=[]
  for(const id of ids){
    if(!useLLM){judged.push(null);continue}
    const d=doc(id),text=d.draft||d.text
    try{judged.push(await llmJudgeKnowledge(d,text))}catch(e){judged.push({error:String(e?.message||e)})}
  }
  const results=ids.map((id,i)=>{
    const d=doc(id),text=d.draft||d.text,r=checkKnowledge(d,text),rulePass=r.tests.every(x=>x.ok),j=judged[i]
    const llmPass=!j||!!j.error||j.pass===true,pass=rulePass&&llmPass
    d.tested=pass?text:null
    return `<div class="box"><div class="row"><b>${id} · ${r.name}</b>${badge(pass?'通过':'未通过',pass?'green':'red')}<small>${d.draft?'候选版本':d.ver}</small></div><p>${r.question}</p>${d.draft?`<small>发布前命中 ${checkKnowledge(d,d.text).tests.filter(x=>x.ok).length} 项 · 修订后命中 ${r.tests.filter(x=>x.ok).length} 项</small><br>`:''}
    ${r.tests.map(x=>badge((x.ok?'✓ ':'× ')+x.label,x.ok?'green':'red')).join(' ')}
    ${j?`<div class="llmJudge ${j.error?'warn':j.pass?'ok':'bad'}">DeepSeek 语义复核：${j.error?'暂不可用，已按规则结果处理':j.pass?'通过':'未通过'}${j.reason?' · '+esc(j.reason):''}${j.latency?` · ${j.latency} ms`:''}</div>`:''}</div>`
  })
  log('复测 · '+ids.join('、'));render()
  modal('知识复测',`<p>${useLLM?'已同时运行文本规则检查与 DeepSeek 语义复核。':'按示例问题检查关键条款和禁用表述。'}结果仅代表规则与大模型复核通过，发布前仍需人工核对实际回答。</p>${results.join('')}`,'完成',()=>finish())
}
register({
  kc:()=>modal('知识分类',['全部','商品知识','售后政策','物流规则','话术模板','待复核'].map(x=>btn('category',x,'choice','Folder',x)).join('')),
  category:id=>{ui.cat=id;ui.ks='';finish()},
  chooseDoc:id=>{ui.kid=id;ui.list=false;render()},
  asPM:()=>roleChoice('AI 产品经理',()=>navigate('kb',ui.kid)),
  asLead:()=>roleChoice('客服主管',()=>navigate('kb',ui.kid)),
  pmSample:()=>roleChoice('AI 产品经理',()=>navigate('quality',ui.sid)),
  editDoc:()=>{
    const d=doc(ui.kid)
    modal('编辑草稿',`<h3>${d.title}</h3>${area('body','政策正文（每行一条）',d.draft||d.text,10)}<small>保存后需重新评测和复核，不覆盖已发布版本。</small>`,'保存草稿',()=>{
      if(!pm()||!value('body'))return error('请输入政策正文')
      if(consumeFailure())return
      d.draft=value('body');d.review=false;d.tested=null;d.draftAuthor=who();log('保存草稿 '+d.id);finish('草稿已保存')
    },true)
  },
  submitDoc:()=>{
    const d=doc(ui.kid)
    if(!pm()||d.draft!==d.tested)return error('请先运行复测并修复未通过项')
    if(d.text===d.draft)return error('没有正文变更')
    d.review=true;d.feedback='';log('提交复核 '+d.id);finish('已提交主管复核')
  },
  returnDoc:()=>modal('退回修订',area('reason','退回原因'),'退回',()=>{
    if(!value('reason'))return error('请说明原因')
    const d=doc(ui.kid);d.review=false;d.feedback=value('reason');d.tested=null;log('退回 '+d.id);finish('已退回')
  }),
  publish:()=>{
    const d=doc(ui.kid)
    if(d.tested!==d.draft||!checkKnowledge(d,d.draft).tests.every(x=>x.ok))return error('请先运行复测，通过后可发布')
    const affected=db.cs.filter(c=>c.suggestion.kb===d.id).length,pending=db.ts.filter(t=>t.kb===d.id&&openTicket(t)).length
    modal('发布知识版本',`<p>${d.id} · ${d.title} · ${d.ver} → v${Number(d.ver.slice(1))+1}</p><div class="box lines">${esc(d.draft)}</div><small>规则复测通过；关联 ${affected} 个会话、${pending} 张在办工单，发布后旧建议须人工核对新版后才能发送。</small>${check('checked','已比对差异并人工复核相关样本与示例回答')}`,'确认发布',()=>{
      if(!supervisor()||!d.review||!$('#checked').checked)return error('需主管复核后发布')
      if(consumeFailure())return
      d.history.unshift({text:d.text,ver:d.ver,time:clock()})
      d.ver='v'+(Number(d.ver.slice(1))+1);d.text=d.draft;d.draft=null;d.review=false;d.tested=null;d.feedback=''
      log(`发布 ${d.id} ${d.ver}`);finish('已发布，关联样本需验证后关闭')
    })
  },
  versions:()=>{
    const d=doc(ui.kid)
    modal('历史版本 · '+d.id,d.history.map((x,i)=>`<div class="box"><b>${x.ver}</b><p class="lines">${esc(x.text)}</p>${pm()?btn('rollback','恢复为草稿','','RotateCcw',i):'切换产品经理可恢复为草稿'}</div>`).join('')||empty('尚无旧版本'))
  },
  rollback:i=>{
    const d=doc(ui.kid)
    confirmStep('恢复旧版本为草稿？','当前未发布草稿将被替换，复测和审批后才能生效。','恢复草稿',()=>{
      d.draft=d.history[i].text;d.draftAuthor=db.role;d.review=false;d.tested=null;log('恢复草稿 '+d.id);finish('已恢复为草稿')
    })
  },
  sample:id=>navigate('quality',id),pickSample:id=>{ui.sid=+id;ui.list=false;render()},
  sf:id=>{ui.sample=id;render()},
  evaluate:id=>evaluate([id]),batch:()=>evaluate(db.docs.map(d=>d.id)),
  classify:()=>{
    const s=db.samples.find(x=>x.id===ui.sid)
    modal('记录归因',`${select('kind','问题类型',['引用错误','政策冲突','商品数据错误','知识缺失','工具失败','措辞不当'],s.kind)}${select('target','核对知识',db.docs.map(d=>d.id+' '+d.title),s.kb+' '+doc(s.kb).title)}${area('analysis','处理方案及负责人',s.analysis)}`,'加入复测',()=>{
      if(!value('analysis'))return error('请输入处理方案')
      s.analysis=value('analysis');s.kind=value('kind');s.kb=value('target').split(' ')[0];s.status='待复测';s.result='';doc(s.kb).tested=null;log('归因样本 #'+s.id);navigate('quality',s.id)
    })
  },
  resolveSample:()=>{
    const s=db.samples.find(x=>x.id===ui.sid),d=doc(s.kb)
    if(d.draft||d.tested!==d.text)return error('请先发布修订并复测当前生效版本')
    modal('验证样本',area('result','人工复测结果与实际答复'),'验证关闭',()=>{
      if(!value('result'))return error('请填写验证依据')
      s.result=`${d.id} ${d.ver} · ${value('result')}`;s.status='已解决';log('验证样本 #'+s.id);navigate('quality',s.id)
    })
  }
})
