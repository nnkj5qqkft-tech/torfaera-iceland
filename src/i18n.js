// Translation: reads lang/translation.txt and swaps every English text the player sees for the
// translation written under it. Works on the page itself (menus, HUD, garage, messages), on canvas
// text (gauges, dyno, decals) and on pop-up questions, so the rest of the code stays in English.
// Format of the file: an English line, then "= translation" on the next line. {} = a number or name
// the game fills in. Settings → Language switches between the translation and English.

const FILE = 'lang/translation.txt';
const PREF = 'torfaera-lang';
const exact = new Map();   // English → translation
const patterns = [];       // { re, parts } for lines containing {}
const cache = new Map();
let active = false;

function parse(txt) {
  let key = null;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('=')) {
      const tr = line.slice(1).trim();
      if (key && tr) {
        if (key.includes('{}')) {
          const re = new RegExp('^' + key.split('{}').map((s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('(.+?)') + '$');
          patterns.push({ re, tr, lit: key.replace(/\{\}/g, '').length });
        } else exact.set(key, tr);
      }
      key = null;
    } else key = line.replace(/\s+/g, ' ');
  }
  patterns.sort((a, b) => b.lit - a.lit); // most specific first
}

// translate one string (keeps its surrounding spaces); unknown text comes back unchanged
export function t(s) {
  if (!active || typeof s !== 'string' || !/[A-Za-zÀ-ÿ]/.test(s)) return s;
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  const core = s.trim().replace(/\s+/g, ' ');
  let out = exact.get(core);
  if (out === undefined) {
    for (const p of patterns) {
      const m = core.match(p.re);
      if (!m) continue;
      let k = 1;
      out = p.tr.replace(/\{\}/g, () => { const v = m[k++] ?? ''; return exact.get(v) ?? v; }); // names inside get translated too
      break;
    }
  }
  const res = out === undefined ? s : lead + out + trail;
  if (cache.size > 6000) cache.clear(); // HUD timers produce endless new strings
  cache.set(s, res);
  return res;
}

// ---- the page ----
const mine = new WeakMap(); // text nodes we already set, so our own change isn't translated twice
function doText(node) {
  const v = node.data;
  if (mine.get(node) === v) return;
  const tr = t(v);
  if (tr !== v) { node.data = tr; }
  mine.set(node, node.data);
}
const ATTRS = ['placeholder', 'title', 'aria-label'];
function doEl(el) {
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
  for (const a of ATTRS) if (el.hasAttribute && el.hasAttribute(a)) { const v = el.getAttribute(a), tr = t(v); if (tr !== v) el.setAttribute(a, tr); }
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.currentNode; n; n = w.nextNode()) {
    if (n.nodeType === 3) { if (!n.parentElement || (n.parentElement.tagName !== 'SCRIPT' && n.parentElement.tagName !== 'STYLE')) doText(n); }
    else if (n !== el) for (const a of ATTRS) if (n.hasAttribute(a)) { const v = n.getAttribute(a), tr = t(v); if (tr !== v) n.setAttribute(a, tr); }
  }
}
function watch() {
  doEl(document.body);
  document.title = t(document.title);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName), tr = t(v); if (v != null && tr !== v) m.target.setAttribute(m.attributeName, tr); }
      else for (const n of m.addedNodes) { if (n.nodeType === 3) doText(n); else if (n.nodeType === 1) doEl(n); }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

// ---- canvas text and pop-ups ----
function patchCanvas() {
  const P = CanvasRenderingContext2D.prototype;
  for (const fn of ['fillText', 'strokeText', 'measureText']) {
    const orig = P[fn];
    P[fn] = function (text, ...rest) { return orig.call(this, typeof text === 'string' ? t(text) : text, ...rest); };
  }
  const c = window.confirm, a = window.alert;
  window.confirm = (msg) => c.call(window, t(String(msg)));
  window.alert = (msg) => a.call(window, t(String(msg)));
}

// ---- Settings → Language ----
function languageSetting(hasFile) {
  const sel = document.getElementById('setLang');
  if (!sel) return;
  sel.value = active ? 'tr' : 'en';
  if (!hasFile) sel.querySelector('option[value="tr"]').textContent += ' — file is empty';
  sel.onchange = () => {
    try { localStorage.setItem(PREF, sel.value); } catch (e) { /* private mode: just reload */ }
    location.reload();
  };
}

let wanted = 'tr';
try { wanted = localStorage.getItem(PREF) || 'tr'; } catch (e) { /* storage blocked */ }
export const ready = fetch(FILE, { cache: 'no-store' })
  .then((r) => (r.ok ? r.text() : ''))
  .catch(() => '')
  .then((txt) => {
    parse(txt);
    const hasFile = exact.size + patterns.length > 0;
    active = hasFile && wanted !== 'en';
    if (active) { patchCanvas(); watch(); }
    languageSetting(hasFile);
  });
