import assert from 'node:assert/strict'
import test from 'node:test'
import { mountHtmlElements } from '../shared/html-elements.js'
import { chartTraces, writeStatePath } from '../shared/iui-ast.js'
import { evaluateExpr } from '../shared/iui-expr.js'

// Stand-ins for DOM tag access only. Use the actual compiler, state budget and publish callback.
function element(localName, attrs = {}, children = []) {
  return {
    localName, children, namespaceURI: 'http://www.w3.org/1999/xhtml', textContent: '',
    matches(selector) { return selector.split(',').includes(localName) },
    hasAttribute(key) { return Object.hasOwn(attrs, key) },
    getAttribute(key) { return attrs[key] ?? null },
    replaceChildren() { this.children = [] },
  }
}

function mount(elements) {
  const body = Object.assign(new EventTarget(), {
    querySelectorAll(selector) { return selector.includes('mi-chart') ? elements : [] },
  })
  const frames = []
  const diagnostics = []
  const dispose = mountHtmlElements(body, { publish: data => frames.push(data), report: errors => diagnostics.push(errors) })
  return { frames, diagnostics, dispose }
}

test('A named line retains every observation and never treats a long row as one point', () => {
  const values = [40, 37.5, 30, 25, 22.5, 20]
  const line = (series, attrs = {}) => element('mi-chart', {
    kind: 'line', series: JSON.stringify(series), 'y-unit': '%', fallback: '数据格式有误', ...attrs,
  })
  const series = [['留存率', ...values]]
  const invalid = [
    line(series, { 'x-scale': 'linear' }), line(series, { kind: 'bar' }),
    line([[1, 40, 30]], { 'x-scale': 'linear' }), line([['甲', 40, 30], ['乙', 20, 10]]),
    line([['甲', 40, null]]), line([['超限', ...Array(61).fill(2)]]),
  ]
  const { frames, diagnostics, dispose } = mount([line(series), ...invalid])
  const { slots } = frames[0]
  assert.equal(slots.length, 1)
  const { props } = slots[0].item
  assert.equal(props.xScale, 'linear')
  assert.equal(props.yUnit, '%')
  assert.deepEqual(chartTraces(props.series), [
    { label: '留存率', rows: values.map((y, i) => [i + 1, y]) },
  ])
  assert.ok(diagnostics[0].length > 0)
  for (const el of invalid) assert.equal(el.textContent, '数据格式有误')
  dispose()
})

test('HTML chart scrub, chart data, derived values and table expressions share one bounded scope', () => {
  const { frames, diagnostics, dispose } = mount([
    element('mi-chart', { kind: 'line', 'x-scale': 'linear', series: '[[0,3],[3,8]]',
      scrub: '月份', name: 'month', value: '1', play: '2', onclick: 'ignored' }),
    element('mi-calc', { name: 'price', expr: '$state.month * 4' }),
    element('mi-chart', { series: '[["本月",$state.price]]' }),
    element('mi-table', { columns: '["项目","金额"]', rows: '[["本月",$state.price]]' }),
  ])
  const [first] = frames
  const [line, bar, table] = first.slots.map(slot => slot.item)
  assert.equal(line.props.bind, '$state.month')
  assert.equal(line.props.play, 2)
  assert.equal(line.props.xScale, 'linear')
  assert.ok(!Object.hasOwn(line.props, 'onclick'))
  assert.deepEqual(table.props.columns, ['项目', '金额'])
  first.setState(prev => writeStatePath(prev, 'month', 3))
  assert.deepEqual(diagnostics, [[], []])
  for (const [idx, expected] of [4, 12].entries()) {
    for (const item of [bar, table]) {
      const result = evaluateExpr(item.datasetExpression, { state: frames[idx].scopedState })
      assert.deepEqual(result.value, [['本月', expected]])
    }
  }
  dispose()
  first.setState(prev => writeStatePath(prev, 'month', 2))
  assert.equal(frames.length, 2)
})

test('HTML diagrams use validated lanes and links, an invalid chart retains its own fallback', () => {
  const bad = element('mi-chart', { kind: 'bogus', series: '[1]', fallback: '仅保留摘要' })
  const diagram = element('mi-diagram', {}, [
    element('mi-lane', { label: '起点' }, [element('mi-node', { id: 'a', label: '发起' })]),
    element('mi-lane', { label: '终点' }, [element('mi-node', { id: 'b', label: '接收' })]),
    element('mi-edge', { from: 'a', to: 'b', label: '请求' }),
  ])
  const { frames, diagnostics, dispose } = mount([bad, diagram])
  assert.equal(bad.textContent, '仅保留摘要')
  assert.equal(diagnostics[0].length, 1)
  assert.equal(frames[0].slots.length, 1)
  const [slot] = frames[0].slots
  assert.equal(slot.el, diagram)
  assert.deepEqual(slot.item.children.map(node => node.type), ['lane', 'lane', 'edge'])
  assert.equal(slot.item.children[2].props.from, 'a')
  dispose()
})

test('图内重复 id 降级，跨图同名节点各自保留原始内容，DOM 不进入 AST', () => {
  const named = label => element('mi-node', { id: 'cup', label, onclick: 'ignored' }, [element('mi-icon')])
  const latte = named('拿铁')
  const other = named('美式')
  const { frames, diagnostics, dispose } = mount([
    element('mi-diagram', {}, [latte, named('重复')]),
    element('mi-diagram', {}, [other]),
  ])
  const [{ slots, artwork }] = frames
  const [first, second] = slots.map(slot => slot.item.children[0])
  assert.equal(artwork.get(first.id), latte)
  assert.equal(artwork.get(second.id), other)
  assert.deepEqual(first.props, { id: 'cup', label: '拿铁' })
  assert.deepEqual(first.children, [])
  assert.equal(slots[0].item.children[1].degraded, true)
  assert.equal(diagnostics[0].length, 1)
  dispose()
})
