/**
 * 按需注入的完整示例。
 *
 * 常驻章程（IUI_CHARTER）只保留可操作的表达规则与最低限度正确语法；
 * 长示例放在这里，由「增强视觉构思」开启时随 IUI_VISUAL_GUIDANCE 一起注入。
 * 这样默认上下文不被示例占满，示例本身也能被测试单独抽出解析与校验。
 */

/** Three literal backticks, built at runtime so this file carries no bare code fence. */
const FENCE = '\u0060\u0060\u0060'

export const IUI_PROMPT_EXAMPLES = [
  `并排核对固定选项时，一张小表就够了：
${FENCE}iui
<ui fallback="单人版仅自己访问，协作版项目成员可访问">
<table columns='["方案","可访问者"]' rows='[["单人版","自己"],["协作版","项目成员"]]'/>
</ui>
${FENCE}`,
  `体验离散设置时，共同信息只写一次，用 views 切换差异：
${FENCE}iui
<ui fallback="普通模式显示名称和时间；精简模式只显示名称">
<views label="显示模式">
  <view label="普通"><text text="名称和时间"/></view>
  <view label="精简"><text text="只显示名称"/></view>
</views>
</ui>
${FENCE}`,
  `例如解释影长变化，让图旁的切换器同时更新光路、图注和影长：
${FENCE}iui
<ui density="auto" fallback="光线越贴近地面，同一根竖杆的影子越长">
<state name="sun" value='"low"'/>
<state name="top" value="[83,37]"/>
<state name="foot" value="[83,94]"/>
<derive name="end" expr="$state.sun == 'low' ? [265,94] : [117,94]"/>
<drawing width="300" height="122" label="太阳高度如何改变同一根杆的影长" bind="$state.sun">
  <line from="[24,94]" to="[282,94]" stroke="border" stroke-width="2"/>
  <line from="$state.top" to="$state.foot" stroke="text" stroke-width="4"/>
  <line from="$state.top" to="$state.end" stroke="accent"/>
  <line from="$state.foot" to="$state.end" stroke="warning" stroke-width="5"/>
  <view label="太阳较低" value="low" caption="斜光擦过杆顶，在很远处遇到地面。"/>
  <view label="太阳较高" value="high" caption="光线更陡，影子的末端更接近杆底。"/>
</drawing>
<metric label="示意影长" value="at($state.end,0) - at($state.foot,0)" unit="画布单位"/>
</ui>
${FENCE}`,
  `例如在 10 升直壁容器里调节注水量，让图上的水位和占比从同一份计算更新：
${FENCE}iui
<ui density="auto" fallback="直壁容器里，注入 4 升水占容器高度和容量的 40%">
  <state name="liters" value="4"/>
  <state name="showLimit" value="false"/>
  <derive name="level" expr="10 * $state.liters"/>
  <derive name="waterTop" expr="110 - $state.level"/>
  <slider label="注入量" bind="$state.liters" min="1" max="10" step="1" unit="L"/>
  <toggle label="显示满刻度" bind="$state.showLimit"/>
  <row>
    <drawing width="240" height="124" label="10 升直壁容器的液位示意">
      <rect x="76" y="$state.waterTop" width="88" height="$state.level" fill="info" opacity="0.36"/>
      <path d="M76 10 V110 H164 V10" fill="none" stroke="text" stroke-width="2"/>
      <line x1="76" y1="10" x2="164" y2="10" stroke="accent" when="$state.showLimit"/>
    </drawing>
    <metric label="容量占比" value="$state.level" unit="%" weight="primary"/>
  </row>
</ui>
${FENCE}`,
  `例如解释天空放晴后积水为何还在，使用一条曲线覆盖降雨和排水两个阶段。假定前 4 秒净积水每秒 3 升，停雨后每秒排走 2 升，第 10 秒排完：
${FENCE}iui
<ui density="auto" fallback="停雨时还有 12 升水，继续排 6 秒才排完">
  <state name="time" value="4"/>
  <derive name="net" expr="$state.time &lt; 4 ? 3 : ($state.time &lt; 10 ? -2 : 0)"/>
  <chart kind="line" scrub="经过时间" bind="$state.time" x-unit="秒" y-unit="升" series='[[0,0],[4,12],[10,0]]' marks='[[4,"停雨"],[10,"排完"]]'/>
  <metric label="这一刻净变化" value="$state.net" unit="升/秒"/>
</ui>
${FENCE}`,
]
