import { legacyBundle } from '../helpers/legacy.js'
/**
 * Shared Chromium harness for IUI renderer browser tests.
 *
 * Derived from renderer.browser.test.js SETUP (mini React + bundle loader) so that
 * group-scoped browser tests can mount real blocks without an inline copy.
 * The main regression test keeps its own copy; dedupe can happen in a later integration pass.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const browserDir = dirname(fileURLToPath(import.meta.url))
/** Repository root (package root). */
export const root = join(browserDir, '..', '..')
/** Scratch folder for generated HTML and Chromium profiles. */
export const folder = join(root, '.dsh', 'tmp', 'browser-test')
/** Monotonic suffix for per-invocation Chromium profiles (parallel test files must not share one). */
let profileSequence = 0
/** Generated client bundle; regenerate with node tools/build.mjs before use. */
export const bundle = legacyBundle

/** Local Chromium is optional: env var first, then PATH and common absolute paths. */
export function findChromium() {
  const explicit = process.env.CHROMIUM_PATH ?? process.env.MIOPIIK_CHROMIUM
  if (explicit !== undefined && explicit !== '') return explicit
  for (const dir of (process.env.PATH ?? '').split(':')) {
    if (dir === '') continue
    for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
  }
  for (const candidate of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']) {
    if (existsSync(candidate)) return candidate
  }
  return null
}
export const SETUP = `
    const failures = [];
    window.addEventListener('error', e => failures.push(String(e.message)));
    let plugin;
    window.__ModuleLoader__ = { load(v) { plugin = v } };
    const SVG = new Set(['svg','g','path','rect','text','defs','marker','polyline','line','circle']);
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const UNITLESS = new Set(['opacity','lineHeight','fontWeight','flexGrow','flexShrink','order','zIndex','flex','flexBasis','gridRow','gridColumn']);
    let __current = null;
    let __id = 0;
    let __renderEffects = [];
    function __flatten(list, out) {
      for (const item of list) {
        if (Array.isArray(item)) __flatten(item, out);
        else out.push(item);
      }
      return out;
    }
    function createElement(type, config, ...children) {
      const props = {};
      let key = null;
      if (config !== null && config !== undefined && typeof config === 'object') {
        for (const name of Object.keys(config)) {
          if (name === 'key') key = config[name];
          else props[name] = config[name];
        }
      }
      const flat = __flatten(children, []);
      if (flat.length > 0) props.children = flat;
      return { __iuiEl: true, type, key: key === null || key === undefined ? null : String(key), props };
    }
    const svgAttributes = Object.fromEntries(['fontSize', 'fontFamily', 'textAnchor', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin', 'strokeDasharray', 'markerEnd'].map(name => [name, name.replace(/[A-Z]/g, char => '-' + char.toLowerCase())]));
    function applyProps(el, props) {
      for (const name of Object.keys(props)) {
        const value = props[name];
        if (name === 'children' || name === 'ref' || name === 'key') continue;
        if (name === 'style') {
          if (value !== null && typeof value === 'object') {
            for (const [prop, raw] of Object.entries(value)) {
              if (raw === undefined || raw === null) continue;
              el.style[prop] = typeof raw === 'number' && !UNITLESS.has(prop) ? raw + 'px' : raw;
            }
          }
          continue;
        }
        if (name === 'className') { el.setAttribute('class', value === undefined || value === null ? '' : String(value)); continue; }
        if (name === 'value' && ['INPUT','SELECT','TEXTAREA'].includes(el.tagName)) { el.value = value === undefined || value === null ? '' : String(value); continue; }
        if (/^on[A-Z]/u.test(name) && typeof value === 'function') {
          const event = name.slice(2).toLowerCase();
          el.addEventListener(event, value);
          // React 的 onChange 对文本/范围输入等价于 input 事件：两个都挂，测试两种派发都生效。
          if (event === 'change') el.addEventListener('input', value);
          continue;
        }
        if (value === undefined || value === null || (value === false && !name.startsWith('aria-'))) continue;
        const attr = el.namespaceURI === 'http://www.w3.org/2000/svg' ? svgAttributes[name] ?? name : name;
        try { el.setAttribute(attr, String(value)); } catch (error) { failures.push('attr:' + String(error && error.message)); }
      }
    }
    function __instance() {
      if (__current === null) throw new Error('hook 在组件渲染之外被调用');
      return __current;
    }
    function __schedule(root) {
      if (root.pending) return;
      root.pending = true;
      queueMicrotask(() => {
        root.pending = false;
        if (root.mounted) __renderRoot(root);
      });
    }
    function __effectSlot(inst) {
      const index = inst.index++;
      if (inst.slots[index] === undefined) inst.slots[index] = { deps: undefined, cleanup: null };
      return inst.slots[index];
    }
    function __recordEffect(fn, deps, layout) {
      const inst = __instance();
      const slot = __effectSlot(inst);
      __renderEffects.push({ fn, deps, layout, slot });
    }
    const React = {
      createElement,
      useState(initial) {
        const inst = __instance();
        const index = inst.index++;
        if (inst.slots[index] === undefined) inst.slots[index] = { value: typeof initial === 'function' ? initial() : initial };
        const slot = inst.slots[index];
        return [slot.value, (update) => {
          const next = typeof update === 'function' ? update(slot.value) : update;
          if (Object.is(next, slot.value)) return;
          slot.value = next;
          __schedule(inst.root);
        }];
      },
      useRef(initial) {
        const inst = __instance();
        const index = inst.index++;
        if (inst.slots[index] === undefined) inst.slots[index] = { current: initial };
        return inst.slots[index];
      },
      useId() { return React.useState(() => 'iui-test-' + ++__id)[0]; },
      useMemo(factory, deps) {
        const inst = __instance();
        const index = inst.index++;
        const slot = inst.slots[index];
        if (slot === undefined) { inst.slots[index] = { value: factory(), deps }; return inst.slots[index].value }
        if (deps === undefined || slot.deps === undefined || deps.length !== slot.deps.length || deps.some((dep, i) => !Object.is(dep, slot.deps[i]))) {
          slot.value = factory(); slot.deps = deps;
        }
        return slot.value;
      },
      useCallback(fn, deps) {
        const inst = __instance();
        const index = inst.index++;
        const slot = inst.slots[index];
        if (slot === undefined) { inst.slots[index] = { value: fn, deps }; return inst.slots[index].value }
        if (deps === undefined || slot.deps === undefined || deps.length !== slot.deps.length || deps.some((dep, i) => !Object.is(dep, slot.deps[i]))) {
          slot.value = fn; slot.deps = deps;
        }
        return slot.value;
      },
      // 生产环境走 React.cloneElement（weight 合并 style 的路径）；测试垫片补一个等价实现覆盖该分支。
      cloneElement(element, extra) {
        return { ...element, props: { ...(element.props ?? {}), ...(extra ?? {}) } };
      },
      useEffect(fn, deps) { __recordEffect(fn, deps, false) },
      useLayoutEffect(fn, deps) { __recordEffect(fn, deps, true) },
    };
    function __runEffects(effects) {
      for (const effect of effects) {
        const slot = effect.slot;
        const changed = effect.deps === undefined || slot.deps === undefined || effect.deps.length !== slot.deps.length || effect.deps.some((dep, i) => !Object.is(dep, slot.deps[i]));
        if (!changed) continue;
        if (typeof slot.cleanup === 'function') { try { slot.cleanup() } catch (error) { failures.push('cleanup:' + String(error && error.message)) } }
        slot.deps = effect.deps;
        try {
          const cleanup = effect.fn();
          slot.cleanup = typeof cleanup === 'function' ? cleanup : null;
        } catch (error) {
          slot.cleanup = null;
          failures.push('effect:' + String(error && error.message));
        }
      }
    }
    function __renderNode(el, parent, root, pathBase, index) {
      if (el === null || el === undefined || el === false || el === true) return;
      if (typeof el === 'string' || typeof el === 'number') { parent.appendChild(document.createTextNode(String(el))); return }
      if (Array.isArray(el)) { el.forEach((child, i) => __renderNode(child, parent, root, pathBase, i)); return }
      if (typeof el !== 'object' || el.__iuiEl !== true) { if (el instanceof Node) parent.appendChild(el); return }
      if (typeof el.type === 'function') {
        const branch = el.key === null ? 'i:' + index : 'k:' + el.key;
        const path = pathBase + '/' + branch;
        let inst = root.slots.get(path);
        if (inst === undefined) { inst = { path, root, slots: [], index: 0, effects: [] }; root.slots.set(path, inst) }
        inst.index = 0;
        const previous = __current;
        __current = inst;
        let output = null;
        try { output = el.type(el.props); } finally { __current = previous }
        __renderNode(output, parent, root, path + '>', 0);
        return;
      }
      const namespace = SVG.has(el.type) ? SVG_NS : null;
      const dom = namespace === null ? document.createElement(el.type) : document.createElementNS(namespace, el.type);
      applyProps(dom, el.props);
      const branch = el.key === null ? 'i:' + index : 'k:' + el.key;
      const childPath = pathBase + '/' + branch;
      const kids = el.props.children === undefined ? [] : (Array.isArray(el.props.children) ? el.props.children : [el.props.children]);
      kids.forEach((child, i) => __renderNode(child, dom, root, childPath, i));
      parent.appendChild(dom);
      if (el.props.ref !== null && typeof el.props.ref === 'object') el.props.ref.current = dom;
    }
    function __renderRoot(root) {
      __renderEffects = [];
      const fragment = document.createDocumentFragment();
      __renderNode(root.element, fragment, root, 'r', 0);
      root.container.replaceChildren(fragment);
      const effects = __renderEffects;
      __renderEffects = [];
      __runEffects(effects);
    }
    function mountElement(element, container) {
      const root = { element, container, slots: new Map(), mounted: false, pending: false };
      root.mounted = true;
      __renderRoot(root);
      return root;
    }
    const primitives = {
      Switch({checked,onChange,label,disabled,...rest}) {
        return React.createElement('button',{...rest,type:'button',role:'switch','aria-checked':checked,'aria-label':label,disabled,onClick:()=>{if(!disabled)onChange(!checked)}});
      },
      Button({onClick,children,...rest}) { return React.createElement('button',{...rest,type:rest.type??'button',onClick},children); },
      Tag({tone='outline',children}) { return React.createElement('span',{'data-tone':tone},children); },
      SegmentedControl({id,value,options,onChange,label,disabled}) {
        return React.createElement('div',{role:'tablist','aria-label':label,id},...options.map(opt=>React.createElement('button',{key:opt.value,type:'button',role:'tab','aria-selected':String(opt.value)===String(value),disabled:opt.disabled||disabled,onClick:()=>onChange(String(opt.value))},opt.label)));
      },
      StateDot({state}) { return React.createElement('span',{'data-state':state}); },
      DisclosureRow({title,open,onToggle,children}) { return React.createElement('div',{role:'button','aria-expanded':open,tabIndex:0,onClick:onToggle},React.createElement('span',null,title),open?children:null); },
      SegmentedTabs({items,value,onChange,label}) { return React.createElement('div',{role:'tablist','aria-label':label},...items.map(item=>React.createElement('button',{key:item.value,id:item.id,type:'button',role:'tab','aria-selected':item.value===value,'aria-controls':item.panelId,tabIndex:item.value===value?0:-1,onClick:()=>onChange(item.value)},item.label))); },
    };
`

