/**
 * MiOpIIk IUI — the plugin's own page: Plugins → Installed → MiOpIIk IUI.
 *
 * The render preference is browser-local. Prompt generation is a Host setting.
 * Both appear with the live preview on the same plugin page.
 * Trusted plugin chrome only: theme tokens, no gradients, no fake switches.
 */
const IUI_PREF_KEY = 'miopiik.markdownEmbeds'
const IUI_RENDER_LABEL = '在聊天中显示 IUI'
const IUI_ENHANCED_LABEL = '增强视觉构思'
const IUI_ENCOURAGEMENT_LABEL = 'IUI 鼓励程度'
const IUI_PLUGIN_ENTRY = 'miopiik-iui'
const IUI_ENCOURAGEMENT_OPTIONS = [
  { value: 'restrained', label: '克制' },
  { value: 'balanced', label: '平衡' },
  { value: 'eager', label: '积极' },
]
const IUI_ENCOURAGEMENT_HINTS = {
  restrained: '克制 · 能用文字说清时不画界面',
  balanced: '平衡 · 有能用界面更好表达的关系就主动用（默认）',
  eager: '积极 · 更偏好视觉表达，有可比较的关系就主动配界面',
}

const IUI_PREVIEW_ML = `<ui title="活动概览" fallback="7 日活跃 1,248；30 日活跃 4,826">
  <state name="v" value='{"range":{"total":"1,248","change":"+12.6%","points":[["一",92],["二",118],["三",105],["四",148],["五",167],["六",191],["日",220]]},"detail":true,"q":""}'/>
  <column>
    <metric label="活跃访问" value="$state.v.range.total" unit="次" delta="$state.v.range.change"/>
    <segmented bind="$state.v.range" options='[{"label":"近 7 天","value":{"total":"1,248","change":"+12.6%","points":[["一",92],["二",118],["三",105],["四",148],["五",167],["六",191],["日",220]]}},{"label":"近 30 天","value":{"total":"4,826","change":"+8.3%","points":[["第1周",940],["第2周",1080],["第3周",1275],["第4周",1531]]}}]'/>
    <chart kind="line" series="$state.v.range.points" source="虚构演示数据"/>
    <toggle label="明细表" bind="$state.v.detail"/>
    <input bind="$state.v.q" placeholder="过滤渠道…"/>
    <table columns='["渠道","活跃"]' rows='[["Web 客户端",742],["CLI",331],["API",175]]' caption="虚构演示数据" filter="$state.v.q" when="$state.v.detail"/>
  </column>
</ui>`
function iuiIsEnabled() {
  try { return localStorage.getItem(IUI_PREF_KEY) !== '0' } catch { return true }
}

// Official primitives when the running DSH shell exposes them; plain token
// elements otherwise so the page never breaks on a foreign shell.
const IUI_PRIMITIVES = IUI_UI
const IuiSwitch = IUI_PRIMITIVES?.Switch
const IuiSegmentedControl = IUI_PRIMITIVES?.SegmentedControl

const IUI_PAGE = {
  root: {
    display: 'flex', flexDirection: 'column', gap: 16,
    width: '100%', minWidth: 0, boxSizing: 'border-box',
    color: 'var(--dsw-alias-label-primary)', fontFamily: 'inherit',
  },
  section: { display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 },
  title: { margin: 0, fontSize: 13, fontWeight: 500, lineHeight: '18px' },
  hint: {
    margin: 0, fontSize: 12, lineHeight: '18px',
    color: 'var(--dsw-alias-label-tertiary)', overflowWrap: 'anywhere',
  },
  switchRow: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '6px 0', minWidth: 0,
    borderTop: '.5px solid var(--dsw-alias-border-l2)',
    borderBottom: '.5px solid var(--dsw-alias-border-l2)',
  },
  switchLabel: { fontSize: 13, fontWeight: 500, lineHeight: '20px', flex: 'none' },
  status: {
    display: 'flex', gap: 10, flexWrap: 'wrap',
    fontSize: 11.5, lineHeight: '16px',
    color: 'var(--dsw-alias-label-tertiary)',
  },
  preview: {
    border: '.5px solid var(--dsw-alias-border-l4)',
    borderRadius: 'var(--dsw-radius-lg)',
    background: 'var(--dsw-alias-bg-layer-1)',
    padding: '12px clamp(9px, 2vw, 17px)', minHeight: 142, minWidth: 0, overflow: 'hidden',
  },
}

