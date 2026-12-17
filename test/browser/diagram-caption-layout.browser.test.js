/**
 * 关系图渲染回归（真实 Chromium）。
 *
 * 不用 DOM 包围盒自欺欺人：
 *  - 采样 SVG 路径，检查不穿节点、不穿泳道标题、不被别的边标签/编号徽章覆盖；
 *  - 内联标签与徽章不得压节点、标题、彼此，也不得被其他路径穿过；
 *  - 长标签允许转为“编号徽章 + 底部图例”，但每条带标签边必须恰有一种呈现。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { dumpDom, findChromium, renderPage } from './harness.js'

const FOUR_LANE = `<ui density="auto" fallback="对账模型：前台维护意图，中间层共享账本并报差异，后台并行探索，落地前一次性确认。">
  <diagram>
    <lane label="前台"><node id="fg" label="自然对话" note="意图原话 · 拍板"/></lane>
    <lane label="中间层"><node id="ledger" label="共享账本" note="意图 / 在跑 / 已定"/><node id="recon" label="对账" note="偏离就纠偏"/></lane>
    <lane label="后台"><node id="wk" label="并行 worker"/><node id="draft" label="草稿 / 分支" note="可回退，免审批"/></lane>
    <lane label="落地"><node id="world" label="生效 / 对外" note="一次性确认差异"/></lane>
    <edge from="fg" to="ledger" label="意图（不翻译成规格）"/>
    <edge from="ledger" to="wk" label="切片 + 默认边界"/>
    <edge from="wk" to="ledger" label="事实与进度（只追加）"/>
    <edge from="recon" to="wk" label="steer 一句话"/>
    <edge from="recon" to="fg" label="只报差异"/>
    <edge from="wk" to="draft" label="探索"/>
    <edge from="draft" to="world" label="提交门"/>
  </diagram>
</ui>`

const TWO_LANE = `<ui density="auto" fallback="关卡模型：后台 worker 每次向审批队列请求许可，得到允许后才能继续。">
  <toggle label="这个结果推翻了正在聊的判断" bind="$state.overturns"/>
  <diagram>
    <lane label="后台"><node id="res" label="结果落定" note="带一行预览"/></lane>
    <lane label="收件箱"><node id="box" label="一行预览" note="不点开就一直待着"/></lane>
    <lane label="对话"><node id="topic" label="正在聊的话题"/><node id="nudge" label="停顿处一句" note="只纠错，不转场" when="$state.overturns"/></lane>
    <edge from="res" to="box" label="先落这里，不进对话"/>
    <edge from="box" to="topic" label="你点开，才成为话题"/>
    <edge from="res" to="nudge" label="推翻眼前说法" when="$state.overturns"/>
    <edge from="nudge" to="topic" label="轻擦一句" when="$state.overturns"/>
  </diagram>
</ui>`

test('关系图正交布线 + 标签/图例在真实 Chromium 中不穿字、不压节点', (t) => {
  if (findChromium() === null) {
    t.skip('未找到 Chromium：跳过关系图几何回归')
    return
  }
  const run = `
    const module = plugin.factory((name) => {
      if (name === 'react') return React
      if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return primitives
      throw new Error('unexpected module ' + name)
    });
    module.apply({ effect() {}, slots: { inject(name, callback) { callback() }, register() {} } });
    const fixtures = ${JSON.stringify([
      { raw: FOUR_LANE, width: 680, tab: '对账模型', labels: 7, nodes: 6 },
      { raw: TWO_LANE, width: 680, toggle: true, labels: 4, nodes: 4 },
    ])};
    const hosts = [];
    for (const fixture of fixtures) {
      const host = document.createElement('div');
      host.style.width = fixture.width + 'px';
      host.style.maxWidth = 'none';
      document.getElementById('root').appendChild(host);
      mountElement(module.renderBlock(fixture.raw), host);
      hosts.push({ host, fixture });
    }
    (async () => {
      try {
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        await wait(500);
        for (const entry of hosts) {
          if (entry.fixture.tab) {
            const tabs = [...entry.host.querySelectorAll('[role="tab"]')];
            const target = tabs.find((tab) => tab.textContent.trim() === entry.fixture.tab);
            if (target) target.click();
          }
          if (entry.fixture.toggle) {
            const sw = entry.host.querySelector('[role="switch"]');
            if (sw) sw.click();
          }
        }
        await wait(500);
        const rectOf = (el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const overlap = (a, b, tolerance = 1) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerance
          && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerance;
        const inside = (point, box, tolerance = 0.6) => point.x > box.left + tolerance && point.x < box.right - tolerance
          && point.y > box.top + tolerance && point.y < box.bottom - tolerance;
        const details = [];
        const flags = { paths: 0, nodes: 0, labels: 0, badges: 0, legend: 0, overlaps: 0, pathNode: 0, pathTitle: 0, pathOwners: 0, badBox: 0, textLine: 0 };
        for (const { host, fixture } of hosts) {
          const nodes = [...host.querySelectorAll('[data-iui-diagram-node]')].map((el) => ({ id: el.getAttribute('data-iui-diagram-node'), box: rectOf(el) }));
          const titles = [...host.querySelectorAll('.miopiik-diagram-lane-title')].map((el) => ({ text: el.textContent, box: rectOf(el) }));
          const captions = [...host.querySelectorAll('[data-iui-diagram-edge-label]')].map((el) => ({ edge: el.getAttribute('data-iui-diagram-edge-index'), box: rectOf(el), text: el.textContent, whiteSpace: getComputedStyle(el).whiteSpace }));
          const badges = [...host.querySelectorAll('[data-iui-diagram-edge-badge]')].map((el) => ({ edge: el.getAttribute('data-iui-diagram-edge-index'), number: el.textContent.trim(), box: rectOf(el) }));
          const legends = [...host.querySelectorAll('[data-iui-diagram-legend-item]')].map((el) => ({ number: el.getAttribute('data-iui-diagram-legend-item'), text: el.textContent }));
          const boxes = [
            ...captions.map((item) => ({ kind: 'caption', edge: item.edge, box: item.box, text: item.text })),
            ...badges.map((item) => ({ kind: 'badge', edge: item.edge, box: item.box, text: '#' + item.number })),
          ];
          flags.nodes += nodes.length;
          flags.labels += captions.length;
          flags.badges += badges.length;
          flags.legend += legends.length;
          if (nodes.length !== fixture.nodes) details.push('node count ' + nodes.length + ' != ' + fixture.nodes);
          if (captions.length + badges.length !== fixture.labels) details.push('label coverage ' + (captions.length + badges.length) + ' != ' + fixture.labels);
          if (legends.length !== badges.length) details.push('legend/badge mismatch ' + legends.length + '/' + badges.length);
          const legendNumbers = legends.map((item) => item.number).sort().join(',');
          const badgeNumbers = badges.map((item) => item.number).sort().join(',');
          if (legendNumbers !== badgeNumbers) details.push('legend numbers ' + legendNumbers + ' != badges ' + badgeNumbers);
          for (const item of captions) {
            if (item.whiteSpace !== 'nowrap') details.push('caption not nowrap: ' + item.text);
            if (item.box.height > 28) flags.textLine += 1;
          }
          for (const item of boxes) {
            for (const node of nodes) if (overlap(item.box, node.box)) { flags.overlaps += 1; details.push(item.kind + ' overlaps node ' + node.id + ': ' + item.text); }
            for (const title of titles) if (overlap(item.box, title.box)) { flags.overlaps += 1; details.push(item.kind + ' overlaps title: ' + item.text); }
            for (const other of boxes) if (other !== item && overlap(item.box, other.box)) { flags.overlaps += 1; details.push(item.kind + ' overlaps ' + other.kind + ': ' + item.text + ' / ' + other.text); }
            if (item.box.left < -1 || item.box.top < -1) { flags.badBox += 1; details.push(item.kind + ' out of bounds: ' + item.text); }
          }
          const svg = host.querySelector('svg');
          const ctm = svg ? svg.getScreenCTM() : null;
          const paths = [...host.querySelectorAll('path[data-iui-diagram-edge-index]')];
          flags.paths += paths.length;
          if (paths.length === 0) details.push('no svg paths');
          for (const path of paths) {
            const edge = path.getAttribute('data-iui-diagram-edge-index');
            const total = path.getTotalLength();
            for (let distance = 0; distance <= total; distance += 3) {
              const local = path.getPointAtLength(distance);
              const point = ctm ? { x: local.x * ctm.a + local.y * ctm.c + ctm.e, y: local.x * ctm.b + local.y * ctm.d + ctm.f } : { x: local.x, y: local.y };
              for (const node of nodes) if (inside(point, node.box)) { flags.pathNode += 1; details.push('path crosses node ' + node.id + ' edge ' + edge); break; }
              for (const title of titles) if (inside(point, title.box)) { flags.pathTitle += 1; details.push('path crosses title ' + title.text + ' edge ' + edge); break; }
              for (const item of boxes) {
                if (item.edge === edge) continue;
                if (inside(point, item.box, 0)) { flags.pathOwners += 1; details.push('path ' + edge + ' crosses ' + item.kind + ' ' + item.text); break; }
              }
            }
          }
          // 图例是完整文本，且徽章与图例一一对应
          for (const item of legends) if (!item.text.includes('→') || !item.text.includes('：')) details.push('legend format: ' + item.text);
        }
        document.body.dataset.diagramCaptionOverlap = flags.overlaps === 0 && flags.pathNode === 0 && flags.pathTitle === 0 && flags.pathOwners === 0 ? 'none' : 'some';
        document.body.dataset.diagramCaptionDetails = [...new Set(details)].slice(0, 12).join('|');
        document.body.dataset.diagramCaptionRendered = details.some((line) => line.startsWith('node count') || line.startsWith('label coverage') || line.startsWith('no svg')) ? 'missing' : 'ok';
        document.body.dataset.diagramCaptionPaths = String(flags.paths);
        document.body.dataset.diagramCaptionBadBox = String(flags.badBox);
        document.body.dataset.diagramCaptionTextLine = String(flags.textLine);
      } catch (error) {
        document.body.dataset.diagramCaptionFatal = String(error && error.stack || error);
      }
    })();
  `
  let html
  try {
    html = dumpDom(renderPage(run, { width: 700 }), 'diagram-caption-layout')
  } catch (error) {
    t.skip(`Chromium 不可用（${error.code ?? error.message}）：跳过关系图几何回归`)
    return
  }
  assert.doesNotMatch(html, /data-diagram-caption-fatal=/u, '关系图几何测试不应抛异常')
  assert.match(html, /data-diagram-caption-rendered="ok"/u, '两个关系图应完整挂载节点、全部标签（内联或图例）和路径')
  assert.match(html, /data-diagram-caption-overlap="none"/u, '路径与标签不得穿节点、标题或其他边的标签/徽章')
  assert.match(html, /data-diagram-caption-bad-box="0"/u, '标签与徽章不应越出图边界')
  assert.match(html, /data-diagram-caption-text-line="0"/u, '内联标签应保持单行')
  assert.match(html, /data-diagram-caption-paths="[1-9]/u, '真实渲染应包含 SVG 路径')
})
