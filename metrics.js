/* Mérőszámok: megnevezés, formázás, értékelés (jó / közepes / figyelj rá) a profil alapján. */
'use strict';

const STATUS = {
  good: { label: 'Jó', cls: 'good' },
  mid: { label: 'Közepes', cls: 'mid' },
  bad: { label: 'Figyelj rá', cls: 'bad' },
  none: { label: 'Nincs adat', cls: 'none' }
};
const COLORS = { good: '#4ADE80', mid: '#FACC15', bad: '#F87171', none: '#6B7280' };

const hu = (v, d = 0) => v == null || isNaN(v) ? '–' : (Number(v) + 0 === 0 ? 0 : Number(v)).toLocaleString('hu-HU', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ /g, ' ');
const hm = (m) => m == null ? '–' : Math.floor(m / 60) + ' ó ' + Math.round(m % 60) + ' p';
const signed = (v, d = 1) => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + hu(Math.abs(v), d);

function ageOf(p) { return p && p.age ? Number(p.age) : null; }
function bmiOf(p, w) { return p && p.height && w ? w / Math.pow(p.height / 100, 2) : null; }
function bmrOf(p, w) {
  if (!p || !p.age || !p.height || !(w || p.weight)) return null;
  const kg = w || Number(p.weight);
  return 10 * kg + 6.25 * Number(p.height) - 5 * Number(p.age) + (p.sex === 'F' ? -161 : 5);
}
function band3(v, goodFrom, midFrom, higherBetter = true) {
  if (v == null || isNaN(v)) return 'none';
  if (higherBetter) return v >= goodFrom ? 'good' : v >= midFrom ? 'mid' : 'bad';
  return v <= goodFrom ? 'good' : v <= midFrom ? 'mid' : 'bad';
}

/* Nyugalmi pulzus határai korra és nemre (tájékoztató, felnőtt referenciatáblák alapján egyszerűsítve). */
function rhrLimits(p) {
  const age = ageOf(p) || 35, f = p && p.sex === 'F';
  const good = (f ? 68 : 65) + (age >= 56 ? 2 : 0);
  return { good, mid: good + 10 };
}
function vo2Limits(p) {
  const age = ageOf(p) || 35, f = p && p.sex === 'F';
  const drop = Math.max(0, age - 30) * 0.3;
  return { good: (f ? 38 : 44) - drop, mid: (f ? 31 : 37) - drop };
}

