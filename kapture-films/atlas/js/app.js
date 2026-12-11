import { openPlan, loadPlan } from './plan.js';

const $ = (s) => document.querySelector(s);
let current = null, busy = false;
const stay = () => $('#plan').classList.add('on');   // there is no building view to go back to

/* Floor area, measured off the drawing's floor outline (no area is stated in the proposal), so it is
   shown rounded and said to be approximate: the whole floor, the part laid out, and the balance held back. */
const SQFT = 10.7639, r100 = (v) => (Math.round(v / 100) * 100).toLocaleString('en-IN');
function outlineArea(d) {
  let a = 0;
  for (const sub of String(d || '').split('M')) {
    const n = (sub.match(/-?\d+(?:\.\d+)?/g) || []).map(Number); let s = 0;
    for (let i = 0; i + 1 < n.length; i += 2) { const j = (i + 2) % n.length; s += n[i] * n[j + 1] - n[j] * n[i + 1]; }
    a += s / 2;
  }
  return Math.abs(a);
}
function areaRow(data) {
  const floor = outlineArea(data.plate) * SQFT; if (!floor) return '';
  const held = (data.balance_m2 || 0) * SQFT;
  return `<div class="area"><b>${r100(floor)}</b><span>sq ft, the whole floor (approx.)</span>
    <em>${held ? `About ${r100(floor - held)} sq ft laid out, plus about ${r100(held)} sq ft balance area held for later. ` : ''}Measured off the drawing.</em></div>`;
}

async function show(id) {
  if (busy || id === current) return; busy = true;
  try {
    const data = await loadPlan(id);
    await openPlan(id, stay, { preserveView: !!current });
    current = id;
    $('#headline').textContent = data.headline;
    const t = data.totals;
    $('#totals').innerHTML = [[t.work_seats, 'work seats'], [t.meeting_rooms, 'meeting rooms'], [t.phone_booths, 'phone booths'], [t.cafe_seats, 'cafeteria seats']]
      .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('') + areaRow(data);
    document.querySelectorAll('#options button').forEach(b => b.setAttribute('aria-pressed', b.dataset.o === id));
    history.replaceState(null, '', `?option=${id.slice(2)}`);
  } catch (e) {
    $('#ptitle').textContent = 'The drawing could not load. Reload the page.';
    console.error(e);
  } finally { busy = false; }
}

document.querySelectorAll('#options button').forEach(b => b.onclick = () => show(b.dataset.o));
addEventListener('keydown', (e) => { if (e.key === '1' || e.key === '2') show('op' + e.key); });
show(new URLSearchParams(location.search).get('option') === '2' ? 'op2' : 'op1');
