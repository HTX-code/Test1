/* Минимальный DOM для проверки клиентского рендера без браузера. */
const VOID_TAGS = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);

class ClassList {
  constructor(el) { this.el = el; }
  get set() { return new Set(String(this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean)); }
  _write(set) { this.el.setAttribute('class', Array.from(set).join(' ')); }
  add(...names) { const s = this.set; names.forEach(n => s.add(n)); this._write(s); }
  remove(...names) { const s = this.set; names.forEach(n => s.delete(n)); this._write(s); }
  contains(name) { return this.set.has(name); }
  toggle(name, force) {
    const s = this.set;
    const want = force === undefined ? !s.has(name) : Boolean(force);
    if (want) s.add(name); else s.delete(name);
    this._write(s);
    return want;
  }
}

class TextNode {
  constructor(text) { this.nodeType = 3; this.text = String(text); this.parent = null; }
  get textContent() { return this.text; }
  set textContent(v) { this.text = String(v); }
}

class Element {
  constructor(tagName) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.attributes = new Map();
    this.children = [];
    this.parent = null;
    this.style = {};
    this.dataset = new Proxy({}, {
      get: (t, key) => this.getAttribute('data-' + String(key).replace(/[A-Z]/g, m => '-' + m.toLowerCase())),
      set: (t, key, value) => { this.setAttribute('data-' + String(key).replace(/[A-Z]/g, m => '-' + m.toLowerCase()), value); return true; },
      has: (t, key) => this.attributes.has('data-' + String(key).replace(/[A-Z]/g, m => '-' + m.toLowerCase()))
    });
    this._listeners = new Map();
  }
  get classList() { return new ClassList(this); }
  get id() { return this.getAttribute('id') || ''; }
  get className() { return this.getAttribute('class') || ''; }
  get name() { return this.getAttribute('name') || ''; }
  get type() { return (this.getAttribute('type') || '').toLowerCase(); }
  get elements() { return this._elementsCache || (this._elementsCache = this._buildElements()); }
  getAttribute(name) { const v = this.attributes.get(String(name).toLowerCase()); return v === undefined ? null : v; }
  setAttribute(name, value) { this.attributes.set(String(name).toLowerCase(), String(value)); if (String(name).toLowerCase() === 'id') this._register(); }
  removeAttribute(name) { this.attributes.delete(String(name).toLowerCase()); }
  hasAttribute(name) { return this.attributes.has(String(name).toLowerCase()); }
  _register() { if (this.ownerDocument && this.id) this.ownerDocument._byId.set(this.id, this); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get value() { return this.getAttribute('value') || ''; }
  set value(v) { this.setAttribute('value', v); this._value = String(v); }
  get checked() { return this.hasAttribute('checked'); }
  set checked(v) { if (v) this.setAttribute('checked', ''); else this.removeAttribute('checked'); }
  get textContent() {
    return this.children.map(c => c.nodeType === 3 ? c.text : c.textContent).join('');
  }
  set textContent(value) {
    this.children.forEach(c => { c.parent = null; });
    this.children = [];
    if (value !== '' && value != null) {
      const node = new TextNode(value);
      node.parent = this;
      this.children.push(node);
    }
  }
  get innerHTML() { return this._innerHTML || ''; }
  set innerHTML(html) {
    this._innerHTML = String(html);
    this.children.forEach(c => { c.parent = null; });
    this.children = [];
    const fragment = parseHTML(String(html), this.ownerDocument);
    fragment.children.forEach(child => { child.parent = this; this.children.push(child); });
    if (this.ownerDocument) this._rebuildIndex();
  }
  _rebuildIndex() {
    const walk = (el) => {
      if (el.id) this.ownerDocument._byId.set(el.id, el);
      el.children.forEach(c => { if (c.nodeType === 1) walk(c); });
    };
    this.children.forEach(c => { if (c.nodeType === 1) walk(c); });
  }
  appendChild(child) { child.parent = this; this.children.push(child); if (child.nodeType === 1 && this.ownerDocument) this._rebuildIndex(); return child; }
  removeChild(child) { this.children = this.children.filter(c => c !== child); }
  get firstChild() { return this.children[0] || null; }
  reset() {
    try {
      const els = this.elements;
      Object.values(els).forEach(el => { if (el && el.nodeType === 1) { el.value = ''; el.checked = false; } });
    } catch (e) { /* no form controls */ }
  }
  _buildElements() {
    const map = {};
    const walk = (el) => {
      for (const child of el.children) {
        if (child.nodeType !== 1) continue;
        const name = child.getAttribute('name');
        if (name) map[name] = child;
        walk(child);
      }
    };
    walk(this);
    Object.defineProperty(map, Symbol.iterator, { value: function* () { yield* Object.values(this); } });
    map.length = Object.keys(map).length;
    return map;
  }
  querySelectorAllDeep(selector) { return queryAll(this, selector); }
  get previousElementSibling() {
    if (!this.parent) return null;
    const siblings = this.parent.children.filter(c => c.nodeType === 1);
    const idx = siblings.indexOf(this);
    return idx > 0 ? siblings[idx - 1] : null;
  }
  closest(selector) {
    let node = this;
    while (node && node.nodeType === 1) {
      if (matches(node, selector)) return node;
      node = node.parent;
    }
    return null;
  }
  matches(selector) { return matches(this, selector); }
  querySelectorAll(selector) { return queryAll(this, selector); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  getElementsByTagName(tag) { return queryAll(this, tag); }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const arr = this._listeners.get(type); if (!arr) return;
    this._listeners.set(type, arr.filter(f => f !== fn));
  }
  dispatchEvent(event) {
    const evt = { type: event.type || event, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...(typeof event === 'object' ? event : {}) };
    const arr = this._listeners.get(evt.type) || [];
    arr.forEach(fn => fn.call(this, evt));
    if (this.parent && this.parent.dispatchEvent) this.parent.dispatchEvent(evt);
    return true;
  }
  click() { this.dispatchEvent({ type: 'click' }); }
  focus() {}
}

