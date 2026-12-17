import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { findChromium, renderPage, dumpDom, root } from './harness.js'
import { parseMiopiikMl } from '../../shared/miopiik-ml.js'
import { validateAst } from '../../shared/iui-ast.js'

/**
 * MIO-60 + MIO-61（含溢出回归与 phase2 数据表）：真实 Chromium DOM 验收。
 *
 * 覆盖：
 *  - metric.delta 不再按符号猜好坏：默认中性；tone=success/warning/danger 才给业务色，
 *    并附带 sr-only 语义文本；负值改善仍显示 success 色，正值恶化显示 warning/danger 色。
 *  - bar 图真实零基线：混合正负 / 全负 / 全零 的柱体几何、零线位置、标签方向；
 *    绑定 series 在 segmented 切换后重新计算；±1e308 溢出数据仍有有限柱高与居中零线。
 *  - donut：有效时保留 SVG 环 + 原始数值 + total/share 数据；负值 / 零合计时不画环，
 *    以 role=status 说明并保留每个原始标签与数值可见；两个 1e308 归一化后是 50/50。
 *  - phase2：每张图（bar/donut/line/interval）都有默认收起的「查看数据」语义表格，
 *    数值与图形同源；切换 state 后表格跟着更新；无效占比表只有原始数值列。
 *
 * 断言全部来自真实 headless Chromium 的布局与计算样式；测量值同时写入 body dataset，
 * 转储的 DOM 就是证据。没有 Chromium 时整组用例干净跳过。
 */

const fixturePath = join(root, 'test', 'fixtures', 'gallery', 'zone6-chart-metric.iui')
const fixture = readFileSync(fixturePath, 'utf8')

