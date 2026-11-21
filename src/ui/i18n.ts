// Interface language. The interface is written in English; in French, the visible texts (text nodes,
// tooltips, accessible names, placeholders, the window title, confirmation messages) are swapped for
// their translation (i18n-fr.json) as they appear, and swapped back when English is chosen again.
import FR from './i18n-fr.json';

export type Lang = 'en' | 'fr';

const exact = new Map<string, string>();
const patterns: { re: RegExp; to: string; keys: number[] }[] = [];
for (const [en, fr] of Object.entries(FR as Record<string, string>)) {
  if (!/\{\d+\}/.test(en)) { exact.set(en, fr); continue; }
  // "… {0} …" → a regular expression capturing each placeholder.
  const keys: number[] = [];
  const src = en.split(/(\{\d+\})/).map((part) => {
    const m = part.match(/^\{(\d+)\}$/);
    if (m) { keys.push(+m[1]); return '(.+?)'; }
    return part.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  }).join('');
  patterns.push({ re: new RegExp(`^${src}$`, 's'), to: fr, keys });
}

/** French for an English interface text (unchanged when unknown). */
export function toFrench(text: string): string {
  const t = text.trim();
  if (!t) return text;
  let out = exact.get(t);
  // Patterns only on short texts: a long text (an object name read from a file, for example)
  // could make the placeholder matching very slow.
  if (out === undefined && t.length <= 400) {
    for (const p of patterns) {
      const m = t.match(p.re);
      if (!m) continue;
      out = p.to;
      p.keys.forEach((k, i) => { out = out!.split(`{${k}}`).join(toFrench(m[i + 1])); });
      break;
    }
  }
  if (out === undefined) return text;
  // Keep the spaces around the text (labels followed by a value).
  const lead = text.match(/^\s*/)![0], trail = text.match(/\s*$/)![0];
  return lead + out + trail;
}

/** The language of the browser or system: French for French, English otherwise. */
export function systemLang(): Lang {
  return (navigator.language || 'en').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

const ATTRS = ['title', 'aria-label', 'placeholder'];
const original = new WeakMap<Node, string>();
const originalAttr = new WeakMap<Element, Map<string, string>>();
let current: Lang = 'en';
let observer: MutationObserver | null = null;
let applying = false;

function translateText(node: Text): void {
  const parent = node.parentElement;
  if (!parent || parent.closest('script, style, textarea, [contenteditable], [data-no-i18n]')) return;
  const value = node.nodeValue ?? '';
  const known = original.get(node);
  // A text changed by the app since the last pass: take it as the new English text.
  const en = known !== undefined && toFrench(known) === value ? known : value;
  // A label whose meaning differs from the dictionary's carries its own French (data-fr).
  const own = parent.getAttribute('data-fr');
  const fr = own !== null && parent.childNodes.length === 1 ? own : toFrench(en);
  if (fr !== en) { original.set(node, en); if (value !== fr) node.nodeValue = fr; }
}

function translateAttrs(el: Element): void {
  if (el.closest('[data-no-i18n]')) return;
  for (const a of ATTRS) {
    const value = el.getAttribute(a);
    if (!value) continue;
    let map = originalAttr.get(el);
    const known = map?.get(a);
    const en = known !== undefined && toFrench(known) === value ? known : value;
    const fr = toFrench(en);
    if (fr === en) continue;
    if (!map) { map = new Map(); originalAttr.set(el, map); }
    map.set(a, en);
    if (value !== fr) el.setAttribute(a, fr);
  }
}

function walk(root: Node, fn: (n: Node) => void): void {
  fn(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) fn(n);
}

function translate(root: Node): void {
  walk(root, (n) => {
    if (n.nodeType === Node.TEXT_NODE) translateText(n as Text);
    else if (n.nodeType === Node.ELEMENT_NODE) translateAttrs(n as Element);
  });
}

function restore(root: Node): void {
  walk(root, (n) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const en = original.get(n);
      if (en !== undefined) n.nodeValue = en;
      original.delete(n);
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      const map = originalAttr.get(n as Element);
      if (!map) return;
      for (const [a, en] of map) if ((n as Element).getAttribute(a) === toFrench(en)) (n as Element).setAttribute(a, en);
      originalAttr.delete(n as Element);
    }
  });
}

const nativeConfirm = window.confirm.bind(window);
let titleEn = '';

/** Shows the interface in `lang` from now on (the DOM is translated as it changes). */
export function setLang(lang: Lang): void {
  current = lang;
  document.documentElement.lang = lang;
  observer?.disconnect();
  observer = null;
  if (lang === 'en') {
    restore(document.body);
    if (titleEn) document.title = titleEn;
    window.confirm = nativeConfirm;
    return;
  }
  translate(document.body);
  window.confirm = (msg?: string) => nativeConfirm(msg === undefined ? msg : toFrench(String(msg)));
  observer = new MutationObserver((records) => {
    if (applying) return;
    applying = true;
    try {
      for (const r of records) {
        if (r.type === 'childList') r.addedNodes.forEach((n) => translate(n));
        else if (r.type === 'characterData') translateText(r.target as Text);
        else if (r.type === 'attributes' && r.target.nodeType === Node.ELEMENT_NODE) translateAttrs(r.target as Element);
      }
      const title = document.title;
      const frTitle = toFrench(title);
      if (frTitle !== title) { titleEn = title; document.title = frTitle; }
    } finally {
      applying = false;
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const t = document.title, fr = toFrench(t);
  if (fr !== t) { titleEn = t; document.title = fr; }
}

export const currentLang = (): Lang => current;

/** A text in the interface language (for texts drawn or stored outside the DOM). */
export const tr = (text: string): string => (current === 'fr' ? toFrench(text) : text);