function parseHTML(html, ownerDocument) {
  const fragment = new Element('#fragment');
  fragment.ownerDocument = ownerDocument || null;
  const stack = [fragment];
  let i = 0;
  const appendText = (text) => {
    if (!text) return;
    const node = new TextNode(decodeEntities(text));
    node.parent = stack[stack.length - 1];
    stack[stack.length - 1].children.push(node);
  };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) { appendText(html.slice(i)); break; }
    if (lt > i) appendText(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt);
      i = end === -1 ? html.length : end + 1;
      continue;
    }
    let end = lt + 1;
    let quote = null;
    while (end < html.length) {
      const ch = html[end];
      if (quote) { if (ch === quote) quote = null; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '>') break;
      end++;
    }
    const raw = html.slice(lt + 1, end).trim();
    i = end + 1;
    if (!raw) continue;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim().toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].tagName.toLowerCase() === name) { stack.length = k; break; }
      }
      continue;
    }
    const selfClosing = raw.endsWith('/');
    const clean = selfClosing ? raw.slice(0, -1) : raw;
    const m = /^([a-zA-Z0-9-]+)/.exec(clean);
    if (!m) continue;
    const name = m[1].toLowerCase();
    const el = new Element(name);
    el.ownerDocument = ownerDocument || null;
    const rest = clean.slice(m[1].length);
    const attrRe = /([^\s=]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let a;
    while ((a = attrRe.exec(rest))) {
      el.setAttribute(a[1], decodeEntities(a[3] != null ? a[3] : a[4] != null ? a[4] : a[5] != null ? a[5] : ''));
    }
    if (name === 'script' || name === 'style') {
      const close = html.toLowerCase().indexOf('</' + name, i);
      if (close !== -1) {
        const content = html.slice(i, close);
        if (content) { const node = new TextNode(content); node.parent = null; el.children.push(node); }
        i = html.indexOf('>', close) + 1;
      }
    }
    const parent = stack[stack.length - 1];
    el.parent = parent;
    parent.children.push(el);
    if (!selfClosing && !VOID_TAGS.has(name)) stack.push(el);
  }
  return fragment;
}

function decodeEntities(text) {
  return String(text)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
}

