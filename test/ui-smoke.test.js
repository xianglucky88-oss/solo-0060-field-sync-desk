import test from 'node:test';
import assert from 'node:assert/strict';

// 最小浏览器环境桩：仅实现 main.js 及其 UI 模块用到的 API。
class El {
  constructor(id) {
    this.id = id;
    this._value = '';
    this._checked = false;
    this.disabled = false;
    this.files = [];
    this.children = [];
    this.options = [];
    this.textContent = '';
    this.innerHTML = '';
    this.listeners = {};
    this.onclick = null;
  }
  get value() { return this._value; }
  set value(v) { this._value = v; }
  get valueAsNumber() { const n = parseFloat(this._value); return Number.isNaN(n) ? NaN : n; }
  get checked() { return this._checked; }
  set checked(v) { this._checked = Boolean(v); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatch(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
  click() { if (this.onclick) this.onclick(); }
  append(...nodes) {
    this.children.push(...nodes);
    for (const node of nodes) if (node.tag === 'option') this.options.push(node);
  }
  appendChild(node) { this.children.push(node); if (node.tag === 'option') this.options.push(node); return node; }
  replaceChildren(...nodes) {
    this.children = [...nodes];
    this.options = nodes.filter((n) => n.tag === 'option');
  }
  getContext() {
    return new Proxy({}, { get: (t, prop) => {
      if (prop === 'canvas') return { width: 900, height: 430 };
      return typeof prop === 'string' ? () => {} : undefined;
    } });
  }
  load() {}
  pause() {}
  removeAttribute() {}
  set src(_) {}
  async play() {}
}

function makeDom() {
  const ids = ['A', 'B', 'C', 'scenario', 'demo', 'wave', 'player', 'metrics', 'verification',
    'radius', 'analyze', 'solo', 'listen', 'export', 'status'];
  for (const pair of ['AB', 'AC', 'BC']) {
    ids.push(`${pair}-enabled`, `${pair}-first`, `${pair}-last`);
  }
  const registry = new Map();
  const defaults = {
    'AB-first': 1.05, 'AB-last': 2.3,
    'AC-first': 1.05, 'AC-last': 3.4,
    'BC-first': 1.1717, 'BC-last': 5.9,
  };
  for (const id of ids) {
    const el = new El(id);
    if (id.endsWith('-enabled')) el.checked = true;
    if (id === 'radius') el.value = '0.5';
    if (id === 'scenario') el.value = 'full';
    if (id in defaults) el.value = String(defaults[id]);
    registry.set(id, el);
  }
  globalThis.document = {
    getElementById: (id) => registry.get(id),
    createElement: (tag) => ({
      tag, value: '', textContent: '', innerHTML: '', className: '', children: [],
      append() {}, appendChild(n) { return n; },
    }),
  };
  globalThis.URL = { createObjectURL: () => 'blob:stub', revokeObjectURL: () => {} };
  globalThis.Blob = class { constructor(parts, opts) { this.parts = parts; this.opts = opts; } };
  return registry;
}

test('main.js 端到端：四种情形接线正确', async () => {
  const registry = makeDom();
  await import('../web/main.js');
  const $ = (id) => registry.get(id);

  const run = (scenario) => {
    $('scenario').value = scenario;
    $('scenario').dispatch('change', { target: { value: scenario } });
    $('analyze').click();
  };

  // full：三机齐全，核对通过，可导出
  run('full');
  assert.equal($('export').disabled, false, 'full 应可导出');
  assert.match($('status').textContent, /对齐完成/);

  // indirect：丙经乙传递，仍三声道可导出，且不做直达核对
  run('indirect');
  assert.equal($('export').disabled, false);
  assert.match($('verification').textContent + $('status').textContent, /经乙机传递|对齐完成/);

  // lost：丙无法对齐并排除，只剩甲乙可导出
  run('lost');
  assert.equal($('export').disabled, false);
  assert.match($('status').textContent, /无法对齐/);
  assert.match($('metrics').children.map((c) => c.textContent).join(' '), /无法对齐（已排除）/);
  assert.match($('metrics').children.map((c) => c.textContent).join(' '), /2 声道/);

  // crossfail：核对失败，禁止导出
  run('crossfail');
  assert.equal($('export').disabled, true, '超 2ms 不可交付');
  assert.match($('status').textContent, /不能交付/);

  // 独听下拉应列出当前可对齐机器
  run('full');
  assert.equal($('solo').options.length, 3);
});
