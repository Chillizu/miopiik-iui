/**
 * 泳道图的确定性正交布局。
 *
 * 分工：
 *   planDiagram 只依赖拓扑（节点在哪一列/第几行、边连接谁）决定：
 *   - 每条边是 同列上下 / 相邻列通道 / 同列跨行侧通道 / 跨多列底部走廊；
 *   - 每个通道需要多少条竖向轨道、底部需要多少条横向轨道；
 *   - 列间通道宽度和底部留白（足以放下标签/徽章）。
 *   layoutDiagram 在浏览器量出节点、标题矩形之后，用同一份 plan 计算端口、
 *   正交折线、标签/编号徽章位置；标签放不进通道时进入底部图例，而不是缩成窄竖条。
 *
 * 只画轴对齐线段，碰撞检测就是线段与矩形的精确比较，不再依赖贝塞尔采样。
 */

export const DIAGRAM_TRACK_STEP = 28
export const DIAGRAM_BOTTOM_MARGIN = 20
const CHANNEL_MIN = 56
const TRACK_SPACING = 12
const PORT_GAP = 2
const LABEL_HEIGHT = 21
const BADGE_SIZE = 18

const widthOf = (text, size) => {
  let width = 0
  for (const char of String(text ?? '')) width += char.codePointAt(0) > 127 ? size * 1.18 : size * 0.64
  return width + 10
}

/** 只按拓扑推断路由类型与轨道数量；不依赖 DOM 尺寸。 */
export function planDiagram(edges, nodeMeta, laneCount) {
  const gapTracks = new Array(Math.max(0, laneCount - 1)).fill(0)
  let rightTracks = 0
  let bottomCount = 0
  const routes = []
  for (let index = 0; index < edges.length; index += 1) {
    const edge = edges[index]
    const props = edge.props ?? {}
    if (props.from === undefined || props.to === undefined || props.from === props.to) continue
    const u = nodeMeta[props.from]
    const v = nodeMeta[props.to]
    if (u === undefined || v === undefined) continue
    if (u.lane === v.lane) {
      if (Math.abs(u.row - v.row) === 1) {
        routes.push({
          edgeIndex: index, kind: 'vertical',
          sourceSide: u.row < v.row ? 'bottom' : 'top',
          targetSide: u.row < v.row ? 'top' : 'bottom',
        })
        continue
      }
      let gap = u.lane < laneCount - 1 ? u.lane : u.lane - 1
      if (gap < 0) {
        const track = rightTracks
        rightTracks += 1
        routes.push({ edgeIndex: index, kind: 'side', right: true, track, sourceSide: 'right', targetSide: 'right' })
      } else {
        const track = gapTracks[gap]
        gapTracks[gap] += 1
        const side = gap === u.lane ? 'right' : 'left'
        routes.push({ edgeIndex: index, kind: 'side', gap, track, sourceSide: side, targetSide: side })
      }
      continue
    }
    if (Math.abs(u.lane - v.lane) === 1) {
      const gap = Math.min(u.lane, v.lane)
      const track = gapTracks[gap]
      gapTracks[gap] += 1
      const forward = v.lane > u.lane
      routes.push({
        edgeIndex: index, kind: 'adjacent', gap, track,
        sourceSide: forward ? 'right' : 'left',
        targetSide: forward ? 'left' : 'right',
      })
      continue
    }
    const forward = v.lane > u.lane
    const sourceGap = forward ? u.lane : u.lane - 1
    const targetGap = forward ? v.lane - 1 : v.lane
    const sourceTrack = gapTracks[sourceGap]
    gapTracks[sourceGap] += 1
    const targetTrack = gapTracks[targetGap]
    gapTracks[targetGap] += 1
    const bottomIndex = bottomCount
    bottomCount += 1
    routes.push({
      edgeIndex: index, kind: 'bottom', sourceGap, targetGap, sourceTrack, targetTrack, bottomIndex,
      sourceSide: forward ? 'right' : 'left',
      targetSide: forward ? 'left' : 'right',
    })
  }
  const channelWidths = gapTracks.map((count) => Math.max(CHANNEL_MIN, 20 + count * TRACK_SPACING))
  const rightGutter = rightTracks === 0 ? 0 : Math.max(CHANNEL_MIN, 20 + rightTracks * TRACK_SPACING)
  const bottomPad = bottomCount === 0 ? 0 : DIAGRAM_BOTTOM_MARGIN + bottomCount * DIAGRAM_TRACK_STEP + 8
  return {
    routes, channelTrackCounts: gapTracks, channelWidths, rightTrackCount: rightTracks,
    rightGutter, bottomCount, bottomPad,
  }
}