function parseCompound(text) {
  const compound = { tag: null, id: null, classes: [], attrs: [], nots: [] };
  let rest = text.trim();
  const tagMatch = /^([a-zA-Z][a-zA-Z0-9-]*|\*)/.exec(rest);
  if (tagMatch) { compound.tag = tagMatch[1] === '*' ? null : tagMatch[1].toLowerCase(); rest = rest.slice(tagMatch[0].length); }
  while (rest.length) {
    if (rest[0] === '#' ) {
      const m = /^#([A-Za-z0-9_-]+)/.exec(rest); if (!m) break;
      compound.id = m[1]; rest = rest.slice(m[0].length);
    } else if (rest[0] === '.') {
      const m = /^\.([A-Za-z0-9_-]+)/.exec(rest); if (!m) break;
      compound.classes.push(m[1]); rest = rest.slice(m[0].length);
    } else if (rest[0] === '[') {
      const end = rest.indexOf(']'); if (end === -1) break;
      const body = rest.slice(1, end);
      const m = /^([A-Za-z0-9_-]+)(?:([~^$*|]?=)\s*"?([^"\]]*)"?)?$/.exec(body.trim());
      if (m) compound.attrs.push({ name: m[1], op: m[2] || null, value: m[3] || '' });
      rest = rest.slice(end + 1);
    } else if (rest.startsWith(':not(')) {
      let depth = 1, j = 5;
      while (j < rest.length && depth > 0) { if (rest[j] === '(') depth++; if (rest[j] === ')') depth--; j++; }
      compound.nots.push(parseCompound(rest.slice(5, j - 1)));
      rest = rest.slice(j);
    } else {
      rest = rest.slice(1);
    }
  }
  return compound;
}

function matchesCompound(el, compound) {
  if (!el || el.nodeType !== 1) return false;
  if (compound.tag && el.tagName.toLowerCase() !== compound.tag) return false;
  if (compound.id && el.id !== compound.id) return false;
  if (compound.classes.length) {
    const classes = String(el.getAttribute('class') || '').split(/\s+/);
    if (!compound.classes.every(c => classes.includes(c))) return false;
  }
  for (const attr of compound.attrs) {
    const value = el.getAttribute(attr.name);
    if (value == null) return false;
    if (attr.op === '=' && value !== attr.value) return false;
    if (attr.op === '^=' && !value.startsWith(attr.value)) return false;
    if (attr.op === '$=' && !value.endsWith(attr.value)) return false;
    if (attr.op === '*=' && !value.includes(attr.value)) return false;
  }
  for (const not of compound.nots) { if (matchesCompound(el, not)) return false; }
  return true;
}

function matches(el, selector) {
  // поддержка цепочек через пробел и '>' (справа налево)
  const tokens = String(selector).trim().split(/\s*>\s*|\s+/);
  if (tokens.length === 1) return matchesCompound(el, parseCompound(tokens[0]));
  let idx = tokens.length - 1;
  if (!matchesCompound(el, parseCompound(tokens[idx]))) return false;
  idx--;
  let node = el.parent;
  while (idx >= 0 && node) {
    if (node.nodeType === 1 && matchesCompound(node, parseCompound(tokens[idx]))) {
      idx--;
      if (idx < 0) return true;
    }
    node = node.parent;
  }
  return idx < 0;
}

function queryAll(root, selector) {
  const selectors = String(selector).split(',').map(s => s.trim()).filter(Boolean);
  const out = [];
  const walk = (el) => {
    el.children.forEach(child => {
      if (child.nodeType !== 1) return;
      if (selectors.some(sel => matches(child, sel))) out.push(child);
      walk(child);
    });
  };
  walk(root);
  return out;
}

class Document {
  constructor(html) {
    this._byId = new Map();
    this._listeners = new Map();
    this.documentElement = parseHTML(html, this);
    this.documentElement.ownerDocument = this;
    this.body = this.querySelector('body') || this.documentElement;
    this.head = this.querySelector('head') || this.documentElement;
    this._title = '';
    this.buildIndex(this.documentElement);
  }
  buildIndex(el) {
    if (el.id) this._byId.set(el.id, el);
    el.children.forEach(c => { if (c.nodeType === 1) this.buildIndex(c); });
  }
  get title() { return this._title || (this.querySelector('title') ? this.querySelector('title').textContent : ''); }
  set title(v) { this._title = String(v); }
  getElementById(id) { return this._byId.get(String(id)) || null; }
  querySelectorAll(selector) { return queryAll(this.documentElement, selector); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  createElement(tag) { const el = new Element(tag); el.ownerDocument = this; return el; }
  createTextNode(text) { return new TextNode(text); }
  addEventListener(type, fn) { if (!this._listeners.has(type)) this._listeners.set(type, []); this._listeners.get(type).push(fn); }
  dispatchEvent(event) {
    const evt = { type: event.type, target: this, preventDefault() {}, ...event };
    (this._listeners.get(evt.type) || []).forEach(fn => fn(evt));
    return true;
  }
}

module.exports = { Document, Element, TextNode, parseHTML, queryAll, matches };
