// A deliberately tiny DOM shim: enough for the app's element creation, event
// dispatch, canvas no-ops and downloads. It is not a general browser emulator.
class FakeClassList {
  constructor() { this.values = new Set(); }
  add(...names) { names.forEach(name => this.values.add(name)); }
  remove(...names) { names.forEach(name => this.values.delete(name)); }
  contains(name) { return this.values.has(name); }
}

export class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = new Map();
    this.dataset = {};
    this.style = {};
    this.classList = new FakeClassList();
    this.listeners = new Map();
    this.value = '';
    this.disabled = false;
    this.textContent = '';
    this.className = '';
    this.id = '';
    this.files = [];
    this.width = 840;
    this.height = 375;
    this.src = '';
    this.href = '';
    this.download = '';
    this.paused = true;
  }
  get canvas() { return this; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  set className(value) { this._className = value; this.classList = new FakeClassList(); String(value).split(/\s+/).filter(Boolean).forEach(name => this.classList.add(name)); }
  get className() { return this._className ?? ''; }
  append(...nodes) { for(const node of nodes) { if(node != null) this.children.push(node); } }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren(...nodes) { this.children = nodes.flat().filter(node => node != null); this.textContent = ''; }
  removeChild(node) { this.children = this.children.filter(child => child !== node); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); if(name === 'id') this.id = value; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  addEventListener(type, handler) {
    if(!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  dispatchEvent(event) {
    event.target ??= this;
    const handler = this[`on${event.type}`];
    if(typeof handler === 'function') handler.call(this, event);
    for(const listener of this.listeners.get(event.type) ?? []) listener(event);
    return true;
  }
  click() { this.dispatchEvent({ type: 'click', target: this }); }
  pause() { this.paused = true; }
  load() {}
  async play() { this.paused = false; }
  getContext() {
    const noop = () => {};
    return new Proxy({ canvas: this }, { get: (target, key) => key in target ? target[key] : noop });
  }
  matches(selector) {
    if(selector.startsWith('#')) return this.id === selector.slice(1);
    if(selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    return this.tagName === selector.toUpperCase();
  }
  querySelectorAll(selector) {
    const found = [];
    const visit = node => {
      if(node instanceof FakeElement && node.matches(selector)) found.push(node);
      for(const child of node.children ?? []) visit(child);
    };
    for(const child of this.children) visit(child);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

export function createDocument() {
  const byId = new Map();
  const created = [];
  const document = {
    body: new FakeElement('body'),
    getElementById(id) { return byId.get(id) ?? null; },
    createElement(tag) { const node = new FakeElement(tag); created.push(node); return node; },
    createTextNode(text) { return { nodeType: 3, textContent: String(text) }; },
    register(node) { byId.set(node.id, node); return node; },
    created
  };
  return document;
}

export function textOf(node) {
  if(node == null) return '';
  if(typeof node === 'string') return node;
  if(node.nodeType === 3) return node.textContent;
  return [node.textContent ?? '', ...(node.children ?? []).map(textOf)].join(' ');
}

export function allText(node) {
  return textOf(node).replace(/\s+/g, ' ').trim();
}

export function installGlobals(document) {
  globalThis.document = document;
  globalThis.Node = FakeElement;
  globalThis.window = globalThis;
  if(!globalThis.URL.createObjectURL) globalThis.URL.createObjectURL = () => 'blob:fake';
  if(!globalThis.URL.revokeObjectURL) globalThis.URL.revokeObjectURL = () => {};
  globalThis.Blob ??= class Blob { constructor(parts) { this.parts = parts; } };
  globalThis.HTMLInputElement = FakeElement;
}

export async function settle(ms = 25) {
  await new Promise(resolve => setTimeout(resolve, ms));
}