/** Assemble a page: mini React setup + generated bundle + scenario script. */
export function renderPage(run, { width = 650 } = {}) {
  return '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><main id="root" style="width:' + width + 'px;max-width:100%"></main><script>' + SETUP + '\n' + bundle + '\n' + run + '</script></body></html>'
}

/** Mount a scenario, measure it in headless Chromium, and return the serialized DOM. */
export function dumpDom(html, name = 'dump', { width } = {}) {
  const chromium = findChromium()
  if (chromium === null) throw new Error('chromium not found')
  mkdirSync(folder, { recursive: true })
  const file = join(folder, name + '.html')
  writeFileSync(file, html)
  // node --test runs test files in parallel processes; a shared user-data-dir makes
  // concurrent Chromium instances fail to acquire the profile lock. One profile per
  // dump call keeps the suite parallel-safe without serializing the tests.
  const profileDir = join(folder, 'profile-' + process.pid + '-' + (profileSequence += 1))
  const args = ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--user-data-dir=' + profileDir, '--virtual-time-budget=4500', '--dump-dom', 'file://' + file]
  if (width !== undefined) args.splice(1, 0, '--window-size=' + width + ',900')
  const dump = execFileSync(chromium, args, { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] })
  writeFileSync(join(folder, 'last-' + name + '.html'), dump)
  return dump
}