/** 取每个节点矩形、标题矩形和 anchors 之间的相对位置，做端口分配与正交布线。 */
function buildAnchors(anchors) {
  const boxes = Object.create(null)
  for (const [id, anchor] of Object.entries(anchors)) {
    if (anchor === null || typeof anchor !== 'object') continue
    boxes[id] = {
      left: anchor.cx - anchor.halfW, right: anchor.cx + anchor.halfW,
      top: anchor.cy - anchor.halfH, bottom: anchor.cy + anchor.halfH,
    }
  }
  return boxes
}

function lineSegments(points) {
  const segments = []
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    if (Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01) continue
    segments.push({
      x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x),
      y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y),
      horizontal: Math.abs(a.y - b.y) < 0.01,
      length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
    })
  }
  return segments
}

function simplify(points) {
  const result = []
  for (const point of points) {
    if (result.length > 0) {
      const previous = result[result.length - 1]
      if (Math.abs(previous.x - point.x) < 0.01 && Math.abs(previous.y - point.y) < 0.01) continue
    }
    while (result.length >= 2) {
      const a = result[result.length - 2]
      const b = result[result.length - 1]
      const collinearX = Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - point.x) < 0.01
      const collinearY = Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - point.y) < 0.01
      if (collinearX || collinearY) result.pop()
      else break
    }
    result.push({ x: point.x, y: point.y })
  }
  return result
}

function roundedPath(points, radius = 5) {
  const clean = simplify(points)
  if (clean.length === 0) return ''
  if (clean.length === 1) return `M ${clean[0].x.toFixed(1)},${clean[0].y.toFixed(1)}`
  let d = `M ${clean[0].x.toFixed(1)},${clean[0].y.toFixed(1)}`
  for (let i = 1; i < clean.length - 1; i += 1) {
    const previous = clean[i - 1]
    const current = clean[i]
    const next = clean[i + 1]
    const d1 = Math.hypot(current.x - previous.x, current.y - previous.y)
    const d2 = Math.hypot(next.x - current.x, next.y - current.y)
    const r = Math.min(radius, d1 / 2, d2 / 2)
    const p1x = current.x - ((current.x - previous.x) / d1) * r
    const p1y = current.y - ((current.y - previous.y) / d1) * r
    const p2x = current.x + ((next.x - current.x) / d2) * r
    const p2y = current.y + ((next.y - current.y) / d2) * r
    d += ` L ${p1x.toFixed(1)},${p1y.toFixed(1)} Q ${current.x.toFixed(1)},${current.y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`
  }
  const last = clean[clean.length - 1]
  return d + ` L ${last.x.toFixed(1)},${last.y.toFixed(1)}`
}

function overlaps(a, b, pad = 0) {
  return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad
}

function segmentHitsBox(segment, box) {
  if (segment.horizontal) {
    return segment.y1 >= box.top && segment.y1 <= box.bottom
      && segment.x2 >= box.left && segment.x1 <= box.right
  }
  return segment.x1 >= box.left && segment.x1 <= box.right
    && segment.y2 >= box.top && segment.y1 <= box.bottom
}

/**
 * 计算所有边和标签。anchors: id -> {cx,cy,halfW,halfH}（相对 wrap）；
 * titles: 相对 wrap 的标题矩形；plan 必须是同一批节点/边的 planDiagram 结果。
 */
