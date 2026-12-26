// For a disposable headless profile only. The shipped client never runs this fence.
export const SCRIPT_LAB_PROMPT = '仅此离线试验另支持 iui-js 围栏。在原有方式无法表达用户要的连续模拟、自由操作或累积轨迹时才使用。它是独立 HTML 片段，沿用相同主题，可用原生 DOM、Canvas 和末尾的内联 script。只实现核心行为，优先一个简短的可玩版本，复用默认样式，用简洁可读的代码，不做完整应用。禁止外部资源、网络、导航、访问父页、存储和工具。动画提供暂停。普通 html 仍禁用脚本。'

// Optional latency experiment, a suggestion only. Measure actual turn time.
const BRIEF = ' 本次以即时可用为目标，直接给第一个简洁可用版本，交互能跑就收手。普通片段以 600 字符为参考，连续模拟约 2500 字符。用浏览器和宿主的现成样式，不做额外装饰或功能。只需在本条消息里展示，不写文件、查手册、调用工具或自行测试。'

export function applyScriptLab(ctx, { brief = false } = {}) {
  ctx.inject(['systemPrompt'], scope => scope.systemPrompt.section({
    name: 'miopiik-iui:offline-script-lab',
    order: 672, interpolate: false, text: () => SCRIPT_LAB_PROMPT + (brief ? BRIEF : ''),
  }))
}