const METRICS = {
  steps: {
    label: 'Lépés', unit: '', fmt: (v) => hu(v), axis: (v) => hu(v / 1000, 1) + 'e',
    rule: (v) => band3(v, 10000, 7000),
    bands: () => [[0, 7000, 'bad'], [7000, 10000, 'mid'], [10000, 1e9, 'good']],
    ranges: () => [['good', '10 000 felett'], ['mid', '7 000–9 999'], ['bad', '7 000 alatt']],
    desc: 'Hány lépést tettél a nap során. A napi 7–10 ezer lépés már jól mérhetően csökkenti a szív- és érrendszeri kockázatot; 10 ezer felett vagy a kifejezetten aktív tartományban.'
  },
  sleepMin: {
    label: 'Alvás', unit: '', fmt: hm, axis: (v) => hu(v / 60, 1) + 'ó',
    rule: (v) => v == null ? 'none' : v >= 420 && v <= 600 ? 'good' : v >= 360 ? 'mid' : 'bad',
    bands: () => [[0, 360, 'bad'], [360, 420, 'mid'], [420, 600, 'good'], [600, 2000, 'mid']],
    ranges: () => [['good', '7–10 óra'], ['mid', '6–7 óra vagy 10 felett'], ['bad', '6 óra alatt']],
    desc: 'Mennyi időt aludtál ténylegesen (az ébren töltött percek nélkül). Felnőtteknek 7–9 óra az ajánlott; tartósan 6 óra alatt romlik a regeneráció, a koncentráció és az immunrendszer.'
  },
  rhr: {
    label: 'Nyugalmi pulzus', unit: 'bpm', fmt: (v) => hu(v), axis: (v) => hu(v),
    rule: (v, c) => { const l = rhrLimits(c.profile); return band3(v, l.good, l.mid, false); },
    bands: (c) => { const l = rhrLimits(c.profile); return [[0, l.good, 'good'], [l.good, l.mid, 'mid'], [l.mid, 300, 'bad']]; },
    ranges: (c) => { const l = rhrLimits(c.profile); return [['good', l.good + ' bpm vagy alatta'], ['mid', (l.good + 1) + '–' + l.mid + ' bpm'], ['bad', l.mid + ' bpm felett']]; },
    desc: 'Hányat ver a szíved percenként teljes nyugalomban, főleg alvás közben mérve. Az alacsonyabb érték általában jobb erőnlétre utal. Ha napokig a szokásosnál magasabb, az fáradtságot, stresszt vagy kezdődő betegséget jelezhet.'
  },
  hrv: {
    label: 'HRV', unit: 'ms', fmt: (v) => hu(v), axis: (v) => hu(v),
    rule: (v, c) => { const b = c.base.hrv; if (v == null) return 'none'; if (!b) return 'none'; return band3(v / b, 0.95, 0.85); },
    bands: (c) => { const b = c.base.hrv; return b ? [[0, b * 0.85, 'bad'], [b * 0.85, b * 0.95, 'mid'], [b * 0.95, 1000, 'good']] : []; },
    ranges: (c) => { const b = c.base.hrv; return b ? [['good', hu(b * 0.95) + ' ms felett'], ['mid', hu(b * 0.85) + '–' + hu(b * 0.95) + ' ms'], ['bad', hu(b * 0.85) + ' ms alatt']] : [['none', 'Legalább 7 nap adat kell a saját átlagodhoz']]; },
    desc: 'Szívritmus-variabilitás: mennyire változik a szívverések közötti idő. A magasabb érték kipihentebb, jobban regenerálódott idegrendszert jelez. Emberenként nagyon eltér, ezért a saját 30 napos átlagodhoz mérjük, nem a korod szerinti táblázathoz.'
  },
  azm: {
    label: 'Aktív zónaperc', short: 'Zónaperc', unit: 'p', fmt: (v) => hu(v), axis: (v) => hu(v),
    rule: (v) => band3(v, 22, 11),
    bands: () => [[0, 11, 'bad'], [11, 22, 'mid'], [22, 1e4, 'good']],
    ranges: () => [['good', 'napi 22 perc felett (heti 150)'], ['mid', '11–21 perc'], ['bad', '11 perc alatt']],
    desc: 'Azok a percek, amikor a pulzusod a zsírégető vagy magasabb zónában volt. A kardió és csúcs zónában töltött percek duplán számítanak. Az egészségügyi ajánlás heti 150 perc, ez napi kb. 22.'
  },
  cal: {
    label: 'Kalória', unit: 'kcal', fmt: (v) => hu(v), axis: (v) => hu(v / 1000, 1) + 'e',
    rule: (v, c) => { const b = bmrOf(c.profile, c.lastWeight); return b ? band3(v, b * 1.45, b * 1.25) : 'none'; },
    bands: (c) => { const b = bmrOf(c.profile, c.lastWeight); return b ? [[0, b * 1.25, 'bad'], [b * 1.25, b * 1.45, 'mid'], [b * 1.45, 1e5, 'good']] : []; },
    ranges: (c) => { const b = bmrOf(c.profile, c.lastWeight); return b ? [['good', hu(b * 1.45) + ' kcal felett'], ['mid', hu(b * 1.25) + '–' + hu(b * 1.45) + ' kcal'], ['bad', hu(b * 1.25) + ' kcal alatt (nagyon kevés mozgás)']] : [['none', 'Add meg a korod, magasságod és súlyod a Beállításokban']]; },
    desc: 'Az egész nap alatt elégetett energia: az alapanyagcsere (amit nyugalomban is elhasználsz) plusz a mozgás. Az értékelés azt nézi, mennyivel több az alapanyagcserédnél, vagyis mennyit mozogtál.'
  },
  activeCal: {
    label: 'Aktív kalória', unit: 'kcal', fmt: (v) => hu(v), axis: (v) => hu(v),
    rule: (v) => band3(v, 400, 200),
    bands: () => [[0, 200, 'bad'], [200, 400, 'mid'], [400, 1e4, 'good']],
    ranges: () => [['good', '400 kcal felett'], ['mid', '200–400 kcal'], ['bad', '200 kcal alatt']],
    desc: 'Csak a mozgással elégetett energia, az alapanyagcsere nélkül.'
  },
  distance: {
    label: 'Távolság', unit: 'km', fmt: (v) => hu(v, 1), axis: (v) => hu(v, 1),
    rule: (v) => band3(v, 7, 5),
    bands: () => [[0, 5, 'bad'], [5, 7, 'mid'], [7, 1e3, 'good']],
    ranges: () => [['good', '7 km felett'], ['mid', '5–7 km'], ['bad', '5 km alatt']],
    desc: 'A lépéseidből és edzéseidből számolt megtett távolság.'
  },
  floors: {
    label: 'Emelet', unit: '', fmt: (v) => hu(v), axis: (v) => hu(v),
    rule: (v) => band3(v, 10, 5),
    bands: () => [[0, 5, 'bad'], [5, 10, 'mid'], [10, 1e3, 'good']],
    ranges: () => [['good', '10 emelet felett'], ['mid', '5–9'], ['bad', '5 alatt']],
    desc: 'Hány emeletnyi (kb. 3 méter) szintkülönbséget mentél fel a nap során.'
  },
  spo2: {
    label: 'Véroxigén', unit: '%', fmt: (v) => hu(v, 0), axis: (v) => hu(v, 0),
    rule: (v) => band3(v, 95, 92),
    bands: () => [[0, 92, 'bad'], [92, 95, 'mid'], [95, 101, 'good']],
    ranges: () => [['good', '95–100%'], ['mid', '92–94%'], ['bad', '92% alatt']],
    desc: 'A vér oxigéntelítettsége alvás közben átlagolva. Egészséges embernél 95–100%. Ha rendszeresen alacsonyabb, az légzési zavarra (pl. alvási apnoé) utalhat, érdemes orvossal megbeszélni.'
  },
  resp: {
    label: 'Légzésszám', unit: '/perc', fmt: (v) => hu(v, 1), axis: (v) => hu(v, 1),
    rule: (v) => v == null ? 'none' : v >= 12 && v <= 20 ? 'good' : v >= 10 && v <= 24 ? 'mid' : 'bad',
    bands: () => [[0, 10, 'bad'], [10, 12, 'mid'], [12, 20, 'good'], [20, 24, 'mid'], [24, 60, 'bad']],
    ranges: () => [['good', '12–20 / perc'], ['mid', '10–12 vagy 20–24'], ['bad', '10 alatt vagy 24 felett']],
    desc: 'Percenkénti levegővételek száma alvás közben. Felnőtteknél 12–20 a megszokott. Ha a saját szokásos értékedhez képest hirtelen megemelkedik, az gyakran betegség korai jele.'
  },
  temp: {
    label: 'Bőrhő-eltérés', short: 'Bőrhő', unit: '°C', fmt: (v) => signed(v, 1), axis: (v) => signed(v, 1),
    rule: (v) => v == null ? 'none' : Math.abs(v) <= 0.5 ? 'good' : Math.abs(v) <= 1 ? 'mid' : 'bad',
    bands: () => [[-5, -1, 'bad'], [-1, -0.5, 'mid'], [-0.5, 0.5, 'good'], [0.5, 1, 'mid'], [1, 5, 'bad']],
    ranges: () => [['good', '±0,5 °C-on belül'], ['mid', '0,5–1 °C eltérés'], ['bad', '1 °C-nál nagyobb eltérés']],
    desc: 'Az éjszakai bőrhőmérséklet eltérése a saját alapértékedtől. Nem a testhőmérséklet, hanem a változás a lényeg: a tartós emelkedés lázra, betegségre vagy erős terhelésre utalhat.'
  },
  weight: {
    label: 'Testsúly', unit: 'kg', fmt: (v) => hu(v, 1), axis: (v) => hu(v, 1),
    rule: (v, c) => { const b = bmiOf(c.profile, v); if (!b) return 'none'; return b >= 18.5 && b < 25 ? 'good' : b >= 17 && b < 30 ? 'mid' : 'bad'; },
    bands: (c) => { const h = c.profile && c.profile.height; if (!h) return []; const k = Math.pow(h / 100, 2); return [[0, 17 * k, 'bad'], [17 * k, 18.5 * k, 'mid'], [18.5 * k, 25 * k, 'good'], [25 * k, 30 * k, 'mid'], [30 * k, 500, 'bad']]; },
    ranges: (c) => { const h = c.profile && c.profile.height; if (!h) return [['none', 'Add meg a magasságod a Beállításokban']]; const k = Math.pow(h / 100, 2); return [['good', hu(18.5 * k, 1) + '–' + hu(25 * k, 1) + ' kg (BMI 18,5–25)'], ['mid', hu(25 * k, 1) + '–' + hu(30 * k, 1) + ' kg (BMI 25–30)'], ['bad', hu(30 * k, 1) + ' kg felett (BMI 30+)']]; },
    desc: 'A Google Health appban rögzített vagy okosmérlegről érkező testsúly. Az értékelés a testtömegindexen (BMI) alapul, ami az izmos testalkatot nem veszi figyelembe, ezért csak tájékoztató.'
  },
  vo2: {
    label: 'VO2 max', unit: '', fmt: (v) => hu(v, 0), axis: (v) => hu(v, 0),
    rule: (v, c) => { const l = vo2Limits(c.profile); return band3(v, l.good, l.mid); },
    bands: (c) => { const l = vo2Limits(c.profile); return [[0, l.mid, 'bad'], [l.mid, l.good, 'mid'], [l.good, 100, 'good']]; },
    ranges: (c) => { const l = vo2Limits(c.profile); return [['good', hu(l.good) + ' felett'], ['mid', hu(l.mid) + '–' + hu(l.good)], ['bad', hu(l.mid) + ' alatt']]; },
    desc: 'Kardiovaszkuláris fittség: mennyi oxigént tud hasznosítani a szervezeted terhelés alatt (ml/kg/perc). Az egyik legerősebb előrejelzője a hosszú távú egészségnek. A határok a korodhoz és nemedhez igazodnak.'
  },
  readiness: {
    label: 'Készenlét', unit: '', fmt: (v) => hu(v), axis: (v) => hu(v),
    rule: (v) => band3(v, 75, 55),
    bands: () => [[0, 55, 'bad'], [55, 75, 'mid'], [75, 101, 'good']],
    ranges: () => [['good', '75–100: mehet a kemény edzés'], ['mid', '55–74: inkább közepes terhelés'], ['bad', '55 alatt: pihenőnap ajánlott']],
    desc: 'Saját számítás: a HRV, a nyugalmi pulzus és az alvás eltérése a saját 30 napos átlagodtól. A Google Health app saját pontszáma nem érhető el az API-n keresztül, ezért itt átlátható módon újraszámoljuk.'
  }
};

const ALL_CARD_IDS = ['steps', 'sleepMin', 'rhr', 'azm', 'cal', 'hrv', 'readiness', 'distance', 'floors', 'spo2', 'resp', 'temp', 'weight', 'vo2', 'activeCal'];

function evalMetric(id, v, ctx) { const m = METRICS[id]; return m ? m.rule(v, ctx) : 'none'; }

/* Készenlét: 70 pontról indul, a saját átlagtól való eltérés mozgatja. */
function computeReadiness(day, base) {
  if (!day || !base.hrv || !base.rhr || day.hrv == null || day.rhr == null) return null;
  const hrvR = day.hrv / base.hrv;
  const rhrD = base.rhr - day.rhr;
  const sl = day.sleepMin != null ? day.sleepMin / Math.max(420, base.sleep || 420) : 1;
  const parts = {
    hrv: Math.round(80 * (hrvR - 1)),
    rhr: Math.round(2.5 * rhrD),
    sleep: Math.round(40 * (Math.min(sl, 1.15) - 1))
  };
  const score = Math.max(0, Math.min(100, 70 + parts.hrv + parts.rhr + parts.sleep));
  return { score, parts, hrvR, rhrD, sl };
}
