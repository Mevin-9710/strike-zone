// Round 1 playtest feedback -> Supabase `events` table (ev = 'feedback'), same insert-only path as game telemetry.
// Read the answers with: node tools/read_feedback.mjs   (or Supabase > Table editor > events, filter ev = feedback)
const ENV = window.SZ_ENV || {};
const URL_ = ENV.SUPABASE_URL || 'https://tzpebjsikktsqlzqlemb.supabase.co';
const KEY = ENV.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR6cGVianNpa2t0c3FsenFsZW1iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0ODk2MTcsImV4cCI6MjExMDA2NTYxN30.tRAsW47PooyFklDqvLQCKEQ-jSof7htupS3BZLOe5Ws';
const $ = (s, r = document) => r.querySelector(s);
const form = $('#fb'), status = $('#status'), sendBtn = $('#sendBtn');

// tap chips (single or multi select)
for (const g of form.querySelectorAll('.chips')) {
  g.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    if (g.hasAttribute('data-single')) for (const o of g.querySelectorAll('button')) o.setAttribute('aria-pressed', 'false');
    if (g.dataset.name === 'issues') {                           // "Nothing really" clears the others and vice versa
      for (const o of g.querySelectorAll('button')) if ((b.value === 'none') !== (o.value === 'none')) o.setAttribute('aria-pressed', 'false');
    }
    b.setAttribute('aria-pressed', String(on));
  });
  for (const o of g.querySelectorAll('button')) o.setAttribute('aria-pressed', 'false');
}
// 1-5 ratings
for (const r of form.querySelectorAll('.rate')) {
  const box = r.querySelector('div');
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = i; b.setAttribute('aria-label', `${r.querySelector('span').textContent}: ${i} of 5`);
    b.onclick = () => { r.dataset.v = r.dataset.v === String(i) ? '' : String(i); paint(); };
    box.append(b);
  }
  const paint = () => box.querySelectorAll('button').forEach((b, j) => { const v = +r.dataset.v || 0; b.classList.toggle('on', j + 1 === v); b.classList.toggle('lo', j + 1 < v); });
}
// timezone: detected, editable
const tzSel = $('#tz');
const here = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) { /* old browser */ }
if (!zones.includes(here)) zones.unshift(here);
const off = (z) => { try { return new Intl.DateTimeFormat('en', { timeZone: z, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName').value; } catch (e) { return ''; } };
for (const z of zones) { const o = document.createElement('option'); o.value = z; o.textContent = `${z.replace(/_/g, ' ')} (${off(z)})`; tzSel.append(o); }
tzSel.value = here;
const showNow = () => { $('#tznow').textContent = `Your time now: ${new Date().toLocaleTimeString([], { timeZone: tzSel.value, hour: 'numeric', minute: '2-digit' })}`; };
tzSel.onchange = showNow; showNow();

const pick = (n) => [...form.querySelectorAll(`.chips[data-name="${n}"] button[aria-pressed=true]`)].map((b) => b.value);
const txt = (n, max) => (form.elements[n]?.value || '').trim().slice(0, max);

function collect(short) {
  const m = short ? 100 : 300;
  const rate = {}; for (const r of form.querySelectorAll('.rate')) if (r.dataset.v) rate[r.dataset.name] = +r.dataset.v;
  const d = {
    round: 1, device: pick('device')[0] || '', time: pick('time')[0] || '', modes: pick('modes'), rate, issues: pick('issues'), again: pick('again')[0] || '',
    best: txt('best', short ? 80 : 200), fix: txt('fix', m), other: txt('other', m),
    night: { days: pick('days'), slots: pick('slots'), tz: tzSel.value, off: off(tzSel.value), no: pick('nonight').length > 0, contact: txt('contact', 40) },
    w: innerWidth, h: innerHeight, ua: /Android/.test(navigator.userAgent) ? 'android' : /iPhone|iPad/.test(navigator.userAgent) ? 'ios' : /Windows/.test(navigator.userAgent) ? 'windows' : /Mac/.test(navigator.userAgent) ? 'mac' : 'other',
  };
  return d;
}
async function send(data) {
  const sid = Math.random().toString(36).slice(2, 10);
  const dev = (matchMedia('(pointer:coarse)').matches ? 'touch' : 'desk') + (innerWidth < innerHeight ? '-p' : '-l');
  const r = await fetch(`${URL_}/rest/v1/events`, { method: 'POST', body: JSON.stringify([{ sid, dev, ev: 'feedback', t: 0, data }]),
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' } });
  if (!r.ok) throw new Error(String(r.status));
}
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = collect(false);
  const answered = d.device || d.time || d.modes.length || Object.keys(d.rate).length || d.issues.length || d.again || d.best || d.fix || d.other || d.night.days.length;
  if (!answered) { status.textContent = 'Tap at least one answer first.'; return; }
  sendBtn.disabled = true; status.textContent = 'Sending…';
  try {
    try { await send(d); } catch (err) { if (err.message === '400') await send(collect(true)); else throw err; }   // 400 = row too big: resend with shorter text
    form.hidden = true; $('#done').hidden = false; scrollTo(0, 0);
    try { localStorage.setItem('bl_fb_sent', new Date().toISOString()); } catch (e2) { /* blocked */ }
  } catch (err) {
    status.textContent = 'Could not send. Check your connection and try again.';
  } finally { sendBtn.disabled = false; }
});
$('#again').onclick = () => { location.reload(); };
