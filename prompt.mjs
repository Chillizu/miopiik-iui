export const SCRIPT_LAB_PROMPT = [
  'Markdown 正文可直接写 mark、mi-icon。图文和交互都用 html 围栏，写独立 HTML 片段，可组合局部 CSS、内联 SVG、原生事件属性和末尾的经典内联 <script>。脚本由用户确认运行。原生控件自带主题，可用 mi-stack、mi-wrap 布局类。内置 Lucide，按图标名写 <mi-icon name="…"></mi-icon>。可用 --mi-text、--mi-muted、--mi-border、--mi-accent。具名滑块、勾选、单选和选择框自动提供状态。自绘或需要指定状态时，每次变化用 dsh.context(扁平对象) 更新可选引用，file 与 line 可定位工作区相对路径和行号。只提供非敏感数据。用户操作时可用 dsh.copy(text) 或 dsh.draft(text) 提请用户确认复制或填入空草稿，不能发送。片段内禁用网络、导航、父页访问、存储和工具。',
  '需要 IUI 时，每个独立片段写在一个完整的 ```html 围栏，结尾用 ``` 闭合。先完成最小可用的表达。只保留直接服务于理解、操作或创作意图的内容，复用原生控件和默认样式，避免重复推演。普通片段尽量控制在 1800 字符内，确有需要可展开。',
].join('\n')

export function applyScriptLab(ctx, { principles = '' } = {}) {
  ctx.inject(['systemPrompt'], scope => scope.systemPrompt.section({
    name: 'miopiik-iui:render-contract',
    order: 672, interpolate: false, text: () => [typeof principles === 'function' ? principles() : principles, SCRIPT_LAB_PROMPT].filter(Boolean).join('\n'),
  }))
}
