// Keep the editorial choice independent of the installed vocabulary.
export const IUI_STYLE_HINT = '由内容和创作意图决定构图、节奏与风格。可以自绘，也可以混用文字、图形与交互。'

export const IUI_PRINCIPLES = [
  'IUI 只影响回答的呈现。任务所需的分析、执行和验证照常进行。由你按内容判断。遵从用户的形式要求，包括只用纯文字。',
  '从读者想看清、尝试或判断的事情出发。顺着读就明白的可以只用文字。把需要在脑中拼合的关系放到一起，让读者能自己核对。各部分分担表达，重复只在有助于定位或比较时保留。',
  IUI_STYLE_HINT,
  '给出判断时，让依据和适用条件无需操作就能找到。区分实测、推断、示意和未知。',
].join('\n')

export const IUI_ENCOURAGEMENT_LEVELS = Object.freeze(['restrained', 'balanced', 'eager'])
export const IUI_DEFAULT_ENCOURAGEMENT = 'balanced'
export const IUI_ENCOURAGEMENT_TEXT = Object.freeze({
  restrained: '克制使用 IUI。用户要求或表达收益明确时使用。',
  balanced: '',
  eager: '主动寻找能让读者少费力、看得更清楚的表达方式。',
})

export const IUI_VISUAL_GUIDANCE = '用构图引导视线，让变化有参照。细节可以表达含义，也可以营造氛围。'
// Match DSH's Standard Schema and settings wire format without a runtime dependency.
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')
function profileField(uid, type, defaultValue) {
  return Object.freeze({
    uid, type,
    meta: { default: defaultValue, volatile: true },
    toJSON() { return { uid, refs: { [uid]: { type, meta: { ...this.meta } } } } },
  })
}

const fields = Object.freeze({
  enhancedVisuals: profileField(2, 'boolean', false),
  encouragement: profileField(3, 'string', IUI_DEFAULT_ENCOURAGEMENT),
  // Retired uid 4 (htmlFirst) stays unused so old profiles cannot select a second grammar.
})

function volatileValue(value) {
  return Object.freeze({
    get: () => value,
    [VOLATILE_WRITE](next) { value = next },
  })
}

function validateConfig(raw) {
  const config = raw ?? {}
  if (typeof config !== 'object' || Array.isArray(config)) return { issues: [{ message: 'Expected an object' }] }
  const result = { ...config }
  delete result.htmlFirst
  for (const [key, field] of Object.entries(fields)) {
    const value = config[key] === undefined ? field.meta.default : config[key]
    if (field.type === 'boolean' && typeof value !== 'boolean') {
      return { issues: [{ message: 'Expected a boolean', path: [key] }] }
    }
    if (key === 'encouragement' && !IUI_ENCOURAGEMENT_LEVELS.includes(value)) {
      return { issues: [{ message: 'Expected restrained, balanced, or eager', path: [key] }] }
    }
    result[key] = volatileValue(value)
  }
  return { value: result }
}

export function readSetting(value) {
  return typeof value?.get === 'function' ? value.get() : value
}

export const Config = Object.assign((raw) => {
  const checked = validateConfig(raw)
  if (checked.issues !== undefined) throw new TypeError(checked.issues[0].message)
  return checked.value
}, {
  uid: 1,
  type: 'object',
  meta: { default: {} },
  dict: fields,
  '~standard': { version: 1, vendor: 'schemastery', validate: validateConfig },
  toJSON() {
    const dict = {}
    const refs = {}
    for (const [key, field] of Object.entries(fields)) {
      dict[key] = field.uid
      Object.assign(refs, field.toJSON().refs)
    }
    refs[this.uid] = { type: this.type, meta: structuredClone(this.meta), dict }
    return { uid: this.uid, refs }
  },
})
