// Prints playtest feedback from the site's /feedback/ page and a play-night tally.
// Usage: node tools/read_feedback.mjs [--json]   (Node 18+, no install needed)
const URL_ = 'https://tzpebjsikktsqlzqlemb.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR6cGVianNpa2t0c3FsenFsZW1iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0ODk2MTcsImV4cCI6MjExMDA2NTYxN30.tRAsW47PooyFklDqvLQCKEQ-jSof7htupS3BZLOe5Ws';
const r = await fetch(`${URL_}/rest/v1/events?ev=eq.feedback&data->>round=gte.1&select=at,dev,data&order=at.asc`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
const rows = await r.json();
if (process.argv.includes('--json')) { console.log(JSON.stringify(rows, null, 2)); process.exit(0); }
console.log(`${rows.length} response(s)\n`);
const avg = {}, night = {};
for (const { at, data: d } of rows) {
  console.log(`— ${at.slice(0, 16).replace('T', ' ')} UTC · ${d.device || '?'} · played ${d.time || '?'} · again: ${d.again || '?'}`);
  if (d.modes?.length) console.log(`  modes: ${d.modes.join(', ')}`);
  if (Object.keys(d.rate || {}).length) console.log(`  ratings: ${Object.entries(d.rate).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (d.issues?.length) console.log(`  issues: ${d.issues.join(', ')}`);
  for (const k of ['best', 'fix', 'other']) if (d[k]) console.log(`  ${k}: ${d[k]}`);
  const n = d.night || {};
  if (n.no) console.log('  play night: can\'t make it');
  else if (n.days?.length || n.slots?.length) console.log(`  play night: ${n.days.join('/') || 'any day'} · ${n.slots.join('/') || 'any time'} · ${n.tz} (${n.off})${n.contact ? ' · discord ' + n.contact : ''}`);
  for (const [k, v] of Object.entries(d.rate || {})) (avg[k] ||= []).push(v);
  for (const day of n.days || []) for (const s of n.slots || []) { const key = `${day} ${s} @ ${n.off || n.tz}`; night[key] = (night[key] || 0) + 1; }
}
console.log('\nAverage ratings:', Object.entries(avg).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} (${v.length})`).join(', ') || 'none');
console.log('Play night (day + local slot + UTC offset, most votes first):');
for (const [k, v] of Object.entries(night).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${v}× ${k}`);
