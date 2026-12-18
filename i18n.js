/* Tradução da interface. O app é escrito em português; em inglês, cada texto exibido
   é trocado pelo equivalente do dicionário (window.DIC_EN). Números, valores e datas
   viram {0}, {1}... na chave e voltam no lugar certo. */
(function () {
  let lang = 'pt';
  try {
    const c = JSON.parse(localStorage.getItem('vidaEmDia.cfg') || '{}');
    lang = c.lang === 'pt' || c.lang === 'en' ? c.lang : (/^pt/i.test(navigator.language || 'pt') ? 'pt' : 'en');
  } catch (e) {}
  window.LANG = lang;
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
  if (lang === 'pt') { window.tr = x => x; return; }

  const DIC = window.DIC_EN || {};
  const TOKEN = /[−-]?\s?(?:R\$|US\$|₱|\$|PHP|USD)\s?\d[\d.,]*|\d+(?:[.,:\/]\d+)*(?:\s?%)?/g;
  // entradas com {*} aceitam qualquer texto (nomes, categorias) e traduzem o trecho capturado
  const CURINGAS = Object.keys(DIC).filter(k => k.includes('{*}')).map(k => {
    const partes = k.split('{*}').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\d+)\\\}/g, '(\\{\\d+\\})'));
    return {re: new RegExp('^' + partes.join('(.+?)') + '$'), en: DIC[k], k};
  });
  const cache = new Map();

  function trNucleo(s) {
    if (Object.prototype.hasOwnProperty.call(DIC, s)) return DIC[s];
    const vals = [];
    const k = s.replace(TOKEN, m => { vals.push(m); return '{' + (vals.length - 1) + '}'; });
    const volta = t => t.replace(/\{(\d+)\}/g, (_, i) => vals[+i] ?? '');
    if (vals.length && Object.prototype.hasOwnProperty.call(DIC, k)) return volta(DIC[k]);
    for (const c of CURINGAS) {
      const m = k.match(c.re);
      if (m) {
        let i = 0;
        const caps = m.slice(1).filter(x => !/^\{\d+\}$/.test(x));
        return volta(c.en.replace(/\{\*\}/g, () => { const x = caps[i++] ?? ''; const v = volta(x); return trNucleo(v) ?? v; }));
      }
    }
    return null;
  }
  function tr(texto) {
    if (texto == null) return texto;
    const s0 = String(texto);
    if (!/[A-Za-zÀ-ú]/.test(s0)) return s0;
    if (cache.has(s0)) return cache.get(s0);
    const m = s0.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const [, a, s, z] = m;
    let r = trNucleo(s);
    if (r == null && /\s[·•|]\s/.test(s)) r = s.split(/(\s[·•|]\s)/).map(p => /^\s[·•|]\s$/.test(p) ? p : (trNucleo(p) ?? p)).join('');
    if (r == null) { const m2 = s.match(/^([·•]\s)(.+)$/) || s.match(/^(.+?)(\s[·•▾])$/); if (m2) { const [p1, p2] = /^[·•]\s$/.test(m2[1]) ? [m2[1], m2[2]] : [m2[1], m2[2]]; r = /^[·•]\s$/.test(m2[1]) ? m2[1] + tr(m2[2]) : tr(m2[1]) + m2[2]; if (r === s) r = null; } }
    if (r == null && /^\(.*\)$/.test(s)) { const x = trNucleo(s.slice(1, -1)); if (x != null) r = '(' + x + ')'; }
    if (r == null && /[:.]$/.test(s)) { const x = trNucleo(s.slice(0, -1)); if (x != null) r = x + s.slice(-1); }
    const out = r == null ? s0 : a + r + z;
    if (cache.size > 5000) cache.clear();
    cache.set(s0, out);
    return out;
  }
  window.tr = tr;

  const ATTRS = ['placeholder', 'aria-label', 'title'];
  const feitos = new WeakMap();
  function trTexto(n) {
    if (feitos.get(n) === n.data) return;
    const p = n.parentNode; if (!p || p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.closest?.('[data-notr]')) return;
    const t = tr(n.data); if (t !== n.data) n.data = t;
    feitos.set(n, n.data);
  }
  function trEl(el) {
    for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } }
  }
  function andar(raiz) {
    if (raiz.nodeType === 3) return trTexto(raiz);
    if (raiz.nodeType !== 1) return;
    if (raiz.nodeName === 'SCRIPT' || raiz.nodeName === 'STYLE') return;
    trEl(raiz);
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) n.nodeType === 3 ? trTexto(n) : trEl(n);
  }
  function iniciar() {
    document.title = tr(document.title);
    andar(document.body);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'characterData') trTexto(m.target);
        else if (m.type === 'attributes') trEl(m.target);
        else m.addedNodes.forEach(andar);
      }
    }).observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
