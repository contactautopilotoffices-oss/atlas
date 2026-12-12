// Notes on any zone, shared with everyone who opens the atlas.
// Watches the plan's selection (#sel, filled by select() in plan.js) and shows, under it, what people have
// said about that zone in the current option, with a form to add to it. Backend: api/cms/index.js, layout-feedback.
const API = '/api/cms?r=layout-feedback';
const PROPERTY = 'kapture', FLOOR = 'Second floor', NAME_KEY = 'kapture-atlas-name';

const $ = (s) => document.querySelector(s);
const sel = $('#sel'), box = $('#cm'), list = $('#list');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
const getName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const setName = (v) => { try { localStorage.setItem(NAME_KEY, v); } catch { } };

const variant = () => document.querySelector('#options button[aria-pressed="true"]')?.dataset.o || null;
const current = () => {
  const row = list.querySelector('.row.cur');
  return sel.classList.contains('on') && row ? { id: row.dataset.id, name: sel.querySelector('h3')?.textContent.trim() || row.textContent.trim() } : null;
};

/* every comment for an option, fetched once and kept; refreshed after a post */
const byVariant = {};
function load(v, fresh = false) {
  if (!fresh && byVariant[v]) return byVariant[v];
  const p = fetch(`${API}&property=${PROPERTY}&variant=${encodeURIComponent(v)}`, { cache: 'no-store' })
    .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
    .then(j => Array.isArray(j.comments) ? j.comments : []);
  byVariant[v] = p; p.catch(() => { if (byVariant[v] === p) delete byVariant[v]; });
  return p;
}

let shown = null, token = 0;
async function render() {
  const v = variant(), z = current(), key = z && v ? `${v}:${z.id}` : null;
  if (!key) { box.hidden = true; shown = null; return; }
  box.hidden = false;
  if (key === shown) return;
  shown = key; const mine = ++token;
  box.innerHTML = frame(z, '<p class="cm-quiet">Loading notes…</p>');
  wire(z, v);
  let all;
  try { all = await load(v); } catch { if (mine === token) box.querySelector('.cm-list').innerHTML = '<p class="cm-quiet">Notes could not load. Try again in a moment.</p>'; return; }
  if (mine !== token) return;
  fill(all.filter(c => c.roomId === z.id));
  badges(v);
}
function frame(z, inner) {
  return `<div class="cm-head"><span class="k">Notes on this zone</span><span class="cm-count"></span></div>
  <div class="cm-list" aria-live="polite">${inner}</div>
  <form class="cm-form" novalidate>
    <label class="cm-sr" for="cm-name">Your name</label>
    <input id="cm-name" name="name" autocomplete="name" maxlength="100" placeholder="Your name" value="${esc(getName())}">
    <label class="cm-sr" for="cm-note">Your note on ${esc(z.name)}</label>
    <textarea id="cm-note" name="note" rows="3" maxlength="2000" placeholder="A note on ${esc(z.name)}"></textarea>
    <div class="cm-actions"><span class="cm-msg" role="status"></span><button type="submit" class="cm-post">Post</button></div>
  </form>`;
}
function fill(items) {
  box.querySelector('.cm-count').textContent = items.length ? String(items.length) : '';
  box.querySelector('.cm-list').innerHTML = items.length
    ? items.map(c => `<article class="cm-item"><header><b>${esc(c.name)}</b><time datetime="${esc(c.createdAt)}">${esc(when(c.createdAt))}</time></header><p>${esc(c.note)}</p></article>`).join('')
    : '<p class="cm-quiet">No notes yet. Be the first.</p>';
}
function wire(z, v) {
  const form = box.querySelector('form'), msg = form.querySelector('.cm-msg'), btn = form.querySelector('.cm-post');
  // typing here must not reach the plan's shortcuts (1 and 2 switch option, arrows pan)
  form.addEventListener('keydown', e => e.stopPropagation());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const reviewer = form.name.value.trim(), note = form.note.value.trim();
    if (!reviewer) { msg.textContent = 'Add your name.'; form.name.focus(); return; }
    if (!note) { msg.textContent = 'Write a note first.'; form.note.focus(); return; }
    btn.disabled = true; msg.textContent = 'Posting…';
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cms': '1' },
        body: JSON.stringify({ property: PROPERTY, variant: v, floor: FLOOR, roomId: z.id, room: z.name, reviewer, note }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not post.');
      setName(reviewer); form.note.value = ''; msg.textContent = 'Posted.';
      const all = await load(v, true);
      if (shown === `${v}:${z.id}`) fill(all.filter(c => c.roomId === z.id));
      badges(v);
    } catch (err) { msg.textContent = err.message || 'Could not post. Try again.'; }
    finally { btn.disabled = false; }
  });
}

/* a small count beside each zone in the list, so people can see where the conversation is */
async function badges(v = variant()) {
  if (!v) return;
  let all; try { all = await load(v); } catch { return; }
  if (v !== variant()) return;
  const n = {}; for (const c of all) n[c.roomId] = (n[c.roomId] || 0) + 1;
  list.querySelectorAll('.row').forEach(r => {
    let b = r.querySelector('.cm-badge'); const k = n[r.dataset.id] || 0;
    if (!k) { b?.remove(); return; }
    if (!b) { b = document.createElement('small'); b.className = 'cm-badge'; r.querySelector('span')?.after(b); }
    b.textContent = k; b.title = `${k} note${k > 1 ? 's' : ''}`; b.setAttribute('aria-label', b.title);
  });
}

let queued = false;
const soon = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; render(); }); };
new MutationObserver(soon).observe(sel, { attributes: true, attributeFilter: ['class'], childList: true });
new MutationObserver(() => { shown = null; soon(); badges(); }).observe($('#options'), { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] });
new MutationObserver((recs) => { if (recs.some(r => [...r.addedNodes].some(n => n.classList?.contains('row') || n.querySelector?.('.row')))) badges(); soon(); })
  .observe(list, { childList: true, attributes: true, subtree: true, attributeFilter: ['class'] });
