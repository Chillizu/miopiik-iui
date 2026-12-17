/**
 * 按需注入的完整示例。
 *
 * 常驻章程（IUI_CHARTER）只保留可操作的表达规则与最低限度正确语法；
 * 模式示例放在这里，由「增强视觉构思」开启时随 IUI_VISUAL_GUIDANCE 一起注入，
 * 也作为 miopiik-iui-syntax skill 的参考内容。示例是模式参考，不是固定模板。
 */

/** Three literal backticks, built at runtime so this file carries no bare code fence. */
const FENCE = '\u0060\u0060\u0060'

export const IUI_PROMPT_EXAMPLES = [
  `模式：views 替代宽表；示范：少量方案用视图切换承载文字与读数；按内容重排，不照搬。
同步策略的权衡，用 views 切换比把长段说明塞进表格更清楚：
${FENCE}iui
<ui density="auto" fallback="强一致延迟较高但零脏读；最终一致延迟低，允许短暂旧值。">
  <views label="同步策略">
    <view label="强一致" value="strong" caption="写后立即同步所有副本，适合账务与库存。">
      <row>
        <metric label="典型延迟" value="85" unit="ms"/>
        <metric label="脏读风险" value="0" unit="%"/>
      </row>
      <text text="副本不可用时会阻塞写入，需要准备故障切换。"/>
      <details label="适用前提">
        <text text="跨机房延迟稳定，业务不能接受超卖或重复扣款。"/>
      </details>
    </view>
    <view label="最终一致" value="eventual" caption="先落主库再异步复制，适合动态与浏览计数。">
      <row>
        <metric label="典型延迟" value="18" unit="ms"/>
        <metric label="复制窗口" value="200" unit="ms"/>
      </row>
      <text text="写入吞吐高，但读请求可能短暂看到旧值。"/>
      <details label="适用前提">
        <text text="界面可容忍毫秒级延迟，或支持客户端乐观更新。"/>
      </details>
    </view>
  </views>
</ui>
${FENCE}`,
  `模式：分层概览小页；示范：真两列 grid + card，明细收进 details；按内容重排，不照搬。
把发布结论、信号和待观察项排成一张小页，比都塞进表格更好扫读：
${FENCE}iui
<ui density="auto" fallback="灰度放量 40%，成功率 99.2%、P95 延迟 210ms；2 个旧版导出接口偶发超时。">
  <grid columns="2">
    <card title="发布总览" span="2">
      <row>
        <metric label="请求成功率" value="99.2" unit="%" delta="+0.4" tone="success"/>
        <metric label="P95 延迟" value="210" unit="ms" delta="+35" tone="warning"/>
        <metric label="告警数" value="2" unit="条"/>
      </row>
      <progress label="灰度放量" value="40" max="100"/>
    </card>
    <card title="正向信号">
      <text text="新缓存命中率提升，静态接口负载下降。"/>
    </card>
    <card title="待观察项">
      <text text="2 个旧版导出接口在高并发下偶发超时。"/>
      <details label="看采样记录">
        <table columns='["接口","超时次数"]' rows='[["/export/v1",5],["/report/csv",3]]'/>
      </details>
    </card>
  </grid>
</ui>
${FENCE}`,
  `模式：时间重叠与阶段；示范：chart(interval) 配 scrub 和 marks 看并发瓶颈；按内容重排，不照搬。
一次请求的并发阶段：
${FENCE}iui
<ui density="auto" fallback="一次请求约 420ms：鉴权后并行读缓存与校验库存，库存校验是慢查询瓶颈。">
  <state name="t" value="180"/>
  <derive name="active" expr="$state.t &lt; 80 ? 1 : ($state.t &lt; 190 ? 2 : 1)"/>
  <derive name="phase" expr="$state.t &lt; 80 ? '当前阶段：串行鉴权' : ($state.t &lt; 190 ? '当前阶段：缓存与库存并行' : ($state.t &lt; 300 ? '当前阶段：等待慢查询返回' : '当前阶段：聚合响应'))"/>
  <chart kind="interval" label="请求并发阶段（示意）" x-unit="ms" domain='[0,420]' scrub="观察时刻" bind="$state.t" marks='[[80,"鉴权完成"],[300,"并发汇合"]]' series='[["网关鉴权",0,80,"校验令牌","info"],["缓存读取",80,190,"命中商品","success"],["库存校验",80,300,"慢查询瓶颈","warning"],["聚合响应",300,420,"组装 JSON","neutral"]]'/>
  <row>
    <metric label="当前时刻" value="$state.t" unit="ms"/>
    <metric label="并行任务" value="$state.active" unit="个"/>
  </row>
  <text text="$state.phase"/>
</ui>
${FENCE}`,
  `模式：交互式参数权衡；示范：slider、segmented 与 derive 共同驱动读数和柱图；按内容重排，不照搬。
按示意单价比较存储方案，拖动存储量切换计费档位：
${FENCE}iui
<ui density="auto" fallback="按示意单价，存储量越大，归档存储总费用越有优势。">
  <state name="gb" value="200"/>
  <state name="tier" value='"standard"'/>
  <derive name="stdCost" expr="round($state.gb * 0.12, 1)"/>
  <derive name="coldCost" expr="round($state.gb * 0.04 + 12, 1)"/>
  <derive name="picked" expr="$state.tier == 'standard' ? $state.stdCost : $state.coldCost"/>
  <derive name="bars" expr="[['标准存储', $state.stdCost], ['归档存储', $state.coldCost]]"/>
  <slider label="预计存储量" bind="$state.gb" min="50" max="1000" step="50" unit="GB"/>
  <segmented bind="$state.tier" options='[{"label":"标准存储","value":"standard"},{"label":"归档存储","value":"cold"}]'/>
  <row>
    <metric label="所选月费" value="$state.picked" unit="元"/>
    <metric label="两者差额" value="round(abs($state.stdCost - $state.coldCost), 1)" unit="元"/>
  </row>
  <progress label="占 120 元预算" value="clamp(round($state.picked / 120 * 100, 0), 0, 100)" max="100"/>
  <chart kind="bar" label="月费对比" y-unit="元" series="$state.bars" source="虚构示意单价"/>
</ui>
${FENCE}`,
  `模式：可切换状态的关系图；示范：diagram 与 toggle/when 表达降级路径；按内容重排，不照搬。
正常请求和超时降级路径：
${FENCE}iui
<ui density="auto" fallback="正常请求经网关转发至订单服务；开启降级后，超时请求转入只读缓存兜底。">
  <state name="fallbackOn" value="true"/>
  <toggle label="显示降级兜底路径" bind="$state.fallbackOn"/>
  <diagram>
    <lane label="接入层">
      <node id="gw" label="API 网关" note="超时 500ms"/>
    </lane>
    <lane label="服务层">
      <node id="svc" label="订单服务"/>
      <node id="cache" label="只读缓存" note="兜底数据" when="$state.fallbackOn"/>
    </lane>
    <edge from="gw" to="svc" label="正常转发"/>
    <edge from="gw" to="cache" label="超时降级" when="$state.fallbackOn"/>
  </diagram>
</ui>
${FENCE}`,
  `模式：同一数据多视角；示范：views 切换 donut/bar/table，共享同一组示意数据；按内容重排，不照搬。
本周工单来源：
${FENCE}iui
<ui density="auto" fallback="本周 120 条工单中：权限问题 54 条，数据同步 36 条，界面显示 30 条。">
  <views label="查看方式">
    <view label="占比" value="donut">
      <chart kind="donut" label="工单占比" series='[["权限问题",54],["数据同步",36],["界面显示",30]]' source="示意数据"/>
    </view>
    <view label="数量" value="bar">
      <chart kind="bar" label="工单数量" y-unit="条" series='[["权限问题",54],["数据同步",36],["界面显示",30]]' source="示意数据"/>
    </view>
    <view label="明细" value="table">
      <table columns='["类型","数量","占比"]' rows='[["权限问题",54,"45%"],["数据同步",36,"30%"],["界面显示",30,"25%"]]'/>
    </view>
  </views>
</ui>
${FENCE}`,
  `模式：线性步骤；示范：steps 包 step 表达先后顺序；按内容重排，不照搬。
发布分三步，先检查再灰度：
${FENCE}iui
<ui density="auto" fallback="发布三步：检查配置、灰度放量、观察或回滚。">
  <steps>
    <step title="检查配置" note="确认开关与权限" tone="info"/>
    <step title="灰度放量" note="先放 10% 流量"/>
    <step title="观察或回滚" note="指标异常就回退" tone="warning"/>
  </steps>
</ui>
${FENCE}`,
  `模式：交互式原理示意；示范：drawing 的液位与读数同源更新；按内容重排，不照搬。
例如在 10 升直壁容器里调节注水量，让图上的水位和占比从同一份计算更新：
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
  `模式：固定画布的局部界面草图；示范：少量代表元素与 view 切换状态，不假装响应式聊天布局；按内容重排，不照搬。
聊天界面只画结构与两种状态的局部示意：
${FENCE}iui
<ui density="auto" fallback="聊天界面结构示意：助手居左、用户居右，底部固定输入栏；空态时居中引导。">
  <state name="mode" value='"chat"'/>
  <drawing width="360" height="196" label="聊天界面低保真草图" bind="$state.mode">
    <rect x="4" y="4" width="352" height="188" rx="12" fill="surface" stroke="border"/>
    <view label="对话态" value="chat" caption="仅用两条代表消息说明左右排布关系。">
      <circle cx="28" cy="40" r="12" fill="accent" opacity="0.18"/>
      <label x="28" y="44" text="AI" size="10" align="middle" fill="accent"/>
      <rect x="48" y="20" width="216" height="44" rx="10" fill="neutral" opacity="0.12"/>
      <label x="60" y="38" text="已整理 3 个备选方案。" size="12"/>
      <label x="60" y="54" text="需要按成本排序吗？" size="11" fill="muted"/>
      <rect x="128" y="80" width="184" height="40" rx="10" fill="accent" opacity="0.16"/>
      <label x="300" y="104" text="好，优先看最低月费。" size="12" align="end"/>
      <circle cx="332" cy="100" r="12" fill="accent"/>
      <label x="332" y="104" text="你" size="10" align="middle" fill="surface"/>
    </view>
    <view label="空态" value="empty" caption="新会话开始前居中展示引导。">
      <circle cx="180" cy="60" r="16" fill="accent" opacity="0.14"/>
      <label x="180" y="64" text="AI" size="11" align="middle" fill="accent"/>
      <label x="180" y="98" text="输入你的问题开始对话" size="12" align="middle" fill="muted"/>
    </view>
    <rect x="16" y="148" width="328" height="32" rx="16" fill="surface" stroke="border"/>
    <label x="32" y="168" text="输入消息…" size="11" fill="muted"/>
    <circle cx="328" cy="164" r="10" fill="accent"/>
    <label x="328" y="168" text="↑" size="10" align="middle" fill="surface"/>
  </drawing>
</ui>
${FENCE}`,
]
