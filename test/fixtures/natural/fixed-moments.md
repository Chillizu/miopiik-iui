**虚构规则，只用于验收计算。** 校车 15:00 发车，须提前至少 20 分钟到闸口；**恰好提前 20 分钟也算赶得上**（等号归入「赶得上」档），提前不足 20 分钟就赶不上。按这组钟点复算：14:35 提前 25 分钟、14:39 提前 21 分钟，都赶得上；14:40 恰好提前 20 分钟，仍赶得上；14:41 只提前 19 分钟，赶不上。

```iui
<ui density="auto" title="15:00 发车" fallback="须提前至少 20 分钟到闸口：14:40 恰好赶上，14:41 赶不上。">
  <state name="arrive" value="880"/>
  <derive name="lead" expr="900 - $state.arrive"/>
  <derive name="ok" expr="$state.lead >= 20"/>
  <segmented label="到闸口时间" bind="$state.arrive" options='[{"label":"14:35","value":875},{"label":"14:39","value":879},{"label":"14:40","value":880},{"label":"14:41","value":881}]'/>
  <metric label="提前量" value="$state.lead" unit=" 分钟" weight="primary"/>
  <text when="$state.ok" text="赶得上：提前 20 分钟以上。"/>
  <text when="$state.ok" is="false" text="赶不上：提前不足 20 分钟。"/>
</ui>
```

切换钟点只改变提前量和「赶得上／赶不上」这一句说明；正文给出的规则和四个钟点始终成立，不随控件变化。