const SCENARIO = `
    const source = ${JSON.stringify(fixture)};
    const slots = [];
    const module = plugin.factory((name) => {
      if (name === 'react') return React;
      if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return primitives;
      throw new Error('unexpected module ' + name);
    });
    module.apply({ effect() {}, slots: {
      inject(name, callback) { if (name !== 'plugins.bundle.config' && name !== 'conversation.chat.markdown.fence') throw new Error('wrong slot ' + name); callback(); },
      register() {},
    } });
    const embeds = { renderBlock: module.renderBlock, renderBlockStreaming: module.renderBlockStreaming, renderHtmlBlock: module.renderHtmlBlock };
    const host = document.createElement('div');
    document.getElementById('root').appendChild(host);
    mountElement(embeds.renderBlock(source), host);
    (async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const body = document.body;
      const measured = {};
      const flag = (name) => { body.dataset[name] = 'ok'; };
      const fail = (name, detail) => { body.dataset[name] = 'failed:' + detail; failures.push(name + ':' + detail); };
      const check = (name, fn) => {
        try {
          const detail = fn();
          if (detail === true) flag(name); else fail(name, String(detail));
        } catch (error) { fail(name, String(error && error.stack || error)); }
      };
      const qa = (sel, scope) => Array.from((scope === undefined ? host : scope).querySelectorAll(sel));
      const num = (el, name) => Number(el && el.getAttribute(name));
      const close = (a, b, tol) => Math.abs(a - b) <= (tol === undefined ? 0.75 : tol);
      const box = (el) => el.getBoundingClientRect();
      const card = (title) => qa('[data-iui-container="card"]').find((el) => el.textContent.includes(title));
      const chartIn = (title, kind) => {
        const container = card(title);
        return container === null ? null : container.querySelector('[data-iui-chart="' + kind + '"]');
      };
      const clickButton = (label) => {
        const button = qa('button').find((el) => (el.textContent || '').trim() === label);
        if (button === undefined) throw new Error('按钮缺失: ' + label);
        button.click();
      };
      const clickSwitch = () => {
        const button = qa('[role="switch"]')[0];
        if (button === undefined) throw new Error('toggle 缺失');
        button.click();
      };
      const metricEl = (label) => qa('[data-iui-metric]').find((el) => el.getAttribute('data-iui-metric') === label);
      const deltaOf = (label) => {
        const metric = metricEl(label);
        if (metric === null || metric === undefined) throw new Error('metric 缺失: ' + label);
        const visible = metric.querySelector('[data-iui-delta]');
        const toneElement = metric.querySelector('[data-iui-delta-tone]');
        const semantic = metric.querySelector('[data-iui-delta-semantic]');
        const valueElement = metric.querySelector('.miopiik-metric-value');
        const caption = metric.lastElementChild;
        const colorOf = (el) => getComputedStyle(el).color;
        return {
          label,
          text: visible === null ? null : visible.textContent,
          tone: toneElement === null ? null : toneElement.getAttribute('data-iui-delta-tone'),
          color: visible === null ? null : colorOf(visible),
          valueColor: colorOf(valueElement),
          semantic: semantic === null ? null : semantic.textContent,
          captionColor: colorOf(caption),
          captionText: caption === null ? '' : caption.textContent,
        };
      };
      const measureBar = (chart) => {
        if (chart === null) return null;
        const plot = chart.querySelector('[data-iui-chart-plot]');
        const zero = chart.querySelector('[data-iui-chart-zero]');
        const ariaHost = chart.querySelector('[data-iui-chart-bars] [role="img"]');
        const magnitudeHost = chart.querySelector('[data-iui-chart-bars]');
        if (plot === null || zero === null) return null;
        const plotRect = box(plot);
        const zeroRect = box(zero);
        const bars = qa('[data-iui-bar]', chart).map((bar) => {
          const fill = bar.querySelector('[data-iui-bar-fill]');
          const label = bar.querySelector('[data-iui-bar-label]');
          const fillRect = box(fill);
          const labelRect = box(label);
          return {
            sign: bar.getAttribute('data-iui-bar-sign'),
            value: num(bar, 'data-iui-bar-value'),
            height: fillRect.height,
            top: fillRect.top - plotRect.top,
            bottom: fillRect.bottom - plotRect.top,
            labelText: label.textContent,
            labelTop: labelRect.top - plotRect.top,
            labelBottom: labelRect.bottom - plotRect.top,
          };
        });
        return {
          plotHeight: plotRect.height,
          zeroOffset: zeroRect.top - plotRect.top,
          zeroRatio: (zeroRect.top - plotRect.top) / plotRect.height,
          chartLabel: ariaHost === null ? null : ariaHost.getAttribute('aria-label'),
          magnitude: magnitudeHost === null ? null : magnitudeHost.getAttribute('data-iui-chart-magnitude'),
          bars,
        };
      };
      const measureDonut = (chart) => {
        if (chart === null) return null;
        const shares = qa('[data-iui-share]', chart).map((el) => num(el, 'data-iui-share'));
        const rows = qa('[data-iui-legend-row]', chart).map((row) => {
          const share = row.querySelector('[data-iui-share]');
          return {
            value: num(row, 'data-iui-legend-value'),
            share: share === null ? null : num(share, 'data-iui-share'),
            text: row.textContent,
          };
        });
        const total = chart.querySelector('[data-iui-chart-total]');
        const magnitude = chart.querySelector('[data-iui-chart-magnitude]');
        const svg = chart.querySelector('[data-iui-chart-donut] svg');
        const invalid = chart.querySelector('[data-iui-chart-invalid]');
        return {
          arcs: qa('[data-iui-arc]', chart).length,
          total: total === null ? null : total.getAttribute('data-iui-chart-total'),
          magnitude: magnitude === null ? null : magnitude.getAttribute('data-iui-chart-magnitude'),
          totalOverflow: total === null ? null : total.getAttribute('data-iui-chart-total-overflow'),
          shares,
          rows,
          invalid: invalid === null ? null : invalid.getAttribute('data-iui-chart-invalid'),
          invalidRole: invalid === null ? null : invalid.getAttribute('role'),
          notice: chart.querySelector('[data-iui-chart-invalid-notice]') === null
            ? null : chart.querySelector('[data-iui-chart-invalid-notice]').textContent,
          svgLabel: svg === null ? null : svg.getAttribute('aria-label'),
          text: chart.textContent,
        };
      };
      const measureDataTable = (chart) => {
        if (chart === null) return null;
        const details = chart.querySelector('details[data-iui-chart-details]');
        const table = chart.querySelector('table[data-iui-chart-data]');
        if (table === null) return null;
        return {
          open: details === null ? null : details.open,
          ariaLabel: table.getAttribute('aria-label'),
          caption: table.querySelector('caption') === null ? null : table.querySelector('caption').textContent,
          columns: qa('thead th', table).map((th) => th.textContent),
          rows: qa('tbody tr', table).map((tr) => qa('td', tr).map((td) => td.textContent)),
          toggle: details === null ? null : details.querySelector('summary').textContent,
        };
      };

      try {
        await wait(200);

        check('z6Render', () => {
          if (host.querySelector('[data-iui-output="ok"][data-iui-degraded="0"]') === null) {
            return '面板未渲染为 ok（或存在降级）';
          }
          if (qa('[data-iui-chart="bar"]').length !== 5) return '柱状图数量应为 5: ' + qa('[data-iui-chart="bar"]').length;
          if (qa('[data-iui-chart="donut"]').length !== 3) return '占比图数量应为 3: ' + qa('[data-iui-chart="donut"]').length;
          if (qa('[data-iui-chart="line"]').length !== 1) return '折线图数量应为 1: ' + qa('[data-iui-chart="line"]').length;
          if (qa('[data-iui-chart="interval"]').length !== 1) return '区间图数量应为 1: ' + qa('[data-iui-chart="interval"]').length;
          return true;
        });

        // MIO-60：delta 颜色与语义只跟随 tone。
        check('z6MetricNeutral', () => {
          const delta = deltaOf('活跃会话');
          measured.deltaNeutral = delta;
          if (delta.tone !== 'neutral') return '无 tone 时 delta tone 应为 neutral: ' + delta.tone;
          if (delta.text !== '+12.4%') return 'delta 原文被改写: ' + delta.text;
          if (!String(delta.semantic).includes('中性')) return '缺少中性 sr-only 语义: ' + delta.semantic;
          if (delta.color !== delta.captionColor) return '中性 delta 应使用 muted 色: ' + delta.color + ' vs caption ' + delta.captionColor;
          return true;
        });
        check('z6MetricSuccess', () => {
          const delta = deltaOf('首帧耗时');
          measured.deltaSuccess = delta;
          if (delta.tone !== 'success') return 'tone=success 未落到 delta: ' + delta.tone;
          if (delta.text !== '-8.1%') return 'delta 原文被改写: ' + delta.text;
          if (!delta.text.startsWith('-')) return '用例原始 delta 应为负值: ' + delta.text;
          if (!String(delta.semantic).includes('良好')) return '缺少良好语义: ' + delta.semantic;
          if (delta.color !== delta.valueColor) return 'success delta 应跟随 TONE_COLORS[tone]: ' + delta.color + ' vs ' + delta.valueColor;
          if (delta.color === deltaOf('失败率').color) return 'success 与 danger 颜色相同，语义未生效';
          return true;
        });
        check('z6MetricDanger', () => {
          const delta = deltaOf('失败率');
          measured.deltaDanger = delta;
          if (delta.tone !== 'danger') return 'tone=danger 未落到 delta: ' + delta.tone;
          if (!delta.text.startsWith('+')) return '用例原始 delta 应为正值: ' + delta.text;
          if (!String(delta.semantic).includes('异常')) return '缺少异常语义: ' + delta.semantic;
          if (delta.color !== delta.valueColor) return 'danger delta 应跟随 tone 色: ' + delta.color + ' vs ' + delta.valueColor;
          return true;
        });
        check('z6MetricWarning', () => {
          const delta = deltaOf('重试次数');
          measured.deltaWarning = delta;
          if (delta.tone !== 'warning') return 'tone=warning 未落到 delta: ' + delta.tone;
          if (!String(delta.semantic).includes('需注意')) return '缺少需注意语义: ' + delta.semantic;
          if (delta.color !== delta.valueColor) return 'warning delta 应跟随 tone 色: ' + delta.color + ' vs ' + delta.valueColor;
          return true;
        });

        // MIO-61：零基线柱状图。
        check('z6BarMixed', () => {
          const mixed = measureBar(chartIn('混合正负柱状', 'bar'));
          if (mixed === null) return '混合正负柱状图缺失';
          measured.mixed = mixed;
          const expected = [18, -7, 12, -15, 6];
          if (!close(mixed.plotHeight, 96, 0.5)) return '绘图区高度应固定为 96: ' + mixed.plotHeight;
          if (!close(mixed.zeroRatio, 18 / 33, 0.02)) return '零线位置应为 max/(max-min)=18/33: ' + mixed.zeroRatio;
          if (mixed.bars.length !== expected.length) return '柱数异常: ' + mixed.bars.length;
          if (mixed.chartLabel === null || !mixed.chartLabel.includes('-15')) return '图表可访问摘要未包含负值: ' + mixed.chartLabel;
          for (let index = 0; index < expected.length; index += 1) {
            const bar = mixed.bars[index];
            const expectedHeight = Math.abs(expected[index]) / 33 * 96;
            if (bar.value !== expected[index]) return '柱值异常[' + index + ']: ' + bar.value;
            if (!close(bar.height, expectedHeight, 0.8)) return '柱高应正比于 |值|[' + index + ']: ' + bar.height + ' vs ' + expectedHeight;
            if (expected[index] > 0) {
              if (bar.sign !== 'positive') return '正值柱 sign 异常[' + index + ']: ' + bar.sign;
              if (!close(bar.bottom, mixed.zeroOffset)) return '正值柱应坐落在零线[' + index + ']: ' + bar.bottom + ' vs ' + mixed.zeroOffset;
              if (!(bar.labelBottom <= bar.top + 0.75)) return '正值柱标签应在柱顶上方[' + index + ']';
            } else if (expected[index] < 0) {
              if (bar.sign !== 'negative') return '负值柱 sign 异常[' + index + ']: ' + bar.sign;
              if (!close(bar.top, mixed.zeroOffset)) return '负值柱应从零线向下悬挂[' + index + ']: ' + bar.top + ' vs ' + mixed.zeroOffset;
              if (!(bar.labelTop >= bar.bottom - 0.75)) return '负值柱标签应在柱底下方[' + index + ']';
            }
            const expectedLabel = expected[index] < 0 ? '-' + Math.abs(expected[index]) : String(expected[index]);
            if (bar.labelText !== expectedLabel) return '柱值标签异常[' + index + ']: ' + bar.labelText;
          }
          return true;
        });
        check('z6BarNegative', () => {
          const allNegative = measureBar(chartIn('全负值柱状', 'bar'));
          if (allNegative === null) return '全负值柱状图缺失';
          measured.negative = allNegative;
          if (!close(allNegative.zeroRatio, 0, 0.02)) return '全负值时零线应贴近图顶: ' + allNegative.zeroRatio;
          if (!allNegative.bars.every((bar) => bar.sign === 'negative')) return '全负值应全部标记 negative: ' + JSON.stringify(allNegative.bars.map((bar) => bar.sign));
          const heights = [38.4, 96, 64];
          for (let index = 0; index < heights.length; index += 1) {
            const bar = allNegative.bars[index];
            if (!close(bar.height, heights[index], 0.8)) return '负值柱高异常[' + index + ']: ' + bar.height;
            if (!close(bar.top, allNegative.zeroOffset)) return '负值柱应从零线向下[' + index + ']: ' + bar.top;
            if (!(bar.labelTop >= bar.bottom - 0.75)) return '负值柱标签应在下方[' + index + ']';
          }
          return true;
        });
        check('z6BarZero', () => {
          const allZero = measureBar(chartIn('全零值柱状', 'bar'));
          if (allZero === null) return '全零值柱状图缺失';
          measured.zero = allZero;
          if (!close(allZero.zeroRatio, 1, 0.02)) return '全零值时零线应贴图底: ' + allZero.zeroRatio;
          if (!allZero.bars.every((bar) => bar.sign === 'zero')) return '全零值应全部标记 zero: ' + JSON.stringify(allZero.bars.map((bar) => bar.sign));
          if (allZero.bars.some((bar) => bar.height > 0.5)) return '零值柱不应有可见高度（不能伪装 2px 正向柱）: ' + JSON.stringify(allZero.bars.map((bar) => bar.height));
          return true;
        });

        // MIO-61 溢出回归：±1e308 先归一化，柱高有限、零线居中。
        check('z6BarOverflow', () => {
          const overflow = measureBar(chartIn('数值溢出柱状', 'bar'));
          if (overflow === null) return '溢出柱状图缺失';
          measured.barOverflow = overflow;
          if (overflow.bars.length !== 2) return '溢出柱数异常: ' + overflow.bars.length;
          if (overflow.bars[0].value !== 1e308 || overflow.bars[1].value !== -1e308) return '柱值未按原始值保留: ' + JSON.stringify(overflow.bars.map((bar) => bar.value));
          if (!overflow.bars.every((bar) => Number.isFinite(bar.height) && Number.isFinite(bar.top) && Number.isFinite(bar.bottom))) return '溢出数据产生了非有限几何: ' + JSON.stringify(overflow.bars.map((bar) => [bar.height, bar.top, bar.bottom]));
          if (!close(overflow.zeroRatio, 0.5, 0.02)) return '±1e308 的零线应在中间: ' + overflow.zeroRatio;
          if (overflow.bars[0].sign !== 'positive' || overflow.bars[1].sign !== 'negative') return '溢出数据符号错误: ' + JSON.stringify(overflow.bars.map((bar) => bar.sign));
          if (!close(overflow.bars[0].height, 48, 0.8) || !close(overflow.bars[1].height, 48, 0.8)) return '溢出柱高应各为 48: ' + JSON.stringify(overflow.bars.map((bar) => bar.height));
          if (overflow.magnitude !== '1e+308') return '应暴露归一化量级: ' + overflow.magnitude;
          return true;
        });

        // phase2：每张图都有默认收起的同源数据表。
        check('z6DataStatic', () => {
          const charts = qa('[data-iui-chart]');
          if (charts.length !== 10) return '图表根数量异常: ' + charts.length;
          if (!charts.every((chartRoot) => chartRoot.querySelector('[data-iui-chart-data]') !== null)) return '存在没有数据表的图表';
          const barTable = measureDataTable(chartIn('混合正负柱状', 'bar'));
          if (barTable === null) return '柱状图缺少数据表';
          if (barTable.open !== false) return '数据表应默认收起';
          if (JSON.stringify(barTable.columns) !== JSON.stringify(['类别', '数值（项）'])) return '柱状图数据表列头异常: ' + JSON.stringify(barTable.columns);
          if (JSON.stringify(barTable.rows) !== JSON.stringify([['新增', '18'], ['回退', '-7'], ['修复', '12'], ['遗留', '-15'], ['回归', '6']])) return '柱状图数据表数值与图形不一致: ' + JSON.stringify(barTable.rows);
          if (barTable.toggle !== '查看数据') return '数据表展开文案异常: ' + barTable.toggle;
          const donutTable = measureDataTable(chartIn('占比切换', 'donut'));
          if (donutTable === null) return '占比图缺少数据表';
          if (JSON.stringify(donutTable.columns) !== JSON.stringify(['类别', '数值', '占比'])) return '占比图数据表列头异常: ' + JSON.stringify(donutTable.columns);
          if (JSON.stringify(donutTable.rows) !== JSON.stringify([['Web', '46', '46.0%'], ['CLI', '32', '32.0%'], ['API', '22', '22.0%']])) return '占比图数据表数值异常: ' + JSON.stringify(donutTable.rows);
          const lineTable = measureDataTable(chartIn('多曲线数据表', 'line'));
          if (lineTable === null) return '折线图缺少数据表';
          if (JSON.stringify(lineTable.columns) !== JSON.stringify(['系列', '横轴', '数值'])) return '折线图数据表列头异常: ' + JSON.stringify(lineTable.columns);
          if (lineTable.rows.length !== 4) return '多曲线数据表应为 4 行（2 组 × 2 点）: ' + lineTable.rows.length;
          if (JSON.stringify(lineTable.rows) !== JSON.stringify([['甲', '0秒', '2米'], ['甲', '4秒', '6.125米'], ['乙', '0秒', '3米'], ['乙', '4秒', '9米']])) return '折线图数据表数值/单位异常: ' + JSON.stringify(lineTable.rows);
          if (lineTable.open !== false) return '折线图数据表应默认收起';
          const intervalTable = measureDataTable(chartIn('区间数据表', 'interval'));
          if (intervalTable === null) return '区间图缺少数据表';
          if (JSON.stringify(intervalTable.columns) !== JSON.stringify(['泳道', '区间', '开始', '结束'])) return '区间图数据表列头异常: ' + JSON.stringify(intervalTable.columns);
          if (JSON.stringify(intervalTable.rows) !== JSON.stringify([['组装', '装配', '0分钟', '3分钟'], ['交付', '发送', '3分钟', '6分钟']])) return '区间图数据表起止值/单位异常: ' + JSON.stringify(intervalTable.rows);
          if (intervalTable.open !== false) return '区间图数据表应默认收起';
          measured.data = { bar: barTable, donut: donutTable, line: lineTable, interval: intervalTable };
          return true;
        });

        check('z6BarSwitchBefore', () => {
          const before = measureBar(chartIn('绑定柱状切换', 'bar'));
          if (before === null) return '绑定柱状图缺失';
          measured.switchedBefore = before;
          measured.dataBefore = measureDataTable(chartIn('绑定柱状切换', 'bar'));
          if (!close(before.zeroRatio, 18 / 33, 0.02)) return '切换前零线位置错误: ' + before.zeroRatio;
          if (!before.bars.some((bar) => bar.sign === 'negative')) return '切换前应含负值柱';
          if (JSON.stringify(measured.dataBefore.rows.map((row) => row[1])) !== JSON.stringify(['18', '-7', '12', '-15', '6'])) return '切换前数据表未跟随: ' + JSON.stringify(measured.dataBefore.rows);
          return true;
        });
        clickButton('全正');
        await wait(160);
        check('z6BarSwitch', () => {
          const after = measureBar(chartIn('绑定柱状切换', 'bar'));
          if (after === null) return '切换后绑定柱状图缺失';
          measured.switchedAfter = after;
          const values = after.bars.map((bar) => bar.value);
          if (JSON.stringify(values) !== JSON.stringify([18, 7, 12, 15, 6])) return '切换后数值未重算: ' + JSON.stringify(values);
          if (!close(after.zeroRatio, 1, 0.02)) return '全正数据零线应回到图底: ' + after.zeroRatio;
          if (!after.bars.every((bar) => bar.sign === 'positive')) return '切换后应全部为正: ' + JSON.stringify(after.bars.map((bar) => bar.sign));
          return true;
        });
        check('z6DataSwitch', () => {
          const table = measureDataTable(chartIn('绑定柱状切换', 'bar'));
          if (table === null) return '切换后绑定数据表缺失';
          measured.dataAfter = table;
          if (JSON.stringify(table.rows.map((row) => row[1])) !== JSON.stringify(['18', '7', '12', '15', '6'])) return '切换后数据表未随 state 更新: ' + JSON.stringify(table.rows);
          if (table.open !== false) return '数据表重渲染后不应自动展开';
          return true;
        });

        // MIO-61：占比有效性。
        check('z6DonutValid', () => {
          const donut = measureDonut(chartIn('占比切换', 'donut'));
          if (donut === null) return '占比切换图缺失';
          measured.donutValid = donut;
          if (donut.invalid !== null) return '有效数据不应有 invalid 标记: ' + donut.invalid;
          if (donut.arcs !== 3) return '有效占比应有 3 条弧: ' + donut.arcs;
          if (donut.total !== '100') return '总量属性应为 100: ' + donut.total;
          if (JSON.stringify(donut.shares) !== JSON.stringify([46, 32, 22])) return 'share 数据应为 46/32/22: ' + JSON.stringify(donut.shares);
          if (donut.rows.length !== 3) return '图例行应为 3: ' + donut.rows.length;
          for (const expected of ['Web', '46', 'CLI', '32', 'API', '22']) {
            if (!donut.text.includes(expected)) return '有效占比缺少可见原始值 ' + expected + ': ' + donut.text;
          }
          if (donut.svgLabel === null || !donut.svgLabel.startsWith('占比图：')) return '占比图缺少可访问摘要: ' + donut.svgLabel;
          return true;
        });
        check('z6DonutOverflow', () => {
          const donut = measureDonut(chartIn('数值溢出占比', 'donut'));
          if (donut === null) return '溢出占比图缺失';
          measured.donutOverflow = donut;
          if (donut.invalid !== null) return '两个 1e308 是有效占比，不应标记 invalid: ' + donut.invalid;
          if (donut.arcs !== 2) return '溢出占比应画 2 条弧: ' + donut.arcs;
          if (JSON.stringify(donut.shares) !== JSON.stringify([50, 50])) return '两个 1e308 应是 50/50: ' + JSON.stringify(donut.shares);
          if (donut.total !== '2') return '归一化后总量应为 2: ' + donut.total;
          if (donut.magnitude !== '1e+308') return '应暴露归一化量级: ' + donut.magnitude;
          if (donut.totalOverflow !== '1') return '应标记原始总量溢出: ' + donut.totalOverflow;
          return true;
        });
        clickSwitch();
        await wait(160);
        check('z6DonutNegative', () => {
          const donut = measureDonut(chartIn('占比切换', 'donut'));
          if (donut === null) return '切换后占比图缺失';
          measured.donutNegative = donut;
          if (donut.invalid !== 'negative') return '负值数据应标记 negative: ' + donut.invalid;
          if (donut.invalidRole !== 'status') return '无效占比应使用 role=status: ' + donut.invalidRole;
          if (donut.arcs !== 0) return '负值数据不应画弧: ' + donut.arcs;
          if (donut.shares.length !== 0) return '负值数据不应给 share 百分比: ' + JSON.stringify(donut.shares);
          if (donut.text.includes('%')) return '负值区域不应出现百分号: ' + donut.text;
          if (donut.rows.length !== 3) return '原始数值行应为 3: ' + donut.rows.length;
          for (const expected of ['Web', '46', '-32', 'CLI', 'API', '22']) {
            if (!donut.text.includes(expected)) return '负值区域缺少可见原始值 ' + expected + ': ' + donut.text;
          }
          if (!String(donut.notice).includes('负值')) return '提示应说明负值原因: ' + donut.notice;
          return true;
        });
        check('z6DataDonutInvalid', () => {
          const table = measureDataTable(chartIn('占比切换', 'donut'));
          if (table === null) return '无效占比缺少数据表';
          measured.dataDonutInvalid = table;
          if (JSON.stringify(table.columns) !== JSON.stringify(['类别', '数值'])) return '无效占比表不应有占比列: ' + JSON.stringify(table.columns);
          if (JSON.stringify(table.rows) !== JSON.stringify([['Web', '46'], ['CLI', '-32'], ['API', '22']])) return '无效占比表应只保留原始数值: ' + JSON.stringify(table.rows);
          if (table.caption === null || !table.caption.includes('仅原始数值')) return '无效占比表说明缺失: ' + table.caption;
          if (table.open !== false) return '无效占比表应默认收起';
          return true;
        });
        check('z6DonutZeroTotal', () => {
          const donut = measureDonut(chartIn('零合计占比', 'donut'));
          if (donut === null) return '零合计占比图缺失';
          measured.donutZeroTotal = donut;
          if (donut.invalid !== 'zero-total') return '零合计应标记 zero-total: ' + donut.invalid;
          if (donut.arcs !== 0) return '零合计不应画弧: ' + donut.arcs;
          if (donut.shares.length !== 0) return '零合计不应给 share 百分比: ' + JSON.stringify(donut.shares);
          if (donut.rows.length !== 3) return '原始数值行应为 3: ' + donut.rows.length;
          for (const expected of ['甲', '乙', '丙', '合计为 0']) {
            if (!donut.text.includes(expected)) return '零合计区域缺少可见内容 ' + expected + ': ' + donut.text;
          }
          return true;
        });

        check('z6NoFailures', () => (failures.length === 0 ? true : failures.join('|')));

        body.dataset.z6Geometry = JSON.stringify(measured);
        body.dataset.z6Done = 'ok';
        body.dataset.z6Failures = failures.length === 0 ? '' : failures.join('|');
      } catch (error) {
        body.dataset.z6Fatal = String(error && error.stack || error);
        body.dataset.z6Failures = failures.length === 0 ? String(error && error.message || error) : failures.join('|');
      }
    })();
  `