function IuiToggle({ enabled, onToggle, label = IUI_RENDER_LABEL, disabled = false }) {
  if (IuiSwitch) {
    return h(IuiSwitch, { checked: enabled, onChange: onToggle, label, title: label, disabled })
  }
  return h(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': enabled,
      'aria-label': label,
      'data-iui-settings-toggle': label === IUI_RENDER_LABEL ? '1' : undefined,
      disabled,
      onClick: onToggle,
      style: {
        boxSizing: 'border-box', position: 'relative', flex: '0 0 auto',
        width: 36, height: 20, padding: 2, border: 0, borderRadius: 999,
        background: enabled ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l3)',
        cursor: disabled ? 'default' : 'pointer',
      },
    },
    h('span', {
      'aria-hidden': true,
      style: {
        display: 'block', width: 16, height: 16, borderRadius: '50%',
        background: enabled ? 'var(--dsw-alias-label-primary-foreground)' : 'var(--dsw-alias-switch-thumb)',
        transform: enabled ? 'translateX(16px)' : 'translateX(0)',
        transition: 'transform .12s ease',
      },
    }),
  )
}

function IuiEnhancedPromptSetting({ formSource }) {
  const snapshot = React.useSyncExternalStore(formSource.subscribe, formSource.getSnapshot)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState('')
  if (snapshot?.status !== 'ready' || typeof snapshot.value?.enhancedVisuals !== 'boolean') return null
  const enabled = snapshot.value.enhancedVisuals
  const writable = snapshot.writable === true
  const toggle = async () => {
    if (!writable || saving) return
    setSaving(true)
    setError('')
    try {
      if (!await formSource.set('enhancedVisuals', !enabled)) setError('保存被拒绝，请查看当前设置后重试。')
    } catch {
      setError('无法保存，请检查 DSH 连接后重试。')
    } finally {
      setSaving(false)
    }
  }
  const status = saving ? '正在保存…' : !writable ? '当前 profile 设置为只读' : enabled ? '已开启 · 作用于此 profile 的后续回复' : '默认关闭 · 开启后模型会更主动地组织图形和交互'
  return h(
    'div',
    { style: { ...IUI_PAGE.switchRow, flexWrap: 'wrap' }, 'data-iui-enhanced-prompt': enabled ? 'enabled' : 'disabled' },
    h('span', { style: IUI_PAGE.switchLabel }, IUI_ENHANCED_LABEL),
    h('span', { role: error ? 'alert' : 'status', style: { ...IUI_PAGE.hint, flex: '1 1 150px' } }, error || status),
    h(IuiToggle, { label: IUI_ENHANCED_LABEL, enabled, onToggle: toggle, disabled: !writable || saving }),
  )
}

