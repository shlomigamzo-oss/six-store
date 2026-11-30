/* Mini runtime for the SIX storefront template (sc-for / sc-if / {{binding}}) */
(function () {
  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; this._r = null; }
    setState(p) { this.state = Object.assign({}, this.state, typeof p === 'function' ? p(this.state) : p); this._r && this._r(); }
  }
  window.DCLogic = DCLogic;
  const get = (scope, path) => { let v = scope; for (const k of path.split('.')) { if (v == null) return undefined; v = v[k]; } return v; };
  const SINGLE = /^\s*\{\{\s*([\w.$]+)\s*\}\}\s*$/;
  const ANY = /\{\{\s*([\w.$]+)\s*\}\}/g;
  const interp = (str, scope) => str.replace(ANY, (m, p) => { const v = get(scope, p); return v == null || v === false ? '' : String(v); });
  const EVT = { onclick: 'click', oninput: 'input', onchange: 'change', onsubmit: 'submit' };
  function build(node, scope, out) {
    if (node.nodeType === 3) { const t = node.nodeValue; out.appendChild(document.createTextNode(t.indexOf('{{') < 0 ? t : interp(t, scope))); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'sc-if') { const m = SINGLE.exec(node.getAttribute('value') || ''); const v = m ? get(scope, m[1]) : false; if (v) for (const c of node.childNodes) build(c, scope, out); return; }
    if (tag === 'sc-for') {
      const m = SINGLE.exec(node.getAttribute('list') || ''); const list = (m && get(scope, m[1])) || []; const as = node.getAttribute('as');
      list.forEach((item, idx) => { const s2 = Object.create(scope); s2[as] = item; s2.index = idx; for (const c of node.childNodes) build(c, s2, out); });
      return;
    }
    const ns = node.namespaceURI; const el = ns === 'http://www.w3.org/1999/xhtml' ? document.createElement(tag) : document.createElementNS(ns, node.localName);
    el.__h = {};
    for (const a of node.attributes) {
      const name = a.name; const lname = name.toLowerCase();
      if (lname === 'hint-placeholder-val' || lname === 'hint-placeholder-count') continue;
      const sm = SINGLE.exec(a.value);
      if (EVT[lname]) { const fn = sm ? get(scope, sm[1]) : null; if (typeof fn === 'function') el.__h[EVT[lname]] = fn; continue; }
      let val = sm ? get(scope, sm[1]) : (a.value.indexOf('{{') < 0 ? a.value : interp(a.value, scope));
      if (val === false || val == null) { if (sm) continue; val = ''; }
      el.setAttribute(name, val === true ? '' : String(val));
    }
    for (const c of node.childNodes) build(c, scope, el);
    out.appendChild(el);
  }
  function sync(live, fresh) {
    // live/fresh are parent elements; reconcile children
    const a = Array.from(live.childNodes), b = Array.from(fresh.childNodes);
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const x = a[i], y = b[i];
      if (!y) { live.removeChild(x); continue; }
      if (!x) { live.appendChild(y); adopt(y); continue; }
      if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { live.replaceChild(y, x); adopt(y); continue; }
      if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
      // element: sync attributes
      for (const at of Array.from(x.attributes)) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
      for (const at of Array.from(y.attributes)) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
      if (x.tagName === 'INPUT' || x.tagName === 'SELECT') { const v = y.getAttribute('value'); if (v != null && x.value !== v && document.activeElement !== x) x.value = v; }
      x.__h = y.__h; bindEvents(x);
      sync(x, y);
    }
  }
  const bound = new WeakSet();
  function bindEvents(el) {
    if (bound.has(el)) return; bound.add(el);
    for (const ev of ['click', 'input', 'change', 'submit']) el.addEventListener(ev, (e) => { const h = el.__h && el.__h[ev]; if (h) { if (ev === 'submit') e.preventDefault(); h(e); } });
  }
  function adopt(n) { if (n.nodeType !== 1) return; if (n.__h) bindEvents(n); n.querySelectorAll('*').forEach((el) => { if (el.__h) bindEvents(el); }); }
  function bindAll(root) { root.querySelectorAll('*').forEach((el) => { if (el.__h) bindEvents(el); }); }
  window.mountSix = function (Cls, tplHTML, props, root) {
    const doc = new DOMParser().parseFromString('<body>' + tplHTML + '</body>', 'text/html');
    const tpl = doc.body;
    const inst = new Cls(props);
    const draw = () => { const scope = inst.renderVals(); const frag = document.createElement('div'); for (const c of tpl.childNodes) build(c, scope, frag); sync(root, frag); };
    let queued = false; inst._r = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); };
    draw(); bindAll(root); return inst;
  };
})();
