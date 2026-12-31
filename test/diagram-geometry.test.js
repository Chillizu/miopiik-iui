import test from 'node:test'
import assert from 'node:assert/strict'

import { layoutDiagram, planDiagram } from '../shared/diagram-geometry.js'

const nodeMeta = {
  a: { lane: 0, row: 0, label: '甲' },
  b: { lane: 1, row: 0, label: '乙' },
  c: { lane: 1, row: 1, label: '丙' },
  d: { lane: 0, row: 1, label: '丁' },
  e: { lane: 2, row: 0, label: '戊' },
  f: { lane: 0, row: 2, label: '己' },
}
const anchors = {
  a: { cx: 100, cy: 60, halfW: 40, halfH: 22 },
  b: { cx: 300, cy: 60, halfW: 40, halfH: 22 },
  c: { cx: 300, cy: 150, halfW: 40, halfH: 22 },
  d: { cx: 100, cy: 150, halfW: 40, halfH: 22 },
  e: { cx: 500, cy: 60, halfW: 40, halfH: 22 },
  f: { cx: 100, cy: 230, halfW: 40, halfH: 22 },
}
const edge = (from, to, label, kind) => ({ props: { from, to, label, kind } })

function boxesOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}
function segmentHitsBox(segment, box) {
  return segment.x1 <= box.right && segment.x2 >= box.left && segment.y1 <= box.bottom && segment.y2 >= box.top
}
function boxOf(center, w, h) {
  return { left: center.x - w / 2, right: center.x + w / 2, top: center.y - h / 2, bottom: center.y + h / 2 }
}

test('planDiagram：相邻列、同列上下、跨列底部、自环与未知引用', () => {
  const plan = planDiagram([
    edge('a', 'b', '相邻'),
    edge('b', 'c', '上下'),
    edge('a', 'e', '跨列'),
    edge('a', 'a', '自环'),
    edge('a', 'missing', '未知'),
  ], nodeMeta, 3)
  assert.equal(plan.routes.length, 3)
  assert.equal(plan.routes[0].kind, 'adjacent')
  assert.equal(plan.routes[0].gap, 0)
  assert.equal(plan.routes[0].track, 0)
  assert.equal(plan.routes[1].kind, 'vertical')
  assert.equal(plan.routes[2].kind, 'bottom')
  assert.equal(plan.routes[2].sourceGap, 0)
  assert.equal(plan.routes[2].targetGap, 1)
  assert.equal(plan.bottomCount, 1)
  assert.ok(plan.bottomPad > 0, '跨列边需要底部留白')
  assert.deepEqual(plan.channelTrackCounts, [2, 1])
  assert.ok(plan.channelWidths.every((width) => width >= 56))
})

test('planDiagram：同列跨行借侧通道，单列时借右侧外槽', () => {
  const twoLanes = planDiagram([edge('a', 'f', '跳过中间节点')], nodeMeta, 2)
  assert.equal(twoLanes.routes[0].kind, 'side')
  assert.equal(twoLanes.routes[0].gap, 0)
  assert.equal(twoLanes.routes[0].sourceSide, 'right')
  assert.equal(twoLanes.routes[0].targetSide, 'right')
  assert.equal(twoLanes.rightGutter, 0, '两列图有列间通道，不需要右外槽')

  const single = planDiagram([edge('a', 'f', '跳过中间节点')], nodeMeta, 1)
  assert.equal(single.routes[0].kind, 'side')
  assert.equal(single.routes[0].right, true)
  assert.ok(single.rightGutter >= 56, '单列跨行需要右侧外槽')
})

test('layoutDiagram：全部连线是轴对齐折线，且不穿过节点、标题', () => {
  const edges = [
    edge('d', 'a', '向上'),
    edge('a', 'b', '相邻'),
    edge('b', 'c', '向下'),
    edge('c', 'a', '返回'),
    edge('a', 'e', '跨列'),
  ]
  const plan = planDiagram(edges, nodeMeta, 3)
  const titles = [
    { left: 60, right: 140, top: 10, bottom: 26 },
    { left: 260, right: 340, top: 10, bottom: 26 },
    { left: 460, right: 540, top: 10, bottom: 26 },
  ]
  const layout = layoutDiagram({ edges, anchors, titles, nodeMeta, plan, width: 600, gridBottom: 260 })
  assert.equal(layout.paths.length, 5)
  const nodeBoxes = Object.fromEntries(Object.entries(anchors).map(([id, a]) => [id, boxOf(a, a.halfW * 2, a.halfH * 2)]))
  for (const path of layout.paths) {
    assert.ok(path.d.startsWith('M '), '路径应有起点')
    for (let i = 0; i < path.points.length - 1; i += 1) {
      const p = path.points[i]
      const q = path.points[i + 1]
      assert.ok(Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01, `折线必须水平或垂直: ${JSON.stringify([p, q])}`)
    }
    for (const segment of path.segments) {
      for (const [id, box] of Object.entries(nodeBoxes)) {
        assert.equal(segmentHitsBox(segment, box), false, `边 ${path.edgeIndex} 不应穿过节点 ${id}`)
      }
      for (const title of titles) {
        assert.equal(segmentHitsBox(segment, title), false, `边 ${path.edgeIndex} 不应穿过泳道标题`)
      }
    }
    const points = path.points
    for (let i = 1; i < points.length; i += 1) {
      assert.ok(points[i].y <= 260 + 20 + 24 * 28 || path.edgeIndex !== 4, '底部通道应在节点网格之下')
    }
  }
})

