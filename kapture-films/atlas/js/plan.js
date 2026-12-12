// Adapted from airoli-rtp/demo/js/plan.js (Reliable Tech Park atlas).
const roomSections = () => [];
// The 2D plan: the floor's own CAD linework, its processes (6th) or rooms (4th) colour-coded with a gap between
// each, and the numbers for whatever is clicked. Smooth pan and zoom (every input moves a goal; the view eases to it).
const NS = 'http://www.w3.org/2000/svg';
const $ = (s) => document.querySelector(s);
const el = (t, a = {}, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const fmt = n => n == null || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-IN');
const esc = value => String(value ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ftin = (m) => { let i = Math.round(m / .0254), f = Math.floor(i / 12); i -= f * 12; return `${f}'${i}"`; };
const size = (d) => d ? `${ftin(d[0])} × ${ftin(d[1])}` : '';
const cache = {};
export const loadPlan = (id, url = `data/plan_${id}.json`) => cache[id] || (cache[id] = fetch(url).then(r => { if (!r.ok) throw new Error('Drawing could not load'); return r.json(); }));

let P = null, view = null, goal = null, raf = 0, sel = null;
const wrap = $('#svgwrap'), svg = $('#svg');

function fitBox(b, pad = 1.06) {
  const W = wrap.clientWidth || 800, H = wrap.clientHeight || 600, w = (b[2] - b[0]) * pad, h = (b[3] - b[1]) * pad;
  const s = Math.max(w / W, h / H); return { cx: (b[0] + b[2]) / 2, cy: -(b[1] + b[3]) / 2, s };   // s = metres per pixel
}
/* Smooth pan and zoom. Redrawing the CAD (one 4 MB furniture path, non-scaling strokes) on every frame ran
   at about 5 fps. So while the view moves, the drawn SVG is only moved and scaled as a GPU layer, and the
   vector is redrawn at the new view once it comes to rest (or when the layer would show its edge or blur).
   The SVG is drawn with an overscan margin around the visible area so short pans never show an edge. */
function tiles(d, b, nx = 12, ny = 4) {
  if (d.length < 200000) return [d];
  const out = Array.from({ length: nx * ny }, () => []), w = (b[2] - b[0]) / nx, h = (b[3] - b[1]) / ny;
  for (const sub of d.split('M')) {
    if (!sub) continue;
    const m = /^\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/.exec(sub); if (!m) continue;
    const i = Math.min(nx - 1, Math.max(0, Math.floor((+m[1] - b[0]) / w))), j = Math.min(ny - 1, Math.max(0, Math.floor((-m[2] - b[1]) / h)));
    out[j * nx + i].push('M' + sub);
  }
  return out.filter(a => a.length).map(a => a.join(''));
}
const OV = .3;                     // overscan on each side, as a fraction of the visible width and height
let cv = null, commitT = 0;        // cv: the view the SVG was last drawn at
function commit() {
  clearTimeout(commitT); commitT = 0; if (!view) return;
  const W = wrap.clientWidth, H = wrap.clientHeight, ox = W * OV, oy = H * OV;
  svg.setAttribute('viewBox', `${view.cx - (W / 2 + ox) * view.s} ${view.cy - (H / 2 + oy) * view.s} ${(W + 2 * ox) * view.s} ${(H + 2 * oy) * view.s}`);
  for (const p of svg.querySelectorAll('[data-w]')) p.setAttribute('stroke-width', p.dataset.w * view.s);
  svg.style.transformOrigin = `${ox}px ${oy}px`; svg.style.transform = '';
  cv = { ...view, W, H };
}
function apply() {
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!cv || cv.W !== W || cv.H !== H) return commit();
  const k = cv.s / view.s, ox = W * OV, oy = H * OV;
  const tx = W / 2 * (1 - k) + (cv.cx - view.cx) / view.s, ty = H / 2 * (1 - k) + (cv.cy - view.cy) / view.s;
  // would the moved layer leave a gap at an edge, or be magnified enough to look soft? then redraw now
  if (tx - k * ox > 0 || ty - k * oy > 0 || tx + k * (W + ox) < W || ty + k * (H + oy) < H || k > 2.4) return commit();
  svg.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${k})`;
  clearTimeout(commitT); commitT = setTimeout(() => { if (!raf && !pts.size) commit(); else commitT = setTimeout(commit, 160); }, 160);
}
function tick() {
  raf = 0; const k = 0.24;
  view.cx += (goal.cx - view.cx) * k; view.cy += (goal.cy - view.cy) * k; view.s *= Math.pow(goal.s / view.s, k);
  if (Math.abs(goal.cx - view.cx) > view.s * .3 || Math.abs(goal.cy - view.cy) > view.s * .3 || Math.abs(Math.log(goal.s / view.s)) > .002) { apply(); raf = requestAnimationFrame(tick); }
  else { Object.assign(view, goal); apply(); }
}
const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
const clampS = (s) => Math.min(Math.max(s, P.s0 / 24), P.s0 * 2);
function zoomAt(f, px, py) {          // f < 1 zooms in, around the screen point (px, py)
  const W = wrap.clientWidth, H = wrap.clientHeight, s1 = clampS(goal.s * f), mx = goal.cx + (px - W / 2) * goal.s, my = goal.cy + (py - H / 2) * goal.s;
  goal.cx = mx - (px - W / 2) * s1; goal.cy = my - (py - H / 2) * s1; goal.s = s1; kick();
}

// ------------------------------------------------------------------ build
// Two views of a floor, one toggle: the client's requirement (the processes on the 6th, the brief's rooms on the 4th)
// and the inventory (every supporting space the drawing has: meeting rooms, server and electrical rooms, washrooms,
// pantry, lockers, lobby and waiting). Each item is clickable and shows its seats, width x depth and area.
const INV = { meeting: ['Meeting rooms', '#8e6fd1'], service: ['Server, electrical & storage', '#e07b39'], wc: ['Washrooms', '#4aa3c8'], cafe: ['Pantry', '#d9a52b'],
  lounge: ['Breakout', '#5aa64a'], booth: ['Phone booths', '#c05a9e'], founder: ["Founders", '#6d4c8f'], reception: ['Reception & waiting', '#2fb4d6'], core: ['Lobby & core', '#8c8680'] };
let mode = 'req';
export async function openPlan(id, onBack, options = {}) {
  const previous = options.preserveView && goal ? { ...goal } : null;
  P = await loadPlan(id); $('#plan').classList.add('on'); sel = null; mode = 'req';
  $('#ptitle').textContent = P.title; $('#psub').hidden = !P.brief || !!(P.source_plan || P.minimal_details);
  $('.list-columns span:last-child').hidden = document.body.dataset.andheriUi!=='cad' && !!(P.source_plan || P.minimal_details);
  $('.inspector-heading p').textContent = (P.source_plan || P.minimal_details) ? 'Select a space to see its seats.' : 'Select a process or supporting space to see its seats, dimensions and area.';
  $('#psub').textContent = P.brief && !P.source_plan && !P.minimal_details ? `${fmt(P.brief.totals.required)} required · ${fmt(P.brief.totals.achieved)} achieved workstations` : '';
  svg.innerHTML = ''; cv = null;
  const root = el('g', {}, svg);
  el('path', { d: P.plate, fill: '#ffffff', stroke: 'none' }, root);
  if (P.source_plan) el('image', { href: P.source_plan.url, x: 0, y: 0, width: P.source_plan.width, height: P.source_plan.height, 'pointer-events': 'none' }, root);
  const pas = el('g', { 'pointer-events': 'none' }, root);
  for (const o of P.others) if (o.kind === 'passage') el('path', { d: o.d, fill: '#ece8e1', stroke: 'none' }, pas);
  const andheri=document.body.dataset.andheriUi==='cad';
  P.items = {}; P.inv = [];
  const ig = el('g', { id: 'invg' }, root);
  P.others.forEach((o, i) => { if (o.kind === 'passage' || !INV[o.kind]) return;
    const it = { ...o, id: 'inv-' + i, kind: 'inv', type: o.kind, group: o.inventory_group || INV[o.kind][0], color: INV[o.kind][1] }; P.inv.push(it);
    const g = el('g', { class: 'z', 'data-id': it.id }, ig);
    if (o.dims_m || o.display_outline) el('path', { d: o.d || o.display_outline, fill: it.color, 'fill-opacity': .16, stroke: 'none' }, g);
    else el('circle', { cx: o.label[0], cy: -o.label[1], r: P.marker_radius || .55, fill: it.color, 'fill-opacity': .16, stroke: it.color, 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }, g);   // outline not closed in the drawing: a marker, not a guessed shape
    g.addEventListener('click', (e) => { if(P.moved)return;if(mode!=='inv'){if(!andheri)return;setMode('inv');} e.stopPropagation(); select(it.id, false); });
    P.items[it.id] = { z: it, g }; });
  const zg = el('g', { id: 'zoneg' }, root);
  for (const z of P.zones) {
    const g = el('g', { class: 'z', 'data-id': z.id }, zg);
    const outline=z.d || z.display_outline;
    const shape = outline ? {d:outline,'stroke-linejoin':'round'} : {cx:z.label[0],cy:-z.label[1],r:P.marker_radius || .6};
    el(outline ? 'path' : 'circle', { class: 'f', ...shape, fill: z.color, 'fill-opacity': .42, stroke: z.color, 'stroke-width': 1.6, 'vector-effect': 'non-scaling-stroke' }, g);
    g.addEventListener('click', (e) => { if(P.moved)return;if(mode!=='req'){if(!andheri)return;setMode('req');} e.stopPropagation(); select(z.id, false); });
    g.addEventListener('mouseenter', () => { if (!sel && mode === 'req') g.querySelector('.f').setAttribute('fill-opacity', .6); });
    g.addEventListener('mouseleave', () => { if (!sel && mode === 'req') paint(); });
    P.items[z.id] = { z, g };
  }
  const C = P.cad, cg = el('g', { 'pointer-events': 'none', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, root);
  /* CAD linework: widths are in screen pixels (data-w), turned into drawing units each time the view is redrawn
     (commit), which is far cheaper to draw than non-scaling strokes. Big layers are cut into tiles, so when
     zoomed in the off-screen parts are skipped. */
  const L = (d, c, w) => { if (!d) return; for (const part of tiles(d, P.bounds)) el('path', { d: part, stroke: c, 'stroke-width': w * (cv ? cv.s : .05), 'data-w': w }, cg); };
  if (document.body.dataset.andheriUi === 'cad') {
    cg.id='cad-linework';
    L(C.hatch, '#b4bec8', .55); L(C.furn, '#78899d', .8); L(C.doors, '#b56522', 1.25); L(C.glass, '#0086a2', 1.6); L(C.walls, '#243c54', 2.0);
  } else { L(C.hatch, '#d8d4cc', .4); L(C.furn, '#7d7a75', .45); L(C.doors, '#8a8780', .6); L(C.glass, '#2f86b4', .9); L(C.walls, '#1d1c1a', 1.25); }
  // labels: the name and the overall width x depth, sized to fit each space
  const lz = el('g', { id: 'labz' }, root), li = el('g', { id: 'labi' }, root);
  const andheriNames=document.body.dataset.andheriUi==='cad'?new Map(roomSections(P.zones).flatMap(section=>section.rooms.map(({zone,label})=>[zone.id,label]))):new Map();
  // every space carries its name: bays and the balance area, plus every room, washroom, lift and stair
  const label = (z, g, parent, fs) => {
    const names = (z.short || z.name).split('\n'), lines = z.sub ? [...names, z.sub] : names, x = z.label[0], y = -z.label[1];
    const t = el('text', { 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 700, fill: '#1d1c1a', 'stroke-width': fs * .28 }, parent);
    lines.forEach((line, i) => { const sp = el('tspan', { x, y: y + (i - (lines.length - 1) / 2) * fs * 1.12 + fs * .35 }, t); sp.textContent = line;
      if (i >= names.length) { sp.setAttribute('font-weight', 500); sp.setAttribute('font-size', fs * .82); } });
    const zb = g.getBBox(), tb = t.getBBox(); if (!tb.width) return;
    const flat = Math.min(1, zb.width * .9 / tb.width, zb.height * .92 / tb.height), turned = Math.min(1, zb.height * .9 / tb.width, zb.width * .92 / tb.height);
    const turn = turned > flat * 1.35, k = turn ? turned : flat;     // tall, narrow spaces read bottom to top
    t.setAttribute('transform', `translate(${x} ${y}) rotate(${turn ? -90 : 0}) scale(${k}) translate(${-x} ${-y})`);
  };
  for (const z of P.zones) if (!z.no_label) label(z, P.items[z.id].g, lz, Math.max(.9, Math.min(1.5, Math.sqrt(z.area_m2) / 7.5)));
  for (const it of P.inv) label(it, P.items[it.id].g, li, .72);
  setMode('req');
  requestAnimationFrame(() => { P.s0 = fitBox(P.bounds).s; view = previous || fitBox(P.bounds); goal = { ...view }; if (!previous) view.s *= 1.15; apply(); kick(); });
  $('#back').onclick = () => { closePlan(); onBack && onBack(); };
}
// shrink a space's two label lines until they sit inside it (long names in small rooms)
function fitLabel(g, t, t2, fs) {
  try {
    const zb = g.getBBox(), ring = !g.querySelector('path'), w = (ring ? Math.max(zb.width, 3.5) : zb.width) * .9, h = (ring ? Math.max(zb.height, 1.6) : zb.height) * .8; let b1 = t.getBBox(), b2 = t2.getBBox();
    const k = Math.min(1, w / Math.max(b1.width, b2.width, 1e-3), h / Math.max(b1.height + b2.height, 1e-3));
    if (k < 1) { const f = Math.max(fs * k, .14); t.setAttribute('font-size', f); t.setAttribute('stroke-width', f * .28); t2.setAttribute('font-size', f * .78); t2.setAttribute('stroke-width', f * .24); }
    const y0 = +t.getAttribute('y'), f1 = +t.getAttribute('font-size'); t.setAttribute('y', y0 - f1 * .2); t2.setAttribute('y', y0 - f1 * .2 + f1 * 1.05);
  } catch (e) { }
}
export function closePlan() { $('#plan').classList.remove('on'); sel = null; }

function setMode(m) {
  mode = m; sel = null; $('#sel').classList.remove('on');
  $('#mode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  const req = m === 'req';
  svg.querySelector('#zoneg').style.pointerEvents = req ? '' : 'none'; svg.querySelector('#invg').style.pointerEvents = req ? 'none' : '';
  svg.querySelector('#labz').style.display = req ? '' : 'none';   // room names stay on in both views
  if(document.body.dataset.andheriUi==='cad'){svg.querySelector('#zoneg').style.pointerEvents='auto';svg.querySelector('#invg').style.pointerEvents='auto';}
  paint(); sidebar();
}
function paint() {
  const req = mode === 'req';
  for (const [k, { z, g }] of Object.entries(P.items)) {
    const p = g.querySelector('path,circle'), mine = (z.kind === 'inv') !== req, on = !sel || k === sel;
    if(document.body.dataset.andheriUi==='cad' && p.tagName==='path'){
      p.setAttribute('fill-opacity',k===sel?.94:sel?.52:.78);
      p.setAttribute('stroke',z.color);p.setAttribute('stroke-width',k===sel?3:1.5);
      p.setAttribute('vector-effect','non-scaling-stroke');g.style.opacity=1;continue;
    }
    if (!mine) { p.setAttribute('fill-opacity', z.kind === 'inv' ? .16 : .08); g.style.opacity = 1; if (z.kind !== 'inv') p.setAttribute('stroke-width', .6); continue; }
    p.setAttribute('fill-opacity', !sel ? (z.kind === 'inv' ? .55 : .42) : k === sel ? .8 : .1); g.style.opacity = on ? 1 : .55;
    if (z.kind !== 'inv') p.setAttribute('stroke-width', k === sel ? 3.2 : 1.6);
  }
}
function sidebar() {
  const row = (z,label=z.name) => {
    const seats = z.seats_applicable === false ? '' : z.seats ?? '';
    const area = z.kind === 'inv' && !z.dims_m ? (z.cad_sqft ? fmt(z.cad_sqft) + ' sq ft' : 'Boundary review') : (z.area_sqft == null ? 'Boundary review' : fmt(z.area_sqft) + ' sq ft');
    return `<button class="row" data-id="${z.id}"><i style="background:${z.color}"></i><span title="${esc(z.name)}">${esc(label)}${(z.tags||[]).includes('Video conferencing')?' <span class="vc" style="font-weight:500;opacity:.75">· video conferencing</span>':''}</span><em>${seats}</em>${document.body.dataset.andheriUi==='cad' ? '<small>'+(z.area_sqft!=null?fmt(z.area_sqft)+' sq ft':z.cad_sqft?fmt(z.cad_sqft)+' sq ft':'—')+'</small>' : P.source_plan || P.minimal_details ? '' : `<small>${area}</small>`}</button>`;
  };
  if(mode==='req' && document.body.dataset.andheriUi==='cad'){
    $('#list').innerHTML=roomSections(P.zones).map(({title,rooms})=>
      '<div class="room-key"><i style="background:'+esc(rooms[0].zone.color)+'"></i>'+esc(title)+'</div>'+rooms.map(({zone,label})=>row(zone,label)).join('')
    ).join('');
  }else if (mode === 'req') $('#list').innerHTML = P.zones.map(z=>row(z)).join('');
  else { const by = {}; for (const k of Object.keys(INV)) by[INV[k][0]] = []; for (const it of P.inv) (by[it.group] ||= []).push(it);
    $('#list').innerHTML = Object.entries(by).filter(([, l]) => l.length).map(([g, l]) => `<div class="grp k">${g} · ${l.length}</div>` + l.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(z=>row(z)).join('')).join('') || '<div class="grp">No supporting spaces in this drawing.</div>'; }
  $('#list').querySelectorAll('.row').forEach(b => b.onclick = () => select(b.dataset.id, true));
  $('#foot').textContent = (P.source_plan ? 'Proposed layout' : P.source_note) || (mode === 'req' ? 'Seats: one chair block per seat in the drawing. Sizes: overall width × depth of the zone outline.' : 'Every supporting space in the drawing, with its overall width × depth and area.');
}
function select(id, zoom) {
  if (sel === id) id = null; sel = id; paint();
  $('#list').querySelectorAll('.row').forEach(b => b.classList.toggle('cur', b.dataset.id === id));
  const s = $('#sel'); if (!id) { s.classList.remove('on'); return; }
  const z = P.items[id].z; s.classList.add('on');
  const perSeat = z.seats && z.area_sqft != null ? Math.round(z.area_sqft / z.seats) : null, sz = z.dims_m ? `${size(z.dims_m)} (${z.dims_m[0]} × ${z.dims_m[1]} m)` : 'outline not closed in the drawing';
  const area = z.area_sqft == null ? 'Not verified' : `${fmt(z.area_sqft)} sq ft (${z.area_m2} m²)`;
  const rows = z.kind === 'process'
    ? [['Seats drawn (CAD)', z.seats], ['Brief: required', z.sheet_required], ['Brief: achieved', z.sheet_achieved], ['Desk size (brief)', z.desk], ['Width × depth', sz], ['Area', area], ['Area per seat', perSeat ? `${perSeat} sq ft` : '–']]
    : z.kind === 'inv' ? [['Type', z.group], [z.seat_basis || 'Seats drawn (CAD)', z.seats_applicable === false ? 'n/a' : z.seats ?? '–'], ['Width × depth', sz], ['Area', z.dims_m ? `${fmt(z.area_sqft)} sq ft` + (z.approx ? ' (approx.)' : '') : (z.cad_sqft ? `${fmt(z.cad_sqft)} sq ft (per the drawing's label)` : '–')]]
    : [['Room type', z.group], [z.seat_basis || 'Seats drawn (CAD)', z.seats ?? '–'], ...(z.brief_capacity ? [['Brief capacity', z.brief_capacity]] : []), ['Width × depth', sz], ['Area', area], ...(z.brief ? [['On the brief', z.brief]] : [])];
  if (z.desk_footprint_sqft != null) rows.push(['Desk footprint only', `${fmt(z.desk_footprint_sqft)} sq ft (excludes circulation)`]);
  if (z.cad_label) rows.push(['Drawing label', z.cad_label]);
  if (z.area_basis) rows.push(['Area basis', z.area_basis]);
  const countNote = z.brief_capacity_count != null && z.seats !== z.brief_capacity_count ? `${z.seats} chairs counted in CAD; the brief describes ${z.brief_capacity}.` : '';
  const noteText = [z.note, countNote].filter(Boolean).join(' ');
  const note = noteText ? `<div class="note">${esc(noteText)}</div>` : z.kind === 'process' && z.sheet_achieved != null && z.seats !== z.sheet_achieved ? `<div class="note">The drawing shows ${z.seats} seats; the brief says ${z.sheet_achieved} achieved.</div>` : '';
  /* Nov 2026: one naming style. The side panel shows the same "Meeting room 1" label as the plan, not the CAD name ("6 Seater Meeting Room-01"). */
  const shown = document.body.dataset.andheriUi==='cad' ? (roomSections(P.zones).flatMap(sec=>sec.rooms).find(r=>r.zone.id===z.id)||{}).label||z.name : z.name;
  if ((z.tags||[]).includes('Video conferencing')) rows.push(['Video conferencing', 'Yes']);   // tag only; geometry untouched
  const title = `<h3><i style="background:${z.color}"></i>${esc(shown)}</h3>`;
  s.innerHTML = P.source_plan || P.minimal_details ? title + (z.seats != null && z.seats_applicable !== false ? `<div class="big"><div><b>${z.seats}</b><span>Seats</span></div></div>` : '') + note : `${title}
    <div class="big"><div><b>${z.seats_applicable === false ? 'n/a' : z.seats ?? '–'}</b><span>${z.seat_basis === 'Seats counted (CAD)' ? 'Seats counted' : z.seat_basis ? 'Seats marked' : 'Seats'}</span></div><div><b>${z.area_sqft == null ? 'Review' : fmt(z.area_sqft)}</b><span>Sq ft</span></div></div>
    <table>${rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>${note}`;
  if(document.body.dataset.andheriUi==='cad')document.dispatchEvent(new CustomEvent('atlas-room-selected',{detail:z}));
  const r = $('#list').querySelector(`[data-id="${id}"]`); if (r) r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (zoom) { const bb = P.items[id].g.getBBox(); const f = fitBox([bb.x, -(bb.y + bb.height), bb.x + bb.width, -bb.y], 2.2); f.s = clampS(Math.max(f.s, P.s0 / 6)); Object.assign(goal, f); kick(); }
}
$('#mode').querySelectorAll('button').forEach(b => b.onclick = () => { if (P) setMode(b.dataset.m); });

// ------------------------------------------------------------------ input: drag to pan, wheel / pinch to zoom, keys
const pts = new Map(); let last = null;
wrap.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); P.moved = false; last = null; });
wrap.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId) || !goal) return; const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) { const dx = e.clientX - prev[0], dy = e.clientY - prev[1]; if (!P.moved && Math.abs(dx) + Math.abs(dy) > 2) { P.moved = true; try { wrap.setPointerCapture(e.pointerId); } catch (er) { } wrap.classList.add('drag'); } goal.cx -= dx * goal.s; goal.cy -= dy * goal.s; view.cx -= dx * view.s; view.cy -= dy * view.s; apply(); }
  else if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = wrap.getBoundingClientRect(), mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
    if (last) { zoomAt(last.d / d, mx, my); goal.cx -= (mx - last.mx) * goal.s; goal.cy -= (my - last.my) * goal.s; } last = { d, mx, my }; P.moved = true; }
});
const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) last = null; if (!pts.size) wrap.classList.remove('drag'); setTimeout(() => { if (P) P.moved = false; }, 0); };
wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
wrap.addEventListener('wheel', (e) => { e.preventDefault(); if (!goal) return; const r = wrap.getBoundingClientRect();
  if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(e.deltaY * (e.ctrlKey ? .012 : .0022)), e.clientX - r.left, e.clientY - r.top);
  else { goal.cx += e.deltaX * goal.s; kick(); } }, { passive: false });