export function layoutDiagram({ edges, anchors, titles = [], nodeMeta, plan, width, gridBottom }) {
  const nodeBoxes = buildAnchors(anchors)
  // Illustrated nodes shrink to their content. Route outside the widest
  // extent on each side, even when the first node is a small icon.
  const bounds = []
  for (const [id, box] of Object.entries(nodeBoxes)) {
    const meta = nodeMeta[id]
    if (meta === undefined) continue
    const lane = bounds[meta.lane] ??= { left: Infinity, right: -Infinity }
    lane.left = Math.min(lane.left, box.left)
    lane.right = Math.max(lane.right, box.right)
  }
  const pinX = (gap, track, count) => {
    const left = bounds[gap].right
    const right = bounds[gap + 1].left
    const usable = Math.max(0, right - left - 16)
    return left + 8 + (usable * (track + 1)) / (count + 1)
  }
  let lastLane = -1
  for (const meta of Object.values(nodeMeta)) if (meta !== undefined) lastLane = Math.max(lastLane, meta.lane)
  const rightX = (track, count) => {
    const left = bounds[lastLane].right
    const usable = Math.max(0, width - left - 16)
    return left + 8 + (usable * (track + 1)) / (count + 1)
  }
  const getTrackX = (route) => {
    if (route.right === true) return rightX(route.track, plan.rightTrackCount)
    return pinX(route.gap ?? route.sourceGap, route.track ?? route.sourceTrack, plan.channelTrackCounts[route.gap ?? route.sourceGap])
  }

  // ---- 端口分配：同一面的多个端点按对端位置排序并均匀分布 ----
  const requests = new Map()
  const addRequest = (route, end, nodeId, side) => {
    const edge = edges[route.edgeIndex]
    const otherId = end === 'from' ? edge.props.to : edge.props.from
    const other = anchors[otherId]
    if (other === undefined) return
    const key = `${nodeId}|${side}`
    if (!requests.has(key)) requests.set(key, [])
    requests.get(key).push({
      nodeId, side, edgeIndex: route.edgeIndex, end,
      sortKey: side === 'left' || side === 'right' ? other.cy : other.cx,
    })
  }
  for (const route of plan.routes) {
    const edge = edges[route.edgeIndex]
    if (edge === undefined) continue
    addRequest(route, 'from', edge.props.from, route.sourceSide)
    addRequest(route, 'to', edge.props.to, route.targetSide)
  }
  const ports = new Map()
  for (const list of requests.values()) {
    list.sort((a, b) => a.sortKey - b.sortKey || a.edgeIndex - b.edgeIndex)
    const anchor = anchors[list[0].nodeId]
    const horizontal = list[0].side === 'left' || list[0].side === 'right'
    const faceLength = horizontal ? anchor.halfH * 2 : anchor.halfW * 2
    const usable = Math.max(0, faceLength - 18)
    const span = Math.min(usable, Math.max(0, (list.length - 1) * 12))
    for (let i = 0; i < list.length; i += 1) {
      const request = list[i]
      const offset = list.length === 1 ? 0 : -span / 2 + (span * i) / (list.length - 1)
      let x = anchor.cx
      let y = anchor.cy
      if (request.side === 'top') { x += offset; y -= anchor.halfH + PORT_GAP }
      else if (request.side === 'bottom') { x += offset; y += anchor.halfH + PORT_GAP }
      else if (request.side === 'left') { x -= anchor.halfW + PORT_GAP; y += offset }
      else { x += anchor.halfW + PORT_GAP; y += offset }
      ports.set(`${request.edgeIndex}:${request.end}`, { x, y })
    }
  }

  // ---- 正交路径 ----
  const paths = []
  const segmentsByEdge = new Map()
  const arrowBoxes = []
  const totalHeight = gridBottom + plan.bottomPad
  for (const route of plan.routes) {
    const edge = edges[route.edgeIndex]
    if (edge === undefined) continue
    const source = ports.get(`${route.edgeIndex}:from`)
    const target = ports.get(`${route.edgeIndex}:to`)
    if (source === undefined || target === undefined) continue
    let points
    if (route.kind === 'vertical') {
      const middleY = (source.y + target.y) / 2
      points = Math.abs(source.x - target.x) < 0.01
        ? [source, target]
        : [source, { x: source.x, y: middleY }, { x: target.x, y: middleY }, target]
    } else if (route.kind === 'adjacent' || route.kind === 'side') {
      const trackX = getTrackX(route)
      points = [source, { x: trackX, y: source.y }, { x: trackX, y: target.y }, target]
    } else {
      const sourceX = getTrackX(route)
      const targetX = route.sourceGap === route.targetGap && route.sourceTrack === route.targetTrack
        ? sourceX
        : pinX(route.targetGap, route.targetTrack, plan.channelTrackCounts[route.targetGap])
      const bottomY = gridBottom + DIAGRAM_BOTTOM_MARGIN + route.bottomIndex * DIAGRAM_TRACK_STEP
      points = [source, { x: sourceX, y: source.y }, { x: sourceX, y: bottomY }, { x: targetX, y: bottomY }, { x: targetX, y: target.y }, target]
    }
    const clean = simplify(points)
    const segments = lineSegments(clean)
    segmentsByEdge.set(route.edgeIndex, segments)
    const d = roundedPath(points, 5)
    const dashed = edge.props?.kind === 'dashed'
    paths.push({ edgeIndex: route.edgeIndex, d, dashed, points: clean, segments, label: edge.props?.label ?? null })
    arrowBoxes.push({
      left: target.x - 7, right: target.x + 7, top: target.y - 7, bottom: target.y + 7,
    })
  }

  // ---- 障碍物 ----
  const nodeObstacles = Object.values(nodeBoxes)
  const titleObstacles = titles.map((title) => ({ ...title }))
  const placedBoxes = []
  const boxFree = (box, ownEdgeIndex) => {
    if (box.left < 2 || box.top < 2 || box.right > width - 2 || box.bottom > totalHeight - 2) return false
    for (const node of nodeObstacles) if (overlaps(box, node, 2)) return false
    for (const title of titleObstacles) if (overlaps(box, title, 2)) return false
    for (const placed of placedBoxes) if (overlaps(box, placed, 2)) return false
    for (const arrow of arrowBoxes) if (overlaps(box, arrow, 1)) return false
    for (const path of paths) {
      if (path.edgeIndex === ownEdgeIndex) continue
      for (const segment of path.segments) if (segmentHitsBox(segment, box)) return false
    }
    return true
  }
  const candidatesFor = (route, boxWidth, boxHeight) => {
    const path = paths.find((item) => item.edgeIndex === route.edgeIndex)
    const points = path?.points ?? []
    const segments = []
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]
      const b = points[i]
      segments.push({
        horizontal: Math.abs(a.y - b.y) < 0.01,
        min: Math.abs(a.y - b.y) < 0.01 ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
        max: Math.abs(a.y - b.y) < 0.01 ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
        fixed: Math.abs(a.y - b.y) < 0.01 ? a.y : a.x,
        length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
      })
    }
    segments.sort((a, b) => b.length - a.length)
    const candidates = []
    for (const segment of segments) {
      if (segment.max - segment.min < 1) continue
      for (const fraction of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) {
        const value = segment.min + (segment.max - segment.min) * fraction
        if (segment.horizontal) {
          candidates.push({ x: value, y: segment.fixed - (boxHeight / 2 + 8) })
          candidates.push({ x: value, y: segment.fixed + (boxHeight / 2 + 8) })
          candidates.push({ x: value, y: segment.fixed })
        } else {
          candidates.push({ x: segment.fixed + boxWidth / 2 + 8, y: value })
          candidates.push({ x: segment.fixed - boxWidth / 2 - 8, y: value })
          candidates.push({ x: segment.fixed, y: value })
        }
      }
    }
    return candidates
  }
  const boxAt = (center, w, h) => ({ left: center.x - w / 2, right: center.x + w / 2, top: center.y - h / 2, bottom: center.y + h / 2 })

  // ---- 内联标签：只放单行、带底色的短标签；其余进入图例 ----
  const labels = []
  const legend = []
  const badges = []
  const routesByEdge = new Map(plan.routes.map((route) => [route.edgeIndex, route]))
  for (const route of plan.routes) {
    const edge = edges[route.edgeIndex]
    if (edge === undefined) continue
    const label = typeof edge.props?.label === 'string' && edge.props.label.trim() !== '' ? edge.props.label : null
    if (label === null) continue
    const w = widthOf(label, 11)
    const h = LABEL_HEIGHT
    const candidates = candidatesFor(route, w, h)
    const chosen = candidates.find((center) => boxFree(boxAt(center, w, h), route.edgeIndex))
    if (chosen !== undefined) {
      const box = boxAt(chosen, w, h)
      labels.push({ edgeIndex: route.edgeIndex, text: label, x: chosen.x, y: chosen.y, w, h })
      placedBoxes.push(box)
    }
  }
  // 编号徽章 + 底部图例
  let nextNumber = 0
  for (const route of plan.routes) {
    const edge = edges[route.edgeIndex]
    if (edge === undefined) continue
    const label = typeof edge.props?.label === 'string' && edge.props.label.trim() !== '' ? edge.props.label : null
    if (label === null) continue
    if (labels.some((item) => item.edgeIndex === route.edgeIndex)) continue
    nextNumber += 1
    const candidates = candidatesFor(route, BADGE_SIZE, BADGE_SIZE)
    const chosen = candidates.find((center) => boxFree(boxAt(center, BADGE_SIZE, BADGE_SIZE), route.edgeIndex))
    const fallback = chosen ?? candidates[0]
    if (fallback === undefined) continue
    const box = boxAt(fallback, BADGE_SIZE, BADGE_SIZE)
    badges.push({ edgeIndex: route.edgeIndex, number: nextNumber, x: fallback.x, y: fallback.y, size: BADGE_SIZE })
    placedBoxes.push(box)
    const fromMeta = nodeMeta[edge.props.from]
    const toMeta = nodeMeta[edge.props.to]
    const fromLabel = fromMeta?.label || edge.props.from
    const toLabel = toMeta?.label || edge.props.to
    legend.push({ number: nextNumber, from: fromLabel, to: toLabel, label })
  }
  // 公共 API 保持 name-compatible 的回退：带图例的边不重复渲染 caption。
  return {
    paths, arcs: paths.map((path) => ({ d: path.d, dashed: path.dashed, label: null })),
    labels, badges, legend, height: totalHeight,
  }
}
