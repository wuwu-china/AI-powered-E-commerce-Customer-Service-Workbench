'use strict'
// DeepSeek integration. The API key never lives in the browser: llmCfg.endpoint points at
// deepseek-proxy.cjs (same-origin /api/chat on http/https, localhost proxy when opened as a file).
const LLM_STORE = 'gewai:fashion:v4.llm'
const llmCfg = {
  enabled: true,
  endpoint: (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? '/api/chat' : 'http://localhost:4174/api/chat'),
  model: 'deepseek-chat'
}
try {
  if (typeof localStorage !== 'undefined') {
    const saved = JSON.parse(localStorage.getItem(LLM_STORE) || '{}')
    if (saved.enabled != null) llmCfg.enabled = !!saved.enabled
    if (saved.endpoint) llmCfg.endpoint = saved.endpoint
    if (saved.model) llmCfg.model = saved.model
  }
} catch {}
let llmState = { online: false, checked: false, error: '', model: '' }
const llmAvailable = () => llmCfg.enabled !== false && llmState.online
function saveLLM() { try { localStorage.setItem(LLM_STORE, JSON.stringify(llmCfg)) } catch {} }
function llmHealthUrl() { return llmCfg.endpoint.replace(/\/api\/chat\/?$/, '/api/health') }
async function llmHealth(force = false) {
  if (llmState.checked && !force) return llmState
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 4000)
  try {
    const r = await fetch(llmHealthUrl(), { signal: ctrl.signal })
    const d = await r.json().catch(() => ({}))
    llmState = { online: !!(d.ok && d.configured), checked: true, model: d.model || '', error: d.configured ? '' : '代理未配置 DeepSeek API Key' }
  } catch (e) {
    llmState = { online: false, checked: true, model: '', error: '代理未启动或网络不可用' }
  } finally { clearTimeout(timer) }
  if (typeof render === 'function' && typeof ui !== 'undefined' && typeof document !== 'undefined' && document.querySelector && document.querySelector('#app')) {
    render()
    if (typeof queueLLM === 'function') queueLLM()
  }
  return llmState
}
async function llmRequest(messages, opts = {}) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), opts.timeout || 25000)
  try {
    const r = await fetch(llmCfg.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ model: opts.model || llmCfg.model, messages, temperature: opts.temperature ?? 0.2, max_tokens: opts.max_tokens ?? 500, json: opts.json !== false })
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok || !d.ok) throw new Error(d.error || ('HTTP ' + r.status))
    return d
  } finally { clearTimeout(timer) }
}
function parseJSONText(text) {
  const s = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a < 0 || b < a) throw new Error('模型未返回 JSON')
  return JSON.parse(s.slice(a, b + 1))
}
const BANNED_CLAIM_RE = /一定合身|肯定能装|保证合身|肯定有货|保证到账|明天一定|保证明天|一定能穿|肯定补货|无条件退款/
const PROMISE_CLAIM_RE = /(?:已经|已|刚刚|刚才|今天|明天|稍后|马上|这就|很快)[^，。；\n]{0,10}(?:换好|换发|发出|发货|寄出|寄到|到账|退回|退好|退款|补发|补好|修好|处理完成|处理好了|解决|通过|安排好了?|入库|到货)|(?:货|包裹|配件|退款|裙子|裤子)[^，。；\n]{0,6}(?:明天|今天|马上|稍后|很快)[^，。；\n]{0,4}(?:发|寄|到|退)/
const promiseClaimText = v => String(v).replace(/(?:已经|已)?(?:为您|帮您)?登记(?:了)?(?:到货|补货)提醒/g, '').replace(/到货提醒已登记/g, '')
function contentIssue(v) {
  if (BANNED_CLAIM_RE.test(v)) return '请删除未经核实的尺码、库存或时效保证。'
  if (PROMISE_CLAIM_RE.test(promiseClaimText(v))) return '涉及履约承诺，请核对本单状态并使用工单回执或已核实的建议。'
  return ''
}
function llmReplyIssue(reply, factsText) {
  const issue = contentIssue(reply)
  if (issue) return issue
  if (!factsText) return ''
  const known = new Set((String(factsText).match(/\d+(?:\.\d+)?/g) || []).map(Number))
  for (const m of String(reply).matchAll(/(?:¥|￥)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*元/g)) {
    const amount = Number((m[1] || m[2]).replace(/,/g, ''))
    if (Number.isFinite(amount) && !known.has(amount)) return `金额 ${amount} 元未出现在规则工具核算事实中，请勿编造金额。`
  }
  return ''
}
function retrieveDocs(c) {
  const msg = (lastMessage(c)?.text || '') + ' ' + (c.suggestion.intent || '')
  const terms = [...new Set(msg.match(/[\u4e00-\u9fa5]{2}/g) || [])].filter(x => !/请问|可以|什么|怎么|我们|你们|一下|这个|那个|的话|是否|需要/.test(x))
  const ranked = db.docs.filter(d => d.platforms.includes(c.channel)).map(d => {
    let score = d.id === c.suggestion.kb ? 10 : 0
    for (const t of terms) if ((d.title + d.text).includes(t)) score++
    return { d, score }
  }).sort((a, b) => b.score - a.score).slice(0, 3)
  if (!ranked.some(x => x.d.id === c.suggestion.kb)) { const d = doc(c.suggestion.kb); if (d) ranked.unshift({ d, score: 0 }) }
  return ranked.slice(0, 3).map(x => x.d)
}
// Deterministic facts computed by the rule tools. The model may only restate these values.
function llmFacts(c) {
  const p = product(c.pid), v = selected(c), bag = p.category === '箱包', out = []
  out.push(`商品：${p.name}｜${p.category}｜售价 ${money(p.price)}｜${p.fabric}｜${bag ? '内袋净尺寸（长 × 高 × 厚）' : p.measure + '（成衣实测）'}`)
  out.push(`当前规格：${v.label}（${v.sku}）${bag ? '内袋 ' : p.measure + ' '}${v.spec} cm｜实物库存 ${v.stock} 件｜工单锁定 ${held(v.sku)} 件｜可用 ${available(v)} 件`)
  if (c.k === 1 || ['换货换码', '换货'].includes(c.incoming?.intent)) {
    const alts = p.variants.filter(x => x.sku !== v.sku).map(x => `${x.label} ${x.spec} cm 可用${available(x)}`).join('；')
    if (alts) out.push(`同款其他规格库存：${alts}`)
  }
  if (c.k === 2 && c.activity && typeof fitText === 'function') out.push(`尺码助手核算：${fitText(c)}`)
  if (c.k === 3 && c.activity && typeof fitText === 'function') {
    out.push(`容量核验核算：${fitText(c)}`)
    const alts = p.variants.filter(x => x.spec !== v.spec).map(x => `${x.label} 内袋 ${x.spec} cm 可用${available(x)}`).join('；')
    if (alts) out.push(`同款其他规格内袋：${alts}`)
  }
  if (c.k === 4) {
    const m = product(c.match || 1)
    out.push(`搭配候选：${m ? `${m.name} 售价 ${money(m.price)}，有货规格 ${m.variants.filter(x => available(x) > 0).map(x => x.label).join('、') || '无'}` : '暂无'}`)
  }
  if (c.k === 5) out.push(`到货提醒：${c.watch ? '已登记 ' + variant(c.watch).label : '未登记'}；${c.arrived ? '已到货待通知客户' : available(v) ? '当前规格已有库存' : '当前规格缺货，补货日期未确认'}`)
  if (c.k === 6) {
    const alt = p.variants.find(y => y.size === v.size && y.color !== v.color)
    out.push(`改色核对：订单${c.order.status}；${c.changed ? '已改色为 ' + v.label : c.warehouseHandover ? '仓库回执已交接，改色未执行' : '尚未改色'}；同码新颜色 ${alt ? `${alt.label} 可用 ${available(alt)} 件` : '无'}`)
  }
  if (c.pre) out.push('订单：售前咨询，尚未下单，不得声称顾客已购买或已有订单。')
  else {
    const lines = c.order.lines.map(l => `${product(l.pid).name} ${variant(l.sku).label} 原价${money(l.price)} 优惠${money(l.discount)} 实付${money(l.paid)} 已退${money(l.refunded)} 可退${money(balance(c, l.pid))}`).join('；')
    out.push(`订单：${c.order.no}｜状态 ${c.order.status}${c.order.tracking ? '｜运单 ' + c.order.tracking : ''}｜${lines}`)
    out.push(`订单轨迹：${c.order.nodes.map(n => `${n.t} ${n.x}`).join('；') || '暂无物流轨迹'}`)
    out.push(`本件可退余额：${money(balance(c))}；本单价保可补差：${money(priceDrop(c))}`)
  }
  const ts = related(c)
  if (ts.length) {
    out.push('工单：' + ts.map(t => [`${t.id}`, t.type, `状态 ${t.status}`, t.lock ? '锁定 ' + variant(t.lock).label : '', t.inbound ? '退回运单 ' + t.inbound : '', t.outbound ? '发货运单 ' + t.outbound : '', t.cents ? '金额 ' + money(t.cents) : '', openTicket(t) && Number.isFinite(remain(t)) ? (remain(t) < 0 ? `已超时 ${Math.round(-remain(t))} 分钟` : `剩余时限 ${Math.round(remain(t))} 分钟`) : '', t.notice && !t.notified ? '待发送客户通知' : t.notified ? '已通知客户' : '', t.proof ? '核验 ' + t.proof : ''].filter(Boolean).join(' ')).join('；'))
    const pending = ts.find(t => t.notice && !t.notified)
    if (pending) out.push(`待发送通知原文（告知进度时应使用或贴近该原文）：${pending.notice}`)
  } else out.push('工单：暂无关联工单')
  out.push(`规则引擎基线建议：${recommendation(c)}`)
  if (c.pre) out.push('业务边界：售前只做导购、尺码/容量核验与下单引导；不得编造订单、运单、库存数量或补货日期。')
  else out.push(`业务边界：本商品可办理方案 ${plansFor(p.id).join('、')}${bag ? '' : '；服装类目不支持寄修、补发配件'}；退货退款、价保需主管审批；不得承诺退款到账、换发或补货的具体时间；不得编造运单号或库存数量。`)
  return out.join('\n')
}
function llmContext(c) {
  const p = product(c.pid)
  const tickets = related(c).map(x => `${x.id} ${x.type} ${x.status}${x.lock ? ' 锁定' + variant(x.lock).label : ''}${x.outbound ? ' 运单' + x.outbound : ''}`).join('；') || '无'
  const lines = c.order.lines.map(l => `${product(l.pid).name} ${variant(l.sku).label} 实付${money(l.paid)}`).join('；')
  return {
    intent: c.suggestion.intent,
    order: c.pre ? '售前咨询，尚未下单' : `${c.order.no} 状态 ${c.order.status}；${lines}`,
    facts: llmFacts(c),
    related: tickets,
    recent: c.timeline.filter(m => m.type !== 'system').slice(-6).map(m => `${m.type === 'customer' ? '顾客' : m.type === 'ai' ? 'AI' : '客服'}: ${m.text}`).join('\n'),
    docs: retrieveDocs(c).map(d => `${d.id}《${d.title}》${d.ver}: ${d.text}`).join('\n')
  }
}
function llmSig(c) {
  if (!c) return ''
  const last = c.timeline.filter(m => m.type !== 'system').at(-1)
  const v = selected(c)
  return [c.id, c.timeline.length, last?.time || '', (last?.text || '').slice(0, 40), c.order.status, v?.sku, c.pre ? '' : balance(c), priceDrop(c), (c.activity || []).join('x'), c.watch || '', c.arrived ? 1 : '', c.changed ? 1 : 0, c.k, related(c).map(t => t.id + t.status + !!t.lock + !!t.notified).join(','), c.confirmed || false, c.incoming?.switch || false, c.suggestion.kb, doc(c.suggestion.kb)?.ver].join('|')
}
function llmFor(c) {
  if (!llmAvailable() || !c || !c.llm || !c.llm.reply) return null
  return c.llm.sig === llmSig(c) ? c.llm : null
}
function sealBaseline(target){
  if(!target||!target.cs)return target
  if(target===db){for(const c of target.cs)if(c.lastAuto&&c.lastAuto.baseline&&c.lastAuto.sig==null)c.lastAuto.sig=llmSig(c);return target}
  const prev=db;db=target
  try{for(const c of target.cs)if(c.lastAuto&&c.lastAuto.baseline&&c.lastAuto.sig==null)c.lastAuto.sig=llmSig(c)}finally{db=prev}
  return target
}
if(typeof db!=='undefined')sealBaseline(db)
function llmWaiting(c) { return llmAvailable() && !!c && !!c.llmPending && c.llmPending === llmSig(c) }
async function llmSuggest(c, sig) {
  const ctx = llmContext(c)
  const sys = `你是快时尚品牌「格外」的客服AI助手。根据给定的订单事实、规则工具核算结果、工单状态和知识条款，为客服生成可直接回复顾客的建议。只返回 JSON 对象，字段：intent(识别到的需求), missing(缺项或已核实信息), evidence(引用的知识编号，如 KB-101), next(客服下一步动作), handoff(需人工接管原因，不需要则为"无需接管"), reply(回复顾客的建议正文)。规则：1. 只能依据给定事实与知识，尤其必须遵循【规则工具已核算事实】中的余额、价差、库存数量、尺码/容量结论、工单进度、规则基线建议与待发送通知原文，不得自行改写数字或给出相反结论；不得编造运单号、退款到账、库存数量或时效承诺；2. 信息不足、订单异常或有争议时，reply 先追问或说明，并在 handoff 写原因；3. 禁止说"一定合身、保证到账、保证明天到"等绝对化保证，也不要声称已经办理完成或承诺明天/马上到账、发货、补发；4. reply 中文口语、简洁，不超过 120 字；5. evidence 只能填【可引用知识】中的编号；6. 不要输出 JSON 以外的内容。`
  const user = `【顾客】${c.name} · ${c.channel}\n【当前意图】${ctx.intent}\n【订单】${ctx.order}\n【当前规格】${selected(c).label}（可用 ${available(selected(c))} 件）\n【规则工具已核算事实（必须优先遵循）】\n${ctx.facts}\n【相关工单】${ctx.related}\n【最近对话】\n${ctx.recent}\n【可引用知识】\n${ctx.docs}\n请严格依据以上事实与知识输出 JSON。`
  const base = [{ role: 'system', content: sys }, { role: 'user', content: user }]
  let messages = base.slice(), retries = 0, latency = 0, usage = null, model = llmCfg.model, issue = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    let d
    try { d = await llmRequest(messages, { temperature: attempt ? 0.1 : 0.2, max_tokens: 600, json: true }) }
    catch (e) { if (attempt === 0) throw e; return { sig, blocked: true, reason: issue || String(e?.message || e), retries, model, latency, at: Date.now() } }
    latency += d.latency || 0; model = d.model || model
    if (d.usage) usage = { ...d.usage, total_tokens: (usage?.total_tokens || 0) + (d.usage.total_tokens || 0) }
    let j = null
    try { j = parseJSONText(d.content) } catch { issue = '模型返回内容不是有效 JSON' }
    const reply = j ? String(j.reply || '').trim() : ''
    if (j && !reply) issue = '模型未返回回复正文'
    if (reply) issue = llmReplyIssue(reply, ctx.facts)
    if (j && reply && !issue) return { sig, reply, intent: String(j.intent || c.suggestion.intent), missing: String(j.missing || ''), evidence: String(j.evidence || (doc(c.suggestion.kb)?.id + ' ' + doc(c.suggestion.kb)?.title)), next: String(j.next || ''), handoff: String(j.handoff || '无需接管'), retries, model, latency, usage, at: Date.now() }
    if (attempt === 0) {
      retries = 1
      messages = [...base, { role: 'assistant', content: String(d.content || '（空回复）') }, { role: 'user', content: `上一次回复未通过发送前规则校验：${issue} 请修正 reply 并严格遵循规则工具已核算事实，重新输出完整 JSON 对象。` }]
    }
  }
  return { sig, blocked: true, reason: issue || '未通过发送前规则校验', retries, model, latency, at: Date.now() }
}
const LLM_PARALLEL=2
let llmScheduling=false
function llmCurrentEligible(c){
  if(!c||typeof pm==='function'&&pm()||typeof closed==='function'&&closed(c)||c.transfer||c.confirmed||c.followup)return false
  const last=c.timeline.filter(m=>m.type!=='system').at(-1)
  return !!last&&last.type==='customer'
}
const llmCanQueue=(c,sig)=>!(c.llm&&c.llm.sig===sig)&&c.llmPending!==sig
function llmAfterChange(){
  if(typeof save==='function')save()
  if(typeof render==='function'&&typeof document!=='undefined'&&document.querySelector&&document.querySelector('#app'))render()
}
function llmRunTask(c,sig,auto){
  llmSuggest(c,sig).then(res=>{
    if(c.llmPending!==sig)return
    delete c.llmPending
    const isCurrent=typeof ui!=='undefined'&&ui.page==='desk'&&ui.cid===c.id
    if(res&&!res.blocked&&typeof canAutoReply==='function'&&canAutoReply(c,res)){
      autoSendReply(c,res)
      llmAfterChange()
      if(isCurrent&&typeof toast==='function'&&typeof document!=='undefined'&&document.querySelector&&document.querySelector('#toast'))toast('AI 已自动接待并回复 '+c.name)
      return
    }
    if(res&&typeof aiStats==='function'){const st=aiStats();if(res.retries)st.retries+=res.retries;if(res.blocked)st.blocked++}
    const fallback=auto&&typeof aiAutoFallback==='function'?aiAutoFallback(c,res):null
    if(fallback){
      if(typeof log==='function')log(`${c.name} · AI 自动接待未放行（${res?.blocked?'预检拦截':res?.handoff||'需人工确认'}），已首响并自动转交${fallback.to}`)
      llmAfterChange()
      if(isCurrent&&typeof toast==='function'&&typeof document!=='undefined'&&document.querySelector&&document.querySelector('#toast'))toast(`AI 已首响并转交${fallback.to}`)
      return
    }
    if(auto&&typeof log==='function')log(`${c.name} · AI 自动接待未放行（${res?.blocked?'预检拦截':res?.handoff||'需人工确认'}），转人工确认`)
    c.llm=res?.blocked
      ? {sig,error:res.reason||'未通过发送前规则校验',blocked:true,retries:res.retries||0,model:res.model||'',latency:res.latency||0,at:Date.now()}
      : res
    if(c.status==='AI 接待')c.status='待接待'
    if(auto&&!c.owner&&!closed(c))c.unread=1
    llmAfterChange()
  }).catch(err=>{
    if(c.llmPending!==sig)return
    delete c.llmPending
    const fallback=auto&&typeof aiAutoFallback==='function'?aiAutoFallback(c,{blocked:true,reason:String(err?.message||err)}):null
    if(fallback){if(typeof log==='function')log(`${c.name} · DeepSeek 接口异常，已由 AI 首响兜底并自动转交${fallback.to}`);llmAfterChange();return}
    c.llm={sig,error:String(err?.message||err)}
    if(c.status==='AI 接待')c.status='待接待'
    if(auto&&!c.owner&&!closed(c))c.unread=1
    llmAfterChange()
  })
}
function queueLLM(cid,opts={}){
  if(!llmAvailable()||typeof db==='undefined'||llmScheduling)return
  let started=false
  llmScheduling=true
  try{
    const target=cid&&typeof conv==='function'?conv(cid):(typeof ui!=='undefined'&&ui.page==='desk'&&typeof conv==='function'?conv(ui.cid):null)
    if(!target)return
    if(!cid&&!db.aiLive)return
    if(db.cs.filter(c=>c.llmPending).length>=LLM_PARALLEL)return
    const auto=typeof autoProcessable==='function'&&autoProcessable(target)
    if(!auto&&!opts.force&&!llmCurrentEligible(target))return
    const sig=llmSig(target)
    if(!llmCanQueue(target,sig))return
    target.llmPending=sig
    if(auto)target.unread=0
    started=true
    llmRunTask(target,sig,auto)
  }finally{llmScheduling=false}
  if(started)llmAfterChange()
}
const LLM_PLAN_BY_INTENT = { '退货退款': '退货退款', '改色': '改色', '换货换码': '换货', '换货': '换货', '价保': '价保', '补发配件': '补发配件', '寄修': '寄修' }
function currentPlanKey(c) {
  return { 1: '换货', 2: '推荐', 3: '容量', 4: '搭配', 5: '到货提醒', 6: '改色', 7: '价保', 8: '退货退款', 9: '补发配件', 10: '退货退款', 11: '退货退款', 12: '退货退款', 13: '寄修', 14: '换货', 15: '退货退款', 16: '退货退款', 17: '补发配件', 18: '物流协查' }[c.k] || ''
}
async function llmAnalyzeIncoming(c, msg) {
  const fallback = analyzeIncoming(c, msg)
  const p = product(c.pid), v = selected(c)
  const facts = [`当前规格 ${v.label}（${v.sku}）可用 ${available(v)} 件`, c.pre ? '售前咨询，尚未下单' : `订单 ${c.order.no} 状态 ${c.order.status}；本件可退余额 ${money(balance(c))}；价保可补差 ${money(priceDrop(c))}`, `关联工单 ${related(c).map(t => t.id + ' ' + t.type + ' ' + t.status).join('；') || '无'}`].join('\n')
  const sys = `你是快时尚品牌「格外」客服AI，负责解析顾客来信并给出客服下一步。只返回 JSON 对象：{"intent":"枚举值","missing":"缺项或待核实信息","next":"下一步动作","handoff":"必须转人工的原因，否则空字符串","reply":"一句自然的客服回应","switch":boolean}。intent 必须从这些值中选择：退货退款, 改色, 换货换码, 价保, 补发配件, 寄修, 物流查询, 尺码推荐, 容量核验, 到货提醒, 搭配推荐, 进度催问, 确认解决, 请求人工, 不满升级, 待人工识别。switch 表示顾客诉求是否偏离当前场景；无法识别或信息不足时 intent=待人工识别 且 handoff 写明原因。只有顾客明确表示问题已解决、不再需要处理时才可判定为 确认解决；出现没解决、没到账、还没收到、不满意等未解决表述时必须判定为 不满升级 或 进度催问。判断时参考已核算事实，不得违背事实，不得编造运单、退款、库存或时效承诺。`
  const user = `【商品】${p.name}（${p.category}）\n【订单状态】${c.pre ? '售前' : c.order.status}\n【当前场景】${c.suggestion.intent}（${currentPlanKey(c) || '售前'}）\n【已核算事实】\n${facts}\n【顾客来信】${msg}`
  const d = await llmRequest([{ role: 'system', content: sys }, { role: 'user', content: user }], { temperature: 0.1, max_tokens: 450, json: true })
  const j = parseJSONText(d.content)
  const allowed = ['退货退款', '改色', '换货换码', '价保', '补发配件', '寄修', '物流查询', '尺码推荐', '容量核验', '到货提醒', '搭配推荐', '进度催问', '确认解决', '请求人工', '不满升级', '待人工识别']
  let intent = allowed.includes(j.intent) ? j.intent : fallback.intent
  if (intent === '换货') intent = '换货换码'
  if (intent === '确认解决' && UNRESOLVED_RE.test(msg)) intent = '不满升级'
  const plan = LLM_PLAN_BY_INTENT[intent]
  const sw = !!plan && plan !== currentPlanKey(c)
  const handoff = intent === '待人工识别' ? String(j.handoff || fallback.handoff || '无法识别具体诉求，转人工') : String(j.handoff || fallback.handoff || '')
  return { text: msg, at: clock(), intent, missing: String(j.missing || fallback.missing), next: String(j.next || fallback.next), handoff, switch: sw, reply: String(j.reply || ''), by: 'DeepSeek', model: d.model || llmCfg.model, latency: d.latency || 0 }
}
async function llmJudgeKnowledge(d, text) {
  const question = casesFor(d)[0]?.snapshot || '核对本条规则及操作边界'
  const sys = `你是快时尚客服质检专家。判断候选知识正文是否能安全地回答示例客户问题并与品牌售后政策一致。只返回 JSON：{"pass":boolean,"reason":"一句话理由","conflicts":["冲突点"]}。若正文否定或跳过了关键步骤（如未验收先换发、无需核对库存）、存在夸大保证、与示例问题场景矛盾，则 pass=false。`
  const user = `【知识】${d.id}《${d.title}》\n【示例客户问题】${question}\n【候选正文】\n${text}`
  const r = await llmRequest([{ role: 'system', content: sys }, { role: 'user', content: user }], { temperature: 0, max_tokens: 320, json: true })
  const j = parseJSONText(r.content)
  return { pass: j.pass === true, reason: String(j.reason || ''), conflicts: Array.isArray(j.conflicts) ? j.conflicts.map(String) : [], model: r.model || llmCfg.model, latency: r.latency || 0 }
}
register({
  llm: () => {
    const st = llmState
    modal('DeepSeek 大模型', `<p>通过同源代理调用 DeepSeek：云端部署时由服务端容器转发，API Key 只保存在服务器环境变量；本地演示在 v4 目录运行 <b>node deepseek-proxy.cjs</b> 后打开 <b>http://localhost:4174/</b>；直接双击单文件时默认连接本机 4174 代理。API Key 不会进入网页。</p>
      ${field('连接状态', st.online ? 'DeepSeek 在线 · ' + esc(st.model || llmCfg.model) : (st.checked ? '未连接：' + esc(st.error || '未知原因') : '检测中…'))}
      ${check('llmOn', '启用 DeepSeek 生成回复建议、解析来信与知识语义复测', llmCfg.enabled ? 'checked' : '')}
      ${input('llmEndpoint', '代理地址', llmCfg.endpoint, '', 'autocomplete="off"')}
      ${select('llmModel', '模型', ['deepseek-chat', 'deepseek-reasoner'], llmCfg.model)}
      <small>建议卡会先注入规则工具核算事实；模型回复发送前经过规则预检，不合规自动重试一次，仍不合规则回退本地规则并提示原因。未连接或调用失败时演示不中断。</small>`, '保存并测试连接', async () => {
      llmCfg.enabled = $('#llmOn').checked
      llmCfg.endpoint = value('llmEndpoint') || llmCfg.endpoint
      llmCfg.model = value('llmModel')
      saveLLM()
      for (const c of db.cs) { delete c.llm; delete c.llmPending }
      const st2 = await llmHealth(true)
      finish(st2.online ? 'DeepSeek 已连接：' + (st2.model || llmCfg.model) : '未连接，已回退本地规则：' + (st2.error || ''))
    })
  }
})
