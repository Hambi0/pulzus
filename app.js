/* Pulzus – saját Fitbit nézet. Képernyők, diagramok, vezérlés. */
'use strict';

const S = {
  tab: LS.get('tab', 'main'),
  data: LS.get('data', null),
  profile: LS.get('profile', { age: '', sex: 'M', weight: '', height: '' }),
  cards: LS.get('cards', ['steps', 'sleepMin', 'rhr', 'azm', 'cal', 'hrv']),
  accent: LS.get('accent', '#60A5FA'),
  clientId: LS.get('clientId', '') || '423784613478-ma15vto7re2uv42ghg009m1t0jcr25qt.apps.googleusercontent.com',
  useDemo: LS.get('useDemo', true),
  detail: null, detailRange: 30, sheet: null,
  live: { on: false, demo: false, hist: [], range: 1, name: '', timer: null, wake: null },
  busy: false
};
if (!S.data || (S.useDemo && S.data.source !== 'demo')) S.data = demoData();
document.documentElement.style.setProperty('--acc', S.accent);

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['jan', 'febr', 'márc', 'ápr', 'máj', 'jún', 'júl', 'aug', 'szept', 'okt', 'nov', 'dec'];
const DAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
const fmtDay = (k) => { const d = dateOfKey(k); return MONTHS[d.getMonth()] + ' ' + d.getDate(); };
const hhmm = (t) => { const d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }

const ICON = {
  main: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  live: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  sleep: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  fitness: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
  health: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  back: '<path d="M15 18l-6-6 6-6"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>'
};
const svgI = (n, extra = '') => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' + extra + '>' + ICON[n] + '</svg>';
const TABS = [['main', 'Ma'], ['live', 'Élő'], ['sleep', 'Alvás'], ['fitness', 'Fitnesz'], ['health', 'Egészség']];

