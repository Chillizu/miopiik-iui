<ui density="auto" fallback="A 的命中范围是 0–1 帧，B 是 0–9 帧；在 2–9 帧这段，A 已判未命中而 B 仍判命中。边界 1 帧和 9 帧都还算命中。拖动偏差滑杆并切换帧率，可看折合毫秒和当前判定。">
  <state name="offset" value="5"/>
  <state name="fps" value="30"/>
  <derive name="ms" expr="round($state.offset * 1000 / $state.fps, 0)"/>
  <derive name="zone" expr="$state.offset &lt;= 1 ? 'sameHit' : ($state.offset &lt;= 9 ? 'diff' : 'sameMiss')"/>
  <drawing width="580" height="160" label="命中范围：A 行覆盖 0 到 1 帧，B 行覆盖 0 到 9 帧，差行标出 2 到 9 帧这段只有 B 判命中的区间">
    <rect at="[40,48]" width="80" height="18" fill="accent"/>
    <rect at="[40,73]" width="400" height="18" fill="info"/>
    <rect at="[120,98]" width="320" height="18" fill="warning"/>
    <label at="[36,62]" size="12" align="end" fill="text">A</label>
    <label at="[36,87]" size="12" align="end" fill="text">B</label>
    <label at="[36,112]" size="12" align="end" fill="text">差</label>
    <line from="[40,126]" to="[560,126]" stroke="border" stroke-width="1"/>
    <label at="[60,142]" size="10" align="middle" fill="muted">0</label>
    <label at="[100,142]" size="10" align="middle" fill="muted">1</label>
    <label at="[140,142]" size="10" align="middle" fill="muted">2</label>
    <label at="[180,142]" size="10" align="middle" fill="muted">3</label>
    <label at="[220,142]" size="10" align="middle" fill="muted">4</label>
    <label at="[260,142]" size="10" align="middle" fill="muted">5</label>
    <label at="[300,142]" size="10" align="middle" fill="muted">6</label>
    <label at="[340,142]" size="10" align="middle" fill="muted">7</label>
    <label at="[380,142]" size="10" align="middle" fill="muted">8</label>
    <label at="[420,142]" size="10" align="middle" fill="muted">9</label>
    <label at="[460,142]" size="10" align="middle" fill="muted">10</label>
    <label at="[500,142]" size="10" align="middle" fill="muted">11</label>
    <label at="[540,142]" size="10" align="middle" fill="muted">12</label>
  </drawing>
  <slider bind="$state.offset" min="0" max="12" step="1" label="字幕偏差（帧）"/>
  <segmented bind="$state.fps" options="[24,25,30,60]" label="帧率"/>
  <row>
    <metric label="偏差" value="{{ $state.offset }} 帧"/>
    <metric label="折合" value="{{ $derive.ms }} ms"/>
  </row>
  <callout when="$derive.zone" is="sameHit">0–1 帧：两套都算命中，没有分歧（1 帧是 A 的边界）。</callout>
  <callout when="$derive.zone" is="diff">2–9 帧：A 已判未命中，B 仍算命中——差别就在这段（9 帧是 B 的边界）。</callout>
  <callout when="$derive.zone" is="sameMiss">10 帧起：两套都判未命中。</callout>
</ui>