test('layoutDiagram：内联标签与节点、标题、其他边、其他标签不重叠；放不下进入图例', () => {
  const edges = [
    edge('a', 'b', '这是一条超过通道宽度的长标签'),
    edge('b', 'c', '短'),
    edge('c', 'a', '返回'),
    edge('a', 'e', '跨列'),
    edge('d', 'a', '向上'),
  ]
  const plan = planDiagram(edges, nodeMeta, 3)
  const titles = [
    { left: 60, right: 140, top: 10, bottom: 26 },
    { left: 260, right: 340, top: 10, bottom: 26 },
    { left: 460, right: 540, top: 10, bottom: 26 },
  ]
  const layout = layoutDiagram({ edges, anchors, titles, nodeMeta, plan, width: 600, gridBottom: 260 })
  assert.ok(layout.legend.some((item) => item.label.includes('长标签')), '放不进通道的长标签应进入图例')
  assert.ok(layout.badges.length >= 1, '图例边应有编号徽章')
  assert.equal(layout.legend.length, layout.badges.length)
  assert.deepEqual(layout.legend.map((item) => item.number), layout.badges.map((badge) => badge.number))
  const placed = [
    ...layout.labels.map((label) => ({ box: boxOf(label, label.w, label.h), edgeIndex: label.edgeIndex })),
    ...layout.badges.map((badge) => ({ box: boxOf(badge, badge.size, badge.size), edgeIndex: badge.edgeIndex })),
  ]
  const nodeBoxes = Object.values(anchors).map((a) => boxOf(a, a.halfW * 2, a.halfH * 2))
  for (const item of placed) {
    for (const box of nodeBoxes) assert.equal(boxesOverlap(item.box, box), false, '标签/徽章不应压住节点')
    for (const title of titles) assert.equal(boxesOverlap(item.box, title), false, '标签/徽章不应压住泳道标题')
    for (const other of placed) {
      if (other === item) continue
      assert.equal(boxesOverlap(item.box, other.box), false, '标签/徽章之间不应重叠')
    }
    for (const path of layout.paths) {
      if (path.edgeIndex === item.edgeIndex) continue
      for (const segment of path.segments) assert.equal(segmentHitsBox(segment, item.box), false, '标签/徽章不应被其他连线穿过')
    }
  }
})

test('layoutDiagram：底部跨列边在同轨道的标签/徽章位于网格下方并错开轨道', () => {
  const edges = [edge('a', 'e', '第一条跨列'), edge('f', 'e', '第二条跨列')]
  const plan = planDiagram(edges, nodeMeta, 3)
  assert.equal(plan.bottomCount, 2)
  const layout = layoutDiagram({ edges, anchors, titles: [], nodeMeta, plan, width: 600, gridBottom: 260 })
  for (const path of layout.paths) {
    assert.ok(path.points.some((point) => point.y >= 260 + 20), '跨列边应走底部通道')
  }
  const bottomTrackYs = layout.paths.map((path) => Math.max(...path.points.map((point) => point.y)))
  assert.equal(new Set(bottomTrackYs).size, 2, '两条底部边应使用不同水平轨道')
})

test('同列小图标跨过宽插画时，折线沿整列外侧走', () => {
  const edges = [edge('a', 'f')]
  const plan = planDiagram(edges, nodeMeta, 2)
  const mixed = { ...anchors, a: { ...anchors.a, halfW: 12 }, d: { ...anchors.d, halfW: 125 } }
  const { paths } = layoutDiagram({ edges, anchors: mixed, nodeMeta, plan, width: 580, gridBottom: 280 })
  const track = paths[0].segments.find(s => !s.horizontal)
  assert.ok(track.x1 > 225 && track.x1 < 260)
})