/* ---------- Származtatott adatok ---------- */
function ctx() {
  const d = S.data.days, keys = Object.keys(d).sort(), today = keyOf(new Date());
  const prev = keys.filter((k) => k < today).slice(-30);
  const avg = (f) => { const v = prev.map((k) => d[k][f]).filter((x) => x != null); return v.length >= 7 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const lw = latest('weight');
  return { profile: S.profile, base: { hrv: avg('hrv'), rhr: avg('rhr'), sleep: avg('sleepMin') }, lastWeight: lw ? lw.v : null };
}
function val(k, id, c) {
  const day = S.data.days[k]; if (!day) return null;
  if (id === 'readiness') { const r = computeReadiness(day, (c || ctx()).base); return r ? r.score : null; }
  return day[id] != null ? day[id] : null;
}
function latest(id, c) {
  const keys = Object.keys(S.data.days).sort().reverse();
  for (const k of keys.slice(0, 4)) { const v = val(k, id, c); if (v != null) return { k, v }; }
  return null;
}
const st = (id, v, c) => evalMetric(id, v, c);
const chip = (s, txt) => '<span class="chip bg-' + STATUS[s].cls + '">' + esc(txt || STATUS[s].label) + '</span>';

/* ---------- Vonaldiagram: semleges vonal, napi színes pöttyök, x/y tengely ---------- */
function lineChart(id, keys, o = {}) {
  const c = o.ctx || ctx(), m = METRICS[id];
  const vals = keys.map((k) => val(k, id, c));
  const W = o.w || 150, H = o.h || 84, L = o.left || 30, B = 16, T = 6, R = 6;
  const pw = W - L - R, ph = H - T - B;
  const nums = vals.filter((v) => v != null);
  if (!nums.length) return '<div class="empty small">Nincs adat ebben az időszakban</div>';
  let mn = Math.min(...nums), mx = Math.max(...nums);
  if (o.goal != null) { mn = Math.min(mn, o.goal); mx = Math.max(mx, o.goal); }
  const pad = (mx - mn) * 0.12 || Math.max(1, Math.abs(mx) * 0.05);
  const lo = mn - pad, hi = mx + pad;
  const y = (v) => T + ph - ((v - lo) / (hi - lo)) * ph;
  const x = (i) => L + 4 + (keys.length === 1 ? pw / 2 : (i / (keys.length - 1)) * (pw - 8));
  let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.label) + ' vonaldiagram">';
  if (o.bands) {
    (m.bands(c) || []).forEach(([a, b, k]) => {
      const ya = y(Math.max(a, lo)), yb = y(Math.min(b, hi));
      if (Math.min(b, hi) > Math.max(a, lo)) s += '<rect x="' + L + '" y="' + yb.toFixed(1) + '" width="' + pw + '" height="' + (ya - yb).toFixed(1) + '" fill="' + COLORS[k] + '" opacity=".12"/>';
    });
  }
  const ticks = o.bands ? niceTicks(lo, hi) : [mx, (mx + mn) / 2, mn];
  ticks.forEach((t) => {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" stroke="#2F3742" stroke-width="1"/>';
    s += '<text x="' + (L - 4) + '" y="' + (y(t) + 3.5).toFixed(1) + '" text-anchor="end">' + esc(m.axis(t)) + '</text>';
  });
  s += '<path d="M' + L + ' ' + T + 'V' + (T + ph) + 'H' + (W - R) + '" stroke="#4B5563" stroke-width="1" fill="none"/>';
  if (o.goal != null) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(o.goal).toFixed(1) + '" y2="' + y(o.goal).toFixed(1) + '" stroke="#9AA3AF" stroke-dasharray="4 4" stroke-width="1"/>';
  let d = '', pen = false;
  vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
  s += '<path d="' + d + '" fill="none" stroke="#9AA3AF" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"/>';
  const r = keys.length > 40 ? 2.2 : keys.length > 14 ? 2.8 : 3.6;
  vals.forEach((v, i) => { if (v == null) return; s += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="' + r + '" fill="' + COLORS[st(id, v, c)] + '" stroke="#181C23" stroke-width="1.5"><title>' + esc(fmtDay(keys[i]) + ': ' + m.fmt(v) + ' ' + m.unit) + '</title></circle>'; });
  const lab = keys.length <= 7 ? keys.map((k, i) => [i, String(dateOfKey(k).getDate())]) : [0, Math.round((keys.length - 1) / 3), Math.round(2 * (keys.length - 1) / 3), keys.length - 1].map((i) => [i, fmtDay(keys[i])]);
  lab.forEach(([i, t], j) => { const anchor = keys.length <= 7 ? 'middle' : j === 0 ? 'start' : j === lab.length - 1 ? 'end' : 'middle'; s += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="' + anchor + '">' + esc(t) + '</text>'; });
  return s + '</svg>';
}

function niceTicks(lo, hi) {
  const raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t * 1000) / 1000 + 0);
  return out;
}

/* ---------- Kártya ---------- */
function tile(id, c) {
  const m = METRICS[id], l = latest(id, c), v = l ? l.v : null, s = st(id, v, c);
  const keys = lastDays(7);
  const valHtml = id === 'sleepMin' && v != null ? Math.floor(v / 60) + ' ó ' + Math.round(v % 60) + '<small> p</small>' : esc(m.fmt(v)) + (m.unit ? '<small> ' + esc(m.unit) + '</small>' : '');
  return '<button class="card tile" data-act="detail" data-id="' + id + '"><span class="row"><span class="lbl">' + esc(m.short || m.label) + '</span>' + chip(s) + '</span>' +
    '<span class="val">' + valHtml + '</span>' + lineChart(id, keys, { ctx: c }) + '</button>';
}

/* ---------- Képernyők ---------- */
function headerHtml(sub, title, extra = '') {
  return '<div class="head"><div><div class="sub">' + esc(sub) + '</div><h1>' + esc(title) + '</h1></div>' + extra + '</div>';
}
function sourceBanner() {
  if (S.data.source === 'demo') return '<button class="card row" data-act="settings" style="margin-bottom:12px"><span class="small tx2">Példaadatokat látsz. Koppints ide a Google-fiókod összekötéséhez.</span><span class="chip bg-none">Demó</span></button>';
  const errs = S.data.errors ? Object.keys(S.data.errors).length : 0;
  return '<div class="row small muted" style="margin:-6px 0 12px"><span>Frissítve ' + hhmm(S.data.updated) + (errs ? ' · ' + errs + ' adattípus nem jött le' : '') + '</span><button class="back small" data-act="refresh" style="font-size:13px">' + svgI('refresh', 'width="16" height="16"') + ' Frissítés</button></div>';
}

function readinessRing(score, size = 56) {
  const r = size / 2 - 5, C = 2 * Math.PI * r, s = score == null ? 'none' : METRICS.readiness.rule(score);
  return '<div class="ring" style="width:' + size + 'px;height:' + size + 'px"><svg width="' + size + '" height="' + size + '" aria-hidden="true"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="#2F3742" stroke-width="' + (size > 70 ? 8 : 6) + '"/>' +
    (score != null ? '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + COLORS[s] + '" stroke-width="' + (size > 70 ? 8 : 6) + '" stroke-linecap="round" stroke-dasharray="' + (C * score / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/>' : '') +
    '</svg><b style="font-size:' + (size > 70 ? 28 : 18) + 'px">' + (score == null ? '–' : score) + '</b></div>';
}
function readinessText(r) {
  if (!r) return 'Legalább 7 nap HRV- és pulzusadat kell a számításhoz.';
  const worst = Object.entries(r.parts).sort((a, b) => a[1] - b[1])[0];
  if (r.score >= 75) return 'Jól regenerálódtál, mehet a keményebb edzés.';
  const why = { hrv: 'A HRV-d a szokásosnál alacsonyabb', rhr: 'A nyugalmi pulzusod a szokásosnál magasabb', sleep: 'Kevesebbet aludtál a szokásosnál' }[worst[0]];
  return why + (r.score >= 55 ? ', ma inkább közepes terhelés.' : ', ma inkább pihenj.');
}

function screenMain() {
  const c = ctx(), now = new Date();
  const lk = latest('hrv', c), day = lk ? S.data.days[lk.k] : null, r = day ? computeReadiness(day, c.base) : null;
  let h = headerHtml(MONTHS[now.getMonth()] + ' ' + now.getDate() + '., ' + DAYS[now.getDay()], 'Ma', '<button class="iconbtn" data-act="settings" aria-label="Beállítások">' + svgI('gear') + '</button>');
  h += sourceBanner();
  h += '<div class="stack"><button class="card row" data-act="detail" data-id="readiness" style="gap:14px;justify-content:flex-start">' + readinessRing(r ? r.score : null) +
    '<span style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="row" style="justify-content:flex-start"><b style="font-size:16px">Készenlét</b>' + (r ? chip(METRICS.readiness.rule(r.score)) : '') + '</span><span class="small tx2">' + esc(readinessText(r)) + '</span></span></button>';
  h += '<div class="grid2">' + S.cards.filter((id) => id !== 'readiness').map((id) => tile(id, c)).join('') + '</div></div>';
  return h;
}

function screenSleep() {
  const c = ctx(), sl = S.data.sleep;
  let h = headerHtml(sl && sl.start ? DAYS[new Date(sl.start).getDay()] + ' éjjel · ' + hhmm(sl.start) + ' – ' + hhmm(sl.end) : 'legutóbbi alvás', 'Alvás');
  if (!sl || !sl.stages || !sl.stages.length) return h + '<div class="card empty">Még nincs alvásadat. Aludj a karkötővel, és szinkronizálj a Google Health appban.</div>';
  const T = { AWAKE: ['Ébren', '#FB923C', 0], REM: ['REM', '#38BDF8', 1], LIGHT: ['Könnyű', '#A5B4FC', 2], ASLEEP: ['Könnyű', '#A5B4FC', 2], RESTLESS: ['Ébren', '#FB923C', 0], DEEP: ['Mély', '#6366F1', 3] };
  const tot = { 0: 0, 1: 0, 2: 0, 3: 0 };
  sl.stages.forEach((s) => { const t = T[s.type] || T.LIGHT; tot[t[2]] += (s.e - s.s) / 60000; });
  const inBed = (sl.end - sl.start) / 60000, asleep = tot[1] + tot[2] + tot[3], eff = Math.round(asleep / inBed * 100);
  const sS = st('sleepMin', asleep, c);
  h += '<div class="stack"><button class="card row" data-act="detail" data-id="sleepMin"><span style="display:flex;flex-direction:column;gap:4px"><span class="lbl">Alvással töltött idő</span><span class="val">' + esc(hm(asleep)) + '</span>' + chip(sS, STATUS[sS].label + ' · ajánlott 7–9 óra') + '</span>' +
    '<span style="display:flex;flex-direction:column;gap:8px;text-align:right"><span><span class="small muted">Ágyban</span><br><b>' + esc(hm(inBed)) + '</b></span><span><span class="small muted">Hatékonyság</span><br><b class="s-' + (eff >= 85 ? 'good' : eff >= 75 ? 'mid' : 'bad') + '">' + eff + '%</b></span></span></button>';
  const names = [['Ébren', '#FB923C'], ['REM', '#38BDF8'], ['Könnyű', '#A5B4FC'], ['Mély', '#6366F1']];
  h += '<div class="card"><h2>Alvásfázisok</h2><div class="hyp"><div class="labels">' + names.map((n) => '<div>' + n[0] + '</div>').join('') + '</div><div class="plot">' +
    sl.stages.map((s) => { const t = T[s.type] || T.LIGHT; return '<div class="seg2" style="flex:' + ((s.e - s.s) / 60000).toFixed(1) + ' 1 0px"><i style="top:' + t[2] * 24 + 'px;background:' + t[1] + '"></i></div>'; }).join('') +
    '</div></div><div class="row small muted" style="padding-left:62px;margin-top:6px"><span>' + hhmm(sl.start) + '</span><span>' + hhmm(sl.start + (sl.end - sl.start) / 2) + '</span><span>' + hhmm(sl.end) + '</span></div></div>';
  const stageEval = [tot[0] / inBed <= 0.12 ? 'good' : tot[0] / inBed <= 0.2 ? 'mid' : 'bad', tot[1] / asleep >= 0.18 ? 'good' : tot[1] / asleep >= 0.12 ? 'mid' : 'bad', 'good', tot[3] / asleep >= 0.13 ? 'good' : tot[3] / asleep >= 0.08 ? 'mid' : 'bad'];
  h += '<div class="card stack" style="gap:10px">' + names.map((n, i) => '<div class="row" style="justify-content:flex-start;gap:10px"><span style="width:10px;height:10px;border-radius:3px;background:' + n[1] + '"></span><span style="width:62px;font-weight:500">' + n[0] + '</span><span class="small tx2" style="flex:1">' + Math.round(tot[i]) + ' p · ' + Math.round(tot[i] / inBed * 100) + '%</span>' + chip(stageEval[i]) + '</div>').join('') + '</div>';
  const k = sl.date || keyOf(new Date()), day = S.data.days[k] || {};
  h += '<div class="grid2">' + ['resp', 'spo2', 'temp', 'hrv'].map((id) => { const v = day[id], s = st(id, v, c), m = METRICS[id]; return '<button class="card tile" data-act="detail" data-id="' + id + '"><span class="row"><span class="lbl">' + esc(m.short || m.label) + '</span>' + chip(s) + '</span><span class="val" style="font-size:20px">' + esc(m.fmt(v)) + ' <small>' + esc(m.unit) + '</small></span></button>'; }).join('') + '</div>';
  h += '<div class="card"><h2>Alvás az elmúlt 14 napban</h2>' + lineChart('sleepMin', lastDays(14), { w: 340, h: 130, ctx: c, bands: true }) + '</div></div>';
  return h;
}

function screenFitness() {
  const c = ctx(), wk = lastDays(7), azmWeek = wk.reduce((a, k) => a + (val(k, 'azm') || 0), 0);
  let h = headerHtml('ezen a héten', 'Fitnesz', '<button class="btn small" data-act="tab" data-tab="live">Edzés indítása</button>');
  h += '<div class="stack"><button class="card" data-act="detail" data-id="azm"><span class="row"><span class="lbl">Aktív zónapercek · heti ' + azmWeek + ' / 150</span>' + chip(azmWeek >= 150 ? 'good' : azmWeek >= 75 ? 'mid' : 'bad') + '</span>' + lineChart('azm', wk, { w: 340, h: 120, ctx: c, goal: 22 }) + '</button>';
  h += '<div class="grid3">' + ['steps', 'distance', 'floors', 'cal', 'activeCal', 'vo2'].map((id) => {
    const m = METRICS[id], l = latest(id, c), v = l ? l.v : null, s = st(id, v, c);
    return '<button class="card tile" data-act="detail" data-id="' + id + '" style="padding:10px 12px"><span class="lbl" style="font-size:12px">' + esc(m.label) + '</span><span style="font-size:18px;font-weight:700">' + esc(m.fmt(v)) + ' <small class="unit" style="font-size:11px">' + esc(m.unit) + '</small></span><span class="small s-' + STATUS[s].cls + '" style="font-weight:600"><span class="dot"></span>' + STATUS[s].label + '</span></button>';
  }).join('') + '</div>';
  const z = S.data.zonesToday;
  if (z) {
    const mx = Math.max(z.fat, z.cardio, z.peak, 1);
    h += '<div class="card stack" style="gap:10px"><h2 style="margin:0">Idő a pulzuszónákban · ma</h2>' + [['Zsírégető', z.fat, '#FACC15'], ['Kardió', z.cardio, '#FB923C'], ['Csúcs', z.peak, '#F87171']].map(([n, v, col]) => '<div class="row" style="gap:10px"><span style="width:80px;font-weight:500">' + n + '</span><div class="bar"><i style="width:' + Math.round(v / mx * 100) + '%;background:' + col + '"></i></div><span style="width:44px;text-align:right;font-weight:600;font-size:13px">' + v + ' p</span></div>').join('') + '</div>';
  }
  h += '<div class="stack" style="gap:8px"><b style="font-size:15px">Legutóbbi edzések</b>' + ((S.data.exercises || []).slice(0, 5).map((e) => '<div class="card row"><span><span class="small muted">' + (e.start ? DAYS[new Date(e.start).getDay()] + ' · ' + hhmm(e.start) : '') + '</span><br><b>' + esc(e.type) + '</b></span><span class="small tx2" style="font-weight:600">' + [e.durMin != null ? e.durMin + ' p' : null, e.distKm ? hu(e.distKm, 1) + ' km' : null, e.avgHr ? '⌀' + e.avgHr : null].filter(Boolean).join(' · ') + '</span></div>').join('') || '<div class="card empty">Az elmúlt két hétben nem volt rögzített edzés.</div>') + '</div></div>';
  return h;
}

function screenHealth() {
  const c = ctx(), lk = latest('hrv', c), day = lk ? S.data.days[lk.k] : null, r = day ? computeReadiness(day, c.base) : null;
  let h = headerHtml('a korodhoz és a saját átlagodhoz mérve', 'Egészség');
  const partS = (v, good, mid) => v >= good ? 'good' : v >= mid ? 'mid' : 'bad';
  h += '<div class="stack"><button class="card row" data-act="detail" data-id="readiness" style="gap:16px;justify-content:flex-start">' + readinessRing(r ? r.score : null, 88) + '<span style="flex:1;display:flex;flex-direction:column;gap:6px"><span class="row"><b style="font-size:16px">Készenlét</b>' + (r ? chip(METRICS.readiness.rule(r.score)) : '') + '</span>' +
    (r ? [['HRV', (r.hrvR >= 1 ? '↑ ' : '↓ ') + Math.abs(Math.round((r.hrvR - 1) * 100)) + '% az átlagtól', partS(r.hrvR, 0.95, 0.85)], ['Nyugalmi pulzus', r.rhrD >= 0 ? (Math.round(r.rhrD) ? '↓ ' + Math.round(r.rhrD) + ' bpm · jó' : 'átlagos') : '↑ ' + Math.round(-r.rhrD) + ' bpm', partS(r.rhrD, -1, -4)], ['Alvás', Math.round(r.sl * 100) + '% a szükségesből', partS(r.sl, 0.97, 0.85)]]
      .map(([n, t, s]) => '<span class="row small"><span class="tx2">' + n + '</span><span class="s-' + s + '" style="font-weight:600"><span class="dot"></span>' + t + '</span></span>').join('') : '<span class="small tx2">' + esc(readinessText(null)) + '</span>') + '</span></button>';
  h += '<div class="grid2">' + ['rhr', 'hrv', 'spo2', 'resp', 'temp', 'weight', 'vo2'].map((id) => tile(id, c)).join('') + '</div></div>';
  return h;
}

/* ---------- Élő pulzus ---------- */
function hrZones() { const age = Number(S.profile.age) || 35, mx = 220 - age; return { max: mx, z: [[0, Math.round(mx * 0.57), 'Nyugalmi tartomány', '#4ADE80', '#13261A'], [Math.round(mx * 0.57), Math.round(mx * 0.7), 'Zsírégető zóna', '#FACC15', '#2B2710'], [Math.round(mx * 0.7), Math.round(mx * 0.85), 'Kardió zóna', '#FB923C', '#2E1E10'], [Math.round(mx * 0.85), 400, 'Csúcs zóna', '#F87171', '#2A1517']] }; }
function liveChart() {
  const L = S.live, win = [60, 300, 1800][L.range], now = Date.now();
  const pts = L.hist.filter((p) => p[0] >= now - win * 1000);
  const W = 340, H = 220, X0 = 30, T = 6, B = 18, pw = W - X0 - 4, ph = H - T - B;
  if (pts.length < 2) return '<div class="empty">Várakozás az adatokra…</div>';
  const vs = pts.map((p) => p[1]), lo = Math.floor((Math.min(...vs) - 6) / 10) * 10, hi = Math.ceil((Math.max(...vs) + 6) / 10) * 10;
  const y = (v) => T + ph - ((v - lo) / (hi - lo)) * ph, x = (t) => X0 + ((t - (now - win * 1000)) / (win * 1000)) * pw;
  let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Élő pulzus vonaldiagram">';
  hrZones().z.forEach(([a, b, , col]) => { const A = Math.max(a, lo), Bb = Math.min(b, hi); if (Bb > A) s += '<rect x="' + X0 + '" y="' + y(Bb).toFixed(1) + '" width="' + pw + '" height="' + (y(A) - y(Bb)).toFixed(1) + '" fill="' + col + '" opacity=".1"/>'; });
  const step = hi - lo > 60 ? 20 : 10;
  for (let g = lo; g <= hi; g += step) s += '<line x1="' + X0 + '" x2="' + (W - 4) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '" stroke="#2F3742"/><text x="' + (X0 - 5) + '" y="' + (y(g) + 3.5).toFixed(1) + '" text-anchor="end">' + g + '</text>';
  s += '<path d="M' + X0 + ' ' + T + 'V' + (T + ph) + 'H' + (W - 4) + '" stroke="#4B5563" fill="none"/>';
  s += '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('') + '" fill="none" stroke="#F2F4F7" stroke-width="1.75" stroke-linejoin="round"/>';
  const lab = [['−60 mp', '−30 mp'], ['−5 p', '−2,5 p'], ['−30 p', '−15 p']][L.range];
  s += '<text x="' + X0 + '" y="' + (H - 3) + '">' + lab[0] + '</text><text x="' + (X0 + pw / 2) + '" y="' + (H - 3) + '" text-anchor="middle">' + lab[1] + '</text><text x="' + (W - 4) + '" y="' + (H - 3) + '" text-anchor="end">most</text>';
  const lp = pts[pts.length - 1];
  s += '<circle class="ping" cx="' + x(lp[0]).toFixed(1) + '" cy="' + y(lp[1]).toFixed(1) + '" r="5" fill="#F43F5E"/><circle class="blink" cx="' + x(lp[0]).toFixed(1) + '" cy="' + y(lp[1]).toFixed(1) + '" r="5" fill="#F43F5E" stroke="#181C23" stroke-width="2"/>';
  return s + '</svg>';
}
function liveStats() {
  const win = [60, 300, 1800][S.live.range], now = Date.now(), vs = S.live.hist.filter((p) => p[0] >= now - win * 1000).map((p) => p[1]);
  const rhr = latest('rhr');
  return [['Min', vs.length ? Math.min(...vs) : '–'], ['Átlag', vs.length ? Math.round(vs.reduce((a, b) => a + b, 0) / vs.length) : '–'], ['Max', vs.length ? Math.max(...vs) : '–'], ['Nyugalmi', rhr ? rhr.v : '–']]
    .map(([l, v]) => '<div class="card" style="padding:10px"><div class="small muted">' + l + '</div><div style="font-size:20px;font-weight:700">' + v + '</div></div>').join('');
}
function screenLive() {
  const L = S.live, hr = L.hist.length ? L.hist[L.hist.length - 1][1] : null, zs = hrZones().z, z = hr ? zs.find((q) => hr < q[1]) || zs[3] : null;
  let h = headerHtml('folyamatos mérés', 'Élő pulzus', L.on ? '<span class="pill" style="background:#13261A;color:#4ADE80"><span class="dot"></span>' + esc(L.name) + '</span>' : '');
  if (!L.on) {
    h += '<div class="stack"><div class="card stack"><p class="txt">A karkötő élő pulzusát Bluetooth-on olvassuk. Előtte a Google Health appban kapcsold be: <b>Kapcsolatok → Fitbit Air → Pulzus megosztása</b> (Share heart rate).</p>';
    if (BLE.supported()) h += '<button class="btn" data-act="ble">Csatlakozás a karkötőhöz</button>';
    else h += '<p class="txt"><b>Ez a böngésző nem tud Bluetooth-eszközhöz kapcsolódni.</b> iPhone-on nyisd meg ezt az oldalt az ingyenes <b>Bluefy</b> böngészőben, és onnan tedd ki a kezdőképernyőre.</p>';
    h += '<button class="btn dim" data-act="livedemo">Kipróbálom szimulált adatokkal</button></div>';
    const today = S.data.hrToday || [];
    if (today.length > 5) h += '<div class="card"><h2>Mai pulzusgörbe' + (S.data.source === 'demo' ? ' (példa)' : '') + '</h2>' + dayHrChart(today) + '</div>';
    return h + '</div>';
  }
  h += '<div class="stack"><div class="bignum"><svg class="heart on" viewBox="0 0 24 24" aria-hidden="true" style="--beat:' + (hr ? (60 / hr).toFixed(2) : 1) + 's"><path d="' + ICON.health.match(/d="([^"]+)"/)[1] + '" fill="#F43F5E"/></svg><span class="n" aria-live="polite">' + (hr || '–') + '</span><span class="muted" style="font-size:18px;font-weight:600">bpm</span></div>';
  if (z) h += '<div style="text-align:center"><span class="pill" style="background:' + z[4] + ';color:' + z[3] + ';font-size:13px">' + z[2] + '</span></div>';
  h += '<div class="seg" role="group" aria-label="Időablak">' + ['1 perc', '5 perc', '30 perc'].map((t, i) => '<button data-act="liverange" data-i="' + i + '" aria-pressed="' + (L.range === i) + '">' + t + '</button>').join('') + '</div>';
  h += '<div class="card" id="livechart" style="padding:12px;--beat:' + (hr ? (60 / hr).toFixed(2) : 1) + 's">' + liveChart() + '</div><div class="grid4" id="livestats">' + liveStats() + '</div>';
  h += '<button class="btn ghost" data-act="livestop">' + (L.demo ? 'Szimuláció leállítása' : 'Leválasztás') + '</button><p class="small muted" style="margin:0;text-align:center">A mérés addig fut, amíg az app nyitva van. A képernyőt ébren tartjuk.</p></div>';
  return h;
}
function dayHrChart(arr) {
  const W = 340, H = 150, X0 = 30, T = 6, B = 18, pw = W - X0 - 4, ph = H - T - B;
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const span = 86400000;
  const step = Math.max(1, Math.floor(arr.length / 400)); const pts = arr.filter((_, i) => i % step === 0);
  const vs = pts.map((p) => p[1]), lo = Math.floor((Math.min(...vs) - 5) / 10) * 10, hi = Math.ceil((Math.max(...vs) + 5) / 10) * 10;
  const y = (v) => T + ph - ((v - lo) / (hi - lo)) * ph, x = (t) => X0 + ((t - t0) / span) * pw;
  let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Mai pulzus vonaldiagram">';
  const g = hi - lo > 60 ? 30 : 20;
  for (let v = lo; v <= hi; v += g) s += '<line x1="' + X0 + '" x2="' + (W - 4) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="#2F3742"/><text x="' + (X0 - 5) + '" y="' + (y(v) + 3.5).toFixed(1) + '" text-anchor="end">' + v + '</text>';
  s += '<path d="M' + X0 + ' ' + T + 'V' + (T + ph) + 'H' + (W - 4) + '" stroke="#4B5563" fill="none"/>';
  s += '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('') + '" fill="none" stroke="#9AA3AF" stroke-width="1.5"/>';
  [0, 6, 12, 18, 24].forEach((hh, i) => { s += '<text x="' + (X0 + hh / 24 * pw).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="' + (i === 0 ? 'start' : i === 4 ? 'end' : 'middle') + '">' + pad2(hh % 24 === 0 && hh ? 24 : hh) + ':00</text>'; });
  return s + '</svg>';
}
function pushHr(bpm, t) {
  S.live.hist.push([t, bpm]); const cut = Date.now() - 1800 * 1000; while (S.live.hist.length && S.live.hist[0][0] < cut) S.live.hist.shift();
  if (S.tab === 'live' && !S.sheet) updateLive();
}
function updateLive() {
  const L = S.live, hr = L.hist.length ? L.hist[L.hist.length - 1][1] : null; if (!hr) return render();
  const n = $('.bignum .n'); if (!n) return render();
  n.textContent = hr; const beat = (60 / hr).toFixed(2) + 's';
  $('.heart').style.setProperty('--beat', beat);
  const zs = hrZones().z, z = zs.find((q) => hr < q[1]) || zs[3], pill = $('.bignum + div .pill');
  if (pill) { pill.textContent = z[2]; pill.style.background = z[4]; pill.style.color = z[3]; }
  const lc = $('#livechart'); lc.style.setProperty('--beat', beat); lc.innerHTML = liveChart();
  $('#livestats').innerHTML = liveStats();
}
async function wakeOn() { try { if (navigator.wakeLock) S.live.wake = await navigator.wakeLock.request('screen'); } catch (e) { /* nem támogatott */ } }
function liveStop() {
  clearInterval(S.live.timer); BLE.disconnect(); if (S.live.wake) { try { S.live.wake.release(); } catch (e) { /* mindegy */ } }
  Object.assign(S.live, { on: false, demo: false, timer: null, wake: null }); render();
}

/* ---------- Részletek ---------- */
function sheetDetail(id) {
  const c = ctx(), m = METRICS[id], l = latest(id, c), v = l ? l.v : null, s = st(id, v, c), n = S.detailRange;
  let h = '<button class="back" data-act="close">' + svgI('back', 'width="20" height="20"') + 'Vissza</button>';
  h += '<div class="row" style="align-items:flex-end;margin:6px 0 12px"><div><h1 style="margin:0;font-size:26px;font-weight:800">' + esc(m.label) + '</h1><div style="display:flex;align-items:baseline;gap:6px"><span style="font-size:40px;font-weight:800;letter-spacing:-.03em">' + esc(m.fmt(v)) + '</span><span class="muted" style="font-weight:600">' + esc(m.unit) + (l && l.k !== keyOf(new Date()) ? ' · ' + fmtDay(l.k) : ' · ma') + '</span></div></div><div style="margin-bottom:12px">' + chip(s, s === 'none' ? 'Nincs értékelés' : STATUS[s].label + (id === 'hrv' || id === 'readiness' ? ' a saját átlagodhoz' : ' a profilod alapján')) + '</div></div>';
  h += '<div class="stack"><div class="seg" role="group" aria-label="Időszak">' + [7, 30, 90].map((d) => '<button data-act="range" data-n="' + d + '" aria-pressed="' + (n === d) + '">' + (d === 90 ? '3 hónap' : d + ' nap') + '</button>').join('') + '</div>';
  h += '<div class="card" style="padding:12px">' + lineChart(id, lastDays(n), { w: 340, h: 210, left: 34, bands: true, ctx: c, goal: id === 'azm' ? 22 : null }) + '</div>';
  if (id === 'readiness') {
    const lk = latest('hrv', c), r = lk ? computeReadiness(S.data.days[lk.k], c.base) : null;
    if (r) h += '<div class="card stack" style="gap:8px"><h2 style="margin:0">Miből jön ki?</h2>' + [['Alap', 70], ['HRV eltérés', r.parts.hrv], ['Nyugalmi pulzus', r.parts.rhr], ['Alvás', r.parts.sleep]].map(([a, b]) => '<div class="row small"><span class="tx2">' + a + '</span><b class="s-' + (a === 'Alap' ? 'none' : b >= 0 ? 'good' : b > -6 ? 'mid' : 'bad') + '">' + (a === 'Alap' ? '' : b >= 0 ? '+' : '') + b + '</b></div>').join('') + '</div>';
  }
  h += '<div class="card stack" style="gap:6px"><h2 style="margin:0">Mit jelent?</h2><p class="txt">' + esc(m.desc) + '</p></div>';
  h += '<div class="card stack" style="gap:8px"><h2 style="margin:0">A te tartományaid</h2>' + m.ranges(c).map(([k, t]) => '<div class="row" style="justify-content:flex-start;gap:10px;font-size:14px"><span class="s-' + STATUS[k].cls + '" style="width:96px;font-weight:600"><span class="dot"></span>' + STATUS[k].label + '</span><span class="tx2">' + esc(t) + '</span></div>').join('') +
    '<span class="small muted">' + (S.profile.age ? 'A profilod (' + esc(S.profile.age) + ' év, ' + (S.profile.sex === 'F' ? 'nő' : 'férfi') + (S.profile.weight ? ', ' + esc(S.profile.weight) + ' kg' : '') + ') alapján. ' : 'Add meg a profilod a Beállításokban a pontosabb értékeléshez. ') + 'Tájékoztató jellegű, nem orvosi diagnózis.</span></div></div>';
  return h;
}

/* ---------- Beállítások ---------- */
function sheetSettings() {
  const p = S.profile;
  let h = '<div class="row"><button class="back" data-act="close">' + svgI('back', 'width="20" height="20"') + 'Kész</button></div><h1 style="margin:4px 0 14px;font-size:28px;font-weight:800">Beállítások</h1><div class="stack">';
  h += '<div class="section">Profil · ehhez mérjük az értékeket</div><div class="grid2">' +
    '<label class="field">Kor<input type="number" inputmode="numeric" data-prof="age" value="' + esc(p.age) + '" placeholder="év"></label>' +
    '<label class="field">Nem<select data-prof="sex"><option value="M"' + (p.sex !== 'F' ? ' selected' : '') + '>Férfi</option><option value="F"' + (p.sex === 'F' ? ' selected' : '') + '>Nő</option></select></label>' +
    '<label class="field">Testsúly<input type="number" inputmode="decimal" data-prof="weight" value="' + esc(p.weight) + '" placeholder="kg"></label>' +
    '<label class="field">Magasság<input type="number" inputmode="numeric" data-prof="height" value="' + esc(p.height) + '" placeholder="cm"></label></div>';
  h += '<div class="section">A Ma képernyő kártyái</div><div class="list">' + ALL_CARD_IDS.filter((id) => id !== 'readiness').map((id) => {
    const on = S.cards.includes(id), i = S.cards.indexOf(id);
    return '<div class="li"><span class="name" style="color:' + (on ? 'var(--tx)' : 'var(--mut)') + '">' + esc(METRICS[id].label) + '</span>' +
      (on ? '<button class="mini" data-act="mv" data-id="' + id + '" data-d="-1" aria-label="' + esc(METRICS[id].label) + ' feljebb"' + (i === 0 ? ' disabled' : '') + '>' + svgI('up', 'width="18" height="18"') + '</button><button class="mini" data-act="mv" data-id="' + id + '" data-d="1" aria-label="' + esc(METRICS[id].label) + ' lejjebb"' + (i === S.cards.length - 1 ? ' disabled' : '') + '>' + svgI('down', 'width="18" height="18"') + '</button>' : '') +
      '<button class="switch" role="switch" aria-checked="' + on + '" aria-label="' + esc(METRICS[id].label) + '" data-act="card" data-id="' + id + '"><span></span></button></div>';
  }).join('') + '</div>';
  h += '<div class="section">Kiemelő szín</div><div class="row" style="justify-content:flex-start;gap:12px">' + [['Kék', '#60A5FA'], ['Lila', '#A78BFA'], ['Rózsaszín', '#F472B6'], ['Fehér', '#E5E7EB']].map(([n, col]) => '<button class="sw" style="background:' + col + '" aria-label="' + n + '" aria-pressed="' + (S.accent === col) + '" data-act="acc" data-c="' + col + '"></button>').join('') + '</div>';
  const connected = Google.valid();
  h += '<div class="section">Google-fiók</div><div class="card stack" style="gap:10px">';
  h += '<label class="field" style="background:var(--card2)">OAuth Client ID (Google Cloud)<input data-act-input="clientId" value="' + esc(S.clientId) + '" placeholder="….apps.googleusercontent.com" autocomplete="off" autocapitalize="off" spellcheck="false"></label>';
  h += connected ? '<div class="row"><span class="small s-good" style="font-weight:600"><span class="dot"></span>Csatlakoztatva</span><button class="btn small dim" data-act="signout">Kijelentkezés</button></div><button class="btn" data-act="refresh"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Letöltés…' : 'Adatok frissítése') + '</button>'
    : '<button class="btn" data-act="signin">Bejelentkezés Google-fiókkal</button>';
  h += '<div class="row"><span class="small tx2">Példaadatok használata</span><button class="switch" role="switch" aria-checked="' + S.useDemo + '" aria-label="Példaadatok használata" data-act="demo"><span></span></button></div>';
  if (S.data.source === 'google') h += '<span class="small muted">Utolsó letöltés: ' + new Date(S.data.updated).toLocaleString('hu-HU') + '</span>';
  h += '</div>';
  if (S.data.errors && Object.keys(S.data.errors).length) h += '<div class="card stack" style="gap:6px"><b class="s-mid">Nem sikerült letölteni</b>' + Object.entries(S.data.errors).map(([k, e]) => '<span class="small tx2">' + esc(k) + ': ' + esc(e) + '</span>').join('') + '</div>';
  if (S.data.raw && Object.keys(S.data.raw).length) h += '<details class="diag"><summary>Diagnosztika (nyers válaszok)</summary>' + Object.entries(S.data.raw).map(([k, v]) => '<p class="small"><b>' + esc(k) + '</b></p><pre>' + esc(JSON.stringify(v, null, 1).slice(0, 3000)) + '</pre>').join('') + '</details>';
  h += '<p class="small muted" style="margin:4px 0 0">Minden adat csak ezen a telefonon, a böngésző tárhelyén marad. Az értékelések tájékoztató jellegűek, nem helyettesítik az orvosi véleményt.</p></div>';
  return h;
}

/* ---------- Megjelenítés ---------- */
function render() {
  const screens = { main: screenMain, live: screenLive, sleep: screenSleep, fitness: screenFitness, health: screenHealth };
  $('#screen').innerHTML = (screens[S.tab] || screenMain)();
  $('#tabs').innerHTML = '<div class="in">' + TABS.map(([k, t]) => '<button class="tab" data-act="tab" data-tab="' + k + '"' + (S.tab === k ? ' aria-current="page"' : '') + '>' + svgI(k) + t + '</button>').join('') + '</div>';
  const sh = $('#sheet');
  if (S.sheet) { const top = sh.hidden ? 0 : sh.scrollTop; sh.innerHTML = '<div class="in">' + (S.sheet === 'settings' ? sheetSettings() : sheetDetail(S.detail)) + '</div>'; sh.hidden = false; sh.scrollTop = top; document.body.style.overflow = 'hidden'; }
  else { sh.hidden = true; sh.innerHTML = ''; document.body.style.overflow = ''; }
}
function openSheet(kind, id) { S.sheet = kind; S.detail = id || null; if (kind === 'detail') S.detailRange = 30; history.pushState({ sheet: kind }, ''); $('#sheet').scrollTop = 0; render(); }
function closeSheet() { if (S.sheet) { S.sheet = null; render(); } }
window.addEventListener('popstate', () => closeSheet());

async function refresh() {
  if (!S.clientId) { toast('Előbb add meg a Client ID-t a Beállításokban.'); return openSheet('settings'); }
  try {
    S.busy = true; render();
    if (!Google.valid()) await Google.signIn(S.clientId, true);
    const d = await fetchGoogle((n) => { const b = document.querySelector('[data-act="refresh"].btn'); if (b) b.textContent = 'Letöltés: ' + n + '…'; });
    if (!Object.keys(d.days).length && Object.keys(d.errors).length) {
      toast('Nem sikerült adatot letölteni. Részletek a Beállításokban.');
      S.data = Object.assign(demoData(), { errors: d.errors, raw: d.raw });
    } else { S.data = d; S.useDemo = false; LS.set('useDemo', false); LS.set('data', d); toast('Adatok frissítve'); }
  } catch (e) {
    if (e.status === 401) Google.signOut();
    toast('Hiba: ' + e.message);
  } finally { S.busy = false; render(); }
}

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act;
  if (a === 'tab') { S.tab = el.dataset.tab; LS.set('tab', S.tab); if (S.sheet) { S.sheet = null; } render(); window.scrollTo(0, 0); }
  else if (a === 'detail') openSheet('detail', el.dataset.id);
  else if (a === 'settings') openSheet('settings');
  else if (a === 'close') history.back();
  else if (a === 'range') { S.detailRange = Number(el.dataset.n); render(); }
  else if (a === 'card') { const id = el.dataset.id; S.cards = S.cards.includes(id) ? S.cards.filter((x) => x !== id) : S.cards.concat(id); LS.set('cards', S.cards); render(); }
  else if (a === 'mv') { const id = el.dataset.id, i = S.cards.indexOf(id), j = i + Number(el.dataset.d); if (j >= 0 && j < S.cards.length) { const c = S.cards.slice(); [c[i], c[j]] = [c[j], c[i]]; S.cards = c; LS.set('cards', c); render(); } }
  else if (a === 'acc') { S.accent = el.dataset.c; LS.set('accent', S.accent); document.documentElement.style.setProperty('--acc', S.accent); render(); }
  else if (a === 'demo') { S.useDemo = !S.useDemo; LS.set('useDemo', S.useDemo); S.data = S.useDemo ? demoData() : (LS.get('data', null) || demoData()); render(); }
  else if (a === 'signin') {
    if (!S.clientId) return toast('Előbb másold be a Client ID-t.');
    try { await Google.signIn(S.clientId, false); render(); await refresh(); } catch (e) { toast('Bejelentkezés: ' + e.message); }
  }
  else if (a === 'signout') { Google.signOut(); render(); }
  else if (a === 'refresh') refresh();
  else if (a === 'ble') {
    try {
      const name = await BLE.connect(pushHr, () => { if (S.live.on && !S.live.demo) { toast('A karkötő kapcsolata megszakadt.'); liveStop(); } });
      Object.assign(S.live, { on: true, demo: false, name }); wakeOn(); render();
    } catch (e) { if (e.name !== 'NotFoundError') toast('Bluetooth: ' + e.message); }
  }
  else if (a === 'livedemo') {
    let v = 74; const now = Date.now();
    S.live.hist = []; for (let t = now - 1800 * 1000; t < now; t += 1000) { v = v + (74 - v) * 0.08 + (Math.random() * 5 - 2.5) + (Math.random() < 0.01 ? 12 : 0); S.live.hist.push([t, Math.round(Math.max(56, Math.min(115, v)))]); }
    Object.assign(S.live, { on: true, demo: true, name: 'Szimuláció' });
    S.live.timer = setInterval(() => { const l = S.live.hist[S.live.hist.length - 1][1]; let n = l + (74 - l) * 0.08 + (Math.random() * 5 - 2.5) + (Math.random() < 0.02 ? 12 : 0); pushHr(Math.round(Math.max(56, Math.min(115, n))), Date.now()); }, 1000);
    wakeOn(); render();
  }
  else if (a === 'livestop') liveStop();
  else if (a === 'liverange') { S.live.range = Number(el.dataset.i); render(); }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.prof) { S.profile = Object.assign({}, S.profile, { [el.dataset.prof]: el.value }); LS.set('profile', S.profile); render(); }
  if (el.dataset.actInput === 'clientId') { S.clientId = el.value.trim(); LS.set('clientId', S.clientId); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.live.on) wakeOn(); });

render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (!S.useDemo && S.clientId && S.data.source === 'google' && Date.now() - S.data.updated > 15 * 60000 && Google.valid()) refresh();
