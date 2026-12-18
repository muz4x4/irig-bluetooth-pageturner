// Arrangeable button area for the YouTube players.
// The buttons live in 5 groups placed on a 12 x 6 snap grid. Positions are fractions of the area,
// so the layout reshapes itself as the player changes size. "Arrange" opens a floating design
// window: drag groups by their bar, resize from the corner, drag a button onto another to swap them,
// hide groups, choose Grow (buttons scale with the group) or Spread (buttons keep their size).
// Saved per player and per orientation on this device.
import { h, toast } from './ui.js';

const COLS = 12, ROWS = 6;
const orient = () => (innerHeight > innerWidth ? 'p' : 'l');
const clone = o => JSON.parse(JSON.stringify(o));

// groups: [{ id, name, items: [{ id, el, big? }] }]; defaults: { p: {size, groups:{id:{x,y,w,h}}}, l: {...} }
export function controlLayout({ key, groups, defaults, host }) {
  const storeKey = o => `mpt.ytl.${key}.${o}`;
  const fresh = o => {
    const d = clone(defaults[o]);
    for (const g of groups) { const s = d.groups[g.id]; s.hidden = false; s.mode = 'grow'; s.order = g.items.map(i => i.id); }
    return d;
  };
  const load = o => {
    const d = fresh(o);
    try {
      const s = JSON.parse(localStorage.getItem(storeKey(o)) || 'null');
      if (s && s.groups) {
        d.size = typeof s.size === 'number' ? s.size : d.size;
        for (const g of groups) {
          const v = s.groups[g.id]; if (!v) continue;
          Object.assign(d.groups[g.id], v);
          // keep the order list in step with the buttons this version has
          const ids = g.items.map(i => i.id);
          const ord = (v.order || []).filter(x => ids.includes(x));
          d.groups[g.id].order = [...ord, ...ids.filter(x => !ord.includes(x))];
        }
      }
    } catch {}
    return d;
  };
  let o = orient(), L = load(o), snap = null, arranging = false;
  const avail = {};                      // group ids the player has switched off (e.g. no song list)
  const area = h('div', { class: 'ytl-area' });
  const bar = h('div', { class: 'ytl-bar', role: 'separator', 'aria-label': 'Drag to make the button area bigger or smaller' }, h('span'));
  const arrBtn = h('button', { class: 'btn small ytl-arrange', onclick: () => (arranging ? null : startArrange()) }, '⚙ Arrange');
  const G = {};
  for (const g of groups) {
    const inner = h('div', { class: 'ytl-in' });
    const handle = h('div', { class: 'ytl-handle' }, h('span', null, '⠿ ' + g.name));
    const corner = h('div', { class: 'ytl-corner', 'aria-label': 'Drag to resize' });
    const box = h('div', { class: 'ytl-group', 'data-g': g.id }, handle, inner, corner);
    G[g.id] = { g, box, inner, handle, corner, items: Object.fromEntries(g.items.map(i => [i.id, i])) };
    area.append(box);
    dragGroup(G[g.id]); resizeGroup(G[g.id]);
    for (const it of g.items) { it.el.classList.add('ytl-item'); if (it.big) it.el.classList.add('ytl-big'); it.el.dataset.item = it.id; dragItem(G[g.id], it); }
  }
  bar.append(arrBtn);

  // ---------- drawing ----------
  function place() {
    for (const id in G) {
      const s = L.groups[id], x = G[id];
      const off = s.hidden || avail[id] === false;
      x.box.hidden = off && !arranging ? true : false;
      x.box.classList.toggle('off', off);
      Object.assign(x.box.style, { left: (s.x / COLS * 100) + '%', top: (s.y / ROWS * 100) + '%', width: (s.w / COLS * 100) + '%', height: (s.h / ROWS * 100) + '%' });
      x.box.classList.toggle('spread', s.mode === 'spread');
      x.inner.replaceChildren(...s.order.map(i => x.items[i].el));
    }
    sizeArea();
    requestAnimationFrame(fitAll);
  }
  function sizeArea() { area.style.flex = `0 0 ${Math.round(L.size * 1000) / 10}%`; }
  // Grow: pick the column count that makes the cells closest to a comfy button shape, then scale the text.
  function fit(x) {
    const s = L.groups[x.g.id];
    const items = s.order.map(i => x.items[i]).filter(it => !it.el.hidden);
    const W = x.inner.clientWidth, H = x.inner.clientHeight;
    x.inner.style.gridTemplateColumns = x.inner.style.gridTemplateRows = '';
    items.forEach(it => { it.el.style.gridRow = it.el.style.gridColumn = ''; it.el.style.fontSize = ''; });
    if (s.mode === 'spread' || !items.length || !W || !H) return;
    const cells = items.reduce((n, it) => n + (it.big ? 2 : 1), 0);
    let best = null;
    for (let c = 1; c <= cells; c++) {
      const r = Math.ceil(cells / c), cw = W / c, ch = H / r;
      const score = Math.abs(Math.log((cw / ch) / 2.2)) + (r * c - cells) * 0.15;
      if (!best || score < best.score) best = { c, r, cw, ch, score };
    }
    x.inner.style.gridTemplateColumns = `repeat(${best.c}, minmax(0, 1fr))`;
    x.inner.style.gridTemplateRows = `repeat(${best.r}, minmax(0, 1fr))`;
    const fs = Math.max(11, Math.min(34, best.ch * 0.36, best.cw * 0.2));
    items.forEach(it => {
      const wide = it.big && best.r < 2;
      if (it.big) { if (best.r >= 2) it.el.style.gridRow = 'span 2'; else it.el.style.gridColumn = 'span 2'; }
      // never bigger than the text can take across its cell
      const chars = Math.max(it.id === 'time' ? 11 : 2, (it.el.textContent || '').trim().length);
      const byWidth = (best.cw * (wide ? 2 : 1) - 14) / (chars * 0.6);
      const want = it.big ? Math.min(fs * 1.5, 44) : fs;
      it.el.style.fontSize = Math.max(10, Math.round(Math.min(want, byWidth))) + 'px';
    });
  }
  function fitAll() { for (const id in G) fit(G[id]); }
  const ro = new ResizeObserver(() => {
    const now = orient();
    if (now !== o && !arranging) { o = now; L = load(o); place(); return; }
    fitAll();
  });
  ro.observe(area);
  // buttons that show and hide themselves (start mark, song nav) need a re-fit
  const mo = new MutationObserver(() => requestAnimationFrame(fitAll));
  for (const g of groups) for (const it of g.items) mo.observe(it.el, { attributes: true, attributeFilter: ['hidden'] });

  // ---------- the bar between video and buttons ----------
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    e.preventDefault(); bar.setPointerCapture(e.pointerId);
    const parent = area.parentElement, ph = parent.getBoundingClientRect().height, y0 = e.clientY, s0 = L.size;
    const mv = ev => { L.size = Math.max(0.18, Math.min(0.8, s0 - (ev.clientY - y0) / ph)); sizeArea(); };
    const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); if (!arranging) save(); };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  bar.addEventListener('dblclick', () => { L.size = defaults[o].size; sizeArea(); if (!arranging) save(); });

  // ---------- arrange: groups ----------
  const unit = () => { const r = area.getBoundingClientRect(); return { cw: r.width / COLS, rh: r.height / ROWS }; };
  function dragGroup(x) {
    x.handle.addEventListener('pointerdown', e => {
      if (!arranging) return;
      e.preventDefault(); x.handle.setPointerCapture(e.pointerId);
      const s = L.groups[x.g.id], { cw, rh } = unit(), sx = s.x, sy = s.y, x0 = e.clientX, y0 = e.clientY;
      bringFront(x);
      const mv = ev => {
        s.x = Math.max(0, Math.min(COLS - s.w, sx + Math.round((ev.clientX - x0) / cw)));
        s.y = Math.max(0, Math.min(ROWS - s.h, sy + Math.round((ev.clientY - y0) / rh)));
        place();
      };
      const up = () => { x.handle.removeEventListener('pointermove', mv); x.handle.removeEventListener('pointerup', up); x.handle.removeEventListener('pointercancel', up); };
      x.handle.addEventListener('pointermove', mv); x.handle.addEventListener('pointerup', up); x.handle.addEventListener('pointercancel', up);
    });
  }
  function resizeGroup(x) {
    x.corner.addEventListener('pointerdown', e => {
      if (!arranging) return;
      e.preventDefault(); e.stopPropagation(); x.corner.setPointerCapture(e.pointerId);
      const s = L.groups[x.g.id], { cw, rh } = unit(), sw = s.w, sh = s.h, x0 = e.clientX, y0 = e.clientY;
      bringFront(x);
      const mv = ev => {
        s.w = Math.max(2, Math.min(COLS - s.x, sw + Math.round((ev.clientX - x0) / cw)));
        s.h = Math.max(1, Math.min(ROWS - s.y, sh + Math.round((ev.clientY - y0) / rh)));
        place();
      };
      const up = () => { x.corner.removeEventListener('pointermove', mv); x.corner.removeEventListener('pointerup', up); x.corner.removeEventListener('pointercancel', up); };
      x.corner.addEventListener('pointermove', mv); x.corner.addEventListener('pointerup', up); x.corner.addEventListener('pointercancel', up);
    });
  }
  let z = 1;
  const bringFront = x => { x.box.style.zIndex = ++z; };

  // ---------- arrange: buttons inside a group (drag one onto another to swap) ----------
  function dragItem(x, it) {
    it.el.addEventListener('pointerdown', e => {
      if (!arranging) return;
      e.preventDefault(); e.stopPropagation(); it.el.setPointerCapture(e.pointerId);
      it.el.classList.add('ytl-lift');
      const mv = ev => {
        x.inner.querySelectorAll('.ytl-drop').forEach(n => n.classList.remove('ytl-drop'));
        const t = targetAt(x, ev.clientX, ev.clientY, it); if (t) t.el.classList.add('ytl-drop');
      };
      const up = ev => {
        it.el.removeEventListener('pointermove', mv); it.el.removeEventListener('pointerup', up); it.el.removeEventListener('pointercancel', up);
        it.el.classList.remove('ytl-lift'); x.inner.querySelectorAll('.ytl-drop').forEach(n => n.classList.remove('ytl-drop'));
        const t = ev.type === 'pointerup' && targetAt(x, ev.clientX, ev.clientY, it);
        if (t) { const ord = L.groups[x.g.id].order, a = ord.indexOf(it.id), b = ord.indexOf(t.id); [ord[a], ord[b]] = [ord[b], ord[a]]; place(); }
      };
      it.el.addEventListener('pointermove', mv); it.el.addEventListener('pointerup', up); it.el.addEventListener('pointercancel', up);
    });
    // no button actions while arranging
    it.el.addEventListener('click', e => { if (arranging) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }
  function targetAt(x, cx, cy, not) {
    for (const id of L.groups[x.g.id].order) {
      const t = x.items[id]; if (t === not || t.el.hidden) continue;
      const r = t.el.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return t;
    }
    return null;
  }

  // ---------- the floating design window ----------
  let panel = null;
  function startArrange() {
    arranging = true; snap = clone(L);
    area.classList.add('arranging'); bar.classList.add('arranging');
    place();
    const rows = h('div', { class: 'ytl-rows' });
    const drawRows = () => rows.replaceChildren(...groups.map(g => {
      const s = L.groups[g.id];
      const vis = h('button', { class: 'btn small ytl-vis' + (s.hidden ? '' : ' on'), onclick: () => { s.hidden = !s.hidden; place(); drawRows(); } }, s.hidden ? 'Hidden' : 'Shown');
      const mode = h('div', { class: 'ytl-seg' },
        ...['grow', 'spread'].map(m => h('button', { class: 'btn small' + (s.mode === m ? ' on' : ''), onclick: () => { s.mode = m; place(); drawRows(); } }, m === 'grow' ? 'Grow' : 'Spread')));
      return h('div', { class: 'ytl-row' + (s.hidden ? ' off' : '') }, h('b', null, g.name), vis, mode);
    }));
    drawRows();
    const body = h('div', { class: 'ytl-pbody' },
      h('p', { class: 'ytl-tip' }, 'Drag a group by its top bar. Drag its corner to resize. Drag a button onto another to swap them. Drag the bar above the buttons to change the whole area.'),
      rows,
      h('div', { class: 'ytl-acts' },
        h('button', { class: 'btn small', onclick: () => { const keepSize = L.size; L = fresh(o); L.size = keepSize; place(); drawRows(); } }, 'Reset layout'),
        h('button', { class: 'btn small', onclick: () => finish(false) }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: () => finish(true) }, 'Save layout')));
    const min = h('button', { class: 'btn small ytl-min', 'aria-label': 'Shrink this window', onclick: () => { panel.classList.toggle('mini'); min.textContent = panel.classList.contains('mini') ? '▢' : '–'; } }, '–');
    const head = h('div', { class: 'ytl-phead' }, h('b', null, '⠿ Arrange buttons'), min);
    panel = h('div', { class: 'ytl-panel', role: 'dialog', 'aria-label': 'Arrange buttons' }, head, body);
    document.body.append(panel);
    // place it away from the player's button area to start with
    const r = area.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(innerWidth - 330, r.right - 330)) + 'px';
    panel.style.top = Math.max(8, r.top - 300) + 'px';
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      e.preventDefault(); head.setPointerCapture(e.pointerId);
      const pr = panel.getBoundingClientRect(), dx = e.clientX - pr.left, dy = e.clientY - pr.top;
      const mv = ev => { panel.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px'; panel.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px'; };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
    });
  }
  function finish(keep) {
    if (!keep) L = snap;
    arranging = false; snap = null;
    area.classList.remove('arranging'); bar.classList.remove('arranging');
    if (panel) { panel.remove(); panel = null; }
    if (keep) { save(); toast('Layout saved'); }
    place();
  }
  function save() { localStorage.setItem(storeKey(o), JSON.stringify(L)); }

  place();
  return {
    area, bar,
    setAvail(id, on) { if (avail[id] !== on) { avail[id] = on; place(); } },
    relayout: () => requestAnimationFrame(fitAll),
    destroy() { ro.disconnect(); mo.disconnect(); if (arranging) finish(false); },
  };
}
