/* Adatréteg: helyi tárolás, demó adatok, Google Health API, Bluetooth pulzus. */
'use strict';

const LS = {
  get(k, d) { try { const v = localStorage.getItem('pz.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('pz.' + k, JSON.stringify(v)); } catch (e) { /* tele vagy tiltott */ } }
};

const pad2 = (n) => String(n).padStart(2, '0');
const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const dateOfKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const civil = (d) => ({ date: { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() } });
const keyFromCivil = (c) => { const dt = c && (c.date || c); return dt && dt.year ? dt.year + '-' + pad2(dt.month) + '-' + pad2(dt.day) : null; };
function lastDays(n, end = new Date()) { const out = []; for (let i = n - 1; i >= 0; i--) out.push(keyOf(addDays(end, -i))); return out; }

/* ---------- Demó adatok (determinisztikus) ---------- */
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function demoData() {
  const r = rng(42), days = {}, keys = lastDays(90);
  keys.forEach((k, i) => {
    const wd = dateOfKey(k).getDay(), weekend = wd === 0 || wd === 6;
    const steps = Math.round(6500 + r() * 6000 + (weekend ? 1500 : 0) - (i % 9 === 0 ? 3000 : 0));
    const azm = Math.round(Math.max(4, 14 + r() * 30 + (i % 4 === 0 ? 15 : 0)));
    const sleepMin = Math.round(370 + r() * 110 + (weekend ? 30 : 0));
    days[k] = {
      steps, azm, sleepMin,
      distance: +(steps * 0.00075).toFixed(2),
      floors: Math.round(3 + r() * 12),
      cal: Math.round(1950 + steps * 0.045 + azm * 4 + r() * 120),
      activeCal: Math.round(180 + steps * 0.03 + azm * 4),
      rhr: Math.round(58 + Math.sin(i / 5) * 2 + r() * 2 + (i === 70 ? 7 : 0)),
      hrv: Math.round(46 + Math.sin(i / 6) * 4 + r() * 5 - (i === 70 ? 9 : 0) - (i === 89 ? 6 : 0)),
      spo2: Math.round(95 + r() * 3 - (i === 40 ? 2 : 0)),
      resp: +(14.2 + r() * 1.4).toFixed(1),
      temp: +((r() - 0.5) * 0.8 + (i === 70 ? 0.9 : 0)).toFixed(1),
      weight: +(79.6 - i * 0.014 + (r() - 0.5) * 0.4).toFixed(1),
      vo2: Math.round(43 + i * 0.012 + r())
    };
  });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = addDays(today, -1); start.setHours(23, 41);
  const seq = [[2, 10], [3, 45], [2, 30], [1, 18], [2, 40], [0, 4], [3, 25], [2, 38], [1, 22], [2, 35], [0, 6], [3, 18], [2, 44], [1, 26], [2, 24], [0, 13], [1, 22], [2, 11]];
  const T = ['AWAKE', 'REM', 'LIGHT', 'DEEP'];
  let t = start.getTime(); const stages = seq.map(([s, m]) => { const o = { type: T[s], s: t, e: t + m * 60000 }; t = o.e; return o; });
  days[keyOf(today)].sleepMin = Math.round(stages.filter((x) => x.type !== 'AWAKE').reduce((a, x) => a + (x.e - x.s) / 60000, 0));
  const hrToday = []; const now = Date.now(); let v = 62;
  for (let ts = today.getTime(); ts < now; ts += 5 * 60000) { const h = new Date(ts).getHours(); const base = h < 7 ? 55 : h < 9 ? 70 : h === 18 ? 125 : 76; v = v + (base - v) * 0.5 + (r() - 0.5) * 8; hrToday.push([ts, Math.round(v)]); }
  return {
    source: 'demo', updated: Date.now(), days,
    sleep: { date: keyOf(today), start: stages[0].s, end: t, stages },
    zonesToday: { fat: 22, cardio: 10, peak: 2 },
    exercises: [
      { type: 'Futás', start: addDays(today, -1).setHours(18, 20), durMin: 32, distKm: 5.1, avgHr: 148 },
      { type: 'Séta', start: addDays(today, -2).setHours(12, 5), durMin: 45, distKm: 3.4, avgHr: 104 }
    ],
    hrToday, raw: {}
  };
}

/* ---------- Google Health API ---------- */
const API = 'https://health.googleapis.com/v4/users/me';
const SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly'
].join(' ');

const Google = {
  token: LS.get('token', null),
  valid() { return this.token && this.token.exp > Date.now() + 60000; },
  signIn(clientId, silent) {
    return new Promise((resolve, reject) => {
      if (!window.google || !google.accounts || !google.accounts.oauth2) return reject(new Error('A Google bejelentkezés még nem töltődött be. Próbáld újra pár másodperc múlva.'));
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: SCOPES,
        callback: (resp) => {
          if (resp.error) return reject(new Error(resp.error_description || resp.error));
          this.token = { v: resp.access_token, exp: Date.now() + (Number(resp.expires_in) || 3600) * 1000 };
          LS.set('token', this.token); resolve(this.token);
        },
        error_callback: (e) => reject(new Error(e && e.message ? e.message : 'A bejelentkezés megszakadt.'))
      });
      tc.requestAccessToken({ prompt: silent ? '' : 'consent' });
    });
  },
  signOut() {
    if (this.token && window.google && google.accounts) try { google.accounts.oauth2.revoke(this.token.v); } catch (e) { /* mindegy */ }
    this.token = null; LS.set('token', null);
  },
  async call(path, body) {
    const res = await fetch(API + path, {
      method: body ? 'POST' : 'GET',
      headers: Object.assign({ Authorization: 'Bearer ' + this.token.v, Accept: 'application/json' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    const txt = await res.text(); let json = null; try { json = JSON.parse(txt); } catch (e) { /* nem JSON */ }
    if (!res.ok) { const err = new Error((json && json.error && json.error.message) || ('HTTP ' + res.status)); err.status = res.status; err.body = json || txt; throw err; }
    return json || {};
  }
};

/* Számot keres egy objektumban: először a preferált kulcsnév-minták szerint. */
function findNum(obj, prefer = [], depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  const flat = [];
  (function walk(o, path, d) {
    if (d > 4 || !o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      const v = o[k], p = path ? path + '.' + k : k;
      if (typeof v !== 'object' && (/^(year|month|day|hours|minutes|seconds|nanos)$/.test(k) || /offset$|time$|date$|^confidence/i.test(k))) continue;
      if (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v))) flat.push([p, Number(v)]);
      else if (typeof v === 'string' && /^\d+(\.\d+)?s$/.test(v)) flat.push([p + '#s', parseFloat(v)]);
      else if (typeof v === 'object') walk(v, p, d + 1);
    }
  })(obj, '', 0);
  for (const re of prefer) { const hit = flat.find(([p]) => re.test(p)); if (hit) return { v: hit[1], key: hit[0] }; }
  return flat.length ? { v: flat[0][1], key: flat[0][0] } : null;
}
const minOf = (f) => f ? (/#s$/.test(f.key) ? f.v / 60 : f.v) : 0;
const camel = (t) => t.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const snake = (t) => t.replace(/-/g, '_');

async function rollup(type, days, maxSpan, raw) {
  const out = {}; const end = addDays(new Date(), 1); end.setHours(0, 0, 0, 0);
  let cur = addDays(end, -days);
  while (cur < end) {
    const to = new Date(Math.min(addDays(cur, maxSpan).getTime(), end.getTime()));
    const j = await Google.call('/dataTypes/' + type + '/dataPoints:dailyRollUp', { range: { start: civil(cur), end: civil(to) }, windowSizeDays: 1 });
    raw[type] = raw[type] || j;
    (j.rollupDataPoints || []).forEach((p) => {
      const k = keyFromCivil(p.civilStartTime); if (!k) return;
      const valObj = Object.keys(p).filter((x) => !/^civil/.test(x)).map((x) => p[x])[0];
      out[k] = valObj;
    });
    cur = to;
  }
  return out;
}
async function listAll(type, filter, pageSize, maxPages, raw) {
  let token = '', pages = 0; const pts = [];
  do {
    const q = '?pageSize=' + pageSize + (filter ? '&filter=' + encodeURIComponent(filter) : '') + (token ? '&pageToken=' + encodeURIComponent(token) : '');
    const j = await Google.call('/dataTypes/' + type + '/dataPoints' + q);
    if (!raw[type]) raw[type] = j;
    (j.dataPoints || []).forEach((p) => pts.push(p[camel(type)] || p));
    token = j.nextPageToken; pages++;
  } while (token && pages < maxPages);
  return pts;
}
function dateKeyOfPoint(o) {
  return keyFromCivil(o.date) || (o.sampleTime && (keyFromCivil(o.sampleTime.civilTime) || (o.sampleTime.physicalTime && keyOf(new Date(o.sampleTime.physicalTime))))) ||
    (o.interval && (keyFromCivil(o.interval.civilEndTime) || (o.interval.endTime && keyOf(new Date(o.interval.endTime))))) || null;
}

async function fetchGoogle(onStep) {
  const raw = {}, errors = {}, days = {};
  const put = (k, f, v) => { if (k == null || v == null || isNaN(v)) return; (days[k] = days[k] || {})[f] = v; };
  const since = (n) => keyOf(addDays(new Date(), -n));
  const step = async (name, fn) => { onStep && onStep(name); try { await fn(); } catch (e) { errors[name] = (e.status ? e.status + ': ' : '') + e.message; } };

  await step('steps', async () => { const m = await rollup('steps', 90, 90, raw); for (const k in m) put(k, 'steps', findNum(m[k], [/count.*sum|sum/i]).v); });
  await step('distance', async () => {
    const m = await rollup('distance', 90, 90, raw);
    for (const k in m) { const f = findNum(m[k], [/sum/i]); if (!f) continue; let km = f.v; if (/millimet/i.test(f.key)) km /= 1e6; else if (/kilomet/i.test(f.key)) km = f.v; else km /= 1000; put(k, 'distance', +km.toFixed(2)); }
  });
  await step('floors', async () => { const m = await rollup('floors', 90, 90, raw); for (const k in m) put(k, 'floors', findNum(m[k], [/sum/i]).v); });
  await step('active-zone-minutes', async () => { const m = await rollup('active-zone-minutes', 90, 90, raw); for (const k in m) { const f = findNum(m[k], [/^(active)?zone.*minutes?.*sum$/i, /sum/i]); if (f) put(k, 'azm', Math.round(minOf(f))); } });
  await step('total-calories', async () => { const m = await rollup('total-calories', 28, 14, raw); for (const k in m) { const f = findNum(m[k], [/kcal.*sum|calories.*sum|sum/i]); if (f) put(k, 'cal', Math.round(f.v)); } });
  await step('active-energy-burned', async () => { const m = await rollup('active-energy-burned', 90, 90, raw); for (const k in m) { const f = findNum(m[k], [/kcal.*sum|sum/i]); if (f) put(k, 'activeCal', Math.round(f.v)); } });

  const daily = [
    ['daily-resting-heart-rate', 'rhr', [/beatsPerMinute/i]],
    ['daily-heart-rate-variability', 'hrv', [/averageHeartRateVariabilityMilliseconds/i, /rootMeanSquare/i]],
    ['daily-oxygen-saturation', 'spo2', [/average.*percent|percent.*avg|average/i, /percent/i]],
    ['daily-respiratory-rate', 'resp', [/breathsPerMinute|average/i]],
    ['daily-sleep-temperature-derivations', 'temp', [/relative|deviation|delta|difference/i, /nightly/i]],
    ['daily-vo2-max', 'vo2', [/vo2/i, /max/i]]
  ];
  for (const [type, field, prefer] of daily) {
    await step(type, async () => {
      const pts = await listAll(type, snake(type) + '.date >= "' + since(90) + '"', 100, 2, raw);
      pts.forEach((o) => { const f = findNum(o, prefer); if (f) put(dateKeyOfPoint(o), field, +Number(f.v).toFixed(field === 'resp' || field === 'temp' ? 1 : 0)); });
    });
  }
  await step('weight', async () => {
    const pts = await listAll('weight', 'weight.sample_time.physical_time >= "' + addDays(new Date(), -90).toISOString() + '"', 200, 2, raw);
    pts.forEach((o) => { const f = findNum(o, [/kilogram|grams|weight/i]); if (!f) return; let kg = f.v; if (/gram/i.test(f.key) && !/kilo/i.test(f.key)) kg /= 1000; put(dateKeyOfPoint(o), 'weight', +kg.toFixed(1)); });
  });

  let sleep = null;
  await step('sleep', async () => {
    const pts = await listAll('sleep', 'sleep.interval.civil_end_time >= "' + since(90) + '"', 25, 4, raw);
    pts.forEach((o) => {
      const k = dateKeyOfPoint(o); const st = (o.stages || []).map((s) => ({ type: s.type, s: Date.parse(s.startTime), e: Date.parse(s.endTime) })).filter((s) => s.s && s.e);
      const asleep = st.filter((s) => s.type !== 'AWAKE').reduce((a, s) => a + (s.e - s.s) / 60000, 0);
      const total = asleep || (o.interval ? (Date.parse(o.interval.endTime) - Date.parse(o.interval.startTime)) / 60000 : null);
      if (k && total) put(k, 'sleepMin', Math.round(((days[k] && days[k].sleepMin) || 0) + total));
      const s = { date: k, start: o.interval && Date.parse(o.interval.startTime), end: o.interval && Date.parse(o.interval.endTime), stages: st };
      if (!sleep || (s.end || 0) > (sleep.end || 0)) sleep = s;
    });
  });

  let zonesToday = null;
  await step('time-in-heart-rate-zone', async () => {
    const m = await rollup('time-in-heart-rate-zone', 1, 1, raw); const v = m[keyOf(new Date())]; if (!v) return;
    const g = (re) => { const f = findNum(v, [re]); return f && re.test(f.key) ? Math.round(minOf(f)) : 0; };
    zonesToday = { fat: g(/fat|moderate/i), cardio: g(/cardio|vigorous/i), peak: g(/peak/i) };
  });

  let exercises = [];
  await step('exercise', async () => {
    const pts = await listAll('exercise', 'exercise.interval.civil_start_time >= "' + since(14) + 'T00:00:00"', 25, 1, raw);
    exercises = pts.map((o) => {
      const s = o.interval && Date.parse(o.interval.startTime), e = o.interval && Date.parse(o.interval.endTime);
      const d = findNum(o, [/distance.*(millimet|met)/i]); const hr = findNum(o, [/averageHeartRate|heartRate.*avg|avg.*beats/i]);
      return { type: prettyExercise(o.exerciseType || o.displayName), start: s, durMin: s && e ? Math.round((e - s) / 60000) : null, distKm: d ? +(/millimet/i.test(d.key) ? d.v / 1e6 : d.v / 1000).toFixed(1) : null, avgHr: hr ? Math.round(hr.v) : null };
    }).sort((a, b) => (b.start || 0) - (a.start || 0));
  });

  let hrToday = [];
  await step('heart-rate', async () => {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const pts = await listAll('heart-rate', 'heart_rate.sample_time.physical_time >= "' + t0.toISOString() + '"', 5000, 4, raw);
    hrToday = pts.map((o) => [Date.parse(o.sampleTime && o.sampleTime.physicalTime), Number(o.beatsPerMinute)]).filter((x) => x[0] && x[1]).sort((a, b) => a[0] - b[0]);
  });

  return { source: 'google', updated: Date.now(), days, sleep, zonesToday, exercises, hrToday, raw, errors };
}
function prettyExercise(t) {
  const map = { RUNNING: 'Futás', WALKING: 'Séta', BIKING: 'Kerékpár', CYCLING: 'Kerékpár', SWIMMING: 'Úszás', WEIGHTLIFTING: 'Súlyzós edzés', STRENGTH_TRAINING: 'Erősítés', HIKING: 'Túra', YOGA: 'Jóga', ELLIPTICAL: 'Elliptikus tréner', WORKOUT: 'Edzés', HIIT: 'HIIT' };
  if (!t) return 'Edzés'; const k = String(t).toUpperCase().replace(/^EXERCISE_TYPE_/, ''); return map[k] || (k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, ' '));
}

/* ---------- Bluetooth pulzus (szabványos Heart Rate Service, 0x180D) ---------- */
const BLE = {
  dev: null, ch: null,
  supported() { return !!(navigator.bluetooth && navigator.bluetooth.requestDevice); },
  async connect(onHr, onGone) {
    this.dev = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }], optionalServices: ['battery_service'] });
    this.dev.addEventListener('gattserverdisconnected', () => onGone && onGone());
    const srv = await this.dev.gatt.connect();
    const svc = await srv.getPrimaryService('heart_rate');
    this.ch = await svc.getCharacteristic('heart_rate_measurement');
    this.ch.addEventListener('characteristicvaluechanged', (ev) => {
      const dv = ev.target.value, flags = dv.getUint8(0);
      const bpm = flags & 1 ? dv.getUint16(1, true) : dv.getUint8(1);
      if (bpm > 0) onHr(bpm, Date.now());
    });
    await this.ch.startNotifications();
    return this.dev.name || 'Pulzusmérő';
  },
  disconnect() { try { if (this.dev && this.dev.gatt.connected) this.dev.gatt.disconnect(); } catch (e) { /* mindegy */ } this.dev = null; }
};