function IuiEncouragementControl({ value, onChange, disabled }) {
  if (IuiSegmentedControl) {
    return h(IuiSegmentedControl, {
      id: 'iui-encouragement',
      value,
      options: IUI_ENCOURAGEMENT_OPTIONS,
      onChange,
      label: IUI_ENCOURAGEMENT_LABEL,
      disabled,
    })
  }
  return h(
    'div',
    { role: 'radiogroup', 'aria-label': IUI_ENCOURAGEMENT_LABEL, style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
    ...IUI_ENCOURAGEMENT_OPTIONS.map((option) => h(
      'button',
      {
        key: option.value,
        type: 'button',
        role: 'radio',
        'aria-checked': value === option.value,
        disabled,
        onClick: () => { if (value !== option.value) onChange(option.value) },
        style: {
          minBlockSize: 28, padding: '4px 10px', borderRadius: 8,
          border: value === option.value
            ? '1px solid var(--dsw-alias-brand-primary)'
            : '.5px solid var(--dsw-alias-border-l3)',
          background: value === option.value ? 'var(--dsw-alias-bg-module-platform)' : 'transparent',
          color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: 12,
          cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1,
        },
      },
      option.label,
    )),
  )
}

function IuiEncouragementSetting({ formSource }) {
  const snapshot = React.useSyncExternalStore(formSource.subscribe, formSource.getSnapshot)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState('')
  if (snapshot?.status !== 'ready' || typeof snapshot.value?.encouragement !== 'string') return null
  const level = snapshot.value.encouragement
  const writable = snapshot.writable === true
  const change = async (next) => {
    if (!writable || saving || next === level) return
    setSaving(true)
    setError('')
    try {
      if (!await formSource.set('encouragement', next)) setError('保存被拒绝，请查看当前设置后重试。')
    } catch {
      setError('无法保存，请检查 DSH 连接后重试。')
    } finally {
      setSaving(false)
    }
  }
  const status = saving
    ? '正在保存…'
    : !writable
      ? '当前 profile 设置为只读'
      : IUI_ENCOURAGEMENT_HINTS[level] ?? IUI_ENCOURAGEMENT_HINTS.balanced
  return h(
    'div',
    { style: { ...IUI_PAGE.switchRow, flexWrap: 'wrap' }, 'data-iui-encouragement-setting': level },
    h('span', { style: IUI_PAGE.switchLabel }, IUI_ENCOURAGEMENT_LABEL),
    h('span', { role: error ? 'alert' : 'status', style: { ...IUI_PAGE.hint, flex: '1 1 170px' } }, error || status),
    h(IuiEncouragementControl, { value: level, onChange: change, disabled: !writable || saving }),
  )
}

function IuiPluginPage({ formSource }) {
  const [enabled, setEnabled] = React.useState(iuiIsEnabled)
  const [error, setError] = React.useState('')

  const toggle = () => {
    const next = !enabled
    try {
      localStorage.setItem(IUI_PREF_KEY, next ? '1' : '0')
      setEnabled(next)
      setError('')
      // The host memoizes Markdown nodes: refresh to rehydrate historical messages.
      if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload()
    } catch {
      setError('无法保存设置。请检查此网站的浏览器存储权限。')
    }
  }
  return h(
    'div',
    { 'data-iui-plugin-settings': '1', style: IUI_PAGE.root },
    h('p', { style: IUI_PAGE.hint }, '把模型回复里的 iui 围栏渲染成可交互的图表、表格和图形；不注册工具、不产生消息。'),
    h(
      'div',
      { style: IUI_PAGE.switchRow },
      h('span', { style: IUI_PAGE.switchLabel }, IUI_RENDER_LABEL),
      h('span', { 'data-iui-settings-status': enabled ? 'enabled' : 'disabled', style: IUI_PAGE.hint }, enabled ? '已开启 · 仅作用于当前浏览器' : '已关闭 · iui 围栏按代码块显示'),
      h(IuiToggle, { enabled, onToggle: toggle }),
    ),
    error ? h('p', { role: 'alert', style: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
    formSource === null ? null : h(IuiEnhancedPromptSetting, { formSource }),
    formSource === null ? null : h(IuiEncouragementSetting, { formSource }),
    h(
      'section',
      { style: IUI_PAGE.section },
      h('h3', { style: IUI_PAGE.title }, '效果预览'),
      h(
        'div',
        { 'data-iui-settings-preview': enabled ? 'live' : 'paused', style: IUI_PAGE.preview },
        enabled
          ? renderIuiFence(IUI_PREVIEW_ML)
          : h(
              'div',
              { role: 'status', style: { minHeight: 142, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 5, color: 'var(--dsw-alias-label-tertiary)' } },
              h('strong', { style: { fontSize: 12, fontWeight: 650 } }, '预览已暂停'),
              h('span', { style: { fontSize: 11, textAlign: 'center', overflowWrap: 'anywhere' } }, '开启「在聊天中显示 IUI」即可恢复预览。'),
            ),
      ),
    ),
    h(
      'div',
      { 'data-iui-plugin-status': '1', style: IUI_PAGE.status },
      h('span', { 'data-iui-plugin-version': '1' }, 'v' + IUI_PLUGIN_VERSION),
      h('span', { 'data-iui-fence-state': 'native' }, '原生 Markdown 围栏层已接入'),
    ),
  )
}

function iuiPromptFormSource(ctx) {
  if (typeof ctx.inject !== 'function') return null
  let form = null
  const listeners = new Set()
  const notify = () => { for (const listener of listeners) listener() }
  ctx.inject(['configForms'], (scope) => {
    const current = scope.configForms?.get?.(IUI_PLUGIN_ENTRY)
    if (current == null) return
    form = current
    const unsubscribe = current.subscribe(notify)
    notify()
    return () => {
      unsubscribe()
      if (form !== current) return
      form = null
      notify()
    }
  })
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => form?.getSnapshot() ?? null,
    set: (field, value) => form?.set(field, value) ?? false,
  }
}

function registerIuiSettings(ctx) {
  if (!ctx.slots || typeof ctx.slots.inject !== 'function') return
  const formSource = iuiPromptFormSource(ctx)
  // 唯一入口：插件页承载全部可调项与状态；不再注册设置页页签。
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: IUI_PLUGIN_ENTRY,
  }, () => h(IuiPluginPage, { formSource })))
}