wrap.addEventListener('dblclick', (e) => { const r = wrap.getBoundingClientRect(); zoomAt(.5, e.clientX - r.left, e.clientY - r.top); });
svg.addEventListener('click', () => { if (!P.moved && sel) select(sel, false); });
$('#zin').onclick = () => zoomAt(.6, wrap.clientWidth / 2, wrap.clientHeight / 2);
$('#zout').onclick = () => zoomAt(1.6, wrap.clientWidth / 2, wrap.clientHeight / 2);
$('#zfit').onclick = () => { Object.assign(goal, fitBox(P.bounds)); kick(); };
addEventListener('keydown', (e) => {
  if (!$('#plan').classList.contains('on') || !goal || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || e.target?.isContentEditable) return; const st = 60 * goal.s;
  const m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.code];
  if (m) { goal.cx += m[0]; goal.cy += m[1]; kick(); e.preventDefault(); }
  if (e.key === '+' || e.key === '=') zoomAt(.7, wrap.clientWidth / 2, wrap.clientHeight / 2);
  if (e.key === '-') zoomAt(1.4, wrap.clientWidth / 2, wrap.clientHeight / 2);
  if (e.code === 'Escape') { if (sel) select(sel, false); else $('#back').click(); }
});
addEventListener('resize', () => { if (P && view && $('#plan').classList.contains('on')) { P.s0 = fitBox(P.bounds).s; cv = null; apply(); } });

// Optional presentation hooks used by the Andheri CAD comparison and guided review.
export function focusPlanBounds(bounds, padding = 1.2) { if (!P || !goal) return; Object.assign(goal, fitBox(bounds, padding)); kick(); }
export function planReviewItems() { return P ? Object.values(P.items).map(item => item.z) : []; }
export function selectPlanReviewItem(id) { if (!P) return; if (id == null) { setMode('req'); return; } const item=P.items[id]; if(!item)return; setMode(item.z.kind === 'inv' ? 'inv' : 'req'); select(id, false); }
