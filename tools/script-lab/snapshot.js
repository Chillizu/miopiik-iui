// Runs inside the sandbox. All reported data is untrusted, including visible labels.
function observePanel(send) {
  const controls = 'input[type=range],input[type=checkbox],input[type=radio],select'
  const buttons = 'button,[role=button],[role=tab],[role=option],summary'
  const ignore = '[hidden],[aria-hidden=true],[contenteditable],[data-iui-private],script,style,textarea'
  const recent = []
  const previous = new WeakMap()
  const marks = new Set()
  let interacted = false
  let clipped = false
  let extra, last, pending, timer, frame
  const short = (s, limit = 46) => (s || '').replace(/\s+/gu, ' ').trim().slice(0, limit)
  const visible = el => el && !el.closest(ignore) && el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
  function label(el) {
    const ids = el.getAttribute('aria-labelledby')?.split(/\s+/u) || []
    const title = el.getAttribute('aria-label') || ids.map(id => document.getElementById(id)?.innerText).join(' ')
    const owner = el.labels?.[0]
    const caption = owner && [...owner.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ')
    const nested = owner && [...owner.children].find(n => visible(n) && !n.matches('input,select,textarea') && !n.querySelector(ignore + ',input,select'))
    return short(title || short(caption) || nested?.innerText || el.innerText || el.title || el.name || el.id)
  }
  function describe(el) {
    const info = { 操作: label(el) }
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const heading = p.querySelector(':scope > :is(h1,h2,h3,h4,h5,h6,legend,[role=heading])')
      if (visible(heading)) { info.区域 = short(heading.innerText); break }
    }
    const text = short(el.parentElement?.firstChild?.nodeType === 3 ? el.parentElement.firstChild.textContent : '')
    const before = el.parentElement?.previousSibling
    const prompt = text || (before?.nodeType === 3 && short(before.textContent))
    if (prompt) info.附近 = short(prompt, 22)
    if (el.matches(buttons)) {
      const peers = [...el.parentElement.children].filter(n => n.matches(buttons))
      if (peers.length > 2) info.组内位置 = peers.indexOf(el) + 1
    }
    return info
  }
  function publish() {
    const state = Object.create(null)
    for (const el of document.querySelectorAll(controls)) {
      if (!visible(el) || el.disabled || (el.type === 'radio' && !el.checked)) continue
      const key = short(el.name || el.id || label(el))
      if (!key) continue
      const name = label(el)
      const value = el.tagName === 'SELECT' ? [...el.selectedOptions].map(o => o.label).join('、')
        : el.type === 'checkbox' ? el.checked : el.type === 'range' ? el.valueAsNumber : el.value
      state[key] = typeof value === 'string' ? short(value, 80) : value
      previous.set(el, state[key])
      if (name && name !== key) state[key + '·标签'] = name
    }
    const selected = [...document.querySelectorAll('[aria-pressed=true],[aria-selected=true],details[open]>summary')]
      .filter(visible).map(label).filter(Boolean).slice(0, 8)
    if (selected.length) state.当前选中或展开 = selected
    // Describe visual differences, never infer that an arbitrary class means correctness.
    const groups = []
    const parents = new Set()
    for (const el of marks.size ? document.querySelectorAll(buttons) : []) {
      if (parents.has(el.parentElement) || !visible(el)) continue
      parents.add(el.parentElement)
      const peers = [...el.parentElement.children].filter(n => n.matches(buttons) && visible(n))
      if (peers.length < 2) continue
      const picked = peers.filter(n => [...marks].some(c => n.classList.contains(c)))
      const info = describe(el)
      const key = info.附近 || info.区域
      if (key && picked.length < peers.length && peers.length <= 12 && groups.length < 8) {
        groups.push([key.slice(0, 24), picked.map(label).join('、') || '无'])
      }
    }
    if (groups.length) state.当前同组样式突出项 = groups
    if (recent.length) state.最近操作 = recent.slice()
    if (clipped) state.记录已截断 = true
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        if (!['最近操作','当前选中或展开','当前同组样式突出项','记录已截断'].includes(key)) state[key] = value
      }
    }
    let text = JSON.stringify(state)
    while (text.length > 1024 && state.最近操作?.length > 1) {
      state.最近操作.shift()
      state.记录已截断 = true
      text = JSON.stringify(state)
    }
    if (text.length > 1024) text = '{"提示":"状态超出长度限制，未附加详情"}'
    if (text === '{}') text = 'null'
    if (text !== last) { last = text; send({ kind: 'context', text, interacted }) }
    interacted = false
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; publish() })
  }
  const observer = new MutationObserver(records => {
    if (!pending) return
    for (const r of records) {
      const el = r.target.nodeType === 3 ? r.target.parentElement : r.target
      if (!visible(el) || el.matches('input,select,option') || el.querySelector('input,textarea,select,[contenteditable],[data-iui-private]')) continue
      if (r.type === 'attributes') {
        if (el.matches(buttons) && el === pending.target && r.attributeName === 'class') {
          const added = [...el.classList].filter(c => !(r.oldValue || '').split(/\s+/u).includes(c))
          for (const c of added) if (marks.size < 8) marks.add(c)
        }
      } else {
        const change = short(el.innerText, 62)
        if (change) {
          const old = pending.item.反馈
          pending.item.反馈 = old && !old.includes(change) && old.length + change.length <= 58 ? old + ' · ' + change : change
        }
      }
    }
    schedule()
  })
  function record(event) {
    if (!event.isTrusted) {
      if (event.type !== 'click') { observer.disconnect(); schedule() }
      return
    }
    const target = event.target.closest(event.type === 'click' ? buttons : controls)
    if (!visible(target)) {
      observer.disconnect()
      return
    }
    if (event.type === 'change' && pending?.target === target) { schedule(); return }
    observer.disconnect()
    clearTimeout(timer)
    interacted = true
    const item = describe(target)
    if (event.type !== 'click') {
      delete item.附近
      item.原值 = previous.get(target)
      item.值 = target.tagName === 'SELECT' ? short([...target.selectedOptions].map(o => o.label).join('、'))
        : target.type === 'checkbox' ? target.checked : short(target.value)
      if (target.type === 'range' && pending?.target === target) item.原值 = recent.pop()?.原值
      previous.set(target, item.值)
    }
    recent.push(item)
    if (recent.length > 8) { recent.shift(); clipped = true }
    pending = { target, item }
    let region = target.parentElement
    while (region && region !== document.body && !region.querySelector(':scope > :is(h1,h2,h3,h4,h5,h6,legend,[role=heading])')) region = region.parentElement
    observer.observe(region || document.body, { subtree: true, childList: true, characterData: true,
      attributeFilter: ['class','aria-selected','aria-pressed','open'], attributeOldValue: true })
    timer = setTimeout(() => { observer.disconnect(); pending = null }, 220)
    schedule()
  }
  for (const type of ['click','input','change']) addEventListener(type, record, true)
  addEventListener('reset', () => { recent.length = 0; clipped = false; marks.clear(); schedule() }, true)
  return { publish, skipAuto() { interacted = false }, context(value) {
    if (navigator.userActivation.isActive && window.event?.isTrusted) interacted = true
    extra = value && typeof value === 'object' && !Array.isArray(value) ? value : null
    schedule()
  } }
}