const FLAGS = [
  'render',
  'metric-neutral',
  'metric-success',
  'metric-danger',
  'metric-warning',
  'bar-mixed',
  'bar-negative',
  'bar-zero',
  'bar-overflow',
  'bar-switch-before',
  'bar-switch',
  'donut-valid',
  'donut-overflow',
  'donut-negative',
  'donut-zero-total',
  'data-static',
  'data-switch',
  'data-donut-invalid',
  'no-failures',
]

function decodeAttribute(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

test('MIO-60/61 样本 zone6：解析与校验零降级', () => {
  const parsed = parseMiopiikMl(fixture)
  assert.equal(parsed.ok, true, `解析失败：${parsed.errors?.join('；')}`)
  assert.deepEqual(parsed.degraded, [], `解析仍有降级：${parsed.degraded.join('；')}`)
  const checked = validateAst(parsed.doc)
  assert.equal(checked.ok, true, `校验失败：${checked.errors?.join('；')}`)
  assert.equal(checked.degraded, 0, 'AST 阶段不应有降级')
})

test('MIO-60/61：真实 Chromium 中指标语义 / 零基线柱状 / 占比有效性 / 溢出 / 数据表', (t) => {
  const chromium = findChromium()
  if (chromium === null) {
    t.skip('未找到 Chromium（可用 CHROMIUM_PATH / MIOPIIK_CHROMIUM 指定）：跳过图表与指标真实 DOM 验收')
    return
  }
  let html
  try {
    html = dumpDom(renderPage(SCENARIO), 'zone6-chart-metric')
  } catch (error) {
    t.skip(`Chromium 不可用（${error.code ?? error.message}）：跳过图表与指标真实 DOM 验收`)
    return
  }

  assert.match(html, /data-z6-done="ok"/u, `场景未跑完：${html.slice(0, 400)}`)
  assert.doesNotMatch(html, /data-z6-fatal=/u, '场景脚本不应抛异常')
  assert.match(html, /data-z6-failures=""/u, '浏览器端断言不应失败')
  for (const name of FLAGS) {
    assert.match(html, new RegExp(`data-z6-${name}="ok"`, 'u'), `缺少通过标记 data-z6-${name}`)
  }

  // 逐项断言转储 DOM 里的真实测量结果（几何/颜色/计数），而不是源码字符串。
  const geometryMatch = /data-z6-geometry="([^"]*)"/u.exec(html)
  assert.ok(geometryMatch !== null, '测量结果应写入 body dataset')
  const geometry = JSON.parse(decodeAttribute(geometryMatch[1]))

  const mixed = geometry.mixed
  assert.ok(Math.abs(mixed.plotHeight - 96) <= 0.5, `绘图区高度 ${mixed.plotHeight}`)
  assert.ok(Math.abs(mixed.zeroRatio - 18 / 33) <= 0.02, `零线比例 ${mixed.zeroRatio}`)
  assert.equal(mixed.bars.length, 5)
  assert.equal(mixed.bars[0].sign, 'positive')
  assert.equal(mixed.bars[1].sign, 'negative')
  assert.equal(mixed.bars[3].sign, 'negative')
  assert.ok(Math.abs(mixed.bars[0].height - (18 / 33) * 96) <= 0.8, `正柱高度 ${mixed.bars[0].height}`)
  assert.ok(Math.abs(mixed.bars[3].height - (15 / 33) * 96) <= 0.8, `负柱高度 ${mixed.bars[3].height}`)
  assert.ok(Math.abs(mixed.bars[1].top - mixed.zeroOffset) <= 0.75, '负值柱应从零线向下')
  assert.ok(Math.abs(mixed.bars[0].bottom - mixed.zeroOffset) <= 0.75, '正值柱应坐在零线上')
  assert.ok(mixed.zeroOffset > 0 && mixed.zeroOffset < mixed.plotHeight, `零线应在图内 ${mixed.zeroOffset}`)
  assert.match(mixed.chartLabel, /-15/u, '可访问摘要应如实包含负值')

  const negative = geometry.negative
  assert.ok(Math.abs(negative.zeroRatio) <= 0.02, `全负零线比例 ${negative.zeroRatio}`)
  assert.ok(negative.bars.every((bar) => bar.sign === 'negative'))
  assert.ok(negative.bars.every((bar) => Math.abs(bar.top - negative.zeroOffset) <= 0.75))

  const zero = geometry.zero
  assert.ok(Math.abs(zero.zeroRatio - 1) <= 0.02, `全零零线比例 ${zero.zeroRatio}`)
  assert.ok(zero.bars.every((bar) => bar.sign === 'zero'))
  assert.ok(zero.bars.every((bar) => bar.height <= 0.5), '零值柱不得有伪装高度')

  const switchedBefore = geometry.switchedBefore
  const switchedAfter = geometry.switchedAfter
  assert.ok(Math.abs(switchedBefore.zeroRatio - 18 / 33) <= 0.02, `切换前零线 ${switchedBefore.zeroRatio}`)
  assert.deepEqual(switchedAfter.bars.map((bar) => bar.value), [18, 7, 12, 15, 6])
  assert.ok(Math.abs(switchedAfter.zeroRatio - 1) <= 0.02, `切换后零线 ${switchedAfter.zeroRatio}`)
  assert.ok(switchedAfter.bars.every((bar) => bar.sign === 'positive'))
  assert.deepEqual(geometry.dataBefore.rows.map((row) => row[1]), ['18', '-7', '12', '-15', '6'])
  assert.deepEqual(geometry.dataAfter.rows.map((row) => row[1]), ['18', '7', '12', '15', '6'])

  // 溢出回归：±1e308 归一化后几何有限、零线居中；两个 1e308 占比是 50/50。
  const barOverflow = geometry.barOverflow
  assert.equal(barOverflow.bars.length, 2)
  assert.deepEqual(barOverflow.bars.map((bar) => bar.value), [1e308, -1e308])
  assert.ok(barOverflow.bars.every((bar) => Number.isFinite(bar.height) && Number.isFinite(bar.top)), '溢出柱几何必须有限')
  assert.ok(Math.abs(barOverflow.zeroRatio - 0.5) <= 0.02, `溢出零线比例 ${barOverflow.zeroRatio}`)
  assert.deepEqual(barOverflow.bars.map((bar) => bar.sign), ['positive', 'negative'])
  assert.ok(Math.abs(barOverflow.bars[0].height - 48) <= 0.8 && Math.abs(barOverflow.bars[1].height - 48) <= 0.8)
  assert.equal(barOverflow.magnitude, '1e+308')

  const donutOverflow = geometry.donutOverflow
  assert.equal(donutOverflow.invalid, null)
  assert.equal(donutOverflow.arcs, 2)
  assert.deepEqual(donutOverflow.shares, [50, 50])
  assert.equal(donutOverflow.total, '2')
  assert.equal(donutOverflow.magnitude, '1e+308')
  assert.equal(donutOverflow.totalOverflow, '1')

  // MIO-60：真实计算样式与 sr-only 语义（-8.1% 是 success，不是红；+12.4% 无 tone 是 muted，不是绿）。
  const deltaNeutral = geometry.deltaNeutral
  assert.equal(deltaNeutral.tone, 'neutral')
  assert.equal(deltaNeutral.text, '+12.4%')
  assert.equal(deltaNeutral.color, deltaNeutral.captionColor, '无 tone 时 delta 应使用 muted 色')
  assert.match(deltaNeutral.semantic, /中性/u)

  const deltaSuccess = geometry.deltaSuccess
  assert.equal(deltaSuccess.tone, 'success')
  assert.ok(deltaSuccess.text.startsWith('-'), 'success 用例的原文必须是负值改善')
  assert.equal(deltaSuccess.color, deltaSuccess.valueColor, 'tone=success 时 delta 应使用 TONE_COLORS.success 色')
  assert.match(deltaSuccess.semantic, /良好/u)

  const deltaDanger = geometry.deltaDanger
  assert.equal(deltaDanger.tone, 'danger')
  assert.ok(deltaDanger.text.startsWith('+'), 'danger 用例的原文必须是正值恶化')
  assert.equal(deltaDanger.color, deltaDanger.valueColor)
  assert.match(deltaDanger.semantic, /异常/u)
  assert.notEqual(deltaSuccess.color, deltaDanger.color, '负值改善与正值恶化不能同色')

  const deltaWarning = geometry.deltaWarning
  assert.equal(deltaWarning.tone, 'warning')
  assert.equal(deltaWarning.color, deltaWarning.valueColor)
  assert.match(deltaWarning.semantic, /需注意/u)

  const valid = geometry.donutValid
  assert.equal(valid.arcs, 3)
  assert.equal(valid.total, '100')
  assert.deepEqual(valid.shares, [46, 32, 22])
  assert.equal(valid.rows.length, 3)
  assert.match(valid.svgLabel, /^占比图：/u)

  const negativeDonut = geometry.donutNegative
  assert.equal(negativeDonut.invalid, 'negative')
  assert.equal(negativeDonut.invalidRole, 'status')
  assert.equal(negativeDonut.arcs, 0)
  assert.deepEqual(negativeDonut.shares, [])
  assert.equal(negativeDonut.rows.length, 3)
  assert.doesNotMatch(negativeDonut.text, /%/u, '无效占比不应出现百分号')
  assert.match(negativeDonut.text, /-32/u, '负值原始数值必须可见')

  const zeroDonut = geometry.donutZeroTotal
  assert.equal(zeroDonut.invalid, 'zero-total')
  assert.equal(zeroDonut.arcs, 0)
  assert.deepEqual(zeroDonut.shares, [])
  assert.equal(zeroDonut.rows.length, 3)
  assert.match(zeroDonut.text, /合计为 0/u)

  // phase2：同源数据表（数值与图形一致、默认收起、带单位、无效占比只有原始值）。
  const data = geometry.data
  assert.deepEqual(data.bar.rows, [['新增', '18'], ['回退', '-7'], ['修复', '12'], ['遗留', '-15'], ['回归', '6']])
  assert.deepEqual(data.bar.columns, ['类别', '数值（项）'])
  assert.equal(data.bar.open, false)
  assert.deepEqual(data.donut.rows, [['Web', '46', '46.0%'], ['CLI', '32', '32.0%'], ['API', '22', '22.0%']])
  assert.deepEqual(data.line.columns, ['系列', '横轴', '数值'])
  assert.equal(data.line.rows.length, 4)
  assert.deepEqual(data.line.rows, [['甲', '0秒', '2米'], ['甲', '4秒', '6.125米'], ['乙', '0秒', '3米'], ['乙', '4秒', '9米']])
  assert.deepEqual(data.interval.rows, [['组装', '装配', '0分钟', '3分钟'], ['交付', '发送', '3分钟', '6分钟']])
  assert.equal(data.interval.open, false)
  const invalidData = geometry.dataDonutInvalid
  assert.deepEqual(invalidData.columns, ['类别', '数值'])
  assert.deepEqual(invalidData.rows, [['Web', '46'], ['CLI', '-32'], ['API', '22']])
  assert.equal(invalidData.open, false)

  // 数据表在最终 DOM 里是语义 table + details，默认不展开。
  assert.match(html, /data-iui-chart-data="1"/u)
  assert.match(html, /data-iui-chart-details="1"/u)
  assert.match(html, /<summary data-iui-chart-data-toggle="1"[^>]*>查看数据<\/summary>/u)
  assert.doesNotMatch(html, /data-iui-chart-details="1"[^>]*\sopen/u, '数据表默认必须收起')

  // delta 的原始文本、tone 数据与 sr-only 语义都出现在最终 DOM 中。
  assert.match(html, /data-iui-delta-tone="success"/u)
  assert.match(html, /data-iui-delta-tone="warning"/u)
  assert.match(html, /data-iui-delta-tone="danger"/u)
  assert.match(html, /data-iui-delta-tone="neutral"/u)
  assert.match(html, /data-iui-delta-semantic="success"[^>]*>（良好）/u)
  assert.match(html, /data-iui-delta-semantic="warning"[^>]*>（需注意）/u)
  assert.match(html, /data-iui-delta-semantic="danger"[^>]*>（异常）/u)
  assert.match(html, /data-iui-delta="\+12.4%"/u, 'delta 原文应原样保留')
  assert.match(html, /data-iui-chart-zero="1"/u, '柱状图需要零基线标记')
})
