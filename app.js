(() => {
'use strict';

/* ================================================================
   Constants
   ================================================================ */
const SEED = window.SEED;
const STORE_KEY = 'cashflow-live:v1';
const CATS = {
  income: ['Salary', 'Interest', 'Dividend', 'Hedging', 'Others'],
  expense: ['Food', 'Cloths', 'Medical', 'Travel', 'Education', 'Rent', 'Others'],
};
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MON_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
let PALETTE = ['#7ee8a8','#d6ffe3','#3fb27f','#e7f58a','#8fd3ff','#ffb86b','#b59cff','#6ee7d1','#ff8c82','#94a3a0','#ffd166','#5eead4'];
const CAT_ICON = { Salary: '💼', Interest: '🏦', Dividend: '📈', Hedging: '🛡️', Others: '🧾',
  Food: '🍲', Cloths: '👕', Medical: '💊', Travel: '✈️', Education: '🎓', Rent: '🏠' };
const catIcon = c => CAT_ICON[c] || '•';
let INCOME_COLOR = '#7ee8a8';
let EXPENSE_COLOR = '#ff8c82';
const DAY = 86400000;

/* ---- theme (dark / light) ---- */
const THEME_KEY = 'cashflow-live:theme';
const THEMES = {
  dark: {
    income: '#7ee8a8', expense: '#ff8c82', meta: '#06130e',
    palette: ['#7ee8a8','#d6ffe3','#3fb27f','#e7f58a','#8fd3ff','#ffb86b','#b59cff','#6ee7d1','#ff8c82','#94a3a0','#ffd166','#5eead4'],
  },
  light: {
    income: '#0f9d63', expense: '#e5484d', meta: '#eef5f0',
    palette: ['#0f9d63','#14532d','#2dd4a3','#d4a017','#2563eb','#ea580c','#7c3aed','#0891b2','#dc2626','#64748b','#db2777','#ca8a04'],
  },
};
let theme = 'dark';
try { if (localStorage.getItem(THEME_KEY) === 'light') theme = 'light'; } catch (e) { /* keep default */ }
function applyTheme(t) {
  theme = t;
  document.documentElement.dataset.theme = t;
  INCOME_COLOR = THEMES[t].income;
  EXPENSE_COLOR = THEMES[t].expense;
  PALETTE = THEMES[t].palette;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEMES[t].meta);
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* ignore */ }
}

/* ================================================================
   Utilities
   ================================================================ */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const todayDate = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sum = arr => arr.reduce((a, b) => a + b, 0);
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

const inr = (n, dec = 0) => {
  const v = Number(n) || 0;
  return (v < 0 ? '−' : '') + '₹' + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
};
const compact = n => {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(a >= 1e8 ? 0 : 1) + 'Cr';
  if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(a >= 1e6 ? 0 : 1) + 'L';
  if (a >= 1e3) return s + '₹' + (a / 1e3).toFixed(0) + 'k';
  return s + '₹' + Math.round(a);
};
const short = n => { const a = Math.abs(n), s = n < 0 ? '−' : ''; if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(2) + ' Cr'; if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(2) + ' L'; return inr(n); };
const pct = (x, dec = 1) => (isFinite(x) ? (x * 100).toFixed(dec) + '%' : '—');
const fmtDate = s => { if (!s) return '—'; const d = parseISO(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const decimalsFor = n => (Number(n) % 1 ? 2 : 0);
const niceMax = v => {
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};

/* ================================================================
   Loan maths (mirrors the workbook: DATEDIF months + 5-day rule)
   ================================================================ */
function edate(d0, months) {
  const t = d0.getMonth() + months;
  const y = d0.getFullYear() + Math.floor(t / 12);
  const mo = ((t % 12) + 12) % 12;
  const last = new Date(y, mo + 1, 0).getDate();
  return new Date(y, mo, Math.min(d0.getDate(), last));
}
function monthsCharged(a, b) {
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) m -= 1;
  const anchor = edate(a, m);
  const days = Math.round((b - anchor) / DAY);
  return Math.max(0, m + (days >= 5 ? 1 : 0));
}
function loanInfo(L) {
  const closed = !!L.release;
  const end = closed ? parseISO(L.release) : todayDate();
  const months = monthsCharged(parseISO(L.given), end);
  return { closed, months, interest: L.capital * L.rate * months };
}
function loanSummary() {
  const s = { openCount: 0, openCapital: 0, monthlyInterest: 0, accruedOpen: 0, closedCount: 0, realised: 0 };
  for (const L of state.loans) {
    const I = loanInfo(L);
    if (I.closed) { s.closedCount++; s.realised += I.interest; }
    else { s.openCount++; s.openCapital += L.capital; s.monthlyInterest += L.capital * L.rate; s.accruedOpen += I.interest; }
  }
  return s;
}

/* ---- fixed deposits: interest is paid monthly on the anniversary of the given date ---- */
function fdEvents(F) {
  const a = parseISO(F.given);
  const end = F.release ? parseISO(F.release) : todayDate();
  const ev = [];
  for (let k = 1; k < 1200; k++) {
    const d = edate(a, k);
    if (d > end) break;
    ev.push(d);
  }
  return ev;
}
const ymKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
/* Interest falls due on the anniversary each month and counts as received only once you mark it.
   When a deposit is added (or an older save is opened), everything already due is treated as received. */
function ensureReceived(F) {
  if (!F.received) {
    F.received = {};
    fdEvents(F).forEach(d => { F.received[ymKey(d)] = true; });
  }
  return F;
}
function fdInfo(F, year) {
  const ev = fdEvents(F);
  const R = F.received || {};
  const perMonth = F.capital * F.rate;
  const got = ev.filter(d => R[ymKey(d)]);
  const inYear = ev.filter(d => d.getFullYear() === year);
  const recYear = inYear.filter(d => R[ymKey(d)]);
  const pending = ev.length - got.length;
  if (F.ticks) {   // count every month ticked in AHA, exactly as AHA does
    const keys = Object.keys(R);
    const ticked = keys.filter(k => +k.slice(0, 4) === year).map(k => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, 1));
    const due = ev.filter(d => !R[ymKey(d)]).length;
    return { closed: !!F.release, months: ev.length, perMonth, R, received: keys.length, pending: due, pendingAmt: due * perMonth,
      interest: perMonth * keys.length, inYear, recYear: ticked, interestYear: perMonth * ticked.length };
  }
  return {
    closed: !!F.release, months: ev.length, perMonth, R,
    received: got.length, pending, pendingAmt: pending * perMonth,
    interest: perMonth * got.length, inYear, recYear, interestYear: perMonth * recYear.length,
  };
}
function fdTotals(year) {
  const t = { openCount: 0, principal: 0, monthlyOpen: 0, interestYear: 0, interestAll: 0, pendingCount: 0, pendingAmt: 0 };
  for (const F of state.fds) {
    const I = fdInfo(F, year);
    if (!I.closed) { t.openCount++; t.principal += F.capital; t.monthlyOpen += I.perMonth; }
    t.interestYear += I.interestYear;
    t.interestAll += I.interest;
    t.pendingCount += I.pending;
    t.pendingAmt += I.pendingAmt;
  }
  return t;
}

/* ================================================================
   State & persistence
   ================================================================ */
function seedState() {
  const assets = {};
  SEED.months.forEach((mk, i) => {
    const row = {};
    SEED.assetNames.forEach(n => { const v = SEED.assets[n][i]; if (v != null) row[n] = v; });
    if (Object.keys(row).length) assets[mk] = row;
  });
  return {
    version: 1,
    tx: SEED.tx.map(t => ({ ...t })),
    assetNames: [...SEED.assetNames],
    assets,
    loans: SEED.loans.map((l, i) => ({
      id: 'S' + (i + 1), ref: l.loanNo || '', given: l.given, capital: l.capital, rate: l.rate, release: l.release || null,
    })),
    fds: SEED.fds.map(f => ensureReceived({ ...f })),
    gold: [],
    goldRate: { rate24: null, premium: 0, updated: null },
    stocks: [],
    stockPrices: {},
    land: [],
    retire: null,
    family: { on: false },
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.tx) && Array.isArray(s.loans) && s.assets && Array.isArray(s.assetNames)) {
        if (!Array.isArray(s.fds)) s.fds = SEED.fds.map(f => ({ ...f })); // migrate saves made before FDs existed
        s.fds.forEach(ensureReceived);
        if (!Array.isArray(s.gold)) s.gold = [];
        if (!s.goldRate) s.goldRate = { rate24: null, premium: 0, updated: null };
        if (!Array.isArray(s.stocks)) s.stocks = [];
        if (!s.stockPrices) s.stockPrices = {};
        if (!Array.isArray(s.land)) s.land = [];
        return s;
      }
    }
  } catch (e) { /* fall through to seed */ }
  return seedState();
}
let state = loadState();
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('Could not save: browser storage is full or blocked'); }
}

/* ================================================================
   UI state
   ================================================================ */
const ui = {
  view: 'dashboard',
  year: SEED.meta.year,
  period: 'ytd',            // 'ytd' | 'year' | '1'..'12'
  ledgerMonth: 'all',
  ledgerType: 'all',
  ledgerQuery: '',
  ledgerLimit: 150,
  loanFilter: 'all',
  loanQuery: '',
  monthSel: null,
  investTab: (() => { try { return localStorage.getItem('cashflow-pwa:invest') || 'fds'; } catch (e) { return 'fds'; } })(),
  up: { type: 'daily', year: SEED.meta.year, rows: null, fileName: '', sheet: '', replace: false },
};

function allYears() {
  const s = new Set([SEED.meta.year, new Date().getFullYear()]);
  state.tx.forEach(t => s.add(+t.date.slice(0, 4)));
  Object.keys(state.assets).forEach(k => s.add(+k.slice(0, 4)));
  return [...s].sort((a, b) => a - b);
}
function monthsForPeriod() {
  const now = new Date();
  let last = 12;
  if (ui.year === now.getFullYear()) last = now.getMonth() + 1;
  else if (ui.year > now.getFullYear()) last = 0;
  if (ui.period === 'ytd') return range(1, last);
  if (ui.period === 'year') return range(1, 12);
  return [Number(ui.period)];
}
function periodLabel() {
  if (ui.period === 'ytd') return `Year to date, ${ui.year}`;
  if (ui.period === 'year') return `Full year ${ui.year}`;
  return `${MON_LONG[Number(ui.period) - 1]} ${ui.year}`;
}

/* ================================================================
   Aggregations
   ================================================================ */
function monthlyTotals(year, type) {
  const out = Array(12).fill(0);
  for (const t of state.tx) {
    if (t.type === type && +t.date.slice(0, 4) === year) out[+t.date.slice(5, 7) - 1] += t.amount;
  }
  return out;
}
function categoryTotals(year, months, type) {
  const map = {};
  for (const t of state.tx) {
    if (t.type !== type || +t.date.slice(0, 4) !== year) continue;
    if (!months.includes(+t.date.slice(5, 7))) continue;
    map[t.cat] = (map[t.cat] || 0) + t.amount;
  }
  return Object.entries(map).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
}
const assetKeys = () => Object.keys(state.assets).sort();
const rowTotal = row => sum(Object.values(row));

/* ================================================================
   SVG charts (no external libraries, so they work offline)
   ================================================================ */
function svgBars(labels, series, { hl = null, h = 230, labelEvery = 1 } = {}) {
  const W = 440, H = h, pl = 46, pr = 8, pt = 10, pb = 26;
  const pw = W - pl - pr, ph = H - pt - pb;
  const max = niceMax(Math.max(1, ...series.flatMap(s => s.values)));
  let out = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, y = pt + ph - (ph * i) / 4;
    out += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/>`;
    out += `<text class="axis" x="${pl - 8}" y="${y + 4}" text-anchor="end">${compact(v)}</text>`;
  }
  const gw = pw / labels.length;
  const bw = Math.max(3, Math.min(16, gw * 0.3));
  const n = series.length;
  labels.forEach((lab, i) => {
    const cx = pl + gw * i + gw / 2;
    const dim = hl && !hl.includes(i);
    series.forEach((s, si) => {
      const v = s.values[i] || 0;
      if (v <= 0) return;
      const bh = (ph * v) / max;
      const x = cx + (si - (n - 1) / 2) * (bw + 2) - bw / 2;
      out += `<rect x="${x.toFixed(1)}" y="${(pt + ph - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${s.color}" opacity="${dim ? 0.28 : 1}"><title>${lab} · ${esc(s.name)}: ${inr(v)}</title></rect>`;
    });
    if (i % labelEvery === 0) out += `<text class="axis" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${lab}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${out}</svg>`;
}

function svgLine(labels, values, { h = 200 } = {}) {
  const pts = values.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return '<p class="muted">Record at least two months of balances to see a trend.</p>';
  const W = 440, H = h, pl = 50, pr = 14, pt = 14, pb = 26;
  const pw = W - pl - pr, ph = H - pt - pb;
  const vals = pts.map(p => p[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const padV = (hi - lo) * 0.12 || hi * 0.05;
  lo = Math.max(0, lo - padV);
  hi = hi + padV;
  const x = i => pl + (pw * i) / (labels.length - 1);
  const y = v => pt + ph - (ph * (v - lo)) / (hi - lo);
  let out = '';
  for (let k = 0; k <= 4; k++) {
    const v = lo + ((hi - lo) * k) / 4, yy = y(v);
    out += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${yy}" y2="${yy}"/>`;
    out += `<text class="axis" x="${pl - 8}" y="${yy + 4}" text-anchor="end">${compact(v)}</text>`;
  }
  const path = pts.map((p, j) => `${j ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1][0], first = pts[0][0];
  const area = `${path} L${x(last).toFixed(1)},${pt + ph} L${x(first).toFixed(1)},${pt + ph} Z`;
  out += `<path d="${area}" fill="url(#lineFill)"/><path d="${path}" class="line"/>`;
  if (pts.length <= 20) pts.forEach(p => {
    out += `<circle class="dotc" cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="4"><title>${esc(labels[p[0]])}: ${inr(p[1])}</title></circle>`;
  });
  labels.forEach((l, i) => {
    out += `<text class="axis" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart"><defs><linearGradient id="lineFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--accent)" stop-opacity=".28"/><stop offset="1" style="stop-color:var(--accent)" stop-opacity="0"/></linearGradient></defs>${out}</svg>`;
}

/* ---- monthly figures used by Monthly view and dashboard trends ---- */
function monthData(year) {
  const rows = range(1, 12).map(m => ({ m, inc: 0, exp: 0 }));
  for (const t of state.tx) {
    if (+t.date.slice(0, 4) !== year) continue;
    const r = rows[+t.date.slice(5, 7) - 1];
    if (t.type === 'income') r.inc += t.amount; else r.exp += t.amount;
  }
  rows.forEach(r => { r.net = r.inc - r.exp; r.rate = r.inc ? r.net / r.inc : null; });
  return rows;
}

/* top assets by size, stacked per month; the rest are grouped as "Others" */
function assetSeriesForYear(year) {
  const rows = range(1, 12).map(m => state.assets[`${year}-${pad(m)}`] || null);
  const peak = {};
  rows.forEach(r => r && Object.entries(r).forEach(([n, v]) => { peak[n] = Math.max(peak[n] || 0, v); }));
  const top = Object.entries(peak).sort((a, b) => b[1] - a[1]).slice(0, 5).map(e => e[0]);
  const series = top.map((n, i) => ({ name: n, color: PALETTE[i % PALETTE.length], values: rows.map(r => (r ? r[n] || 0 : 0)) }));
  const rest = rows.map(r => (r ? sum(Object.entries(r).filter(([n]) => !top.includes(n)).map(e => e[1])) : 0));
  if (rest.some(v => v > 0)) series.push({ name: 'Others', color: PALETTE[5 % PALETTE.length], values: rest });
  return series;
}

/* bars that can go below zero (P&L, savings rate) */
function svgSigned(labels, values, { h = 200, fmt = compact } = {}) {
  if (!values.some(v => v !== 0)) return '<p class="muted">No data for this year yet.</p>';
  const W = 440, H = h, pl = 50, pr = 8, pt = 10, pb = 26;
  const pw = W - pl - pr, ph = H - pt - pb;
  const hi0 = Math.max(0, ...values), lo0 = Math.min(0, ...values);
  const top = hi0 > 0 ? niceMax(hi0) : 0;
  const bot = lo0 < 0 ? -niceMax(-lo0) : 0;
  const span = top - bot || 1;
  const y = v => pt + (ph * (top - v)) / span;
  let out = '';
  for (let i = 0; i <= 4; i++) {
    const v = bot + (span * i) / 4, yy = y(v);
    out += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/>`;
    out += `<text class="axis" x="${pl - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`;
  }
  const zero = y(0);
  out += `<line class="zero" x1="${pl}" x2="${W - pr}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"/>`;
  const gw = pw / labels.length, bw = Math.max(5, Math.min(18, gw * 0.55));
  labels.forEach((lab, i) => {
    const v = values[i] || 0, cx = pl + gw * i + gw / 2;
    if (v !== 0) {
      const y1 = y(v), top_ = Math.min(y1, zero), hgt = Math.max(1.5, Math.abs(zero - y1));
      out += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top_.toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}" rx="3" fill="${v >= 0 ? INCOME_COLOR : EXPENSE_COLOR}"><title>${esc(lab)}: ${fmt(v)}</title></rect>`;
    }
    out += `<text class="axis" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(lab)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${out}</svg>`;
}

/* stacked bars (asset balances per month) */
function svgStacked(labels, series, { h = 220 } = {}) {
  const totals = labels.map((_, i) => sum(series.map(s => s.values[i] || 0)));
  if (!totals.some(v => v > 0)) return '<p class="muted">No balances recorded for this year yet.</p>';
  const W = 440, H = h, pl = 50, pr = 8, pt = 10, pb = 26;
  const pw = W - pl - pr, ph = H - pt - pb;
  const max = niceMax(Math.max(1, ...totals));
  let out = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, y = pt + ph - (ph * i) / 4;
    out += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/>`;
    out += `<text class="axis" x="${pl - 8}" y="${y + 4}" text-anchor="end">${compact(v)}</text>`;
  }
  const gw = pw / labels.length, bw = Math.max(8, Math.min(22, gw * 0.62));
  labels.forEach((lab, i) => {
    const cx = pl + gw * i + gw / 2;
    let y = pt + ph;
    series.forEach(s => {
      const v = s.values[i] || 0;
      if (v <= 0) return;
      const bh = (ph * v) / max;
      y -= bh;
      out += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${s.color}"><title>${esc(lab)} · ${esc(s.name)}: ${inr(v)}</title></rect>`;
    });
    out += `<text class="axis" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(lab)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Stacked bar chart">${out}</svg>`;
}

/* income sources -> total -> expenses and savings (flow diagram) */
function svgFlow(incItems, expItems, totalInc, totalExp) {
  const left = incItems.filter(i => i.value > 0).map(i => ({ ...i }));
  const right = expItems.filter(i => i.value > 0).map(i => ({ ...i }));
  if (!left.length && !right.length) return '<p class="muted">No data for this view.</p>';
  const net = totalInc - totalExp;
  if (net > 0.5) right.push({ label: 'Saved', value: net, color: INCOME_COLOR });
  if (net < -0.5) left.push({ label: 'From savings', value: -net, color: EXPENSE_COLOR });
  const total = Math.max(sum(left.map(i => i.value)), sum(right.map(i => i.value)));
  const W = 440, minH = 14, gap = 7, padY = 14, NW = 8, CX = 206;
  const rows = Math.max(left.length, right.length);
  const H = Math.max(240, rows * (minH + gap) + padY * 2 + 6);
  const avail = H - padY * 2;
  const fit = items => {
    let lo = 0, hi = avail / total;
    for (let n = 0; n < 30; n++) {
      const k = (lo + hi) / 2;
      const used = sum(items.map(i => Math.max(minH, i.value * k))) + gap * (items.length - 1);
      if (used <= avail) lo = k; else hi = k;
    }
    return lo;
  };
  const k = Math.min(fit(left), fit(right)) || avail / total;
  const layout = (items, x) => {
    const heights = items.map(i => Math.max(minH, i.value * k));
    const colH = sum(heights) + gap * (items.length - 1);
    let y = padY + (avail - colH) / 2;
    return items.map((it, i) => { const n = { ...it, x, y, h: heights[i] }; y += heights[i] + gap; return n; });
  };
  const L = layout(left, 112), R = layout(right, 300);
  const cH = total * k, cY = padY + (avail - cH) / 2;
  const band = (x0, y0, h0, x1, y1, h1, color) => {
    const xm = (x0 + x1) / 2;
    return `<path d="M${x0},${y0.toFixed(1)} C${xm},${y0.toFixed(1)} ${xm},${y1.toFixed(1)} ${x1},${y1.toFixed(1)} L${x1},${(y1 + h1).toFixed(1)} C${xm},${(y1 + h1).toFixed(1)} ${xm},${(y0 + h0).toFixed(1)} ${x0},${(y0 + h0).toFixed(1)} Z" fill="${color}" opacity=".32"/>`;
  };
  let out = '';
  let ly = cY;
  L.forEach(n => { const seg = n.value * k; out += band(n.x + NW, n.y, n.h, CX, ly, seg, n.color); ly += seg; });
  let ry = cY;
  R.forEach(n => { const seg = n.value * k; out += band(CX + NW, ry, seg, n.x, n.y, n.h, n.color); ry += seg; });
  out += `<rect x="${CX}" y="${cY.toFixed(1)}" width="${NW}" height="${cH.toFixed(1)}" rx="3" fill="var(--accent)"><title>Total: ${inr(total)}</title></rect>`;
  L.forEach(n => {
    out += `<rect x="${n.x}" y="${n.y.toFixed(1)}" width="${NW}" height="${n.h.toFixed(1)}" rx="3" fill="${n.color}"><title>${esc(n.label)}: ${inr(n.value)}</title></rect>`;
    out += `<text class="flow" x="${n.x - 6}" y="${(n.y + n.h / 2 + 4).toFixed(1)}" text-anchor="end">${esc(n.label)} · ${compact(n.value)}</text>`;
  });
  R.forEach(n => {
    out += `<rect x="${n.x}" y="${n.y.toFixed(1)}" width="${NW}" height="${n.h.toFixed(1)}" rx="3" fill="${n.color}"><title>${esc(n.label)}: ${inr(n.value)}</title></rect>`;
    out += `<text class="flow" x="${n.x + NW + 6}" y="${(n.y + n.h / 2 + 4).toFixed(1)}">${esc(n.label)} · ${compact(n.value)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Income and expense flow">${out}</svg>`;
}

function svgDonut(items) {
  const total = sum(items.map(i => i.value));
  if (!total) return '<p class="muted">No data for this view.</p>';
  const r = 70, C = 2 * Math.PI * r;
  let off = 0, circles = '';
  items.forEach(it => {
    const len = (C * it.value) / total;
    circles += `<circle r="${r}" cx="90" cy="90" fill="none" stroke="${it.color}" stroke-width="24" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 90 90)"><title>${esc(it.label)}: ${inr(it.value)}</title></circle>`;
    off += len;
  });
  return `<svg class="donut" viewBox="0 0 180 180" role="img" aria-label="Breakdown chart">${circles}<text class="donut-c1" x="90" y="88" text-anchor="middle">${compact(total)}</text><text class="donut-c2" x="90" y="106" text-anchor="middle">total</text></svg>`;
}

function legendHTML(items, total) {
  return `<ul class="legend">${items.map(it => `
    <li><span class="sw" style="background:${it.color}"></span><span class="lbl">${esc(it.label)}</span>
    <span class="val">${total ? pct(it.value / total, 0) : ''}</span><b>${inr(it.value)}</b></li>`).join('')}</ul>`;
}

function hbarsHTML(items, color) {
  const max = Math.max(1, ...items.map(i => i.value));
  if (!items.length) return '<p class="muted">No income recorded in this view.</p>';
  return items.map(i => `
    <div class="hbar">
      <div class="hbar-top"><span>${esc(i.label)}</span><b>${inr(i.value)}</b></div>
      <div class="hbar-track"><div style="width:${((i.value / max) * 100).toFixed(1)}%;background:${color}"></div></div>
    </div>`).join('');
}

const kpiLink = (label, value, sub, cls, nav, tab) =>
  `<button class="kpi tap" data-nav="${nav}"${tab ? ` data-invest="${tab}"` : ''}><span>${esc(label)}</span><strong class="${cls}">${value}</strong><small>${sub}</small></button>`;
const kpi = (label, value, sub, cls = '') =>
  `<div class="kpi"><span>${esc(label)}</span><strong class="${cls}">${value}</strong><small>${esc(sub)}</small></div>`;

/* ================================================================
   Views
   ================================================================ */
/* where this year's change in net worth came from, and what pulled it down */
function nwBridgeCard() {
  const y = ui.year;
  const tx = state.tx.filter(t => +t.date.slice(0, 4) === y);
  const keys = assetKeys().filter(k => +k.slice(0, 4) === y);
  if (!tx.length && keys.length < 2) return '';
  const add = (map, k, v) => { map[k] = (map[k] || 0) + v; };
  const inc = {}, exp = {};
  tx.forEach(t => add(t.type === 'income' ? inc : exp, t.cat, t.amount));
  const tIn = sum(Object.values(inc)), tOut = sum(Object.values(exp));
  const li = (label, v, sign) => `<li><span>${esc(label)}</span><span class="${sign > 0 ? 'pos' : sign < 0 ? 'neg' : ''}">${sign > 0 ? '+' : sign < 0 ? '−' : ''}${inr(Math.abs(v))}</span></li>`;
  const sorted = m => Object.entries(m).sort((a, b) => b[1] - a[1]);
  const lastTx = tx.map(t => t.date.slice(0, 7)).sort().pop();

  let bridge = '';
  if (keys.length >= 2) {
    const first = keys[0], last = keys[keys.length - 1];
    const A = state.assets[first], Z = state.assets[last];
    const start = rowTotal(A), end = rowTotal(Z);
    const saved = sum(tx.filter(t => { const m = t.date.slice(0, 7); return m > first && m <= last; }).map(t => (t.type === 'income' ? t.amount : -t.amount)));
    const moves = [...new Set([...Object.keys(A), ...Object.keys(Z)])].map(n => ({ n, fresh: A[n] == null, d: (Z[n] || 0) - (A[n] || 0) }));
    const fresh = moves.filter(m => m.fresh && m.d);
    const up = moves.filter(m => !m.fresh && m.d > 0).sort((a, b) => b.d - a.d);
    const TRANSFERS = ['USD', 'Cash/INR', 'Amazon Pay'];   // money moved to another account, not lost
    const down = moves.filter(m => !m.fresh && m.d < 0 && !TRANSFERS.includes(m.n)).sort((a, b) => a.d - b.d);
    const freshSum = sum(fresh.map(m => m.d));
    const other = end - start - saved - freshSum;
    bridge = `
      <div class="sub" style="margin:16px 0 4px">How net worth moved · ${monthShort(first, true)} to ${monthShort(last, true)}</div>
      <ul class="kv">
        <li><span>Net worth in ${monthShort(first, true)}</span><span>${inr(start)}</span></li>
        ${li('Added: what you saved', saved, Math.sign(saved))}
        ${li(other >= 0 ? 'Added: other balance changes' : 'Reduced: other balance changes', other, Math.sign(other))}
        ${fresh.length ? li(`First recorded after ${monthShort(first)}: ${fresh.map(m => m.n).join(', ')}`, freshSum, Math.sign(freshSum)) : ''}
        <li><span><b>Net worth in ${monthShort(last, true)}</b></span><span><b>${inr(end)}</b></span></li>
      </ul>
      ${fresh.length ? `<div class="risk warn"><span>⚠️</span><div>${esc(fresh.map(m => m.n).join(', '))} had no balance in ${monthShort(first)}. If you already had it then, it is not growth: the like-for-like change is <b>${plText(end - freshSum - start)}</b>, not ${plText(end - start)}.</div></div>` : ''}
      <div class="sub" style="margin:16px 0 4px">What reduced net worth</div>
      <ul class="kv">${down.map(m => li(m.n, m.d, -1)).join('') || '<li><span>No balance fell</span><span></span></li>'}${li('Expenses (already taken out of savings)', tOut, -1)}</ul>
      <div class="sub" style="margin:16px 0 4px">Balances that rose</div>
      <ul class="kv">${up.map(m => li(m.n, m.d, 1)).join('') || '<li><span>None</span><span></span></li>'}</ul>
      <p class="note" style="margin:0">USD / Cash-INR and Amazon Pay are not listed as reductions, because their money is transferred to other accounts. A balance change mixes price moves with money you put in or took out. Only rupee balances are recorded, so a fall in stock or gold cannot be split into the two.</p>`;
  }
  return `
    <section class="card">
      <div class="card-head"><h2>What changed your net worth</h2><span class="muted">${y}</span></div>
      <div class="sub" style="margin:0 0 4px">Money in and out${lastTx ? ` · entries up to ${MON[+lastTx.slice(5, 7) - 1]}` : ''}</div>
      <ul class="kv">
        ${sorted(inc).map(([k, v]) => li(k, v, 1)).join('')}
        <li><span><b>Total money in</b></span><span class="pos"><b>${inr(tIn)}</b></span></li>
        ${li('Total spent', tOut, -1)}
        <li><span><b>Saved</b></span><span><b>${inr(tIn - tOut)}</b></span></li>
      </ul>
      ${bridge}
    </section>`;
}

function viewDashboard() {
  const y = ui.year, months = monthsForPeriod();
  const inc = monthlyTotals(y, 'income'), exp = monthlyTotals(y, 'expense');
  const pInc = sum(months.map(m => inc[m - 1]));
  const pExp = sum(months.map(m => exp[m - 1]));
  const net = pInc - pExp;
  const rate = pInc ? net / pInc : 0;

  const keys = assetKeys();
  const lastKey = keys[keys.length - 1];
  const nw = lastKey ? rowTotal(state.assets[lastKey]) : 0;
  const nwStart = keys.length ? rowTotal(state.assets[keys[0]]) : 0;
  const nwChange = keys.length > 1 ? nw - nwStart : null;

  const incCats = categoryTotals(y, months, 'income');
  const expCats = categoryTotals(y, months, 'expense');
  const active = months.filter(m => inc[m - 1] || exp[m - 1]);
  const avgExp = active.length ? pExp / active.length : 0;
  const best = months.filter(m => inc[m - 1]).map(m => ({ m, net: inc[m - 1] - exp[m - 1] })).sort((a, b) => b.net - a.net)[0];
  const ls = loanSummary();
  const fd = fdTotals(y);

  const recent = state.tx.filter(t => +t.date.slice(0, 4) === y)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  const insights = [];
  if (pInc) insights.push(`Saved <b class="${net >= 0 ? 'pos' : 'neg'}">${inr(net)}</b> (${pct(rate)} of income) in ${esc(periodLabel().toLowerCase())}.`);
  if (active.length) insights.push(`Average monthly spend across ${active.length} active month${active.length > 1 ? 's' : ''}: <b>${inr(avgExp)}</b>.`);
  if (expCats.length && pExp) insights.push(`Biggest expense is <b>${esc(expCats[0].label)}</b>, ${pct(expCats[0].value / pExp, 0)} of spending.`);
  if (best) insights.push(`Best savings month: <b>${MON_LONG[best.m - 1]}</b> with ${inr(best.net)} saved.`);
  if (nwChange != null) {
    const up = nwChange >= 0;
    insights.push(`<div>Net worth is ${up ? 'up' : 'down'} <b>${inr(Math.abs(nwChange))}</b> since ${fmtDate(keys[0] + '-01')}.<br><span class="${up ? 'pos' : 'neg'}" style="font-weight:650">${up ? '▲' : '▼'} ${nwStart ? pct(Math.abs(nwChange / nwStart), 1) : '—'}</span> <span class="muted">${up ? 'growth' : 'decline'} on ${MON[+keys[0].slice(5, 7) - 1]} balance</span></div>`);
  }
  if (ls.openCount) insights.push(`Open gold loans earn about <b>${inr(ls.monthlyInterest)}</b> a month in interest.`);
  if (fd.openCount) insights.push(`Open fixed deposits pay about <b>${inr(fd.monthlyOpen)}</b> a month.`);

  const mrows = monthData(y);

  /* --- tiles under the hero --- */
  const openFDs = state.fds.filter(f => !f.release);
  const fdMonthly = sum(openFDs.map(f => f.capital * f.rate));
  const fdEarned = sum(openFDs.map(f => fdInfo(f, y).interest));
  const fdPending = sum(openFDs.map(f => fdInfo(f, y).pending));
  const loanS = loanSummary();
  const landRows = landSeries();
  const landLast = landRows[landRows.length - 1];
  const landPrev = landRows[landRows.length - 2];
  let savedM = null;
  const nowD = new Date();
  if (/^\d+$/.test(ui.period)) savedM = Number(ui.period);
  else if (y === nowD.getFullYear() && (mrows[nowD.getMonth()].inc || mrows[nowD.getMonth()].exp)) savedM = nowD.getMonth() + 1;
  else { const withData = mrows.filter(r => r.inc || r.exp); if (withData.length) savedM = withData[withData.length - 1].m; }
  const savedRow = savedM ? mrows[savedM - 1] : null;
  const landSub = !landLast ? 'Add land in Invest'
    : landPrev && landLast.pct != null
      ? `<span class="${landLast.change >= 0 ? 'pos' : 'neg'}">${plText(landLast.change)} (${signedPct(landLast.pct)})</span> vs ${monthShort(landPrev.mk)}`
      : `As of ${monthLong(landLast.mk)} · needs a second month to compare`;
  const tiles = `
    <section class="stats" aria-label="Investments and savings">
      ${kpiLink('FD interest · open', inr(fdMonthly), `${openFDs.length} open · ${inr(fdEarned)} received${fdPending ? ` · <span class="neg">${fdPending} pending</span>` : ''}`, 'pos', 'invest', 'fds')}
      ${kpiLink('Loan interest · open', inr(loanS.monthlyInterest), `${loanS.openCount} open · ${inr(loanS.accruedOpen)} accrued`, 'pos', 'invest', 'loans')}
      ${kpiLink('Land value now', landLast ? inr(landLast.value) : '—', landSub, '', 'invest', 'land')}
      ${kpiLink(savedRow ? `Saved · ${MON_LONG[savedM - 1]}` : 'Saved this month', savedRow ? inr(savedRow.net) : '—', savedRow ? `${savedRow.rate == null ? 'No income recorded' : pct(savedRow.rate, 0) + ' of income'}` : 'No entries yet', savedRow ? (savedRow.net >= 0 ? 'pos' : 'neg') : '', 'ledger', '')}
    </section>
`;
  const plVals = mrows.map(r => r.net);
  const rateVals = mrows.map(r => (r.rate == null ? 0 : r.rate * 100));
  const assetSeries = assetSeriesForYear(y);
  const flowInc = incCats.map((c, i) => ({ ...c, color: PALETTE[i % PALETTE.length] }));
  const flowExp = expCats.map((c, i) => ({ ...c, color: PALETTE[(i + 3) % PALETTE.length] }));
  const nwPrev = keys.length > 1 ? rowTotal(state.assets[keys[keys.length - 2]]) : null;
  const nwDelta = nwPrev != null ? nw - nwPrev : null;
  const periodChips = [['ytd', 'Year to date'], ['year', 'Full year'],
    ...range(1, 12).map(m => [String(m), MON[m - 1]])]
    .map(([v, l]) => `<button class="chip" data-set="period" data-value="${v}" aria-pressed="${ui.period === v}">${l}</button>`).join('');

  return `
    <div class="hscroll" role="group" aria-label="Period">${periodChips}</div>
    ${installBanner()}

    <section class="hero">
      <div class="hero-top">
        <span class="hero-label">Net worth</span>
        ${nwDelta != null ? `<span class="hero-pill" title="Change from the previous month">${nwDelta >= 0 ? '▲' : '▼'} ${short(Math.abs(nwDelta))} vs ${MON[+keys[keys.length - 2].slice(5, 7) - 1]}</span>` : ''}
      </div>
      <div class="hero-amt">${lastKey ? inr(nw) : '—'}</div>
      <div class="hero-sub">${lastKey ? `As of ${MON_LONG[+lastKey.slice(5, 7) - 1]} · ${Object.keys(state.assets[lastKey]).length} assets` : 'Record balances to see net worth'}</div>
      <div class="hero-stats">
        <div title="${inr(pInc)}"><span>Income</span><b>${short(pInc)}</b></div>
        <div title="${inr(pExp)}"><span>Expenses</span><b>${short(pExp)}</b></div>
        <div title="${inr(net)}"><span>Saved · ${pct(rate, 0)}</span><b>${short(net)}</b></div>
      </div>
    </section>
    <p class="note" style="margin-top:-4px">Income, expenses and savings for ${esc(periodLabel().toLowerCase())}.</p>
    ${tiles}
    ${nwBridgeCard()}
    ${growthBanner()}
    ${retireBanner()}

    <section class="card">
      <div class="card-head"><h2>Income vs expenses</h2><span class="muted">${y}</span></div>
      ${svgBars(MON, [
        { name: 'Income', values: inc, color: INCOME_COLOR },
        { name: 'Expenses', values: exp, color: EXPENSE_COLOR },
      ], { hl: months.map(m => m - 1) })}
      <div class="legend-inline">
        <span><i style="background:${INCOME_COLOR}"></i>Income</span>
        <span><i style="background:${EXPENSE_COLOR}"></i>Expenses</span>
      </div>
    </section>

    <section class="grid2">
      <div class="card">
        <h2>Where the money goes</h2>
        ${pExp ? `<div class="donut-wrap">${svgDonut(expCats.map((c, i) => ({ ...c, color: PALETTE[i % PALETTE.length] })))}
          ${legendHTML(expCats.map((c, i) => ({ ...c, color: PALETTE[i % PALETTE.length] })), pExp)}</div>`
          : '<p class="muted">No expenses in this view.</p>'}
      </div>
      <div class="card">
        <h2>Income sources</h2>
        ${hbarsHTML(incCats, INCOME_COLOR)}
      </div>
    </section>

    <section class="card" style="margin-top:14px">
      <div class="card-head"><h2>Net worth</h2><span class="muted">${keys.length ? keys.length + ' snapshot' + (keys.length > 1 ? 's' : '') : ''}</span></div>
      ${svgLine(keys.map(k => MON[+k.slice(5, 7) - 1]), keys.map(k => rowTotal(state.assets[k])))}
    </section>

    <section class="card">
      <div class="card-head"><h2>Monthly P&amp;L trend</h2><span class="muted">${y}</span></div>
      ${svgSigned(MON, plVals)}
    </section>

    <section class="card">
      <div class="card-head"><h2>Savings rate by month</h2><span class="muted">${y}</span></div>
      ${svgSigned(MON, rateVals, { fmt: v => Math.round(v) + '%' })}
    </section>

    <section class="card">
      <div class="card-head"><h2>Monthly asset trend</h2><span class="muted">${y}</span></div>
      ${svgStacked(MON, assetSeries)}
      <div class="legend-inline" style="flex-wrap:wrap">${assetSeries.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Income &amp; expense flow</h2><span class="muted">${esc(periodLabel())}</span></div>
      ${svgFlow(flowInc, flowExp, pInc, pExp)}
    </section>

    <section class="card">
      <h2>Insights</h2>
      ${insights.length ? `<ul class="insights">${insights.map(i => `<li><div>${i}</div></li>`).join('')}</ul>` : '<p class="muted">Add a few transactions to see insights.</p>'}
    </section>

    <section class="card">
      <div class="card-head"><h2>Recent activity</h2><button class="link" data-nav="ledger">See all</button></div>
      ${recent.length ? `<div class="day">${recent.map(t => txRowHTML(t, true)).join('')}</div>` : '<p class="muted">No transactions yet.</p>'}
    </section>`;
}

function viewLedger() {
  return `
    <div class="toolbar">
      <select data-bind="ledgerMonth" aria-label="Month">
        <option value="all">All months</option>
        ${range(1, 12).map(m => `<option value="${m}" ${ui.ledgerMonth === String(m) ? 'selected' : ''}>${MON_LONG[m - 1]}</option>`).join('')}
      </select>
      <select data-bind="ledgerType" aria-label="Type">
        <option value="all" ${ui.ledgerType === 'all' ? 'selected' : ''}>All entries</option>
        <option value="income" ${ui.ledgerType === 'income' ? 'selected' : ''}>Income only</option>
        <option value="expense" ${ui.ledgerType === 'expense' ? 'selected' : ''}>Expenses only</option>
      </select>
      <input type="search" data-input="ledgerQuery" placeholder="Search category or note" value="${esc(ui.ledgerQuery)}" aria-label="Search">
    </div>
    <div class="toolrow" style="margin-top:0"><button class="ghost" data-act="dayEntry">+ Day entry</button><button class="ghost" data-act="downloadDaily">⬇ Download</button></div>
    <div class="summary" id="ledgerSummary"></div>
    <div id="ledgerList"></div>
    <p class="note">Entries come from AHA. Add or edit them there.</p>`;
}

function filteredTx() {
  const q = ui.ledgerQuery.trim().toLowerCase();
  return state.tx
    .filter(t => {
      if (+t.date.slice(0, 4) !== ui.year) return false;
      if (ui.ledgerMonth !== 'all' && +t.date.slice(5, 7) !== Number(ui.ledgerMonth)) return false;
      if (ui.ledgerType !== 'all' && t.type !== ui.ledgerType) return false;
      if (q && !`${t.cat} ${t.note} ${t.amount}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : -1));
}

function renderLedgerList() {
  const list = filteredTx();
  const shown = list.slice(0, ui.ledgerLimit);
  let inc = 0, exp = 0;
  list.forEach(t => (t.type === 'income' ? (inc += t.amount) : (exp += t.amount)));
  const summary = $('#ledgerSummary');
  if (summary) summary.innerHTML = `
    <span>${list.length} entr${list.length === 1 ? 'y' : 'ies'}</span>
    <span>In <b class="pos">${inr(inc)}</b></span>
    <span>Out <b class="neg">${inr(exp)}</b></span>
    <span>Net <b class="${inc - exp >= 0 ? 'pos' : 'neg'}">${inr(inc - exp)}</b></span>`;

  let html = '', cur = null;
  for (const t of shown) {
    if (t.date !== cur) {
      if (cur !== null) html += '</div>';
      cur = t.date;
      html += `<div class="day"><div class="day-head">${fmtDate(t.date)}</div>`;
    }
    html += txRowHTML(t);
  }
  if (cur !== null) html += '</div>';
  if (list.length > shown.length) html += `<button class="more" data-act="more">Show more (${list.length - shown.length} left)</button>`;
  if (!list.length) html = '<div class="empty">No entries match these filters.</div>';
  const el = $('#ledgerList');
  if (el) el.innerHTML = html;
}

function txRowHTML(t, showDate = false) {
  return `
    <button class="row" data-tx="${esc(t.id)}">
      <span class="badge ${t.type}" aria-hidden="true">${catIcon(t.cat)}</span>
      <span class="row-main"><b>${esc(t.cat)}</b>${t.note ? `<small>${esc(t.note)}</small>` : (showDate ? `<small>${fmtDate(t.date)}</small>` : '')}</span>
      <span class="amt ${t.type}">${t.type === 'income' ? '+' : '−'}${inr(t.amount, decimalsFor(t.amount))}</span>
    </button>`;
}

function viewAssets() {
  const keys = assetKeys();
  if (!keys.length) {
    return `<div class="card empty">No balances recorded yet.</div>
      <button class="primary" data-act="recordAssets">Record balances</button>`;
  }
  /* month picker like AHA: defaults to the newest month with balances in the chosen year */
  const inYear = keys.filter(k => +k.slice(0, 4) === ui.year);
  const sel = Number(ui.assetMonth) || (inYear.length ? +inYear[inYear.length - 1].slice(5, 7) : new Date().getMonth() + 1);
  ui.assetMonth = String(sel);
  const latest = `${ui.year}-${pad(sel)}`;
  const has = !!state.assets[latest];
  const prev = keys.filter(k => k < latest).pop();
  const chips = MON.map((m, i) => `<button class="chip${state.assets[`${ui.year}-${pad(i + 1)}`] ? '' : ' nodata'}" data-set="assetMonth" data-value="${i + 1}" aria-pressed="${sel === i + 1}">${m}</button>`).join('');
  const picker = `<div class="hscroll" role="group" aria-label="Month">${chips}</div>`;
  const row = state.assets[latest] || {}, prow = prev ? state.assets[prev] : null;
  const total = rowTotal(row);
  const prevTotal = prow ? rowTotal(prow) : null;
  const items = Object.keys(row)
    .map(n => ({ label: n, value: row[n], prev: prow ? prow[n] : undefined }))
    .sort((a, b) => b.value - a.value);
  const colored = items.map((it, i) => ({ ...it, color: PALETTE[i % PALETTE.length] }));
  const tableRows = colored.map(it => {
    const ch = it.prev != null ? it.value - it.prev : null;
    const chp = it.prev ? ch / it.prev : null;
    return `<tr>
      <td><span class="sw" style="display:inline-block;background:${it.color};margin-right:8px;vertical-align:middle"></span>${esc(it.label)}</td>
      <td>${inr(it.value)}</td>
      <td>${pct(it.value / total, 1)}</td>
      <td class="${ch == null ? 'muted' : ch >= 0 ? 'pos' : 'neg'}">${ch == null ? '—' : (ch >= 0 ? '+' : '−') + inr(Math.abs(ch))}</td>
    </tr>`;
  }).join('');
  const labels = keys.map(k => MON[+k.slice(5, 7) - 1]);
  const values = keys.map(k => rowTotal(state.assets[k]));

  if (!has) {
    return `${picker}
      <div class="card empty">No balances recorded for ${MON_LONG[sel - 1]} ${ui.year}.</div>
      <button class="primary" data-act="recordAssets">Record balances</button>`;
  }
  return `
    ${picker}
    ${growthBanner()}
    <section class="kpis" style="grid-template-columns:1fr">
      ${kpi('Net worth', inr(total), `As of ${MON_LONG[+latest.slice(5, 7) - 1]} ${latest.slice(0, 4)}${prevTotal != null ? ` · ${total - prevTotal >= 0 ? '+' : '−'}${inr(Math.abs(total - prevTotal))} vs ${MON[+prev.slice(5, 7) - 1]}` : ''}`)}
    </section>

    <section class="card">
      <div class="card-head"><h2>Net worth trend</h2></div>
      ${svgLine(labels, values)}
    </section>

    <section class="card">
      <div class="card-head"><h2>Balance by asset</h2><span class="muted">${ui.year}</span></div>
      ${svgStacked(MON, assetSeriesForYear(ui.year))}
      <div class="legend-inline" style="flex-wrap:wrap">${assetSeriesForYear(ui.year).map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>
    </section>

    <section class="grid2">
      <div class="card">
        <h2>Composition</h2>
        <div class="donut-wrap">${svgDonut(colored)}${legendHTML(colored, total)}</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Holdings</h2><button class="ghost" data-act="recordAssets">Record balances</button></div>
        <div class="scroll">
          <table class="tbl">
            <thead><tr><th>Asset</th><th>Value</th><th>Share</th><th>vs prev</th></tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      </div>
    </section>
    <p class="note">Values are the month-end balances saved in AHA. Gold Loan counts the capital you have lent out.</p>`;
}

function loanListParts() {
  const filter = ui.loanFilter;
  const tokens = ui.loanQuery.trim().toLowerCase().replace(/[₹,]/g, '').split(/\s+/).filter(Boolean);
  const all = state.loans.map(L => ({ L, I: loanInfo(L) }));
  const list = all
    .filter(x => filter === 'all' || (filter === 'open' ? !x.I.closed : x.I.closed))
    .filter(({ L, I }) => {
      if (!tokens.length) return true;
      const hay = [L.ref, L.note, L.capital, inr(L.capital), L.given, fmtDate(L.given), L.release, L.release ? fmtDate(L.release) : '',
        I.closed ? 'closed released' : 'open', Math.round(I.interest), inr(I.interest)]
        .join(' ').toLowerCase().replace(/[₹,]/g, '');
      return tokens.every(t => hay.includes(t));
    })
    .sort((a, b) => (a.I.closed - b.I.closed) || b.L.given.localeCompare(a.L.given));
  return { list, total: all.length, cap: sum(list.map(x => x.L.capital)), interest: sum(list.map(x => x.I.interest)) };
}
function loanListHTML() {
  const { list, total, cap, interest } = loanListParts();
  const searching = ui.loanQuery.trim() !== '';
  const rows = list.map(({ L, I }) => `
    <button class="row" data-loan="${esc(L.id)}">
      <span class="row-main">
        <b>${esc(L.ref || 'Loan')}</b>
        <small>${fmtDate(L.given)} · ${inr(L.capital)} · ${Number((L.rate * 100).toFixed(2))}%/mo${L.note ? ' · ' + esc(L.note) : ''}</small>
      </span>
      <span class="row-end">
        <b class="${I.closed ? '' : 'pos'}">${inr(I.interest)}</b>
        <span class="pill ${I.closed ? '' : 'open'}">${I.closed ? 'Closed' : 'Open'} · ${I.months} mo</span>
      </span>
    </button>`).join('');
  return `
    <div class="summary">
      <span><b>${list.length}</b> of ${total} loans</span>
      ${list.length ? `<span>Capital <b>${inr(cap)}</b></span><span>Interest <b class="pos">${inr(interest)}</b></span>` : ''}
    </div>
    <div class="day">${list.length ? rows : `<div class="empty">${searching ? `No loans match “${esc(ui.loanQuery.trim())}”.` : 'No loans in this view.'}</div>`}</div>`;
}

function viewLoans() {
  const s = loanSummary();
  const filter = ui.loanFilter;
  const chips = [['all', 'All'], ['open', 'Open'], ['closed', 'Closed']]
    .map(([v, l]) => `<button class="chip" data-set="loanFilter" data-value="${v}" aria-pressed="${filter === v}">${l}</button>`).join('');

  return `
    <section class="stats">
      ${kpi('Open loans', String(s.openCount), `${inr(s.openCapital)} lent out`)}
      ${kpi('Interest / month', inr(s.monthlyInterest), 'From open loans', 'pos')}
      ${kpi('Accrued on open', inr(s.accruedOpen), `${s.openCapital ? pct(s.accruedOpen / s.openCapital, 2) : '0%'} of open capital · up to today`, 'pos')}
      ${kpi('Realised interest', inr(s.realised), `${s.closedCount} closed loan${s.closedCount === 1 ? '' : 's'}`, 'pos')}
    </section>
    <div class="toolbar">
      <input type="search" data-input="loanQuery" placeholder="Search loan number, amount, date or note" value="${esc(ui.loanQuery)}" aria-label="Search gold loans" enterkeyhint="search">
    </div>
    <div class="toolrow">
      <div class="chips">${chips}</div>
      <button class="primary" data-act="newLoan">+ Add loan</button>
    </div>
    <div id="loanList">${loanListHTML()}</div>
    <p class="note">Interest is capital × monthly rate × months. A part month counts once it passes 5 days. Open loans accrue up to today.</p>`;
}

function fdStrip(F, year) {
  const I = fdInfo(F, year);
  const rel = F.release ? parseISO(F.release) : null;
  let html = '';
  for (let m = 0; m < 12; m++) {
    const key = `${year}-${pad(m + 1)}`;
    const ev = I.inYear.find(d => d.getMonth() === m);
    const got = !!(I.R[key] && (ev || F.ticks));
    const isRel = rel && rel.getFullYear() === year && rel.getMonth() === m;
    let cls = 'idle', tip = `${MON_LONG[m]}: no interest due`;
    if (ev) { cls = got ? 'tick' : 'pending'; tip = `${MON_LONG[m]}: ${got ? 'received. Tap to unmark' : 'pending. Tap when you receive it'}`; }
    if (!ev && got) { cls = 'tick'; tip = `${MON_LONG[m]}: received`; }
    if (isRel && (got || !ev)) cls = 'star';
    html += `<span class="mc${ev ? ' act' : ''}"${ev ? ` data-fdmark="${esc(F.id)}|${key}" role="button"` : ''} aria-label="${esc(tip)}" title="${esc(tip)}"><i class="${cls}">${MON[m][0]}</i></span>`;
  }
  return html;
}

function fdCardHTML(F) {
  const y = ui.year;
  const I = fdInfo(F, y);
  const rate = Number((F.rate * 100).toFixed(2));
  return `
    <button class="fd" data-fd="${esc(F.id)}">
      <div class="fd-top">
        <div class="row-main"><b>Deposit from ${fmtDate(F.given)}</b><small>${inr(F.capital)} · ${rate}% a month${F.note ? ' · ' + esc(F.note) : ''}</small></div>
        <span class="row-end">
          <span class="pill ${I.closed ? '' : 'open'}">${I.closed ? 'Closed ' + fmtDate(F.release) : 'Open'}</span>
          ${I.pending ? `<span class="pill warn">${I.pending} pending · ${inr(I.pendingAmt)}</span>` : ''}
        </span>
      </div>
      <div class="fd-strip">${fdStrip(F, y)}</div>
      <div class="fd-bot">
        <div><span>Per month</span><b>${inr(I.perMonth)}</b></div>
        <div><span>Received in ${y}</span><b class="pos">${inr(I.interestYear)}</b></div>
        <div><span>${I.closed && F.finalAmount ? 'Final amount' : 'Total received'}</span><b class="${I.closed && F.finalAmount ? '' : 'pos'}">${inr(I.closed && F.finalAmount ? F.finalAmount : I.interest)}</b></div>
      </div>
    </button>`;
}

function viewFDs() {
  const y = ui.year;
  const t = fdTotals(y);
  const rows = state.fds
    .map(F => ({ F, I: fdInfo(F, y) }))
    .sort((a, b) => (a.I.closed - b.I.closed) || b.F.given.localeCompare(a.F.given));
  const byMonth = Array(12).fill(0);
  rows.forEach(r => r.I.recYear.forEach(d => { byMonth[d.getMonth()] += r.I.perMonth; }));

  return `
    ${t.pendingCount ? `<section class="card nudge">
      <div class="card-head" style="margin:0"><div><h2 style="margin:0">${t.pendingCount} interest payment${t.pendingCount === 1 ? '' : 's'} not marked</h2><small>${inr(t.pendingAmt)} is due. Tap a month dot on a deposit when it reaches you.</small></div>
      <button class="ghost" data-act="fdMarkAll">Mark all received</button></div>
    </section>` : ''}
    <section class="stats">
      ${kpi('Open principal', inr(t.principal), `${t.openCount} open deposit${t.openCount === 1 ? '' : 's'}`)}
      ${kpi('Interest / month', inr(t.monthlyOpen), 'From open deposits', 'pos')}
      ${kpi(`Received in ${y}`, inr(t.interestYear), 'Months you marked', 'pos')}
      ${kpi('Received to date', inr(t.interestAll), `${state.fds.length} deposits in total`, 'pos')}
    </section>
    <section class="card">
      <div class="card-head"><h2>Interest received · ${y}</h2></div>
      ${t.interestYear ? svgBars(MON, [{ name: 'Interest', values: byMonth, color: INCOME_COLOR }], { h: 180 })
        : '<p class="muted">No interest marked as received in this year.</p>'}
    </section>
    <div class="toolrow">
      <span class="muted" style="font-size:13px">Month ticks come from AHA</span>
      <button class="primary" data-act="newFD">+ Add FD</button>
    </div>
    ${rows.length ? rows.map(r => fdCardHTML(r.F)).join('') : '<div class="card empty">No fixed deposits yet.</div>'}
    <p class="note">Interest falls due on the same day of each month as the deposit date. A green dot means you received it, an amber dot means it is due but not marked yet, a grey dot is not due yet, and the solid dot is the month the deposit closed. Tap the card outside the dots to edit or close the deposit.</p>`;
}

function openFDDialog(F) {
  if (liveGuard()) return;
  const isNew = !F;
  const d = F || { given: todayISO(), capital: '', rate: 0.015, release: '' };
  const I = F ? fdInfo(F, ui.year) : null;
  const body = `
    <div class="fields">
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Given on<input name="given" type="date" required value="${esc(d.given)}"></label>
        <label>Capital (₹)<input name="capital" type="number" inputmode="decimal" min="1" step="1" required value="${esc(d.capital)}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Interest per month (%)<input name="rate" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(Number((d.rate * 100).toFixed(2)))}"></label>
        <label>Closed on (blank if open)<input name="release" type="date" value="${esc(d.release || '')}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Final amount received (₹)<input name="finalAmount" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(d.finalAmount ?? '')}"></label>
        <label>Notes<input name="note" type="text" maxlength="120" value="${esc(d.note || '')}"></label>
      </div>
      ${I ? `<p class="note" style="margin:0">${I.months} payout${I.months === 1 ? '' : 's'} due · ${I.received} received · ${I.pending} pending · received interest ${inr(I.interest)}</p>` : ''}
    </div>
    <div class="sheet-actions" style="flex-wrap:wrap">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      ${F && !F.release ? '<button type="button" class="ghost" data-sheet-act="close">Mark closed today</button>' : ''}
      ${F && F.release ? '<button type="button" class="ghost" data-sheet-act="reopen">Reopen deposit</button>' : ''}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add deposit' : 'Save'}</button>
    </div>`;
  openSheet(isNew ? 'New fixed deposit' : 'Fixed deposit', body, {
    submit: f => saveFD(f, F ? F.id : null),
    actions: {
      del: () => deleteFD(F.id),
      close: f => { f.elements.release.value = todayISO(); if (saveFD(f, F.id)) closeSheet(); },
      reopen: f => { f.elements.release.value = ''; if (saveFD(f, F.id)) closeSheet(); },
    },
  });
}
function saveFD(form, id) {
  const capital = Number(form.elements.capital.value);
  const rate = Number(form.elements.rate.value) / 100;
  const given = form.elements.given.value;
  const release = form.elements.release.value || null;
  if (!given) { toast('Pick the date it was given'); return false; }
  if (!(capital > 0)) { toast('Capital must be more than zero'); return false; }
  if (!(rate >= 0)) { toast('Enter a valid rate'); return false; }
  if (release && release < given) { toast('Closing date is before the given date'); return false; }
  const fa = form.elements.finalAmount.value;
  const old = id ? state.fds.find(x => x.id === id) : null;
  const rec = { id: id || 'F' + newId(), given, capital, rate: Math.round(rate * 1e6) / 1e6, release, finalAmount: fa === '' ? null : Number(fa), note: String(form.elements.note.value || '').trim(), received: old ? old.received : undefined };
  ensureReceived(rec);
  if (id) {
    const i = state.fds.findIndex(x => x.id === id);
    if (i >= 0) state.fds[i] = rec; else state.fds.push(rec);
  } else state.fds.push(rec);
  persist();
  toast(id ? 'Deposit updated' : 'Deposit added');
  render();
  return true;
}
function deleteFD(id) {
  if (!confirm('Delete this fixed deposit record?')) return;
  state.fds = state.fds.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Deposit deleted');
  render();
}

/* ================================================================
   Monthly view
   ================================================================ */
function viewMonthly() {
  const y = ui.year;
  const rows = monthData(y);
  const withData = rows.filter(r => r.inc || r.exp);
  let sel = Number(ui.monthSel) || 0;
  if (!sel || !rows[sel - 1]) {
    const now = new Date();
    sel = withData.length ? withData[withData.length - 1].m : (now.getFullYear() === y ? now.getMonth() + 1 : 12);
  }
  ui.monthSel = String(sel);
  const r = rows[sel - 1];
  const chips = rows.map(x => `<button class="chip" data-set="monthSel" data-value="${x.m}" aria-pressed="${x.m === sel}">${MON[x.m - 1]}</button>`).join('');

  const expCats = categoryTotals(y, [sel], 'expense');
  const incCats = categoryTotals(y, [sel], 'income');
  const dim = new Date(y, sel, 0).getDate();
  const di = Array(dim).fill(0), de = Array(dim).fill(0);
  const monthTx = state.tx.filter(t => +t.date.slice(0, 4) === y && +t.date.slice(5, 7) === sel);
  monthTx.forEach(t => { const d = +t.date.slice(8, 10) - 1; if (t.type === 'income') di[d] += t.amount; else de[d] += t.amount; });
  const top = monthTx.filter(t => t.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 5);
  const colored = expCats.map((c, i) => ({ ...c, color: PALETTE[i % PALETTE.length] }));
  const tot = rows.reduce((a, x) => ({ inc: a.inc + x.inc, exp: a.exp + x.exp }), { inc: 0, exp: 0 });

  const table = rows.map(x => `
    <tr data-set="monthSel" data-value="${x.m}" class="${x.m === sel ? 'sel' : ''}" style="cursor:pointer">
      <td>${MON[x.m - 1]}</td><td>${x.inc ? inr(x.inc) : '—'}</td><td>${x.exp ? inr(x.exp) : '—'}</td>
      <td class="${x.net >= 0 ? 'pos' : 'neg'}">${x.inc || x.exp ? inr(x.net) : '—'}</td><td>${x.rate == null ? '—' : pct(x.rate, 0)}</td>
    </tr>`).join('');

  return `
    <div class="hscroll" role="group" aria-label="Month">${chips}</div>

    <section class="stats">
      ${kpi(`Income · ${MON_LONG[sel - 1]}`, inr(r.inc), `${y}`, 'pos')}
      ${kpi('Expenses', inr(r.exp), `${monthTx.filter(t => t.type === 'expense').length} entries`, 'neg')}
      ${kpi('P&L', inr(r.net), r.net >= 0 ? 'Saved this month' : 'Spent more than earned', r.net >= 0 ? 'pos' : 'neg')}
      ${kpi('Savings rate', r.rate == null ? '—' : pct(r.rate, 0), 'Of income')}
    </section>

    <section class="card">
      <div class="card-head"><h2>Day by day</h2><span class="muted">${MON_LONG[sel - 1]} ${y}</span></div>
      ${r.inc || r.exp ? svgBars(labelsOf(dim), [
        { name: 'Income', values: di, color: INCOME_COLOR },
        { name: 'Expenses', values: de, color: EXPENSE_COLOR },
      ], { h: 200, labelEvery: 5 }) : '<p class="muted">Nothing recorded in this month.</p>'}
    </section>

    <section class="grid2">
      <div class="card">
        <h2>Expense breakdown</h2>
        ${r.exp ? `<div class="donut-wrap">${svgDonut(colored)}${legendHTML(colored, r.exp)}</div>` : '<p class="muted">No expenses this month.</p>'}
      </div>
      <div class="card">
        <h2>Income sources</h2>
        ${hbarsHTML(incCats, INCOME_COLOR)}
      </div>
    </section>

    ${top.length ? `<section class="card" style="margin-top:14px">
      <div class="card-head"><h2>Biggest expenses</h2><button class="link" data-act="openMonthInDaily">Open in Daily</button></div>
      <div class="day" style="margin:0;box-shadow:none">${top.map(t => txRowHTML(t, true)).join('')}</div>
    </section>` : ''}

    <section class="card" style="margin-top:14px">
      <div class="card-head"><h2>Year at a glance</h2><span class="muted">${y}</span></div>
      <div class="scroll">
        <table class="tbl">
          <thead><tr><th>Month</th><th>Income</th><th>Expense</th><th>P&amp;L</th><th>Rate</th></tr></thead>
          <tbody>${table}</tbody>
          <tfoot><tr><td><b>Total</b></td><td><b>${inr(tot.inc)}</b></td><td><b>${inr(tot.exp)}</b></td><td class="${tot.inc - tot.exp >= 0 ? 'pos' : 'neg'}"><b>${inr(tot.inc - tot.exp)}</b></td><td><b>${tot.inc ? pct((tot.inc - tot.exp) / tot.inc, 0) : '—'}</b></td></tr></tfoot>
        </table>
      </div>
    </section>`;
}
const labelsOf = n => range(1, n).map(String);

/* ================================================================
   Invest view (Fixed deposits · Gold · Gold loans)
   ================================================================ */
/* ================================================================
   Invest view with AHA's rotating card switcher
   ================================================================ */
const INV_CARDS = [
  { key: 'fds', label: 'FD', accent: '#4da3ff', glow: 'rgba(77,163,255,.50)', fg: '#ffffff', bg: 'linear-gradient(160deg,#10305f 0%,#09152d 100%)' },
  { key: 'gold', label: 'Gold', accent: '#f5c542', glow: 'rgba(245,197,66,.60)', fg: '#2b1b00', bg: 'linear-gradient(160deg,#f9df8a 0%,#e0aa30 48%,#b27a1c 100%)' },
  { key: 'land', label: 'Land', accent: '#3ddc97', glow: 'rgba(61,220,151,.45)', fg: '#ffffff', bg: 'linear-gradient(160deg,#0f4a38 0%,#06241b 100%)' },
  { key: 'loans', label: 'Gold Loan', accent: '#ff9d4d', glow: 'rgba(255,157,77,.50)', fg: '#ffffff', bg: 'linear-gradient(160deg,#6a3510 0%,#2b1407 100%)' },
  { key: 'stocks', label: 'Stock', accent: '#b39bff', glow: 'rgba(179,155,255,.50)', fg: '#ffffff', bg: 'linear-gradient(160deg,#35217a 0%,#140d33 100%)' },
];
const INV_ICONS = {
  fds: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="icFd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9dcff"/><stop offset="1" stop-color="#4da3ff"/></linearGradient></defs>
    <path d="M32 7 L57 21 H7 Z" fill="url(#icFd)"/>
    <rect x="12" y="25" width="7" height="21" rx="1.5" fill="url(#icFd)"/><rect x="23" y="25" width="7" height="21" rx="1.5" fill="url(#icFd)"/>
    <rect x="34" y="25" width="7" height="21" rx="1.5" fill="url(#icFd)"/><rect x="45" y="25" width="7" height="21" rx="1.5" fill="url(#icFd)"/>
    <rect x="8" y="48" width="48" height="5" rx="2" fill="url(#icFd)"/><rect x="5" y="54.5" width="54" height="4" rx="2" fill="#7fb8f5" opacity=".85"/></svg>`,
  gold: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs>
    <linearGradient id="icGf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset="1" stop-color="#c98a12"/></linearGradient>
    <linearGradient id="icGt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fffbe0"/><stop offset="1" stop-color="#f4c542"/></linearGradient></defs>
    <path d="M2 55 L8 43 H28 L34 55 Z" fill="url(#icGf)"/><path d="M8 43 L11 38 H26 L28 43 Z" fill="url(#icGt)"/>
    <path d="M30 55 L36 43 H56 L62 55 Z" fill="url(#icGf)"/><path d="M36 43 L39 38 H54 L56 43 Z" fill="url(#icGt)"/>
    <path d="M16 41 L22 29 H42 L48 41 Z" fill="url(#icGf)"/><path d="M22 29 L25 24 H40 L42 29 Z" fill="url(#icGt)"/></svg>`,
  land: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="47" cy="17" r="7.5" fill="#ffd166"/>
    <path d="M0 47 Q16 28 33 41 T64 36 V64 H0 Z" fill="#35c47a"/>
    <path d="M0 57 Q20 41 41 52 T64 48 V64 H0 Z" fill="#1f9d5a"/>
    <path d="M21 45 V22" stroke="#eafff3" stroke-width="2.2" stroke-linecap="round"/><path d="M21.5 22.5 L36 28 L21.5 33.5 Z" fill="#ff6b6b"/></svg>`,
  loans: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="icCn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd9a0"/><stop offset="1" stop-color="#e58a22"/></linearGradient></defs>
    <rect x="12" y="45" width="40" height="9" fill="#b9650f"/><ellipse cx="32" cy="54" rx="20" ry="6" fill="#b9650f"/><ellipse cx="32" cy="45" rx="20" ry="6" fill="url(#icCn)"/>
    <rect x="12" y="33" width="40" height="9" fill="#b9650f"/><ellipse cx="32" cy="42" rx="20" ry="6" fill="#b9650f"/><ellipse cx="32" cy="33" rx="20" ry="6" fill="url(#icCn)"/>
    <rect x="12" y="21" width="40" height="9" fill="#b9650f"/><ellipse cx="32" cy="30" rx="20" ry="6" fill="#b9650f"/><ellipse cx="32" cy="21" rx="20" ry="6" fill="url(#icCn)"/>
    <ellipse cx="32" cy="21" rx="12" ry="3.3" fill="none" stroke="#b9650f" stroke-width="1.4" opacity=".7"/></svg>`,
  stocks: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="icSt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcd0ff"/><stop offset="1" stop-color="#8b6cf0"/></linearGradient></defs>
    <rect x="7" y="40" width="9" height="17" rx="2" fill="url(#icSt)"/><rect x="21" y="32" width="9" height="25" rx="2" fill="url(#icSt)"/>
    <rect x="35" y="36" width="9" height="21" rx="2" fill="url(#icSt)"/><rect x="49" y="22" width="9" height="35" rx="2" fill="url(#icSt)"/>
    <path d="M6 30 L20 20 L32 25 L52 9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M43 8 L54 7 L53 18" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
};
const INV_KEY = 'cashflow-pwa:invest';
let invSwipeAt = 0;

/* the figure under each card; falls back to the Portfolio balance when nothing is tracked in detail */
function invValue(key) {
  const keys = assetKeys();
  const latest = keys.length ? state.assets[keys[keys.length - 1]] : {};
  let v = 0;
  if (key === 'fds') v = fdTotals(ui.year).principal;
  else if (key === 'loans') v = loanSummary().openCapital;
  else if (key === 'gold') v = state.gold.length ? sum(state.gold.map(g => goldInfo(g).value ?? g.invested)) : latest.Gold || 0;
  else if (key === 'land') v = state.land.length ? landSummary().value : latest.Land || 0;
  else v = state.stocks.length ? sum(state.stocks.map(s => (stockPrice(s.name) ? s.qty * stockPrice(s.name) : s.invested))) : latest.Stock || 0;
  return v ? short(v) : '—';
}
function invPos(i) {
  const n = INV_CARDS.length, a = Math.max(0, INV_CARDS.findIndex(c => c.key === ui.investTab));
  let d = (((i - a) % n) + n) % n;
  if (d > Math.floor(n / 2)) d -= n;
  return d;
}
function invBody() {
  const bodies = { gold: viewGold, stocks: viewStocks, land: viewLand, loans: viewLoans };
  return (bodies[ui.investTab] || viewFDs)();
}
function viewInvest() {
  if (!INV_CARDS.some(c => c.key === ui.investTab)) ui.investTab = 'fds';
  const cards = INV_CARDS.map((c, i) => `
    <button class="inv-card" type="button" role="tab" data-inv="${c.key}" data-pos="${invPos(i)}" aria-selected="${invPos(i) === 0}" aria-label="${c.label}"
      style="--card-bg:${c.bg};--card-accent:${c.accent};--card-glow:${c.glow};--card-fg:${c.fg}">
      <span class="ic-label">${c.label}</span><span class="ic-art">${INV_ICONS[c.key]}</span><span class="ic-val">${invValue(c.key)}</span></button>`).join('');
  const dots = INV_CARDS.map(c => `<button class="inv-dot${c.key === ui.investTab ? ' on' : ''}" type="button" data-inv="${c.key}" aria-label="${c.label}" style="--card-accent:${c.accent}"></button>`).join('');
  return `
    <div class="inv-switch"><div class="inv-stage" role="tablist" aria-label="Investments">${cards}</div><div class="inv-dots">${dots}</div></div>
    <div id="invPanel" class="inv-panel">${invBody()}</div>`;
}
/* move the existing cards (so they animate) and swap only the panel underneath */
function setInvest(key) {
  if (key === ui.investTab) return;
  ui.investTab = key;
  try { localStorage.setItem(INV_KEY, key); } catch (e) { /* ignore */ }
  const panel = $('#invPanel');
  if (!panel) return render();
  document.querySelectorAll('.inv-card').forEach((el, i) => {
    const np = invPos(i), op = Number(el.dataset.pos);
    if (Math.abs(np - op) > 2) {            // wrapping card fades across instead of sweeping over the others
      el.style.transition = 'none'; el.style.opacity = '0'; el.dataset.pos = np; void el.offsetWidth; el.style.transition = '';
      requestAnimationFrame(() => { el.style.opacity = ''; });
    } else el.dataset.pos = np;
    el.setAttribute('aria-selected', String(np === 0));
  });
  document.querySelectorAll('.inv-dot').forEach(d => d.classList.toggle('on', d.dataset.inv === key));
  panel.innerHTML = invBody();
  panel.classList.remove('fade'); void panel.offsetWidth; panel.classList.add('fade');
}
let invStart = null;
document.addEventListener('pointerdown', e => { invStart = e.target.closest && e.target.closest('.inv-stage') ? [e.clientX, e.clientY] : null; });
document.addEventListener('pointercancel', () => { invStart = null; });
document.addEventListener('pointerup', e => {
  if (!invStart) return;
  const dx = e.clientX - invStart[0], dy = e.clientY - invStart[1];
  invStart = null;
  if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    invSwipeAt = Date.now();
    const n = INV_CARDS.length, a = INV_CARDS.findIndex(c => c.key === ui.investTab);
    setInvest(INV_CARDS[(a + (dx < 0 ? 1 : -1) + n) % n].key);
  }
});
document.addEventListener('click', e => {
  const el = e.target.closest('[data-inv]');
  if (el && Date.now() - invSwipeAt > 320) setInvest(el.dataset.inv);
});


/* ================================================================
   Gold investments
   ================================================================ */
const CARATS = [24, 22, 21, 18, 14];
const num2 = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });

function goldRate() {
  const r = state.goldRate || {};
  const rate24 = Number(r.rate24) || 0;
  const premium = Number(r.premium) || 0;
  return { rate24, premium, eff: rate24 ? rate24 * (1 + premium / 100) : 0, updated: r.updated || null };
}
function goldInfo(g) {
  const gr = goldRate();
  const pure = (g.grams * g.carat) / 24;
  const value = gr.eff ? pure * gr.eff : null;
  return { pure, value, pl: value == null ? null : value - g.invested };
}
function viewGold() {
  const gr = goldRate();
  const rows = state.gold.map(g => ({ g, I: goldInfo(g) })).sort((a, b) => b.g.date.localeCompare(a.g.date));
  const invested = sum(state.gold.map(g => g.invested));
  const grams = sum(state.gold.map(g => g.grams));
  const pure = sum(rows.map(r => r.I.pure));
  const value = gr.eff ? sum(rows.map(r => r.I.value)) : null;
  const pl = value == null ? null : value - invested;

  const cards = rows.map(({ g, I }) => `
    <button class="fd" data-gold="${esc(g.id)}">
      <div class="fd-top">
        <div class="row-main"><b>${g.carat}K · ${num2(g.grams)} g</b><small>${fmtDate(g.date)} · ${inr(g.price)}/g${g.note ? ' · ' + esc(g.note) : ''}</small></div>
        <span class="pill open">${g.carat}K</span>
      </div>
      <div class="fd-bot">
        <div><span>Invested</span><b>${inr(g.invested)}</b></div>
        <div><span>Value now</span><b>${I.value == null ? '—' : inr(I.value)}</b></div>
        <div><span>P&amp;L</span><b class="${I.pl == null ? '' : I.pl >= 0 ? 'pos' : 'neg'}">${I.pl == null ? '—' : (I.pl >= 0 ? '+' : '') + inr(I.pl)}</b></div>
      </div>
    </button>`).join('');

  return `
    <section class="card">
      <div class="card-head"><h2>Gold rate</h2><button class="ghost" data-act="goldRate">Rate settings</button></div>
      ${gr.eff
        ? `<div class="rate-big">${inr(gr.eff, 2)}<small> per gram · 24K</small></div>
           <p class="note" style="margin:6px 0 0">Set on ${fmtDate(gr.updated || todayISO())}${gr.premium ? ` · includes ${gr.premium}% premium` : ''}. Other carats are valued by purity, for example 22K = 22/24.</p>`
        : `<p class="muted" style="margin:0">Set today's 24K rate (₹ per gram) to see what your gold is worth now.</p>`}
    </section>

    <section class="stats">
      ${kpi('Holdings', String(state.gold.length), `${num2(grams)} g · ${num2(pure)} g pure`)}
      ${kpi('Invested', inr(invested), 'Total cost')}
      ${kpi('Value now', value == null ? '—' : inr(value), value == null ? 'Set the gold rate' : 'At your 24K rate', value == null ? '' : 'pos')}
      ${kpi('Profit / loss', pl == null ? '—' : (pl >= 0 ? '+' : '') + inr(pl), pl == null || !invested ? ' ' : pct(pl / invested), pl == null ? '' : pl >= 0 ? 'pos' : 'neg')}
    </section>

    <div class="toolrow">
      <span class="muted" style="font-size:13px">Tap a holding to edit it</span>
      <button class="primary" data-act="newGold">+ Add gold</button>
    </div>
    ${cards || '<div class="card empty">No gold recorded yet.</div>'}
    <p class="note">Live gold prices are not fetched, so enter your jeweller's 24K rate in Rate settings and the values follow it.</p>`;
}

function openGoldDialog(g) {
  if (liveGuard()) return;
  const isNew = !g;
  const d = g || { date: todayISO(), carat: 24, grams: '', price: '', invested: '', note: '' };
  const manual = g && Math.round(g.grams * g.price) !== Math.round(g.invested) ? '1' : '';
  const body = `
    <div class="fields">
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Purchase date<input name="date" type="date" required value="${esc(d.date)}"></label>
        <label>Carat<select name="carat">${CARATS.map(c => `<option value="${c}" ${Number(d.carat) === c ? 'selected' : ''}>${c}K</option>`).join('')}</select></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Weight (grams)<input name="grams" type="number" inputmode="decimal" min="0.001" step="0.001" required value="${esc(d.grams)}"></label>
        <label>Price / gram (₹)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(d.price)}"></label>
      </div>
      <label>Total invested (₹)<input name="invested" type="number" inputmode="decimal" min="0" step="0.01" data-manual="${manual}" value="${esc(d.invested)}"></label>
      <label>Note / type (optional)<input name="note" type="text" maxlength="80" placeholder="e.g. coin, chain, bar" value="${esc(d.note || '')}"></label>
    </div>
    <div class="sheet-actions">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add gold' : 'Save'}</button>
    </div>`;
  openSheet(isNew ? 'Add gold' : 'Gold holding', body, {
    submit: f => saveGold(f, g ? g.id : null),
    actions: { del: () => deleteGold(g.id) },
    onInput: (f, e) => {
      const n = e.target.name;
      if (n === 'invested') { f.elements.invested.dataset.manual = '1'; return; }
      if ((n === 'grams' || n === 'price') && f.elements.invested.dataset.manual !== '1') {
        const t = Number(f.elements.grams.value) * Number(f.elements.price.value);
        f.elements.invested.value = t > 0 ? Math.round(t) : '';
      }
    },
  });
}
function saveGold(form, id) {
  const date = form.elements.date.value;
  const carat = Number(form.elements.carat.value);
  const grams = Number(form.elements.grams.value);
  let price = Number(form.elements.price.value);
  let invested = Number(form.elements.invested.value);
  if (!date) { toast('Pick the purchase date'); return false; }
  if (!(grams > 0)) { toast('Enter the weight in grams'); return false; }
  if (!(invested > 0) && price > 0) invested = Math.round(grams * price);
  if (!(price > 0) && invested > 0) price = Math.round((invested / grams) * 100) / 100;
  if (!(invested > 0)) { toast('Enter the price per gram or the total invested'); return false; }
  const rec = { id: id || 'G' + newId(), date, carat, grams, price, invested, note: String(form.elements.note.value || '').trim() };
  if (id) {
    const i = state.gold.findIndex(x => x.id === id);
    if (i >= 0) state.gold[i] = rec; else state.gold.push(rec);
  } else state.gold.push(rec);
  persist();
  toast(id ? 'Gold updated' : 'Gold added');
  render();
  return true;
}
function deleteGold(id) {
  if (!confirm('Delete this gold holding?')) return;
  state.gold = state.gold.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Gold deleted');
  render();
}
function openGoldRateDialog() {
  const r = state.goldRate || {};
  const body = `
    <div class="fields">
      <label>24K rate today (₹ per gram)<input name="rate24" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(r.rate24 ?? '')}"></label>
      <label>Premium over this rate (%)<input name="premium" type="number" inputmode="decimal" step="0.01" value="${esc(r.premium ?? 0)}"></label>
      <p class="note" style="margin:0">Use the 24K price your jeweller quotes today. Add a premium if your buying rate is higher, and every holding will be valued from it.</p>
    </div>
    <div class="sheet-actions">
      <button type="button" class="danger" data-sheet-act="clear">Clear rate</button>
      <span class="grow"></span>
      <button type="submit" class="primary">Save rate</button>
    </div>`;
  openSheet('Gold rate settings', body, {
    submit: f => {
      const rate24 = Number(f.elements.rate24.value);
      if (!(rate24 > 0)) { toast('Enter a rate above zero'); return false; }
      state.goldRate = { rate24, premium: Number(f.elements.premium.value) || 0, updated: todayISO() };
      persist(); toast('Gold rate saved'); render(); return true;
    },
    actions: { clear: () => { state.goldRate = { rate24: null, premium: 0, updated: null }; persist(); closeSheet(); toast('Gold rate cleared'); render(); } },
  });
}

/* ================================================================
   Daily: whole-day entry and download
   ================================================================ */
function openDayDialog() {
  if (liveGuard()) return;
  const field = (kind, c) => `<label>${esc(c)}<input type="number" inputmode="decimal" min="0" step="0.01" data-kind="${kind}" data-cat="${esc(c)}" placeholder="0"></label>`;
  const body = `
    <div class="fields"><label>Date<input name="date" type="date" required value="${todayISO()}"></label></div>
    <h4 class="sub">Income</h4>
    <div class="assets-grid">${CATS.income.map(c => field('income', c)).join('')}</div>
    <h4 class="sub">Expenses</h4>
    <div class="assets-grid">${CATS.expense.map(c => field('expense', c)).join('')}</div>
    <label>Note<input name="note" type="text" maxlength="140" placeholder="Optional"></label>
    <div class="sheet-actions"><span class="grow"></span><button type="submit" class="primary">Save day</button></div>`;
  openSheet('Day entry', body, { submit: saveDay });
}
function saveDay(form) {
  const date = form.elements.date.value;
  if (!date) { toast('Pick a date'); return false; }
  const note = String(form.elements.note.value || '').trim();
  const recs = [];
  form.querySelectorAll('input[data-kind]').forEach(inp => {
    const v = Number(inp.value);
    if (v > 0) recs.push({ id: newId(), date, type: inp.dataset.kind, cat: inp.dataset.cat, amount: Math.round(v * 100) / 100, note });
  });
  if (!recs.length) { toast('Enter at least one amount'); return false; }
  state.tx.push(...recs);
  persist();
  toast(`${recs.length} entr${recs.length === 1 ? 'y' : 'ies'} added`);
  render();
  return true;
}
function downloadDaily() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const list = [...filteredTx()].sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) { toast('Nothing to download for these filters'); return; }
  const rows = [['Date', 'Type', 'Category', 'Amount', 'Note'].join(',')].concat(list.map(t => [t.date, t.type === 'income' ? 'Income' : 'Expense', t.cat, t.amount, t.note].map(q).join(',')));
  const suffix = ui.ledgerMonth === 'all' ? '' : '-' + pad(Number(ui.ledgerMonth));
  download(`daily-${ui.year}${suffix}.csv`, 'text/csv', rows.join('\n'));
}

/* ================================================================
   Upload from Excel / CSV
   ================================================================ */
const UPLOAD_TYPES = {
  daily: {
    icon: '📅', title: 'Daily entries', sub: 'Income and expenses by day',
    cols: ['Date', 'Type (Income or Expense)', 'Category', 'Amount', 'Note'],
    sample: [['2026-03-01', 'Income', 'Salary', 85000, 'March salary'], ['2026-03-02', 'Expense', 'Food', 320, 'Lunch']],
    tip: 'Dates may be 2026-03-01 or 01-03-2026. A date with only a day and month uses the target year. Unknown categories go to Others.',
    replaceLabel: 'Replace existing entries for the years in this file',
  },
  portfolio: {
    icon: '📊', title: 'Portfolio', sub: 'Monthly asset values',
    cols: ['Month', 'then one column per asset, for example Bank, Hand, Gold, Stock, EPF, Land'],
    sample: [['2026-01', 199629, 1900000, 4000000], ['2026-02', 154384, 1900000, 4100000]],
    headerSample: ['Month', 'Bank', 'Hand', 'Gold'],
    tip: 'Month can be 2026-01, Jan 2026, or just 1 to 12 (the target year is used). Blank cells are skipped.',
    replaceLabel: 'Replace all balances for the years in this file',
  },
  fds: {
    icon: '🏦', title: 'Fixed deposits', sub: 'FD list with capital and rate',
    cols: ['Date', 'Capital', 'Rate (%/month)', 'Closed on (optional)', 'Final amount (optional)', 'Notes'],
    sample: [['2025-12-04', 500000, 1.5, '', '', 'Bank A'], ['2025-12-28', 200000, 1.5, '2026-08-28', 200000, 'Closed']],
    tip: 'Rate can be 1.5 or 1.5%. If it is blank, 1.5% a month is used.',
    replaceLabel: 'Replace all existing fixed deposits',
  },
  loans: {
    icon: '🪙', title: 'Gold loans', sub: 'Loan ledger with status',
    cols: ['Loan number', 'Given date', 'Capital', 'Rate (%/month)', 'Release date (optional)', 'Notes'],
    sample: [['1092', '2026-01-12', 40000, 1.5, '', ''], ['1093', '2026-02-03', 25000, 1.5, '2026-05-03', 'Paid back']],
    tip: 'A release date means the loan is closed. Leave it blank for open loans.',
    replaceLabel: 'Replace all existing gold loans',
  },
  gold: {
    icon: '🥇', title: 'Gold investments', sub: 'Grams, carat and cost',
    cols: ['Date', 'Carat (24, 22, 21, 18, 14)', 'Weight (grams)', 'Price / gram', 'Total invested', 'Note'],
    sample: [['2025-11-02', 24, 10, 12000, 120000, 'Coin'], ['2026-01-15', 22, 8.5, 11000, 93500, 'Chain']],
    tip: 'If Total invested is blank it is worked out as weight × price.',
    replaceLabel: 'Replace all existing gold holdings',
  },
  stocks: {
    icon: '📈', title: 'Stocks', sub: 'Buy lots and current price',
    cols: ['Stock or symbol', 'Buy date', 'Quantity', 'Buy price / share', 'Total invested (optional)', 'Current price (optional)', 'Note'],
    sample: [['TCS', '2025-06-10', 10, 3400, '', 3900, 'First lot'], ['INFY', '2026-02-02', 25, 1500, 37500, 1620, '']],
    tip: 'If Total invested is blank it is worked out as quantity × price. A current price sets the price for that stock.',
    replaceLabel: 'Replace all existing stock lots',
  },
  land: {
    icon: '🏞️', title: 'Land', sub: 'Principal and simple interest',
    cols: ['Property name', 'Start date', 'Principal (₹)', 'Interest per month % (optional)', 'Location (optional)', 'Note'],
    sample: [['Plot A', '2025-12-01', 5000000, 1, 'Near highway', ''], ['Plot B', '2026-06-15', 2000000, '', '', 'Rate worked out from Portfolio']],
    tip: 'Interest is simple: principal × monthly rate × months. Leave the rate blank to have it worked out from your Portfolio Land balance.',
    replaceLabel: 'Replace all existing land records',
  },
};

/* ---- cell readers ---- */
function validYMD(y, m, d) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}
function monthIndex(name) {
  const n = String(name).slice(0, 3).toLowerCase();
  return MON.findIndex(x => x.toLowerCase() === n);
}
function cellDate(v, year) {
  if (v == null || v === '') return null;
  if (v instanceof Date) { if (isNaN(v)) return null; return iso(new Date(v.getTime() + 12 * 3600e3)); }
  if (typeof v === 'number') {
    if (v < 60 || v > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * DAY);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return validYMD(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) { let yy = +m[3]; if (yy < 100) yy += 2000; return validYMD(yy, +m[2], +m[1]); }
  m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3,9})(?:[-/ ,]+(\d{2,4}))?$/);
  if (m) {
    const mi = monthIndex(m[2]);
    if (mi >= 0) { let yy = m[3] ? +m[3] : year; if (yy < 100) yy += 2000; return validYMD(yy, mi + 1, +m[1]); }
  }
  return null;
}
function cellMonth(v, year) {
  if (v == null || v === '') return null;
  if (v instanceof Date) { if (isNaN(v)) return null; const d = new Date(v.getTime() + 12 * 3600e3); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
  if (typeof v === 'number') {
    if (v >= 1 && v <= 12) return `${year}-${pad(v)}`;
    const dd = cellDate(v, year);
    return dd ? dd.slice(0, 7) : null;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${pad(+m[2])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${pad(+m[1])}`;
  m = s.match(/^([A-Za-z]{3,9})(?:[-/ ,]+(\d{2,4}))?$/);
  if (m) {
    const mi = monthIndex(m[1]);
    if (mi >= 0) { let yy = m[2] ? +m[2] : year; if (yy < 100) yy += 2000; return `${yy}-${pad(mi + 1)}`; }
  }
  if (/^\d{1,2}$/.test(s) && +s >= 1 && +s <= 12) return `${year}-${pad(+s)}`;
  const dd = cellDate(s, year);
  return dd ? dd.slice(0, 7) : null;
}
function cellNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (v == null) return null;
  const s = String(v).replace(/[₹,\s]/g, '').replace(/^\((.*)\)$/, '-$1').replace(/%$/, '');
  if (s === '' || s === '-') return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
}
const cellRate = v => { const n = cellNum(v); if (n == null) return null; return n < 0.2 ? n : n / 100; };
const cellText = v => (v == null ? '' : v instanceof Date ? '' : String(v).trim());

/* find columns by header words, falling back to the default position */
function mapCols(header, spec) {
  const h = (header || []).map(x => String(x ?? '').toLowerCase());
  const used = new Set(), idx = {};
  Object.entries(spec).forEach(([key, def]) => {
    let i = h.findIndex((c, j) => !used.has(j) && def.find.some(f => c.includes(f)));
    if (i < 0) i = def.pos;
    used.add(i);
    idx[key] = i;
  });
  return idx;
}

function parseUpload(type, rows, year) {
  const header = rows[0] || [];
  const data = rows.slice(1);
  const items = [], errors = [], assetNames = [];
  const bad = (n, msg) => errors.push(`Row ${n}: ${msg}`);
  const blank = r => !r || r.every(v => v == null || v === '');

  if (type === 'daily') {
    const c = mapCols(header, {
      date: { find: ['date', 'day'], pos: 0 }, type: { find: ['type'], pos: 1 }, cat: { find: ['categ', 'head'], pos: 2 },
      amount: { find: ['amount', 'amt'], pos: 3 }, note: { find: ['note', 'comment', 'remark'], pos: 4 },
    });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const date = cellDate(r[c.date], year);
      const amount = cellNum(r[c.amount]);
      const tRaw = cellText(r[c.type]).toLowerCase();
      const t = /^(i|cr)/.test(tRaw) ? 'income' : /^(e|dr)/.test(tRaw) ? 'expense' : null;
      if (!date) return bad(n, 'date not recognised');
      if (!t) return bad(n, 'type must be Income or Expense');
      if (!(amount > 0)) return bad(n, 'amount must be above zero');
      const catRaw = cellText(r[c.cat]);
      const cat = CATS[t].find(x => x.toLowerCase() === catRaw.toLowerCase()) || 'Others';
      items.push({ date, type: t, cat, amount: Math.round(amount * 100) / 100, note: cellText(r[c.note]) });
    });
  } else if (type === 'portfolio') {
    const cols = [];
    header.forEach((hname, j) => { if (j > 0 && cellText(hname)) { cols.push({ j, name: cellText(hname) }); assetNames.push(cellText(hname)); } });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const month = cellMonth(r[0], year);
      if (!month) return bad(n, 'month not recognised');
      const values = {};
      cols.forEach(({ j, name }) => { const v = cellNum(r[j]); if (v != null) values[name] = v; });
      if (!Object.keys(values).length) return bad(n, 'no balances found');
      items.push({ month, values });
    });
  } else if (type === 'fds') {
    const c = mapCols(header, {
      date: { find: ['date', 'given', 'start'], pos: 0 }, capital: { find: ['capital', 'principal'], pos: 1 }, rate: { find: ['rate', '%'], pos: 2 },
      closed: { find: ['close', 'maturity', 'release'], pos: 3 }, final: { find: ['final'], pos: 4 }, note: { find: ['note', 'remark'], pos: 5 },
    });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const given = cellDate(r[c.date], year);
      const capital = cellNum(r[c.capital]);
      const release = cellDate(r[c.closed], year);
      if (!given) return bad(n, 'date not recognised');
      if (!(capital > 0)) return bad(n, 'capital must be above zero');
      if (release && release < given) return bad(n, 'closed date is before the given date');
      items.push({ given, capital, rate: cellRate(r[c.rate]) ?? 0.015, release: release || null, finalAmount: cellNum(r[c.final]), note: cellText(r[c.note]) });
    });
  } else if (type === 'loans') {
    const c = mapCols(header, {
      ref: { find: ['loan'], pos: 0 }, given: { find: ['given', 'date'], pos: 1 }, capital: { find: ['capital', 'principal'], pos: 2 },
      rate: { find: ['rate', 'interest'], pos: 3 }, release: { find: ['release', 'close'], pos: 4 }, note: { find: ['note', 'remark'], pos: 5 },
    });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const given = cellDate(r[c.given], year);
      const capital = cellNum(r[c.capital]);
      const release = cellDate(r[c.release], year);
      if (!given) return bad(n, 'given date not recognised');
      if (!(capital > 0)) return bad(n, 'capital must be above zero');
      if (release && release < given) return bad(n, 'release date is before the given date');
      items.push({ ref: cellText(r[c.ref]), given, capital, rate: cellRate(r[c.rate]) ?? 0.015, release: release || null, note: cellText(r[c.note]) });
    });
  } else if (type === 'gold') {
    const c = mapCols(header, {
      date: { find: ['date', 'purchase'], pos: 0 }, carat: { find: ['carat', 'karat', 'purity'], pos: 1 }, grams: { find: ['weight', 'gram'], pos: 2 },
      price: { find: ['price', 'rate'], pos: 3 }, invested: { find: ['invested', 'total', 'cost'], pos: 4 }, note: { find: ['note', 'type', 'remark'], pos: 5 },
    });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const date = cellDate(r[c.date], year);
      const carat = cellNum(String(r[c.carat] ?? '').replace(/k/i, ''));
      const grams = cellNum(r[c.grams]);
      let price = cellNum(r[c.price]);
      let invested = cellNum(r[c.invested]);
      if (!date) return bad(n, 'date not recognised');
      if (!(carat >= 1 && carat <= 24)) return bad(n, 'carat must be between 1 and 24');
      if (!(grams > 0)) return bad(n, 'weight must be above zero');
      if (!(invested > 0) && price > 0) invested = Math.round(grams * price);
      if (!(price > 0) && invested > 0) price = Math.round((invested / grams) * 100) / 100;
      if (!(invested > 0)) return bad(n, 'needs price per gram or total invested');
      items.push({ date, carat, grams, price, invested, note: cellText(r[c.note]) });
    });
  } else if (type === 'stocks') {
    const c = mapCols(header, {
      name: { find: ['stock', 'symbol', 'scrip', 'company', 'name'], pos: 0 }, date: { find: ['date', 'purchase'], pos: 1 },
      qty: { find: ['qty', 'quantity', 'shares', 'units'], pos: 2 }, price: { find: ['buy', 'price', 'avg'], pos: 3 },
      invested: { find: ['invested', 'total', 'amount'], pos: 4 }, current: { find: ['current', 'ltp', 'market'], pos: 5 }, note: { find: ['note', 'remark'], pos: 6 },
    });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const name = cellText(r[c.name]);
      const date = cellDate(r[c.date], year);
      const qty = cellNum(r[c.qty]);
      let price = cellNum(r[c.price]);
      let invested = cellNum(r[c.invested]);
      if (!name) return bad(n, 'stock name is missing');
      if (!date) return bad(n, 'buy date not recognised');
      if (!(qty > 0)) return bad(n, 'quantity must be above zero');
      if (!(invested > 0) && price > 0) invested = Math.round(qty * price * 100) / 100;
      if (!(price > 0) && invested > 0) price = Math.round((invested / qty) * 100) / 100;
      if (!(invested > 0)) return bad(n, 'needs buy price or total invested');
      items.push({ name, date, qty, price, invested, current: cellNum(r[c.current]), note: cellText(r[c.note]) });
    });
  } else if (type === 'land') {
    const c = mapCols(header, {
      name: { find: ['property', 'plot', 'name'], pos: 0 }, date: { find: ['start', 'date', 'invested on', 'purchase'], pos: 1 },
      cost: { find: ['principal', 'invested', 'cost', 'amount'], pos: 2 }, rate: { find: ['rate', 'interest'], pos: 3 },
      location: { find: ['location', 'place'], pos: 4 }, note: { find: ['note', 'remark'], pos: 5 },
    });
    data.forEach((r, i) => {
      if (blank(r)) return;
      const n = i + 2;
      const name = cellText(r[c.name]);
      const cost = cellNum(r[c.cost]);
      const rate = cellRate(r[c.rate]);
      if (!name) return bad(n, 'property name is missing');
      if (!(cost > 0)) return bad(n, 'principal must be above zero');
      items.push({ name, date: cellDate(r[c.date], year) || '', cost, rate: rate == null ? null : Number((rate * 100).toFixed(4)), location: cellText(r[c.location]), note: cellText(r[c.note]) });
    });
  }
  return { items, errors, assetNames };
}

function previewTable(type, items) {
  const head = {
    daily: ['Date', 'Type', 'Category', 'Amount'], portfolio: ['Month', 'Assets', 'Total'],
    fds: ['Date', 'Capital', 'Rate', 'Closed'], loans: ['Loan', 'Given', 'Capital', 'Released'], gold: ['Date', 'Carat', 'Grams', 'Invested'],
    stocks: ['Stock', 'Date', 'Qty', 'Invested'], land: ['Property', 'Start', 'Principal', 'Rate'],
  }[type];
  const cells = it => {
    switch (type) {
      case 'daily': return [fmtDate(it.date), it.type === 'income' ? 'Income' : 'Expense', it.cat, inr(it.amount, decimalsFor(it.amount))];
      case 'portfolio': return [it.month, Object.keys(it.values).length, inr(sum(Object.values(it.values)))];
      case 'fds': return [fmtDate(it.given), inr(it.capital), `${Number((it.rate * 100).toFixed(2))}%`, it.release ? fmtDate(it.release) : 'Open'];
      case 'loans': return [it.ref || '—', fmtDate(it.given), inr(it.capital), it.release ? fmtDate(it.release) : 'Open'];
      case 'stocks': return [it.name, fmtDate(it.date), num2(it.qty), inr(it.invested)];
      case 'land': return [it.name, it.date ? fmtDate(it.date) : 'Auto', inr(it.cost), it.rate != null ? `${it.rate}% a month` : 'Auto'];
      default: return [fmtDate(it.date), `${it.carat}K`, num2(it.grams), inr(it.invested)];
    }
  };
  return `<div class="scroll"><table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>
    ${items.slice(0, 6).map(it => `<tr>${cells(it).map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>${items.length > 6 ? `<p class="note" style="margin:6px 0 0">Showing 6 of ${items.length} rows.</p>` : ''}`;
}

const uploadLog = [];
function viewUpload() {
  const u = ui.up, T = UPLOAD_TYPES[u.type];
  const tiles = Object.entries(UPLOAD_TYPES).map(([k, t]) => `
    <button class="tile" data-up="type" data-value="${k}" aria-pressed="${u.type === k}">
      <span class="tile-ic">${t.icon}</span><b>${t.title}</b><small>${t.sub}</small>
    </button>`).join('');
  const years = [...new Set([...allYears(), new Date().getFullYear() + 1, u.year])].sort((a, b) => a - b);
  const parsed = u.rows ? parseUpload(u.type, u.rows, u.year) : null;

  const preview = parsed ? `
    <section class="card">
      <h2>Step 4 · Preview and confirm</h2>
      <p style="margin:0 0 10px"><b>${parsed.items.length}</b> row${parsed.items.length === 1 ? '' : 's'} ready${parsed.errors.length ? ` · <span class="neg">${parsed.errors.length} skipped</span>` : ''} <span class="muted">from ${esc(u.fileName)}${u.sheet ? ` (sheet “${esc(u.sheet)}”)` : ''}</span></p>
      ${parsed.errors.length ? `<ul class="errs">${parsed.errors.slice(0, 5).map(e => `<li>${esc(e)}</li>`).join('')}${parsed.errors.length > 5 ? `<li>…and ${parsed.errors.length - 5} more</li>` : ''}</ul>` : ''}
      ${parsed.items.length ? previewTable(u.type, parsed.items) : '<p class="muted">Nothing could be read with this type. Check Step 1 and the column format.</p>'}
      <label class="check"><input type="checkbox" data-up-check ${u.replace ? 'checked' : ''}><span>${T.replaceLabel}</span></label>
      <div class="btns" style="margin-top:12px">
        <button class="primary" data-act="upImport" ${parsed.items.length ? '' : 'disabled'}>Import ${parsed.items.length} row${parsed.items.length === 1 ? '' : 's'}</button>
        <button class="ghost" data-act="upClear">Clear and start over</button>
      </div>
    </section>` : '';

  return `
    <section class="card">
      <h2>Step 1 · What are you uploading?</h2>
      <div class="tiles">${tiles}</div>
    </section>

    <section class="card">
      <h2>Step 2 · Target year</h2>
      <select data-up-bind="year" data-num aria-label="Target year">${years.map(y => `<option value="${y}" ${y === u.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <p class="note" style="margin:8px 0 0">Used for months and dates that do not include a year. Fixed deposits, gold loans and gold are not tied to a year.</p>
    </section>

    <section class="card">
      <h2>Step 3 · Choose file</h2>
      <label class="dropzone">
        <input type="file" id="upFile" accept=".xlsx,.xls,.csv" hidden>
        <span class="dz-ic">📂</span><b>${u.fileName ? esc(u.fileName) : 'Tap to choose an .xlsx or .csv file'}</b>
        <small>${u.fileName ? 'Tap to choose a different file' : 'or drag and drop it here'}</small>
      </label>
      <div class="colfmt">
        <b>Column format · ${T.title}</b>
        <p class="note" style="margin:4px 0 8px">Row 1 is the header and is skipped. The first sheet is read.</p>
        <ol>${T.cols.map(c => `<li>${esc(c)}</li>`).join('')}</ol>
        <p class="note" style="margin:8px 0">${esc(T.tip)}</p>
        <button class="ghost" data-act="upTemplate">Download template</button>
      </div>
    </section>

    ${preview}

    <section class="card">
      <h2>Session upload log</h2>
      ${uploadLog.length ? `<ul class="log">${uploadLog.map(l => `<li><b>${esc(l.type)}</b><span>${l.count} imported${l.skipped ? `, ${l.skipped} skipped` : ''} · ${esc(l.file)}</span><small>${esc(l.when)}</small></li>`).join('')}</ul>` : '<p class="muted" style="margin:0">No uploads yet this session.</p>'}
    </section>`;
}

async function loadUploadFile(file) {
  if (!file) return;
  if (typeof XLSX === 'undefined') { toast('The Excel reader did not load. Reload the app and try again.'); return; }
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const name = wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
    if (!rows.length) { toast('That file has no rows'); return; }
    ui.up.rows = rows;
    ui.up.fileName = file.name;
    ui.up.sheet = name;
    render();
  } catch (e) {
    console.error('upload failed', e);
    toast('Could not read that file: ' + (e && e.message ? e.message : 'unknown error'));
  }
}

function uploadTemplate() {
  const T = UPLOAD_TYPES[ui.up.type];
  const head = T.headerSample || T.cols;
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [head.map(q).join(',')].concat(T.sample.map(r => r.map(q).join(',')));
  download(`template-${ui.up.type}.csv`, 'text/csv', rows.join('\n'));
}

function runImport() {
  if (liveGuard()) return;
  const u = ui.up, T = UPLOAD_TYPES[u.type];
  if (!u.rows) return;
  const { items, errors } = parseUpload(u.type, u.rows, u.year);
  if (!items.length) { toast('Nothing to import'); return; }
  if (u.type === 'daily') {
    if (u.replace) { const yrs = new Set(items.map(i => +i.date.slice(0, 4))); state.tx = state.tx.filter(t => !yrs.has(+t.date.slice(0, 4))); }
    items.forEach(i => state.tx.push({ id: newId(), ...i }));
  } else if (u.type === 'portfolio') {
    if (u.replace) { const yrs = new Set(items.map(i => +i.month.slice(0, 4))); Object.keys(state.assets).forEach(k => { if (yrs.has(+k.slice(0, 4))) delete state.assets[k]; }); }
    items.forEach(i => {
      Object.keys(i.values).forEach(n => { if (!state.assetNames.includes(n)) state.assetNames.push(n); });
      state.assets[i.month] = { ...(u.replace ? {} : state.assets[i.month] || {}), ...i.values };
    });
  } else if (u.type === 'fds') {
    if (u.replace) state.fds = [];
    items.forEach(i => state.fds.push(ensureReceived({ id: 'F' + newId(), ...i })));
  } else if (u.type === 'loans') {
    if (u.replace) state.loans = [];
    items.forEach(i => state.loans.push({ id: newId(), ...i }));
  } else if (u.type === 'gold') {
    if (u.replace) state.gold = [];
    items.forEach(i => state.gold.push({ id: 'G' + newId(), ...i }));
  } else if (u.type === 'stocks') {
    if (u.replace) { state.stocks = []; state.stockPrices = {}; }
    items.forEach(i => {
      const { current, ...lot } = i;
      state.stocks.push({ id: 'T' + newId(), ...lot });
      if (current > 0) state.stockPrices[symKey(i.name)] = current;
    });
  } else if (u.type === 'land') {
    if (u.replace) state.land = [];
    items.forEach(i => state.land.push({ id: 'N' + newId(), name: i.name, location: i.location, date: i.date, cost: i.cost, rate: i.rate, note: i.note, values: {} }));
  }
  persist();
  uploadLog.unshift({ type: T.title, count: items.length, skipped: errors.length, file: u.fileName, when: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
  ui.up.rows = null; ui.up.fileName = ''; ui.up.sheet = '';
  toast(`${items.length} row${items.length === 1 ? '' : 's'} imported`);
  render();
}

/* ================================================================
   Stocks
   ================================================================ */
const symKey = s => String(s || '').trim().toUpperCase();
const stockPrice = name => Number((state.stockPrices || {})[symKey(name)]) || 0;
function stockInfo(s) {
  const p = stockPrice(s.name);
  const value = p ? s.qty * p : null;
  return { price: p, value, pl: value == null ? null : value - s.invested };
}
function stockGroups() {
  const map = {};
  for (const s of state.stocks) {
    const k = symKey(s.name);
    const g = map[k] || (map[k] = { key: k, name: s.name, qty: 0, invested: 0, lots: 0 });
    g.qty += s.qty; g.invested += s.invested; g.lots += 1;
  }
  return Object.values(map).sort((a, b) => b.invested - a.invested);
}
const plText = v => (v == null ? '—' : (v >= 0 ? '+' : '−') + inr(Math.abs(v)));
const plCls = v => (v == null ? '' : v >= 0 ? 'pos' : 'neg');

/* CSV that Excel opens directly; the first columns match the Upload format, so a file can be imported back */
function exportRows(filename, rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  download(`${filename}-${todayISO()}.csv`, 'text/csv', '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'));
}
const r2 = n => Math.round(n * 100) / 100;
function exportStocks() {
  if (!state.stocks.length) return toast('No stocks to export yet');
  const list = [...state.stocks].sort((a, b) => a.name.localeCompare(b.name) || a.date.localeCompare(b.date));
  exportRows('stocks', [['Stock', 'Buy date', 'Quantity', 'Buy price', 'Total invested', 'Current price', 'Note', 'Value now', 'Profit or loss']].concat(list.map(s => {
    const I = stockInfo(s);
    return [s.name, s.date, s.qty, s.price, s.invested, I.price || '', s.note, I.value == null ? '' : r2(I.value), I.pl == null ? '' : r2(I.pl)];
  })));
}
function exportLand() {
  if (!state.land.length) return toast('No land to export yet');
  const now = landNowKey();
  exportRows('land-properties', [['Property', 'Start date', 'Principal', 'Interest per month %', 'Location', 'Note', 'Interest so far', 'Value now', 'As of month']].concat(landResolve().map(r => {
    const v = r.start && r.start <= now ? landValueAt(r, now) : r.l.cost;
    return [r.l.name, r.l.date || (r.start ? r.start + '-01' : ''), r.l.cost, r.rate == null ? '' : Number((r.rate * 100).toFixed(4)), r.l.location, r.l.note, r2(v - r.l.cost), r2(v), now];
  })));
}
function exportLandMonths() {
  const rows = landSeries();
  if (!rows.length) return toast('No monthly figures to export yet');
  exportRows('land-month-by-month', [['Month', 'Principal', 'Interest so far', 'Total', 'Interest this month']].concat(rows.map(r => [r.mk, r2(r.principal), r2(r.interest), r2(r.value), r2(r.change)])));
}

/* upload straight from the Stocks or Land page (same columns as Export and the templates) */
function openImportDialog(type) {
  const T = UPLOAD_TYPES[type];
  let parsed = null;
  const body = `
    <label class="dropzone" style="cursor:pointer"><input type="file" id="sheetFile" accept=".xlsx,.xls,.csv" hidden><span class="dz-ic">📂</span><b id="sheetName">Tap to choose an .xlsx or .csv file</b></label>
    <p class="note" style="margin:0">Columns: ${T.cols.map(esc).join(', ')}. Row 1 is the header. ${esc(T.tip)}</p>
    <button type="button" class="ghost" data-sheet-act="template">Download template</button>
    <div id="sheetPreview"></div>
    <label class="check"><input type="checkbox" name="replace"><span>${T.replaceLabel}</span></label>
    <div class="sheet-actions"><span class="grow"></span><button type="submit" class="primary">Import</button></div>`;
  openSheet(`Upload ${type === 'land' ? 'land' : 'stocks'}`, body, {
    submit: f => {
      if (!parsed || !parsed.items.length) { toast('Choose a file with at least one valid row'); return false; }
      const replace = f.elements.replace.checked;
      if (replace && !confirm(T.replaceLabel + '?')) return false;
      if (type === 'stocks') {
        if (replace) { state.stocks = []; state.stockPrices = {}; }
        parsed.items.forEach(({ current, ...lot }) => {
          state.stocks.push({ id: 'T' + newId(), ...lot });
          if (current > 0) state.stockPrices[symKey(lot.name)] = current;
        });
      } else {
        if (replace) state.land = [];
        parsed.items.forEach(i => state.land.push({ id: 'N' + newId(), ...i, values: {} }));
      }
      persist(); toast(`${parsed.items.length} row${parsed.items.length === 1 ? '' : 's'} imported`); render(); return true;
    },
    actions: {
      template: () => exportRows(`template-${type}`, [T.headerSample || T.cols].concat(T.sample)),
    },
    onChange: async (f, e) => {
      if (e.target.id !== 'sheetFile' || !e.target.files[0]) return;
      const file = e.target.files[0];
      const out = f.querySelector('#sheetPreview');
      parsed = null;
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null, blankrows: false });
        parsed = parseUpload(type, rows, ui.year);
        f.querySelector('#sheetName').textContent = file.name;
        out.innerHTML = `<p style="margin:0 0 8px"><b>${parsed.items.length}</b> ready${parsed.errors.length ? ` · <span class="neg">${parsed.errors.length} skipped</span>` : ''}</p>
          ${parsed.errors.length ? `<ul class="errs">${parsed.errors.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          ${parsed.items.length ? previewTable(type, parsed.items) : ''}`;
      } catch (err) {
        console.error(err);
        out.innerHTML = '<p class="neg" style="margin:0">That file could not be read.</p>';
      }
    },
  });
}

/* the monthly Stock/REIT balance kept in Portfolio (in the live copy this comes from AHA) */
function stockBalanceCard() {
  const keys = assetKeys().filter(k => state.assets[k].Stock != null);
  if (!keys.length) return '';
  const val = k => state.assets[k].Stock;
  const lk = keys[keys.length - 1], pk = keys[keys.length - 2];
  const d = pk ? val(lk) - val(pk) : null;
  const recent = keys.slice(-12);
  const rows = recent.map((k, i) => {
    const prev = keys[keys.length - recent.length + i - 1];
    const c = prev ? val(k) - val(prev) : null;
    return `<tr><td>${monthShort(k, true)}</td><td>${inr(val(k))}</td><td class="${c == null ? '' : plCls(c)}">${c == null ? '—' : plText(c)}</td></tr>`;
  }).reverse().join('');
  return `
    <section class="card">
      <div class="card-head"><h2>Stock / REIT balance</h2><span class="muted">${monthShort(lk, true)}</span></div>
      <div class="rate-big">${inr(val(lk))}</div>
      <p class="note" style="margin:4px 0 12px">${d == null ? 'From Portfolio.' : `<span class="${plCls(d)}">${plText(d)}</span> since ${monthShort(pk, true)}. From Portfolio; changes include money you added or took out.`}</p>
      ${recent.length > 1 ? svgLine(recent.map((k, i) => ((recent.length - 1 - i) % 2 === 0 ? monthShort(k) : '')), recent.map(val)) : ''}
      <div class="scroll"><table class="tbl"><thead><tr><th>Month</th><th>Balance</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table></div>
    </section>`;
}

function viewStocks() {
  const groups = stockGroups();
  const lots = state.stocks.map(s => ({ s, I: stockInfo(s) })).sort((a, b) => b.s.date.localeCompare(a.s.date));
  const invested = sum(state.stocks.map(s => s.invested));
  const priced = lots.filter(l => l.I.value != null);
  const value = sum(priced.map(l => l.I.value));
  const investedPriced = sum(priced.map(l => l.s.invested));
  const pl = priced.length ? value - investedPriced : null;
  const missing = groups.filter(g => !stockPrice(g.name)).length;

  const table = groups.map(g => {
    const p = stockPrice(g.name);
    const gpl = p ? g.qty * p - g.invested : null;
    return `<tr>
      <td><b>${esc(g.name)}</b></td><td>${num2(g.qty)}</td><td>${inr(g.invested / g.qty, 2)}</td>
      <td>${p ? inr(p, 2) : '—'}</td><td class="${plCls(gpl)}">${plText(gpl)}</td>
    </tr>`;
  }).join('');

  const cards = lots.map(({ s, I }) => `
    <button class="fd" data-stock="${esc(s.id)}">
      <div class="fd-top">
        <div class="row-main"><b>${esc(s.name)} · ${num2(s.qty)} shares</b><small>${fmtDate(s.date)} · ${inr(s.price, 2)}/share${s.note ? ' · ' + esc(s.note) : ''}</small></div>
        <span class="pill ${I.pl == null ? '' : I.pl >= 0 ? 'open' : ''}">${I.pl == null ? 'No price' : I.pl >= 0 ? 'In profit' : 'In loss'}</span>
      </div>
      <div class="fd-bot">
        <div><span>Invested</span><b>${inr(s.invested)}</b></div>
        <div><span>Value now</span><b>${I.value == null ? '—' : inr(I.value)}</b></div>
        <div><span>P&amp;L</span><b class="${plCls(I.pl)}">${plText(I.pl)}</b></div>
      </div>
    </button>`).join('');

  return `
    ${stockBalanceCard()}
    <section class="stats">
      ${kpi('Holdings', String(groups.length), `${state.stocks.length} buy lot${state.stocks.length === 1 ? '' : 's'}`)}
      ${kpi('Invested', inr(invested), 'Total cost')}
      ${kpi('Value now', priced.length ? inr(value) : '—', missing && groups.length ? `${missing} stock${missing === 1 ? '' : 's'} without a price` : 'At your prices', priced.length ? 'pos' : '')}
      ${kpi('Profit / loss', plText(pl), pl == null || !investedPriced ? ' ' : pct(pl / investedPriced), plCls(pl))}
    </section>

    ${groups.length ? `<section class="card">
      <div class="card-head"><h2>By stock</h2><button class="ghost" data-act="stockPrices">Update prices</button></div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Stock</th><th>Qty</th><th>Avg cost</th><th>Price</th><th>P&amp;L</th></tr></thead>
        <tbody>${table}</tbody>
      </table></div>
    </section>` : ''}

    <div class="toolrow">
      <div class="btns"><button class="ghost" data-act="uploadStocks">⬆ Upload</button><button class="ghost" data-act="exportStocks">⬇ Export</button></div>
      <button class="primary" data-act="newStock">+ Add stock</button>
    </div>
    ${cards || '<div class="card empty">No stocks recorded yet.</div>'}
    <p class="note">Live share prices are not fetched. Use Update prices to enter today's price for each stock and every lot is valued from it.</p>`;
}

function openStockDialog(s) {
  const isNew = !s;
  const d = s || { name: '', date: todayISO(), qty: '', price: '', invested: '', note: '' };
  const manual = s && Math.round(s.qty * s.price) !== Math.round(s.invested) ? '1' : '';
  const names = [...new Set(state.stocks.map(x => x.name))];
  const body = `
    <div class="fields">
      <label>Stock name or symbol<input name="name" type="text" required maxlength="30" list="stockNames" placeholder="e.g. TCS" value="${esc(d.name)}"></label>
      <datalist id="stockNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Buy date<input name="date" type="date" required value="${esc(d.date)}"></label>
        <label>Quantity<input name="qty" type="number" inputmode="decimal" min="0.0001" step="any" required value="${esc(d.qty)}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Buy price / share (₹)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(d.price)}"></label>
        <label>Total invested (₹)<input name="invested" type="number" inputmode="decimal" min="0" step="0.01" data-manual="${manual}" value="${esc(d.invested)}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Current price (₹, optional)<input name="current" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(s ? stockPrice(s.name) || '' : '')}"></label>
        <label>Note<input name="note" type="text" maxlength="80" value="${esc(d.note || '')}"></label>
      </div>
    </div>
    <div class="sheet-actions">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add stock' : 'Save'}</button>
    </div>`;
  openSheet(isNew ? 'Add stock' : 'Stock lot', body, {
    submit: f => saveStock(f, s ? s.id : null),
    actions: { del: () => deleteStock(s.id) },
    onInput: (f, e) => {
      const n = e.target.name;
      if (n === 'invested') { f.elements.invested.dataset.manual = '1'; return; }
      if ((n === 'qty' || n === 'price') && f.elements.invested.dataset.manual !== '1') {
        const t = Number(f.elements.qty.value) * Number(f.elements.price.value);
        f.elements.invested.value = t > 0 ? Math.round(t * 100) / 100 : '';
      }
    },
  });
}
function saveStock(form, id) {
  const name = String(form.elements.name.value || '').trim();
  const date = form.elements.date.value;
  const qty = Number(form.elements.qty.value);
  let price = Number(form.elements.price.value);
  let invested = Number(form.elements.invested.value);
  const current = Number(form.elements.current.value);
  if (!name) { toast('Enter the stock name'); return false; }
  if (!date) { toast('Pick the buy date'); return false; }
  if (!(qty > 0)) { toast('Enter the quantity'); return false; }
  if (!(invested > 0) && price > 0) invested = Math.round(qty * price * 100) / 100;
  if (!(price > 0) && invested > 0) price = Math.round((invested / qty) * 100) / 100;
  if (!(invested > 0)) { toast('Enter the buy price or the total invested'); return false; }
  const rec = { id: id || 'T' + newId(), name, date, qty, price, invested, note: String(form.elements.note.value || '').trim() };
  if (id) {
    const i = state.stocks.findIndex(x => x.id === id);
    if (i >= 0) state.stocks[i] = rec; else state.stocks.push(rec);
  } else state.stocks.push(rec);
  if (current > 0) state.stockPrices[symKey(name)] = current;
  persist();
  toast(id ? 'Stock updated' : 'Stock added');
  render();
  return true;
}
function deleteStock(id) {
  if (!confirm('Delete this stock lot?')) return;
  state.stocks = state.stocks.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Stock deleted');
  render();
}
function openStockPricesDialog() {
  const groups = stockGroups();
  if (!groups.length) { toast('Add a stock first'); return; }
  const body = `
    <p class="note" style="margin:0">Enter today's price per share. Leave a box empty to remove its price.</p>
    <div class="assets-grid">${groups.map(g => `
      <label>${esc(g.name)}
        <input type="number" inputmode="decimal" min="0" step="0.01" data-sym="${esc(g.key)}" value="${stockPrice(g.name) || ''}" placeholder="₹ per share">
      </label>`).join('')}</div>
    <div class="sheet-actions"><span class="grow"></span><button type="submit" class="primary">Save prices</button></div>`;
  openSheet('Update prices', body, {
    submit: f => {
      f.querySelectorAll('input[data-sym]').forEach(inp => {
        const v = Number(inp.value);
        if (inp.value.trim() !== '' && v > 0) state.stockPrices[inp.dataset.sym] = v;
        else delete state.stockPrices[inp.dataset.sym];
      });
      persist(); toast('Prices saved'); render(); return true;
    },
  });
}

/* ================================================================
   Land: a real-estate investment that earns simple interest on its principal.
   After k months it is worth  principal + principal × monthly rate × k  (the interest never compounds).
   ================================================================ */
const monthKeyNow = () => todayISO().slice(0, 7);
const monthShort = (mk, withYear) => {
  const [y, m] = mk.split('-').map(Number);
  return withYear ? `${MON[m - 1]} ${String(y).slice(2)}` : MON[m - 1];
};
const monthLong = mk => { const [y, m] = mk.split('-').map(Number); return `${MON_LONG[m - 1]} ${y}`; };
const nextMonth = mk => { const [y, m] = mk.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; };
const fmtRate = r => `${Number((r * 100).toFixed(2))}%`;
const signedPct = v => (v == null ? '—' : (v >= 0 ? '+' : '−') + (Math.abs(v) * 100).toFixed(1) + '%');

/* interest is booked at month-end, so "now" is the last month-end that has passed */
function landNowKey() {
  const t = todayDate();
  const lastDay = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return t.getDate() === lastDay ? monthKeyNow() : monthAddKey(monthKeyNow(), -1);
}
/* the Land balance you keep in Portfolio: its usual monthly rise is the interest earned each month */
function landPortfolioInfo() {
  const keys = assetKeys().filter(k => state.assets[k] && state.assets[k].Land != null);
  if (keys.length < 2) return null;
  const vals = keys.map(k => state.assets[k].Land);
  const diffs = vals.slice(1).map((v, i) => v - vals[i]).filter(d => d > 0).sort((a, b) => a - b);
  if (!diffs.length) return null;
  return { inc: diffs[Math.floor(diffs.length / 2)], lastKey: keys[keys.length - 1], lastValue: vals[vals.length - 1] };
}
/* rate and start date for every property; blanks are worked out from Portfolio */
function landResolve() {
  const info = landPortfolioInfo();
  const lands = state.land;
  const own = l => (l.rate != null && l.rate !== '' ? Number(l.rate) / 100 : null);
  const legacy = l => {   // older records that stored monthly values
    const vk = Object.keys(l.values || {}).sort();
    if (vk.length < 2 || !(l.cost > 0)) return null;
    const d = [];
    for (let i = 1; i < vk.length; i++) d.push((l.values[vk[i]] - l.values[vk[i - 1]]) / Math.max(1, monthDiff(vk[i - 1], vk[i])));
    d.sort((a, b) => a - b);
    const m = d[Math.floor(d.length / 2)];
    return m > 0 ? m / l.cost : null;
  };
  /* blank rate = the Portfolio Land balance's monthly rise ÷ the principal of properties that have no rate of their own */
  const needAuto = lands.filter(l => own(l) == null && legacy(l) == null);
  const base = sum(needAuto.map(l => l.cost));
  const autoRate = info && base > 0 ? info.inc / base : null;
  return lands.map(l => {
    let rate = own(l);
    const rateAuto = rate == null;
    if (rateAuto) rate = legacy(l) ?? autoRate;
    let start = l.date ? l.date.slice(0, 7) : null, startAuto = false;
    if (!start && lands.length === 1 && info && rate > 0 && info.lastValue > l.cost) {
      start = monthAddKey(info.lastKey, -Math.round((info.lastValue - l.cost) / (l.cost * rate)));
      startAuto = true;
    }
    if (!start) { const vk = Object.keys(l.values || {}).sort(); if (vk.length) { start = vk[0]; startAuto = true; } }
    return { l, rate, rateAuto, start, startAuto };
  });
}
function landValueAt(r, mk) {
  if (!r.start || mk < r.start) return 0;
  if (r.rate == null) return r.l.cost;
  return r.l.cost * (1 + r.rate * monthDiff(r.start, mk));
}
/* totals at every month-end from the first investment to now */
function landSeries(res = landResolve()) {
  const started = res.filter(r => r.start);
  if (!started.length) return [];
  const first = started.map(r => r.start).sort()[0];
  const nowKey = landNowKey();
  const end = nowKey < first ? first : nowKey;
  const rows = [];
  let prev = null;
  for (let mk = first; mk <= end; mk = nextMonth(mk)) {
    const live = started.filter(r => r.start <= mk);
    const value = sum(live.map(r => landValueAt(r, mk)));
    const principal = sum(live.map(r => r.l.cost));
    const added = sum(started.filter(r => r.start === mk).map(r => r.l.cost));
    const change = prev ? value - prev.value - added : 0;
    const row = { mk, value, principal, interest: value - principal, added, change, pct: prev && prev.value > 0 ? change / prev.value : null };
    rows.push(row);
    prev = row;
  }
  return rows;
}
function landSummary(res = landResolve()) {
  const rows = landSeries(res);
  const last = rows[rows.length - 1];
  const principal = sum(state.land.map(l => l.cost));
  const monthly = sum(res.map(r => r.l.cost * (r.rate || 0)));
  return { rows, last, principal, value: last ? last.value : principal, interest: last ? last.interest : 0, monthly,
    yieldYr: principal ? (monthly * 12) / principal : 0, missingRate: res.some(r => r.rate == null) };
}

/* each calendar year: interest earned against what you actually had at work on 1 January (principal + interest so far) */
function landYearReturns(res) {
  const started = res.filter(r => r.start && r.rate != null);
  if (!started.length) return [];
  const firstYear = Math.min(...started.map(r => +r.start.slice(0, 4)));
  const out = [];
  for (let y = +landNowKey().slice(0, 4); y > firstYear && out.length < 6; y--) {
    const openKey = `${y - 1}-12`;
    const live = started.filter(r => r.start <= openKey);
    if (!live.length) continue;
    const opening = sum(live.map(r => landValueAt(r, openKey)));
    const monthly = sum(live.map(r => r.l.cost * r.rate));
    const compound = sum(live.map(r => landValueAt(r, openKey) * (Math.pow(1 + r.rate, 12) - 1)));
    out.push({ y, opening, monthly, interest: monthly * 12, perMonth: monthly / opening, perYear: (monthly * 12) / opening, compound });
  }
  return out;
}

function viewLand() {
  const res = landResolve();
  const S = landSummary(res);
  const rows = S.rows, last = S.last;
  const recent = rows.slice(-24);
  const multiYear = recent.length && recent[0].mk.slice(0, 4) !== recent[recent.length - 1].mk.slice(0, 4);
  const step = Math.max(1, Math.ceil(recent.length / 6));
  const labels = recent.map((r, i) => ((recent.length - 1 - i) % step === 0 ? monthShort(r.mk, multiYear) : ''));
  const tableRows = rows.slice(-12).reverse().map(r => `
    <tr><td>${monthShort(r.mk, true)}</td><td>${inr(r.interest)}</td><td>${inr(r.value)}</td>
    <td class="${r.change > 0 ? 'pos' : ''}">${r.pct == null ? '—' : plText(r.change)}</td></tr>`).join('');

  /* looking ahead: value at future month-ends */
  const ahead = last && S.monthly > 0 ? [6, 12, 24, 60].map(k => {
    const mk = monthAddKey(last.mk, k);
    const v = sum(res.filter(r => r.start).map(r => landValueAt(r, mk)));
    return `<tr><td>${monthShort(mk, true)}<br><small>in ${k >= 12 ? `${k / 12} yr${k === 12 ? '' : 's'}` : `${k} months`}</small></td><td>${inr(v)}</td><td class="pos">${plText(v - S.principal)}</td></tr>`;
  }).join('') : '';
  const remain = last && S.monthly > 0 ? Math.max(0, (S.principal - S.interest) / S.monthly) : null;

  const cards = [...res].sort((a, b) => b.l.cost - a.l.cost).map(r => {
    const nowKey = landNowKey();
    const v = r.start && r.start <= nowKey ? landValueAt(r, nowKey) : r.l.cost;
    return `
    <button class="fd" data-land="${esc(r.l.id)}">
      <div class="fd-top">
        <div class="row-main"><b>${esc(r.l.name)}</b><small>${r.l.location ? esc(r.l.location) + ' · ' : ''}${r.start ? 'from ' + monthLong(r.start) + (r.startAuto || r.l.dateAuto ? ' (auto)' : '') : 'start date needed'}${r.l.note ? ' · ' + esc(r.l.note) : ''}</small></div>
        <span class="pill ${r.rate == null ? 'warn' : 'open'}">${r.rate == null ? 'Add a rate' : fmtRate(r.rate) + ' a month' + (r.rateAuto ? ' (auto)' : '')}</span>
      </div>
      <div class="fd-bot">
        <div><span>Principal</span><b>${inr(r.l.cost)}</b></div>
        <div><span>Interest so far</span><b class="pos">${inr(v - r.l.cost)}</b></div>
        <div><span>Value now</span><b>${inr(v)}</b></div>
      </div>
    </button>`;
  }).join('');

  return `
    ${S.missingRate && state.land.length ? `<section class="card nudge"><h2 style="margin:0 0 4px">A rate is missing</h2><small>Add the interest rate to a property, or keep your Land balance in Portfolio for two or more months so it can be worked out.</small></section>` : ''}
    <section class="stats">
      ${kpi('Principal', inr(S.principal), `${state.land.length} propert${state.land.length === 1 ? 'y' : 'ies'}`)}
      ${kpi('Value now', last ? inr(S.value) : '—', last ? `Month-end ${monthLong(last.mk)}` : 'Add a property', last ? 'pos' : '')}
      ${kpi('Interest earned', inr(S.interest), S.principal ? `${pct(S.interest / S.principal, 1)} of principal` : ' ', 'pos')}
      ${kpi('Interest / month', inr(S.monthly), S.principal ? `${fmtRate(S.monthly / S.principal)} a month · ${(S.yieldYr * 100).toFixed(1)}% a year` : ' ', 'pos')}
    </section>

    ${rows.length > 1 ? `
    <section class="card">
      <div class="card-head"><h2>Principal and interest by month</h2><span class="muted">${recent.length} months</span></div>
      ${svgLine(labels, recent.map(r => r.value))}
    </section>` : ''}
    ${rows.length ? `
    <section class="card">
      <div class="card-head"><h2>Month by month</h2></div>
      <div class="scroll"><table class="tbl tight">
        <thead><tr><th>Month</th><th>Interest</th><th>Total</th><th>+ Month</th></tr></thead>
        <tbody>${tableRows}</tbody>
      </table></div>
    </section>` : ''}
    ${landYearReturns(res).length ? (() => {
      const yr = landYearReturns(res), c = yr[0];
      return `
    <section class="card">
      <div class="card-head"><h2>Real return on principal + interest</h2><span class="muted">${c.y}</span></div>
      <div class="preview" style="margin-bottom:12px">
        <div><span>On 31 Dec ${c.y - 1}</span><b>${short(c.opening)}</b></div>
        <div><span>Per month</span><b>${(c.perMonth * 100).toFixed(2)}%</b></div>
        <div><span>Per year</span><b class="pos">${(c.perYear * 100).toFixed(2)}%</b></div>
      </div>
      <div class="scroll"><table class="tbl tight">
        <thead><tr><th>Year</th><th>1 Jan balance</th><th>Real %</th><th>If compounded</th></tr></thead>
        <tbody>${yr.map(r => `<tr><td>${r.y}</td><td>${short(r.opening)}</td><td class="pos">${(r.perYear * 100).toFixed(2)}%</td><td>${short(r.compound)}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="note" style="margin:10px 0 0">You are paid ${inr(c.monthly)} a month on the principal only. Measured against principal plus the interest built up by 31 December ${c.y - 1}, that is ${(c.perYear * 100).toFixed(2)}% for ${c.y}. "If compounded" is what that same balance would earn in the year at your monthly rate with compounding: ${short(c.compound)} instead of ${short(c.interest)}.</p>
    </section>`; })() : ''}
    ${ahead ? `
    <section class="card">
      <div class="card-head"><h2>Looking ahead</h2></div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Month-end</th><th>Value</th><th>Interest to date</th></tr></thead>
        <tbody>${ahead}</tbody>
      </table></div>
      <p class="note" style="margin:10px 0 0">Simple interest adds the same ${inr(S.monthly)} every month. ${remain != null ? `Interest will equal your principal, doubling the money, in about <b>${yrsText(remain / 12)}</b> (around ${monthLong(monthAddKey(last.mk, Math.ceil(remain)))}).` : ''}</p>
    </section>` : ''}

    <div class="toolrow">
      <div class="btns"><button class="ghost" data-act="uploadLand">⬆ Upload</button><button class="ghost" data-act="exportLand">⬇ Properties</button><button class="ghost" data-act="exportLandMonths">⬇ Month by month</button></div>
      <button class="primary" data-act="newLand">+ Add land</button>
    </div>
    ${cards || '<div class="card empty">No land added yet. Add the principal you invested and the interest rate, or leave the rate blank to work it out from your Portfolio balance.</div>'}
    <p class="note">Interest is simple: principal × monthly rate × months, added at each month-end. It is not compounded, so every month adds the same amount and the percentage growth on the total slowly shrinks.</p>`;
}

function openLandDialog(l) {
  const isNew = !l;
  const d = l || { name: '', location: '', date: '', cost: '', rate: null, note: '' };
  const info = landPortfolioInfo();
  const body = `
    <div class="fields">
      <label>Property name<input name="name" type="text" required maxlength="60" placeholder="e.g. Plot near highway" value="${esc(d.name)}"></label>
      <label>Location (optional)<input name="location" type="text" maxlength="80" value="${esc(d.location || '')}"></label>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Principal invested (₹)<input name="cost" type="number" inputmode="decimal" min="1" step="1" required value="${esc(d.cost)}"></label>
        <label>Interest per month (%)<input name="rate" type="number" inputmode="decimal" min="0" max="20" step="any" placeholder="Auto" value="${d.rate == null ? '' : esc(d.rate)}"></label>
      </div>
      <label>Start date<input name="date" type="date" value="${esc(d.date || '')}"></label>
      <p class="note" style="margin:0">Leave the rate or the start date blank to work them out from your Portfolio${info ? `: your Land balance rises about ${inr(info.inc)} a month, so a blank rate is that amount ÷ the principal of the properties with no rate` : ' (needs your Land balance for two or more months)'}. A blank start date can only be worked out when you have a single property.</p>
      <label>Note (optional)<input name="note" type="text" maxlength="120" value="${esc(d.note || '')}"></label>
    </div>
    <div class="sheet-actions">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add land' : 'Save'}</button>
    </div>`;
  openSheet(isNew ? 'Add land' : 'Land', body, {
    submit: f => saveLand(f, l ? l.id : null),
    actions: { del: () => deleteLand(l.id) },
  });
}
function saveLand(form, id) {
  const name = String(form.elements.name.value || '').trim();
  const cost = Number(form.elements.cost.value);
  const rateRaw = form.elements.rate.value.trim();
  if (!name) { toast('Enter a property name'); return false; }
  if (!(cost > 0)) { toast('Enter the principal invested'); return false; }
  if (rateRaw !== '' && !(Number(rateRaw) >= 0)) { toast('Enter a valid interest rate'); return false; }
  const old = id ? state.land.find(x => x.id === id) : null;
  const rec = {
    id: id || 'N' + newId(), name,
    location: String(form.elements.location.value || '').trim(),
    date: form.elements.date.value || '',
    cost,
    rate: rateRaw === '' ? null : Number(rateRaw),
    note: String(form.elements.note.value || '').trim(),
    values: { ...(old ? old.values : {}) },
  };
  if (id) {
    const i = state.land.findIndex(x => x.id === id);
    if (i >= 0) state.land[i] = rec; else state.land.push(rec);
  } else state.land.push(rec);
  /* keep a worked-out start date, so it survives adding more properties later */
  const worked = landResolve().find(x => x.l.id === rec.id);
  if (!rec.date && worked && worked.start) { rec.date = worked.start + '-01'; rec.dateAuto = true; }
  if (rec.date && !form.elements.date.value) rec.dateAuto = !!rec.dateAuto; else rec.dateAuto = false;
  persist();
  toast(id ? 'Land updated' : 'Land added');
  render();
  return true;
}
function deleteLand(id) {
  if (!confirm('Delete this property?')) return;
  state.land = state.land.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Land deleted');
  render();
}

/* ================================================================
   Growth & outlook
   ================================================================ */
const monthDiff = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
const doublingYears = g => (g != null && g > 0 ? Math.log(2) / Math.log(1 + g) : null);
const yrsText = y => (y == null ? '—' : y >= 100 ? '100+ yrs' : (y < 10 ? y.toFixed(1) : String(Math.round(y))) + ' yrs');
const endFrac = mk => +mk.slice(0, 4) + +mk.slice(5, 7) / 12;
function doublingWhen(mk, dy) {
  if (dy == null) return '—';
  const t = endFrac(mk) + dy;
  const y = Math.floor(t - 1e-9);
  const part = t - y;
  return `${part < 0.34 ? 'early' : part < 0.67 ? 'mid' : 'late'} ${y}`;
}

/* growth of total net worth for every year that has balances */
function nwYearRows() {
  const keys = assetKeys();
  if (keys.length < 2) return { rows: [], base: null };
  const total = k => rowTotal(state.assets[k]);
  const years = [...new Set(keys.map(k => +k.slice(0, 4)))];
  const rows = [];
  years.forEach(y => {
    const ks = keys.filter(k => +k.slice(0, 4) === y);
    const prev = keys.filter(k => +k.slice(0, 4) === y - 1);
    const startKey = prev.length ? prev[prev.length - 1] : ks[0];
    const endKey = ks[ks.length - 1];
    if (startKey === endKey) return;
    const start = total(startKey), end = total(endKey);
    if (!(start > 0)) return;
    const months = monthDiff(startKey, endKey);
    const g = end / start - 1;
    rows.push({ year: y, startKey, endKey, start, end, months, g, annual: Math.pow(Math.max(1 + g, 0.0001), 12 / months) - 1, dy: doublingYears(g) });
  });
  return { rows, base: rows.length ? { key: rows[0].startKey, value: rows[0].start } : null };
}
/* keep applying the latest year's growth until the money has doubled from where tracking began */
function nwProjection(rows, base) {
  if (!rows.length) return [];
  const last = rows[rows.length - 1];
  const out = [];
  if (!(last.g > 0)) return out;
  let value = last.end, y = last.year, mult = value / base.value;
  for (let i = 0; i < 40 && mult < 2; i++) {
    y += 1; value *= 1 + last.g; mult = value / base.value;
    out.push({ year: y, value, mult, g: last.g });
  }
  return out;
}

function growthBanner() {
  const { rows } = nwYearRows();
  const cur = rows[rows.length - 1];
  const title = cur && cur.dy ? `Net worth doubles in about ${yrsText(cur.dy)}` : 'Growth & outlook';
  const sub = cur
    ? (cur.dy ? `At ${pct(cur.g, 1)} growth in ${cur.year}, around ${doublingWhen(cur.endKey, cur.dy)}. Tap for yearly doubling, returns by asset and the 2027 outlook.`
              : `${signedPct(cur.g)} in ${cur.year}. Tap for returns by asset and the 2027 outlook.`)
    : 'Doubling time, returns by asset and the 2027 outlook';
  return `<button class="banner" data-nav="growth"><span class="b-ic">📈</span><span class="b-main"><b>${title}</b><small>${sub}</small></span><span class="b-go">›</span></button>`;
}

const GROWTH_CLASSES = [
  { id: 'gold', names: ['Gold'] }, { id: 'stocks', names: ['Stock'] }, { id: 'usd', names: ['USD'] }, { id: 'land', names: ['Land'] },
  { id: 'lending', names: ['Gold Loan', 'NPA'] }, { id: 'cash', names: ['Bank', 'Hand', 'Amazon Pay', 'Cash/INR'] }, { id: 'epf', names: ['EPF'] },
];

function avgMonthlySpend(year) {
  const rows = monthData(year).filter(r => r.exp > 0);
  return rows.length ? sum(rows.map(r => r.exp)) / rows.length : 0;
}

function viewGrowth() {
  const N = window.NOTES || { classes: {}, timeline: [], sources: [], asOf: '', cpi: 6 };
  const { rows, base } = nwYearRows();
  const back = '<button class="link" data-nav="assets" style="margin:0 0 8px">‹ Portfolio</button>';
  if (!rows.length) {
    return `${back}<div class="card empty">Record month-end balances for at least two months in Portfolio and your growth, doubling time and outlook will appear here.</div>`;
  }
  const cur = rows[rows.length - 1];
  const proj = nwProjection(rows, base);
  const keys = assetKeys();
  const latestKey = keys[keys.length - 1];
  const latest = state.assets[latestKey] || {};
  const total = rowTotal(latest);

  /* ---- 1. headline ---- */
  const annualDy = cur.months < 12 ? doublingYears(cur.annual) : null;
  const savedAmt = sum(monthData(cur.year).filter(m => {
    const mk = `${cur.year}-${pad(m.m)}`;
    return mk > cur.startKey && mk <= cur.endKey;
  }).map(m => m.net));
  const savePts = cur.start > 0 ? savedAmt / cur.start : 0;
  const splitNote = savedAmt > 0 && cur.months <= 12
    ? ` Of this, about ${(savePts * 100).toFixed(1)} points came from saving (${inr(savedAmt)} saved, including interest and dividends received) and about ${((cur.g - savePts) * 100).toFixed(1)} points from your assets changing in value.`
    : '';
  const headline = `
    <section class="card dbl">
      <span class="pill ${cur.g >= 0 ? 'open' : ''}">${cur.year} growth ${signedPct(cur.g)}</span>
      <div class="dbl-big">${cur.dy ? yrsText(cur.dy) : 'No doubling'}</div>
      <div class="dbl-lbl">${cur.dy ? `to double your net worth at this rate · ${doublingWhen(cur.endKey, cur.dy)}` : 'Net worth did not grow over this period, so there is no doubling time yet.'}</div>
      <p class="note" style="margin:12px 0 0;text-align:left">
        From ${monthLong(cur.startKey)} to ${monthLong(cur.endKey)} (${cur.months} month${cur.months === 1 ? '' : 's'}) your net worth went ${inr(cur.start)} → ${inr(cur.end)}.
        ${splitNote}
        ${cur.dy ? ` The rule of 72 gives ${(72 / (cur.g * 100)).toFixed(1)} years.` : ''}
        ${cur.months < 12 && annualDy ? ` That period is shorter than a year. Annualised it is ${pct(cur.annual, 1)}, which would double it in ${yrsText(annualDy)}.` : ''}
      </p>
    </section>`;

  /* ---- 2. year by year ---- */
  const tr = rows.map(r => `<tr>
      <td>${r.year}${r.months < 12 ? `<br><small>${r.months} mo</small>` : ''}</td>
      <td class="${r.g >= 0 ? 'pos' : 'neg'}">${signedPct(r.g)}</td><td>${r.dy ? `${yrsText(r.dy)}<br><small>${doublingWhen(r.endKey, r.dy)}</small>` : '—'}</td>
      <td>${(r.end / base.value).toFixed(2)}×</td></tr>`).join('');
  const pr = proj.map((p, i) => `<tr class="proj${i === proj.length - 1 ? ' hit' : ''}">
      <td>${p.year}<br><small>projected</small></td><td>${signedPct(p.g)}</td><td>${i === proj.length - 1 ? '2× reached' : '—'}</td><td>${p.mult.toFixed(2)}×</td></tr>`).join('');
  const chartProj = proj.slice(0, 10);
  const labels = [monthShort(base.key, true), ...rows.map(r => String(r.year)), ...chartProj.map(p => p.year + 'P')];
  const vals = [base.value, ...rows.map(r => r.end), ...chartProj.map(p => p.value)];
  const alreadyDoubled = rows[rows.length - 1].end >= base.value * 2;
  const yearly = `
    <section class="card">
      <div class="card-head"><h2>Growth and doubling, year by year</h2></div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Year</th><th>Growth</th><th>Doubles in</th><th>vs start</th></tr></thead>
        <tbody>${tr}${pr}</tbody>
      </table></div>
      <p class="note" style="margin:10px 0 0">Each year uses that year's own growth, so its doubling time and year change as new balances come in. "vs start" compares with ${monthLong(base.key)} (${inr(base.value)}); doubling means reaching ${inr(base.value * 2)}.
        ${alreadyDoubled ? ' You have already doubled from the start.' : proj.length ? ` Projected rows repeat the latest growth of ${signedPct(cur.g)} a year until 2× is reached.` : ''}</p>
      <div style="margin-top:12px">${svgLine(labels, vals)}</div>
    </section>`;

  /* ---- 3. growth by asset ---- */
  const r = rows.find(x => x.year === ui.year) || cur;
  const A = state.assets[r.startKey] || {}, Z = state.assets[r.endKey] || {};
  const items = state.assetNames.filter(n => Z[n] != null || A[n] != null).map(n => {
    const a = A[n], z = Z[n];
    const g = a > 0 && z != null ? z / a - 1 : null;
    return { n, a, z, g, share: z && r.end ? z / r.end : 0, dy: doublingYears(g) };
  }).sort((x, y) => (y.g ?? -9) - (x.g ?? -9));
  const maxAbs = Math.max(0.01, ...items.map(i => Math.abs(i.g || 0)));
  const assetRows = items.map(i => `
    <div class="gr">
      <div class="gr-top"><b>${esc(i.n)}</b><span class="${i.g == null ? 'muted' : i.g >= 0 ? 'pos' : 'neg'}" style="font-weight:700">${i.g == null ? (i.a > 0 ? 'sold' : 'new') : signedPct(i.g)}</span></div>
      <div class="gr-bar"><div style="width:${i.g == null ? 0 : Math.max(3, (Math.abs(i.g) / maxAbs) * 100).toFixed(1)}%;background:${i.g != null && i.g < 0 ? EXPENSE_COLOR : INCOME_COLOR}"></div></div>
      <small>${i.a != null ? inr(i.a) : '—'} → ${i.z != null ? inr(i.z) : '—'} · ${pct(i.share, 0)} of net worth${i.g != null && i.g >= 1 ? ' · more than doubled' : i.dy ? ` · doubles in ${yrsText(i.dy)}` : ''}</small>
    </div>`).join('');

  const fdT = fdTotals(ui.year), ls = loanSummary(), gr = goldRate();
  const invRows = [];
  if (state.fds.length) invRows.push(['Fixed deposits', inr(fdT.principal), `${inr(fdT.interestAll)} received`, fdT.principal ? `${(fdT.monthlyOpen * 12 / fdT.principal * 100).toFixed(1)}% a yr` : '—', '']);
  if (state.loans.length) invRows.push(['Gold loans', inr(ls.openCapital), `${inr(ls.accruedOpen + ls.realised)} earned`, ls.openCapital ? `${(ls.monthlyInterest * 12 / ls.openCapital * 100).toFixed(1)}% a yr` : '—', '']);
  if (state.gold.length) {
    const inv = sum(state.gold.map(g => g.invested));
    const val = gr.eff ? sum(state.gold.map(g => goldInfo(g).value)) : null;
    invRows.push(['Gold bought', inr(inv), val == null ? 'Set rate' : inr(val), val == null ? '—' : signedPct(val / inv - 1), val == null ? '' : plCls(val - inv)]);
  }
  const pricedLots = state.stocks.filter(s => stockPrice(s.name));
  if (pricedLots.length) {
    const inv = sum(pricedLots.map(s => s.invested)), val = sum(pricedLots.map(s => s.qty * stockPrice(s.name)));
    invRows.push(['Stocks', inr(inv), inr(val), signedPct(val / inv - 1), plCls(val - inv)]);
  }
  if (state.land.length) {
    const lS = landSummary();
    invRows.push(['Land (simple interest)', inr(lS.principal), inr(lS.value), `${(lS.yieldYr * 100).toFixed(1)}% a yr`, '']);
  }
  const invTable = invRows.length ? `
    <section class="card">
      <div class="card-head"><h2>Your tracked investments</h2></div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Investment</th><th>Put in</th><th>Now / earned</th><th>Return</th></tr></thead>
        <tbody>${invRows.map(x => `<tr><td>${x[0]}</td><td>${x[1]}</td><td>${x[2]}</td><td class="${x[4]}">${x[3]}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="note" style="margin:10px 0 0">Deposits, gold loans and land show the rate they pay (1.5% a month is 18% a year, simple). The others show profit or loss on cost.</p>
    </section>` : '';

  const assets = `
    <section class="card">
      <div class="card-head"><h2>Growth by asset</h2><span class="muted">${monthShort(r.startKey, true)} → ${monthShort(r.endKey, true)}</span></div>
      ${assetRows}
      <p class="note" style="margin:12px 0 0">These are changes in balance. They include money you added or withdrew (for example lending more, or moving cash), not only price growth. For real returns see the next card.</p>
    </section>
    ${invTable}`;

  /* ---- 4. risk checks on this portfolio ---- */
  const share = names => (total ? sum(names.map(n => latest[n] || 0)) / total : 0);
  const risks = [];
  const top = Object.entries(latest).sort((a, b) => b[1] - a[1])[0];
  if (top && total && top[1] / total > 0.25) risks.push(['warn', `<b>${esc(top[0])}</b> is ${pct(top[1] / total, 0)} of your net worth, so one asset drives a large part of the result.${top[0] === 'Land' ? ' Land is also the hardest to sell quickly.' : ''}`]);
  const goldShare = share(['Gold', 'Gold Loan']);
  if (goldShare > 0.2) risks.push(['warn', `Gold (${pct(share(['Gold']), 0)}) and Gold Loan (${pct(share(['Gold Loan']), 0)}) together are <b>${pct(goldShare, 0)}</b> of your net worth, and both depend on the gold price. Gold fell about 15% this year.`]);
  const lend = fdT.principal + ls.openCapital;
  if (lend > 0 && total) risks.push(['warn', `Open FDs and gold loans total <b>${inr(lend)}</b> (${pct(lend / total, 0)} of net worth) at about ${lend ? ((fdT.monthlyOpen + ls.monthlyInterest) * 1200 / lend).toFixed(1) : 0}% a year, against 6.6–8.25% at banks. A much higher return usually carries more risk of delay or default.${latest.NPA ? ` Your NPA line is already ${inr(latest.NPA)}.` : ''}`]);
  if (latest.Hand > 0) risks.push(['warn', `<b>${inr(latest.Hand)}</b> is held as cash in hand. At ${N.cpi || 6}% inflation that loses about <b>${inr(latest.Hand * (N.cpi || 6) / 100)}</b> of buying power a year.`]);
  const liquid = sum(['Bank', 'Hand', 'Amazon Pay', 'Cash/INR'].map(n => latest[n] || 0));
  const spend = avgMonthlySpend(ui.year);
  if (spend > 0 && liquid > 0) risks.push(['ok', `Your liquid money (${inr(liquid)}) covers about <b>${Math.round(liquid / spend)} months</b> of spending (${inr(spend)} a month). That is far above the usual 6–12 months, so a large part is idle.`]);
  if (latest.Stock != null && total && latest.Stock / total < 0.1) risks.push(['info', `Stocks are only ${pct(latest.Stock / total, 0)} of your net worth, so equity gains or losses move your total very little.`]);
  if (latest.USD != null && total) risks.push(['info', `US dollars are ${pct(latest.USD / total, 0)} of net worth. They gain when the rupee weakens and lose when it strengthens toward ₹90–92, as SBI expects.`]);
  const riskHTML = `
    <section class="card">
      <div class="card-head"><h2>Risk checks on your portfolio</h2><span class="muted">${monthShort(latestKey, true)}</span></div>
      ${risks.length ? risks.map(([lvl, t]) => `<div class="risk ${lvl}"><span>${lvl === 'warn' ? '⚠️' : lvl === 'ok' ? '✅' : 'ℹ️'}</span><div>${t}</div></div>`).join('') : '<p class="muted">Nothing stands out.</p>'}
    </section>`;

  /* ---- 5. what moved each asset class, and what is next ---- */
  const cls = GROWTH_CLASSES.map(c => {
    const note = (N.classes || {})[c.id];
    if (!note) return '';
    const end = sum(c.names.map(n => latest[n] || 0));
    let s = 0, e = 0;
    c.names.forEach(n => { if (A[n] > 0 && Z[n] != null) { s += A[n]; e += Z[n]; } });
    const g = s > 0 ? e / s - 1 : null;
    const sub = end > 0 ? `${pct(total ? end / total : 0, 0)} of your net worth${g == null ? '' : ` · ${signedPct(g)} in ${r.year}`}` : 'Not in your portfolio snapshot';
    return `
    <details class="fact">
      <summary><span class="f-ic">${note.icon}</span><span class="f-main"><b>${esc(note.title)}</b><small>${sub}</small></span><span class="chev">⌄</span></summary>
      <div class="f-body">
        <h4>What happened in 2026</h4><p>${esc(note.happened)}</p>
        <h4>Looking to 2027</h4><p>${esc(note.outlook)}</p>
        <h4>Worth considering</h4><ul>${note.consider.map(c2 => `<li>${esc(c2)}</li>`).join('')}</ul>
      </div>
    </details>`;
  }).join('');
  const factors = `
    <h3 class="sect">What moved your money, and what is next</h3>
    <p class="note" style="margin:0 0 10px">Notes researched from public news on ${esc(N.asOf)}. Forecasts are opinions and can be wrong. This is information to help you decide, not financial advice.</p>
    ${cls}`;

  const timeline = (N.timeline || []).length ? `
    <section class="card" style="margin-top:14px">
      <div class="card-head"><h2>2026 in brief</h2></div>
      <ul class="tl">${N.timeline.map(t => `<li><span class="tl-ic">${t.icon}</span><div><small>${esc(t.when)}</small><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></li>`).join('')}</ul>
    </section>` : '';

  const sources = (N.sources || []).length ? `
    <details class="fact" style="margin-top:4px">
      <summary><span class="f-ic">🔗</span><span class="f-main"><b>Sources</b><small>${N.sources.length} articles used for these notes</small></span><span class="chev">⌄</span></summary>
      <div class="f-body"><ul>${N.sources.map(s2 => `<li><a href="${esc(s2.url)}" target="_blank" rel="noopener">${esc(s2.name)}</a></li>`).join('')}</ul></div>
    </details>` : '';

  return `${back}${headline}${retireBanner()}${yearly}${assets}${riskHTML}${factors}${timeline}${sources}`;
}

/* ================================================================
   Retirement planner
   ================================================================ */
const RET_DEFAULT = { age: 40, retireAge: 60, lifeAge: 90, monthlySpend: null, spendPct: 100, otherIncome: 0, inflation: 6, retPre: 10, retPost: 7, stepUp: 5, monthlySave: null, include: null };

function dataYear() {
  const ys = state.tx.map(t => +t.date.slice(0, 4));
  return ys.length ? (ys.includes(ui.year) ? ui.year : Math.max(...ys)) : ui.year;
}
function avgMonthlySaving(year) {
  const rows = monthData(year).filter(r => r.inc || r.exp);
  return rows.length ? Math.max(0, sum(rows.map(r => r.net)) / rows.length) : 0;
}
/* the saved plan, with blanks filled from your own spending and saving */
const r1 = v => Number((+v).toFixed(1));
/* what each blank assumption becomes when you leave it empty */
function retireAutoValues() {
  const N = window.NOTES || {};
  const infl = N.cpi || 6;
  const av = assetValuePts();
  let ret = 10;
  if (av && av.months > 0) {
    const annual = (Math.pow(1 + av.pts / 100, 12 / av.months) - 1) * 100;   // your assets' own growth, per year
    ret = Math.min(15, Math.max(4, annual));
  }
  return { inflation: infl, retPre: r1(ret), retPost: N.fd || 6.75, stepUp: infl };
}
function retireParams() {
  const r = state.retire;
  if (!r) return null;
  const y = dataYear();
  const include = r.include || state.assetNames.filter(n => n !== 'NPA');
  const auto = retireAutoValues();
  const autoKeys = [];
  const pick = k => { if (r[k] == null) { autoKeys.push(k); return auto[k]; } return r[k]; };
  return { ...RET_DEFAULT, ...r, include,
    inflation: pick('inflation'), retPre: pick('retPre'), retPost: pick('retPost'), stepUp: pick('stepUp'), autoKeys,
    monthlySpend: r.monthlySpend != null ? r.monthlySpend : avgMonthlySpend(y),
    monthlySave: r.monthlySave != null ? r.monthlySave : avgMonthlySaving(y) };
}
function retireCorpus(p) {
  const keys = assetKeys();
  const latest = keys.length ? state.assets[keys[keys.length - 1]] : {};
  return sum(p.include.map(n => latest[n] || 0));
}
/* corpus needed at the retirement age, and what your savings are projected to reach */
function retirePlan(p, corpus, retireAge = p.retireAge) {
  const n = retireAge - p.age, m = p.lifeAge - retireAge;
  const i = p.inflation / 100, rpre = p.retPre / 100, rpost = p.retPost / 100, s = p.stepUp / 100;
  const need0 = Math.max(0, p.monthlySpend * 12 * (p.spendPct / 100) - p.otherIncome * 12);
  const En = need0 * Math.pow(1 + i, n);
  const q = (1 + i) / (1 + rpost);
  const needed = m <= 0 ? 0 : Math.abs(q - 1) < 1e-9 ? En * m : (En * (1 - Math.pow(q, m))) / (1 - q);
  let factor = 0;
  for (let t = 1; t <= n; t++) factor += Math.pow(1 + s, t - 1) * Math.pow(1 + rpre, n - t);
  const projected = corpus * Math.pow(1 + rpre, n) + p.monthlySave * 12 * factor;
  return { n, m, need0, En, needed, projected, gap: needed - projected, factor, coverage: needed > 0 ? projected / needed : Infinity, wr: projected > 0 ? En / projected : null };
}
function earliestRetireAge(p, corpus) {
  for (let a = p.age; a < p.lifeAge; a++) if (retirePlan(p, corpus, a).coverage >= 1) return a;
  return null;
}
function requiredReturn(p, corpus) {
  const target = retirePlan(p, corpus).needed;
  const at = r => retirePlan({ ...p, retPre: r * 100 }, corpus).projected;
  if (at(0) >= target) return 0;
  if (at(0.4) < target) return null;
  let lo = 0, hi = 0.4;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (at(mid) >= target) hi = mid; else lo = mid; }
  return hi;
}
/* year-by-year balance until the planning age */
function retireSim(p, corpus) {
  const i = p.inflation / 100, rpre = p.retPre / 100, rpost = p.retPost / 100, s = p.stepUp / 100;
  const En = retirePlan(p, corpus).En;
  const pts = [{ age: p.age, v: corpus }];
  let v = corpus, depleted = null;
  for (let a = p.age; a < p.lifeAge; a++) {
    if (a < p.retireAge) v = v * (1 + rpre) + p.monthlySave * 12 * Math.pow(1 + s, a - p.age);
    else {
      v -= En * Math.pow(1 + i, a - p.retireAge);
      if (v < 0) { if (depleted == null) depleted = a; v = 0; }
      v *= 1 + rpost;
    }
    pts.push({ age: a + 1, v });
  }
  return { pts, depleted };
}
function assetValuePts() {
  const { rows } = nwYearRows();
  const cur = rows[rows.length - 1];
  if (!cur) return null;
  const saved = sum(monthData(cur.year).filter(m => { const mk = `${cur.year}-${pad(m.m)}`; return mk > cur.startKey && mk <= cur.endKey; }).map(m => m.net));
  return { year: cur.year, pts: (cur.g - saved / cur.start) * 100, months: cur.months };
}

function retireBanner() {
  const p = retireParams();
  if (!p) return `<button class="banner" data-nav="retire"><span class="b-ic">🏖️</span><span class="b-main"><b>Plan your retirement</b><small>Add your age and goals to see how much you need and the earliest age you could retire.</small></span><span class="b-go">›</span></button>`;
  const c = retireCorpus(p), pl = retirePlan(p, c);
  const ok = pl.coverage >= 1;
  const fs = familyParams();
  const famTxt = fs ? ` · ${covText(familyResult(fs, p).coverage)} after family goals` : '';
  return `<button class="banner" data-nav="retire"><span class="b-ic">🏖️</span><span class="b-main"><b>${ok ? `On track to retire at ${p.retireAge}` : `Retirement gap at ${p.retireAge}`}</b><small>Need ${short(pl.needed)} · projected ${short(pl.projected)} (${pl.coverage === Infinity ? '∞' : pct(pl.coverage, 0)})${famTxt}. Tap for the full plan.</small></span><span class="b-go">›</span></button>`;
}

function viewRetire() {
  const back = '<button class="link" data-nav="growth" style="margin:0 0 8px">‹ Growth</button>';
  const p = retireParams();
  if (!p) {
    return `${back}
      <section class="card dbl">
        <div class="dbl-big" style="font-size:54px">🏖️</div>
        <h2 style="margin:8px 0 6px;font-size:18px">Plan your retirement</h2>
        <p class="note" style="margin:0 0 14px;text-align:left">Enter your age, when you would like to stop working and what you spend. The planner uses your own balances, savings and spending, and shows how much you need, whether you are on track, the earliest age you could retire, and what happens if returns or inflation differ.</p>
        <button class="primary" data-act="retireSetup">Set up my plan</button>
      </section>${familyCard(null)}`;
  }
  const corpus = retireCorpus(p);
  const pl = retirePlan(p, corpus);
  const sim = retireSim(p, corpus);
  const early = earliestRetireAge(p, corpus);
  const reqRet = pl.gap > 0 ? requiredReturn(p, corpus) : null;
  const extra = pl.gap > 0 && pl.factor > 0 ? pl.gap / (12 * pl.factor) : 0;
  const ok = pl.coverage >= 1;
  const noNeed = pl.needed <= 0;
  const au = (v, k) => `${r1(v)}%${p.autoKeys.includes(k) ? ' (auto)' : ''}`;

  /* status */
  const status = `
    <section class="card dbl">
      <span class="pill ${ok ? 'open' : 'warn'}">${noNeed ? 'Set your spending' : ok ? 'On track' : 'Shortfall'}</span>
      <div class="dbl-big" style="color:${ok ? 'var(--accent)' : '#ffb86b'}">${noNeed ? '—' : pct(pl.coverage, 0)}</div>
      <div class="dbl-lbl">${noNeed ? 'Add your monthly spending in the plan' : `of the money you need at age ${p.retireAge}`}</div>
      <div class="preview" style="margin-top:14px;text-align:left">
        <div><span>Needed at ${p.retireAge}</span><b>${short(pl.needed)}</b></div>
        <div><span>Projected</span><b>${short(pl.projected)}</b></div>
        <div><span>${pl.gap > 0 ? 'Shortfall' : 'Surplus'}</span><b class="${pl.gap > 0 ? 'neg' : 'pos'}">${short(Math.abs(pl.gap))}</b></div>
      </div>
      <div class="risk ${early == null || early > p.retireAge ? 'warn' : 'ok'}" style="margin:14px 0 0;text-align:left"><span>${early == null || early > p.retireAge ? '⚠️' : '✅'}</span><div>${
        early == null ? `On these numbers your money would not last to age ${p.lifeAge} at any retirement age.`
        : early <= p.age ? `You could already retire now (age ${p.age}) on these assumptions.`
        : `Earliest age you could retire: <b>${early}</b>${early < p.retireAge ? `, ${p.retireAge - early} year${p.retireAge - early === 1 ? '' : 's'} before your target.` : early === p.retireAge ? ', your target age.' : `, ${early - p.retireAge} year${early - p.retireAge === 1 ? '' : 's'} after your target.`}`}</div></div>
      ${pl.gap > 0 ? `<div class="risk warn" style="margin:8px 0 0;text-align:left"><span>🎯</span><div>To close the gap, any one of: save about <b>${inr(extra)}</b> more a month${early != null && early > p.retireAge ? `, retire at <b>${early}</b>` : ''}${reqRet != null ? `, or earn about <b>${(reqRet * 100).toFixed(1)}%</b> a year before retirement` : ''}.</div></div>` : ''}
    </section>`;

  /* chart */
  const labels = sim.pts.map(x => (x.age % 5 === 0 || x.age === p.age || x.age === p.lifeAge ? String(x.age) : ''));
  const chart = `
    <section class="card">
      <div class="card-head"><h2>Your money by age</h2><span class="muted">${p.age} → ${p.lifeAge}</span></div>
      ${svgLine(labels, sim.pts.map(x => x.v))}
      <p class="note" style="margin:10px 0 0">It grows until you retire at ${p.retireAge}, then you draw ${inr(pl.En / 12)} a month (rising with inflation). ${sim.depleted != null ? `<b class="neg">The money runs out around age ${sim.depleted}.</b>` : `It lasts beyond age ${p.lifeAge}${sim.pts[sim.pts.length - 1].v > 0 ? `, leaving about ${short(sim.pts[sim.pts.length - 1].v)}` : ''}.`}</p>
    </section>`;

  /* how it is built */
  const keys = assetKeys();
  const kv = (a, b) => `<li><span>${a}</span><span>${b}</span></li>`;
  const how = `
    <section class="card">
      <div class="card-head"><h2>How this plan is built</h2><button class="ghost" data-act="retireSetup">Edit plan</button></div>
      <ul class="kv" style="margin:0">
        ${kv('Years to retirement', `${pl.n} (age ${p.age} → ${p.retireAge})`)}
        ${kv('Years in retirement', `${pl.m} (to age ${p.lifeAge})`)}
        ${kv('Spending today', `${inr(p.monthlySpend)} a month${state.retire.monthlySpend == null ? ' (from your data)' : ''}`)}
        ${kv('Needed from savings today', `${inr(pl.need0 / 12)} a month`)}
        ${kv(`Same, at age ${p.retireAge}`, `${inr(pl.En / 12)} a month`)}
        ${kv('Counted today', `${inr(corpus)} (${p.include.length} assets)`)}
        ${kv('Saving now', `${inr(p.monthlySave)} a month${state.retire.monthlySave == null ? ' (from your data)' : ''}, rising ${au(p.stepUp, 'stepUp')} a year`)}
        ${kv('Assumptions', `Inflation ${au(p.inflation, 'inflation')} · return before ${au(p.retPre, 'retPre')} · after ${au(p.retPost, 'retPost')}`)}
        ${kv('First-year withdrawal', pl.wr == null ? '—' : `${(pl.wr * 100).toFixed(1)}% of your corpus`)}
      </ul>
      <p class="note" style="margin:10px 0 0">A first-year withdrawal of about 3–4% of the corpus is the usual comfort range. Planners often use a lower figure in India because of higher inflation.</p>
    </section>`;

  /* what-if grid */
  const dI = [-1, 0, 1], dR = [-2, 0, 2];
  const cell = v => `<td class="cv ${v >= 1 ? 'good' : v >= 0.8 ? 'mid' : 'bad'}">${v === Infinity ? '∞' : pct(v, 0)}</td>`;
  const grid = `
    <section class="card">
      <div class="card-head"><h2>What if returns or inflation differ?</h2></div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Inflation ↓ · Return →</th>${dR.map(d => `<th>${r1(p.retPre + d)}%</th>`).join('')}</tr></thead>
        <tbody>${dI.map(di => `<tr><td>${r1(p.inflation + di)}%</td>${dR.map(dr => cell(retirePlan({ ...p, inflation: p.inflation + di, retPre: p.retPre + dr }, corpus).coverage)).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <p class="note" style="margin:10px 0 0">Each cell shows how much of the money you need your plan reaches. Green is 100% or more, amber 80–100%, red below 80%. Return is the yearly return before retirement.</p>
    </section>`;

  /* retire at other ages */
  const offs = [-5, -2, 0, 2, 5].map(d => p.retireAge + d).filter(a => a >= p.age && a < p.lifeAge);
  const ages = `
    <section class="card">
      <div class="card-head"><h2>If you retire earlier or later</h2></div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Age</th><th>Needed</th><th>Projected</th><th>Covered</th></tr></thead>
        <tbody>${offs.map(a => { const x = retirePlan(p, corpus, a); return `<tr${a === p.retireAge ? ' class="sel"' : ''}><td>${a}${a === p.retireAge ? '<br><small>your plan</small>' : ''}</td><td>${short(x.needed)}</td><td>${short(x.projected)}</td>${cell(x.coverage)}</tr>`; }).join('')}</tbody>
      </table></div>
    </section>`;

  /* context and caveats */
  const av = assetValuePts();
  const guide = `
    <section class="card">
      <div class="card-head"><h2>Reality checks</h2></div>
      ${av ? `<div class="risk"><span>📈</span><div>Your assets changed in value by about <b>${av.pts.toFixed(1)}%</b> over ${av.months} months of ${av.year}, before counting what you saved. Compare that with the ${r1(p.retPre)}% before-retirement return this plan assumes.</div></div>` : ''}
      <div class="risk"><span>🧾</span><div>India's retail inflation was <b>${(window.NOTES && window.NOTES.cpi) || 6}%</b> in late 2026. Spending that doubles every 12 years or so is why the plan inflates your expenses.</div></div>
      <div class="risk"><span>🏦</span><div>Bank FDs pay about 6.6–8.25% right now, so a ${r1(p.retPost)}% return after retirement is roughly a deposit-like, low-risk outcome.</div></div>
      <div class="risk"><span>📉</span><div>Markets fell 8–10% in the first half of 2026 before recovering. If that happens just after you retire, withdrawing from a falling portfolio hurts most. Many people keep two to three years of spending in deposits or liquid funds at that point.</div></div>
      <div class="risk"><span>⚠️</span><div>Not included: income tax, health costs and insurance, one-off goals (a home, a wedding, education), and any loan repayments. Land is counted in full if ticked in your plan, but it can be slow to sell.</div></div>
      <p class="note" style="margin:10px 0 0">The plan is a what-if tool built on assumptions you set, not a forecast or financial advice. Revisit it each year when new balances come in.</p>
    </section>`;

  return `${back}${status}${familyCard(p)}${chart}${how}${grid}${ages}${guide}`;
}

function openRetireDialog() {
  const cur = state.retire ? { ...RET_DEFAULT, ...state.retire } : { ...RET_DEFAULT, inflation: null, retPre: null, retPost: null, stepUp: null };
  const y = dataYear();
  const autoSpend = Math.round(avgMonthlySpend(y)), autoSave = Math.round(avgMonthlySaving(y));
  const AU = retireAutoValues();
  const include = cur.include || state.assetNames.filter(n => n !== 'NPA');
  const av = assetValuePts();
  const num = (name, label, val, attrs = '') => `<label>${label}<input name="${name}" type="number" inputmode="decimal" step="any" ${attrs} value="${val == null ? '' : esc(val)}"></label>`;
  const body = `
    <div class="fields">
      <div class="inline3">
        ${num('age', 'Your age', cur.age, 'min="18" max="90" required')}
        ${num('retireAge', 'Retire at', cur.retireAge, 'min="18" max="100" required')}
        ${num('lifeAge', 'Plan until', cur.lifeAge, 'min="40" max="110" required')}
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        ${num('monthlySpend', 'Spending a month today (₹)', cur.monthlySpend, `min="0" placeholder="Auto ${autoSpend.toLocaleString('en-IN')}"`)}
        ${num('spendPct', 'Spending in retirement (% of today)', cur.spendPct, 'min="10" max="300" required')}
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        ${num('otherIncome', 'Other income in retirement (₹ a month, today)', cur.otherIncome, 'min="0"')}
        ${num('monthlySave', 'Saving a month now (₹)', cur.monthlySave, `min="0" placeholder="Auto ${autoSave.toLocaleString('en-IN')}"`)}
      </div>
      <div class="inline3">
        ${num('inflation', 'Inflation %', cur.inflation, `min="0" max="20" placeholder="Auto ${r1(AU.inflation)}"`)}
        ${num('retPre', 'Return before %', cur.retPre, `min="0" max="30" placeholder="Auto ${r1(AU.retPre)}"`)}
        ${num('retPost', 'Return after %', cur.retPost, `min="0" max="30" placeholder="Auto ${r1(AU.retPost)}"`)}
      </div>
      ${num('stepUp', 'Saving rises each year by (%)', cur.stepUp, `min="0" max="30" placeholder="Auto ${r1(AU.stepUp)}"`)}
      <p class="note" style="margin:0">Leave a field blank and it is worked out from your own data: spending and saving from your Daily entries (₹${autoSpend.toLocaleString('en-IN')} and ₹${autoSave.toLocaleString('en-IN')} a month in ${y}), inflation from India's latest CPI, the return before retirement from how fast your assets grew in value${av ? ` (about ${av.pts.toFixed(1)}% over ${av.months} months of ${av.year}, kept between 4% and 15%)` : ''}, the return after retirement from a bank FD rate, and the yearly saving rise from inflation.</p>
      <div>
        <div class="sub" style="margin:0 0 8px">Count these toward retirement</div>
        <div class="chkgrid">${state.assetNames.map(n => `<label class="check"><input type="checkbox" data-inc="${esc(n)}" ${include.includes(n) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>
      </div>
    </div>
    <div class="sheet-actions">
      ${state.retire ? '<button type="button" class="danger" data-sheet-act="reset">Remove plan</button>' : ''}
      <button type="button" class="ghost" data-sheet-act="auto">Auto-fill blanks</button>
      <span class="grow"></span>
      <button type="submit" class="primary">${state.retire ? 'Save plan' : 'Create plan'}</button>
    </div>`;
  openSheet('Retirement plan', body, {
    submit: f => {
      const g = n => f.elements[n].value.trim();
      const n = k => Number(g(k));
      const opt = k => (g(k) === '' ? null : n(k));
      const age = n('age'), retireAge = n('retireAge'), lifeAge = n('lifeAge');
      if (!(age >= 18 && age <= 90)) { toast('Enter your current age'); return false; }
      if (!(retireAge >= age)) { toast('Retirement age cannot be below your age'); return false; }
      if (!(lifeAge > retireAge)) { toast('Plan until an age after retirement'); return false; }
      const inc = [...f.querySelectorAll('input[data-inc]')].filter(i => i.checked).map(i => i.dataset.inc);
      if (!inc.length) { toast('Tick at least one asset'); return false; }
      state.retire = {
        age, retireAge, lifeAge,
        monthlySpend: opt('monthlySpend'), spendPct: n('spendPct') || 100, otherIncome: n('otherIncome') || 0,
        monthlySave: opt('monthlySave'),
        inflation: opt('inflation'), retPre: opt('retPre'), retPost: opt('retPost'), stepUp: opt('stepUp'),
        include: inc,
      };
      persist(); toast('Retirement plan saved'); render(); return true;
    },
    actions: {
      auto: f => { ['monthlySpend', 'monthlySave', 'inflation', 'retPre', 'retPost', 'stepUp'].forEach(k => { f.elements[k].value = ''; }); },
      reset: () => { if (!confirm('Remove your retirement plan?')) return; state.retire = null; persist(); closeSheet(); toast('Plan removed'); render(); },
    },
  });
}

/* ================================================================
   Family goals: children's school, MBBS and marriage, taken from the retirement corpus
   (ported from the Family Expense Planner artifact)
   ================================================================ */
const FAMILY_DEFAULT = {
  dAge: 5, sAge: 3, dSchoolYears: 13, sSchoolYears: 15,
  schoolFee: 100000, schoolInfl: 8,
  govtFee: 200000, privateFee: 2000000, eduInfl: 8, course: 5.5,
  dPlan: 'govt', sPlan: 'govt',
  dMarCost: 1500000, sMarCost: 1500000, dMarAge: 25, sMarAge: 28, marInfl: 6,
};
const FAMILY_NUMS = Object.keys(FAMILY_DEFAULT).filter(k => !['dPlan', 'sPlan'].includes(k));

function familyParams() {
  const f = state.family;
  if (f && f.on === false) return null;
  return { ...FAMILY_DEFAULT, ...(f || {}) };
}
/* a cost that starts `startYear` years from now and runs `duration` years, inflated from today's value */
function spanParts(startYear, duration, base, inflPct) {
  const r = 1 + inflPct / 100, parts = [], n = Math.ceil(duration);
  for (let i = 0; i < n; i++) {
    const frac = Math.min(1, duration - i);
    parts.push({ t: startYear + i, cost: frac * base * Math.pow(r, startYear + i) });
  }
  return parts;
}
/* fields you can leave blank; each one is worked out from the rest of the app */
const FAMILY_AUTO = ['dSchoolYears', 'sSchoolYears', 'schoolFee', 'schoolInfl', 'eduInfl', 'marInfl'];
const monthAddKey = (mk, d) => { const [y, m] = mk.split('-').map(Number); const t = y * 12 + (m - 1) + d; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
/* yearly Education spending from Daily entries (trailing 12 months of whatever you have recorded) */
function annualEducationSpend() {
  const months = state.tx.map(t => t.date.slice(0, 7)).sort();
  if (!months.length) return null;
  const last = months[months.length - 1];
  const wStart = monthAddKey(last, -11);
  const start = months[0] > wStart ? months[0] : wStart;
  const span = monthDiff(start, last) + 1;
  const total = sum(state.tx.filter(t => t.type === 'expense' && t.cat === 'Education' && t.date.slice(0, 7) >= start && t.date.slice(0, 7) <= last).map(t => t.amount));
  return total > 0 ? { annual: (total / span) * 12, total, span } : null;
}
function resolveFamily(raw, p) {
  const f = { ...FAMILY_DEFAULT };
  Object.keys(FAMILY_DEFAULT).forEach(k => { if (raw[k] != null && raw[k] !== '') f[k] = raw[k]; });
  const blank = k => raw[k] == null || raw[k] === '';
  const notes = [];
  const base = p ? p.inflation : ((window.NOTES && window.NOTES.cpi) || 6);
  if (blank('dSchoolYears')) f.dSchoolYears = Math.max(0, 18 - f.dAge);
  if (blank('sSchoolYears')) f.sSchoolYears = Math.max(0, 18 - f.sAge);
  if (blank('dSchoolYears') || blank('sSchoolYears')) notes.push(`School years left: ${f.dSchoolYears} for your daughter and ${f.sSchoolYears} for your son, counted to age 18.`);
  if (blank('schoolFee')) {
    const e = annualEducationSpend();
    const kids = Math.max(1, (f.dSchoolYears > 0 ? 1 : 0) + (f.sSchoolYears > 0 ? 1 : 0));
    if (e) {
      f.schoolFee = e.annual / kids;
      notes.push(`School fees ${inr(f.schoolFee)} a year per child: your Education spending is ${inr(e.annual)} a year (from ${e.span} month${e.span === 1 ? '' : 's'} of Daily entries), shared across ${kids} child${kids === 1 ? '' : 'ren'}.`);
    } else notes.push(`No Education spending found in Daily, so school fees use ${inr(f.schoolFee)} a year.`);
  }
  const infl = [];
  if (blank('schoolInfl')) { f.schoolInfl = base + 2; infl.push(`school fees ${r1(f.schoolInfl)}%`); }
  if (blank('eduInfl')) { f.eduInfl = base + 2; infl.push(`MBBS ${r1(f.eduInfl)}%`); }
  if (blank('marInfl')) { f.marInfl = base; infl.push(`marriage ${r1(f.marInfl)}%`); }
  if (infl.length) notes.push(`Inflation (${infl.join(', ')}) is based on ${p ? "your plan's inflation" : "India's latest CPI"} of ${r1(base)}%, with education 2 points higher.`);
  return { s: f, notes };
}
function familyCosts(s) {
  const year = new Date().getFullYear();
  const mbbs = plan => (plan === 'private' ? s.privateFee : s.govtFee);
  const mk = (name, when, parts) => ({ name, when, parts, cost: sum(parts.map(x => x.cost)) });
  const marry = (cost, age, marAge) => { const t = Math.max(0, marAge - age); return [{ t, cost: cost * Math.pow(1 + s.marInfl / 100, t) }]; };
  const dS = Math.round(s.dSchoolYears), sS = Math.round(s.sSchoolYears), c = Math.ceil(s.course);
  return [
    mk("Daughter's school", `${year}–${year + dS}`, spanParts(0, s.dSchoolYears, s.schoolFee, s.schoolInfl)),
    mk(`Daughter's ${s.dPlan === 'private' ? 'private' : 'govt'} MBBS`, `${year + dS}–${year + dS + c}`, spanParts(s.dSchoolYears, s.course, mbbs(s.dPlan), s.eduInfl)),
    mk("Daughter's marriage (from corpus)", `~${year + Math.max(0, s.dMarAge - s.dAge)}`, marry(s.dMarCost, s.dAge, s.dMarAge)),
    mk("Son's school", `${year}–${year + sS}`, spanParts(0, s.sSchoolYears, s.schoolFee, s.schoolInfl)),
    mk(`Son's ${s.sPlan === 'private' ? 'private' : 'govt'} MBBS`, `${year + sS}–${year + sS + c}`, spanParts(s.sSchoolYears, s.course, mbbs(s.sPlan), s.eduInfl)),
    mk("Son's marriage (from corpus)", `~${year + Math.max(0, s.sMarAge - s.sAge)}`, marry(s.sMarCost, s.sAge, s.sMarAge)),
  ];
}
function familyResult(raw, p) {
  const res = resolveFamily(raw, p);
  const items = familyCosts(res.s);
  const total = sum(items.map(i => i.cost));
  const out = { items, total, notes: res.notes };
  if (p) {
    const corpus = retireCorpus(p);
    const pl = retirePlan(p, corpus);
    out.pl = pl;
    out.coverageBefore = pl.needed > 0 ? pl.projected / pl.needed : Infinity;
    out.coverage = pl.needed > 0 ? (pl.projected - total) / pl.needed : Infinity;
    out.left = pl.projected - total;
    /* the stricter view: money paid out early would otherwise have kept compounding until retirement */
    const rpre = p.retPre / 100, rpost = p.retPost / 100;
    out.impact = sum(items.flatMap(i => i.parts).map(x => (x.t <= pl.n ? x.cost * Math.pow(1 + rpre, pl.n - x.t) : x.cost / Math.pow(1 + rpost, x.t - pl.n))));
    out.coverageAdj = pl.needed > 0 ? (pl.projected - out.impact) / pl.needed : Infinity;
  }
  return out;
}
const covText = c => (c === Infinity ? '∞' : pct(c, 0));
const covCls = c => (c >= 1 ? 'pos' : c >= 0.8 ? 'amber' : 'neg');

function familyCard(p) {
  const s = familyParams();
  if (!s) {
    return `<section class="card"><div class="card-head"><h2>Family goals</h2></div>
      <p class="muted" style="margin:0 0 12px">Add your children's school fees, MBBS and marriage costs to see how they change your retirement coverage.</p>
      <button class="primary" data-act="familySetup">Add family goals</button></section>`;
  }
  const r = familyResult(s, p);
  const rows = r.items.map(i => `<tr><td>${esc(i.name)}</td><td>${esc(i.when)}</td><td>${short(i.cost)}</td></tr>`).join('');
  return `
    <section class="card">
      <div class="card-head"><h2>Family goals</h2><button class="ghost" data-act="familySetup">Edit</button></div>
      <div class="stats" style="margin-bottom:12px">
        ${kpi('One-time family costs', short(r.total), 'In future rupees')}
        ${kpi('Coverage after costs', p ? covText(r.coverage) : '—', p ? `Before: ${covText(r.coverageBefore)}` : 'Set up your plan first', p ? covCls(r.coverage) : '')}
        ${kpi('Corpus left', p ? short(r.left) : '—', 'After these costs', p ? (r.left >= 0 ? 'pos' : 'neg') : '')}
        ${kpi('Counting lost growth', p ? covText(r.coverageAdj) : '—', 'Strict view', p ? covCls(r.coverageAdj) : '')}
      </div>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>Item</th><th>Timing</th><th>Future cost</th></tr></thead>
        <tbody>${rows}<tr class="sel"><td><b>Total</b></td><td></td><td><b>${short(r.total)}</b></td></tr></tbody>
      </table></div>
      ${r.notes.length ? `<div class="risk" style="margin:12px 0 0"><span>🧮</span><div><b>Worked out from your data</b><br>${r.notes.map(esc).join('<br>')}</div></div>` : ''}
      <p class="note" style="margin:10px 0 0">Costs are inflated from today's value to the year they are paid. Each is deducted from your projected corpus${p ? ` of ${short(r.pl.projected)}` : ''}, and the plan's needed corpus${p ? ` of ${short(r.pl.needed)}` : ''} comes from your retirement plan. "Counting lost growth" is stricter: money paid out early would otherwise have kept compounding${p ? ` until age ${p.retireAge}` : ''}.</p>
    </section>`;
}

function readFamilyForm(f) {
  const out = {};
  FAMILY_NUMS.forEach(k => {
    const raw = f.elements[k].value.trim();
    const v = parseFloat(raw);
    out[k] = raw === '' || isNaN(v) ? (FAMILY_AUTO.includes(k) ? null : FAMILY_DEFAULT[k]) : v;
  });
  out.dPlan = f.elements.dPlan.value;
  out.sPlan = f.elements.sPlan.value;
  return out;
}
function openFamilyDialog() {
  const cur = { ...FAMILY_DEFAULT, ...(state.family || {}) };
  const p = retireParams();
  const A = resolveFamily({ ...FAMILY_DEFAULT, ...Object.fromEntries(FAMILY_AUTO.map(k => [k, null])), dAge: cur.dAge, sAge: cur.sAge }, p).s;
  const autoTxt = {
    dSchoolYears: A.dSchoolYears, sSchoolYears: A.sSchoolYears, schoolFee: '₹' + Math.round(A.schoolFee).toLocaleString('en-IN'),
    schoolInfl: r1(A.schoolInfl) + '%', eduInfl: r1(A.eduInfl) + '%', marInfl: r1(A.marInfl) + '%',
  };
  const n = (name, label, step = 'any', extra = '') => {
    const auto = FAMILY_AUTO.includes(name);
    return `<label>${label}<input name="${name}" type="number" inputmode="decimal" step="${step}" ${extra} value="${cur[name] == null ? '' : esc(cur[name])}"${auto ? ` placeholder="Auto ${autoTxt[name]}"` : ''}></label>`;
  };
  const plan = (name, label) => `<label>${label}<select name="${name}"><option value="govt" ${cur[name] === 'govt' ? 'selected' : ''}>Government</option><option value="private" ${cur[name] === 'private' ? 'selected' : ''}>Private</option></select></label>`;
  const body = `
    <div class="preview" id="famPreview" style="margin:0"></div>
    <p class="note" style="margin:0">Clear a field and it is worked out from your data (shown as "Auto"): school years from the child's age, school fees from your Education spending, inflation from the latest CPI.</p>
    <div class="sub" style="margin:4px 0 0">Family</div>
    <div class="inline" style="grid-template-columns:1fr 1fr">
      ${n('dAge', "Daughter's age", 1, 'min="0" max="40"')}${n('sAge', "Son's age", 1, 'min="0" max="40"')}
      ${n('dSchoolYears', "Daughter's years left in school", 0.5, 'min="0" max="20"')}${n('sSchoolYears', "Son's years left in school", 0.5, 'min="0" max="20"')}
    </div>
    <div class="sub" style="margin:4px 0 0">Costs in today's rupees</div>
    <div class="inline" style="grid-template-columns:1fr 1fr">
      ${n('schoolFee', 'School fees a year, per child (₹)', 1000)}${n('schoolInfl', 'School fee inflation (%)', 0.5)}
      ${n('govtFee', 'Govt MBBS a year, all-in (₹)', 10000)}${n('privateFee', 'Private MBBS a year, all-in (₹)', 10000)}
      ${n('eduInfl', 'Education inflation (%)', 0.5)}${n('course', 'MBBS length (years)', 0.5)}
      ${plan('dPlan', "Daughter's MBBS")}${plan('sPlan', "Son's MBBS")}
      ${n('dMarCost', 'Marriage cost, daughter (₹)', 100000)}${n('sMarCost', 'Marriage cost, son (₹)', 100000)}
      ${n('dMarAge', "Daughter's marriage age", 1, 'min="18" max="40"')}${n('sMarAge', "Son's marriage age", 1, 'min="18" max="40"')}
      ${n('marInfl', 'Marriage inflation (%)', 0.5)}
    </div>
    <div class="sheet-actions" style="flex-wrap:wrap">
      <button type="button" class="danger" data-sheet-act="off">Turn off</button>
      <button type="button" class="ghost" data-sheet-act="auto">Auto-fill blanks</button>
      <button type="button" class="ghost" data-sheet-act="reset">Reset to defaults</button>
      <span class="grow"></span>
      <button type="submit" class="primary">Save</button>
    </div>`;
  const refresh = f => {
    const el = f.querySelector('#famPreview');
    const pp = retireParams();
    const r = familyResult(readFamilyForm(f), pp);
    el.innerHTML = `<div><span>Total family costs</span><b>${short(r.total)}</b></div><div><span>Coverage after</span><b class="${pp ? covCls(r.coverage) : ''}">${pp ? covText(r.coverage) : '—'}</b></div><div><span>Before</span><b>${pp ? covText(r.coverageBefore) : '—'}</b></div>`;
  };
  const form = openSheet('Family goals', body, {
    submit: f => { state.family = { ...readFamilyForm(f), on: true }; persist(); toast('Family goals saved'); render(); return true; },
    onInput: f => refresh(f),
    onChange: f => refresh(f),
    actions: {
      auto: f => { FAMILY_AUTO.forEach(k => { f.elements[k].value = ''; }); refresh(f); },
      reset: f => { FAMILY_NUMS.forEach(k => { f.elements[k].value = FAMILY_DEFAULT[k]; }); f.elements.dPlan.value = FAMILY_DEFAULT.dPlan; f.elements.sPlan.value = FAMILY_DEFAULT.sPlan; refresh(f); },
      off: () => { state.family = { ...(state.family || {}), on: false }; persist(); closeSheet(); toast('Family goals turned off'); render(); },
    },
  });
  refresh(form);
}

function viewSettings() {
  const dates = state.tx.map(t => t.date).sort();
  const bytes = new Blob([localStorage.getItem(STORE_KEY) || '']).size;
  return `
    <section class="card">
      <h2>Your data</h2>
      <ul class="kv">
        <li><span>Transactions</span><span>${state.tx.length}</span></li>
        <li><span>Date range</span><span>${dates.length ? `${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}` : '—'}</span></li>
        <li><span>Gold loans</span><span>${state.loans.length}</span></li>
        <li><span>Fixed deposits</span><span>${state.fds.length}</span></li>
        <li><span>Gold holdings</span><span>${state.gold.length}</span></li>
        <li><span>Stock lots</span><span>${state.stocks.length}</span></li>
        <li><span>Land properties</span><span>${state.land.length}</span></li>
        <li><span>Balance snapshots</span><span>${Object.keys(state.assets).length}</span></li>
        <li><span>Stored on this device</span><span>${(bytes / 1024).toFixed(0)} KB</span></li>
      </ul>
      <p class="note" style="margin:0">Everything lives in this browser. Clearing site data will erase it, so export a backup now and then.</p>
    </section>

    <section class="card">
      <h2>Backup</h2>
      <div class="btns">
        <button class="primary" data-act="exportBackup">Export backup (JSON)</button>
        <button class="ghost" data-act="exportCsv">Export transactions (CSV)</button>
        <button class="ghost" data-act="importPick">Restore from backup</button>
      </div>
    </section>

    <section class="card">
      <h2>Reset</h2>
      <p class="muted" style="margin:0 0 12px">Not available in the live copy.</p>
      <button class="danger" data-act="reset">Restore original workbook data</button>
    </section>

    ${installCardHTML()}`;
}

const VIEWS = { dashboard: viewDashboard, ledger: viewLedger, monthly: viewMonthly, assets: viewAssets, invest: viewInvest, upload: viewUpload, growth: viewGrowth, retire: viewRetire, settings: viewSettings };
const TITLES = {
  dashboard: ['Cash Flow', 'Your money at a glance'],
  ledger: ['Daily', 'Every income and expense'],
  monthly: ['Monthly', 'Month by month'],
  assets: ['Portfolio', 'Net worth and holdings'],
  invest: ['Invest', 'Deposits, gold and loans'],
  upload: ['Upload', 'Bulk import from Excel'],
  growth: ['Growth', 'Doubling time, returns and outlook'],
  retire: ['Retirement', 'How much you need and when'],
  settings: ['Settings', 'Data and backup'],
};

/* ================================================================
   Rendering
   ================================================================ */
function renderHeader() {
  $('#pageTitle').textContent = TITLES[ui.view][0];
  $('#pageSub').textContent = TITLES[ui.view][1];
  $('#yearLabel').textContent = ui.year;
  $('#themeBtn').textContent = theme === 'dark' ? '☀️' : '🌙';
}
function updateTabs() {
  document.querySelectorAll('.tabbar [data-nav]').forEach(b => {
    if (b.dataset.nav === (['growth', 'retire'].includes(ui.view) ? 'assets' : ui.view)) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}
function render() {
  document.body.dataset.view = ui.view;
  renderHeader();
  $('#view').innerHTML = VIEWS[ui.view]();
  document.body.dataset.live = '1';
  liveDecorate();
  if (ui.view === 'ledger') renderLedgerList();
  updateTabs();
  if (ui.view === 'settings' && !ui.diag && !ui.diagRunning) runInstallDiag();
  const sc = document.querySelector('.hscroll .chip[aria-pressed="true"]');
  if (sc) { // keep the selected chip visible in scrollable pickers
    const box = sc.parentElement;
    box.scrollLeft += sc.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - sc.clientWidth) / 2;
  }
}
function navTo(view) {
  ui.view = view;
  render();
  window.scrollTo(0, 0);
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ================================================================
   Dialog (sheet)
   ================================================================ */
const dlg = $('#dlg');
function openSheet(title, body, { submit, actions = {}, onChange, onInput } = {}) {
  dlg.innerHTML = `
    <form class="sheet" id="sheetForm" autocomplete="off">
      <div class="sheet-head"><h3>${esc(title)}</h3><button type="button" class="icon" data-close aria-label="Close">×</button></div>
      <div class="sheet-body">${body}</div>
    </form>`;
  const form = $('#sheetForm', dlg);
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (submit && submit(form) !== false) closeSheet();
  });
  form.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) return closeSheet();
    const a = e.target.closest('[data-sheet-act]');
    if (a && actions[a.dataset.sheetAct]) actions[a.dataset.sheetAct](form);
  });
  if (onChange) form.addEventListener('change', e => onChange(form, e));
  if (onInput) form.addEventListener('input', e => onInput(form, e));
  dlg.showModal();
  return form;
}
const closeSheet = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); });

/* ---- transactions ---- */
function fillCats(form, type, selected) {
  const sel = form.querySelector('#txCat');
  if (!sel) return;
  sel.innerHTML = CATS[type].map(c => `<option ${c === selected ? 'selected' : ''}>${c}</option>`).join('');
}
function openTxDialog(t) {
  if (liveGuard()) return;
  const isNew = !t;
  const d = t || { type: 'expense', date: todayISO(), cat: 'Food', amount: '', note: '' };
  const body = `
    <div class="seg" role="radiogroup" aria-label="Type">
      <label><input type="radio" name="type" value="expense" ${d.type === 'expense' ? 'checked' : ''}><span>Expense</span></label>
      <label><input type="radio" name="type" value="income" ${d.type === 'income' ? 'checked' : ''}><span>Income</span></label>
    </div>
    <div class="fields">
      <label>Date<input name="date" type="date" required value="${esc(d.date)}"></label>
      <label>Category<select name="cat" id="txCat" required></select></label>
      <label>Amount (₹)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${esc(d.amount)}"></label>
      <label>Note<input name="note" type="text" maxlength="140" placeholder="Optional" value="${esc(d.note)}"></label>
    </div>
    <div class="sheet-actions">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add' : 'Save'}</button>
    </div>`;
  const form = openSheet(isNew ? 'New transaction' : 'Edit transaction', body, {
    submit: f => saveTx(f, isNew ? null : t.id),
    actions: { del: () => deleteTx(t.id) },
    onChange: (f, e) => { if (e.target.name === 'type') fillCats(f, f.elements.type.value, null); },
  });
  fillCats(form, d.type, d.cat);
}
function saveTx(form, id) {
  const type = form.elements.type.value;
  const date = form.elements.date.value;
  const amount = Number(form.elements.amount.value);
  if (!date) { toast('Pick a date'); return false; }
  if (!(amount > 0)) { toast('Enter an amount above zero'); return false; }
  const rec = {
    id: id || newId(),
    type,
    date,
    cat: form.elements.cat.value,
    amount: Math.round(amount * 100) / 100,
    note: String(form.elements.note.value || '').trim(),
  };
  if (id) {
    const i = state.tx.findIndex(x => x.id === id);
    if (i >= 0) state.tx[i] = rec; else state.tx.push(rec);
  } else state.tx.push(rec);
  persist();
  toast(id ? 'Transaction updated' : 'Transaction added');
  render();
  return true;
}
function deleteTx(id) {
  if (!confirm('Delete this transaction?')) return;
  state.tx = state.tx.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Transaction deleted');
  render();
}

/* ---- gold loans ---- */
function openLoanDialog(L) {
  if (liveGuard()) return;
  const isNew = !L;
  const d = L || { ref: '', given: todayISO(), capital: '', rate: 0.015, release: '' };
  const I = L ? loanInfo(L) : null;
  const body = `
    <div class="fields">
      <label>Loan reference<input name="ref" type="text" maxlength="60" placeholder="e.g. 1092 or borrower name" value="${esc(d.ref)}"></label>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Given on<input name="given" type="date" required value="${esc(d.given)}"></label>
        <label>Capital (₹)<input name="capital" type="number" inputmode="decimal" min="1" step="1" required value="${esc(d.capital)}"></label>
      </div>
      <div class="inline" style="grid-template-columns:1fr 1fr">
        <label>Rate per month (%)<input name="rate" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(Number((d.rate * 100).toFixed(2)))}"></label>
        <label>Released on (blank if open)<input name="release" type="date" value="${esc(d.release || '')}"></label>
      </div>
      <label>Notes<input name="note" type="text" maxlength="120" value="${esc(d.note || '')}"></label>
      <div class="preview" id="loanPreview"></div>
    </div>
    <div class="sheet-actions" style="flex-wrap:wrap">
      ${isNew ? '' : '<button type="button" class="danger" data-sheet-act="del">Delete</button>'}
      ${L && !L.release ? '<button type="button" class="ghost" data-sheet-act="close">Mark released today</button>' : ''}
      ${L && L.release ? '<button type="button" class="ghost" data-sheet-act="reopen">Reopen loan</button>' : ''}
      <span class="grow"></span>
      <button type="submit" class="primary">${isNew ? 'Add loan' : 'Save'}</button>
    </div>`;
  const loanForm = openSheet(isNew ? 'New gold loan' : 'Gold loan', body, {
    onInput: f => updateLoanPreview(f),
    submit: f => saveLoan(f, L ? L.id : null),
    actions: {
      del: () => deleteLoan(L.id),
      close: f => { f.elements.release.value = todayISO(); if (saveLoan(f, L.id)) closeSheet(); },
      reopen: f => { f.elements.release.value = ''; if (saveLoan(f, L.id)) closeSheet(); },
    },
  });
  updateLoanPreview(loanForm);
}
function updateLoanPreview(form) {
  const el = form.querySelector('#loanPreview');
  if (!el) return;
  const cap = Number(form.elements.capital.value);
  const rate = Number(form.elements.rate.value) / 100;
  const given = form.elements.given.value;
  const rel = form.elements.release.value;
  if (!(cap > 0) || !given) { el.innerHTML = ''; return; }
  const end = rel ? parseISO(rel) : todayDate();
  const months = Math.max(0, monthsCharged(parseISO(given), end));
  const interest = cap * (rate || 0) * months;
  el.innerHTML = `<div><span>Months${rel ? '' : ' so far'}</span><b>${months}</b></div><div><span>Interest</span><b class="pos">${inr(interest)}</b></div><div><span>Total return</span><b>${inr(cap + interest)}</b></div>`;
}
function saveLoan(form, id) {
  const capital = Number(form.elements.capital.value);
  const rate = Number(form.elements.rate.value) / 100;
  const given = form.elements.given.value;
  const release = form.elements.release.value || null;
  if (!given) { toast('Pick the date it was given'); return false; }
  if (!(capital > 0)) { toast('Capital must be more than zero'); return false; }
  if (!(rate >= 0)) { toast('Enter a valid rate'); return false; }
  if (release && release < given) { toast('Release date is before the given date'); return false; }
  const rec = {
    id: id || newId(),
    ref: String(form.elements.ref.value || '').trim(),
    given,
    capital,
    rate: Math.round(rate * 1e6) / 1e6,
    release,
    note: String(form.elements.note.value || '').trim(),
  };
  if (id) {
    const i = state.loans.findIndex(x => x.id === id);
    if (i >= 0) state.loans[i] = rec; else state.loans.push(rec);
  } else state.loans.push(rec);
  persist();
  toast(id ? 'Loan updated' : 'Loan added');
  render();
  return true;
}
function deleteLoan(id) {
  if (!confirm('Delete this loan record?')) return;
  state.loans = state.loans.filter(x => x.id !== id);
  persist();
  closeSheet();
  toast('Loan deleted');
  render();
}

/* ---- asset balances ---- */
function assetInputsHTML(mk) {
  const exact = state.assets[mk];
  const prevKey = assetKeys().filter(k => k < mk).pop();
  const row = exact || (prevKey ? state.assets[prevKey] : {});
  const hint = !exact && prevKey
    ? `<p class="note" style="margin:0">Pre-filled from ${MON_LONG[+prevKey.slice(5, 7) - 1]} ${prevKey.slice(0, 4)}. Update the figures and save.</p>`
    : '';
  return `${hint}<div class="assets-grid">${state.assetNames.map(n => `
    <label>${esc(n)}
      <input type="number" inputmode="decimal" step="0.01" data-asset="${esc(n)}" value="${row[n] != null ? row[n] : ''}" placeholder="—">
    </label>`).join('')}</div>`;
}
function openAssetDialog() {
  if (liveGuard()) return;
  const now = todayISO().slice(0, 7);
  const keys = assetKeys();
  const picked = ui.view === 'assets' && ui.assetMonth ? `${ui.year}-${pad(Number(ui.assetMonth))}` : null;
  const initial = picked || (keys.includes(now) ? now : (keys[keys.length - 1] || now));
  const body = `
    <label>Month<input type="month" name="month" required value="${initial}"></label>
    <div id="assetInputs">${assetInputsHTML(initial)}</div>
    <label>Add another asset (optional)
      <div class="inline" style="margin-top:6px">
        <input name="newName" type="text" maxlength="40" placeholder="e.g. Fixed deposit">
        <input name="newVal" type="number" inputmode="decimal" step="0.01" placeholder="₹ value">
      </div>
    </label>
    <div class="sheet-actions"><span class="grow"></span><button type="submit" class="primary">Save balances</button></div>`;
  openSheet('Record balances', body, {
    submit: f => saveAssets(f),
    onChange: (f, e) => {
      if (e.target.name === 'month' && e.target.value) {
        f.querySelector('#assetInputs').innerHTML = assetInputsHTML(e.target.value);
      }
    },
  });
}
function saveAssets(form) {
  const mk = form.elements.month.value;
  if (!mk) { toast('Pick a month'); return false; }
  const row = {};
  form.querySelectorAll('input[data-asset]').forEach(inp => {
    const v = inp.value.trim();
    if (v !== '' && isFinite(Number(v))) row[inp.dataset.asset] = Number(v);
  });
  const nn = form.elements.newName.value.trim();
  const nv = form.elements.newVal.value.trim();
  if (nn && nv !== '' && isFinite(Number(nv))) {
    if (!state.assetNames.includes(nn)) state.assetNames.push(nn);
    row[nn] = Number(nv);
  }
  if (Object.keys(row).length) state.assets[mk] = row;
  else delete state.assets[mk];
  persist();
  toast('Balances saved');
  render();
  return true;
}

/* ---- backup / restore / reset ---- */
function download(filename, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportBackup() {
  download(`cashflow-backup-${todayISO()}.json`, 'application/json', JSON.stringify(state, null, 2));
}
function exportCsv() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['date', 'type', 'category', 'amount', 'note'].join(',')].concat(
    [...state.tx].sort((a, b) => a.date.localeCompare(b.date))
      .map(t => [t.date, t.type, t.cat, t.amount, t.note].map(q).join(','))
  );
  download(`cashflow-transactions-${todayISO()}.csv`, 'text/csv', rows.join('\n'));
}
function importFile(file) {
  if (liveGuard()) return;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let s;
    try { s = JSON.parse(reader.result); } catch (e) { s = null; }
    if (s && !Array.isArray(s.fds)) s.fds = [];
    if (s) s.fds.forEach(ensureReceived);
    if (s && !Array.isArray(s.gold)) s.gold = [];
    if (s && !s.goldRate) s.goldRate = { rate24: null, premium: 0, updated: null };
    if (s && !Array.isArray(s.stocks)) s.stocks = [];
    if (s && !s.stockPrices) s.stockPrices = {};
    if (s && !Array.isArray(s.land)) s.land = [];
    if (!s || !Array.isArray(s.tx) || !Array.isArray(s.loans) || !s.assets || !Array.isArray(s.assetNames)) {
      toast('That file is not a Cash Flow backup');
      return;
    }
    if (!confirm(`Replace current data with this backup (${s.tx.length} transactions, ${s.loans.length} loans)?`)) return;
    state = s;
    persist();
    toast('Backup restored');
    render();
  };
  reader.readAsText(file);
}
function resetData() {
  if (liveGuard()) return;
  if (!confirm('Restore the original workbook data? Anything you added will be lost.')) return;
  state = seedState();
  persist();
  toast('Original data restored');
  render();
}


/* ================================================================
   Install helper
   ================================================================ */
let deferredInstall = null;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  if (ui.view === 'settings' || ui.view === 'dashboard') render();
});
window.addEventListener('appinstalled', () => { deferredInstall = null; toast('App installed'); render(); });

function installChecks() {
  const secure = window.isSecureContext;
  const sw = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  return { secure, sw, addr: `${location.protocol}//${location.host}` };
}
const APP_FILES = ['manifest.json', 'sw.js', 'index.html', 'styles.css', 'app.js', 'data.js', 'xlsx.mini.min.js', 'icon-192.png', 'icon-512.png'];
async function runInstallDiag() {
  ui.diagRunning = true;
  const res = await Promise.all(APP_FILES.map(async f => {
    try { const r = await fetch(`${f}?diag=${Date.now()}`, { cache: 'no-store' }); return { f, ok: r.ok }; }
    catch (e) { return { f, ok: false }; }
  }));
  ui.diag = res;
  ui.diagRunning = false;
  if (ui.view === 'settings') render();
}
function installBanner() {
  if (isStandalone() || ui.hideInstall) return '';
  if (deferredInstall) {
    return `<section class="card nudge"><div class="card-head" style="margin:0"><div><h2 style="margin:0">Install Cash Flow</h2><small>Open it like an app, full screen and offline.</small></div>
      <div class="btns"><button class="primary" data-act="installApp">Install</button><button class="icon" data-act="dismissInstall" aria-label="Dismiss">×</button></div></div></section>`;
  }
  if (!window.isSecureContext) {
    return `<section class="card nudge"><div class="card-head" style="margin:0"><div><h2 style="margin:0">Can't install from this address</h2><small>Installing needs an https:// link. See Settings for how.</small></div>
      <div class="btns"><button class="ghost" data-nav="settings">How</button><button class="icon" data-act="dismissInstall" aria-label="Dismiss">×</button></div></div></section>`;
  }
  return '';
}
function installCardHTML() {
  if (isStandalone()) {
    return `<section class="card"><h2>Install</h2><p class="muted" style="margin:0">You are using the installed app. ✓</p></section>`;
  }
  const c = installChecks();
  const row = (ok, label, detail) => `<li><span>${ok ? '✅' : '⚠️'} ${label}</span><span class="muted" style="font-weight:500">${detail}</span></li>`;
  let steps;
  if (!c.secure) {
    steps = `<p style="margin:0 0 8px"><b>Why you cannot install it yet</b></p>
      <p class="note" style="margin:0 0 8px">Phones only allow installing a web app from an <b>https://</b> link. You opened it from <b>${esc(c.addr)}</b>, which is not secure, so there is no Install option.</p>
      <ol class="steps"><li>Put the app folder online on a free host such as GitHub Pages, Netlify or Cloudflare Pages.</li>
      <li>Open the https:// link in Chrome (Android) or Safari (iPhone).</li>
      <li>On that link, open Settings again (or watch for the Install banner on Home) and install from there.</li></ol>`;
  } else if (isIOS()) {
    steps = `<p style="margin:0 0 8px"><b>On iPhone or iPad</b></p>
      <ol class="steps"><li>Open this page in <b>Safari</b> (not inside another app).</li><li>Tap the Share button.</li><li>Choose <b>Add to Home Screen</b>, then Add.</li></ol>`;
  } else if (deferredInstall) {
    steps = `<button class="primary" data-act="installApp">Install app</button>`;
  } else {
    steps = `<p style="margin:0 0 8px"><b>On Android (Chrome)</b></p>
      <ol class="steps"><li>Tap the ⋮ menu.</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>
      <p class="note" style="margin:8px 0 0">If the option is missing, reload this page once so the offline files finish loading, then check the menu again.</p>`;
  }
  return `<section class="card"><h2>Install on your phone or computer</h2>
    <ul class="kv" style="margin-bottom:12px">
      ${row(c.secure, 'Secure https:// address', c.secure ? 'Yes' : 'No')}
      ${row(c.sw, 'Offline files ready', c.sw ? 'Yes' : 'Not yet')}
      ${ui.diag ? row(!ui.diag.some(d => !d.ok), 'App files on this site', ui.diag.some(d => !d.ok) ? 'Some missing' : 'All found') : row(false, 'App files on this site', ui.diagRunning ? 'Checking…' : 'Not checked')}
    </ul>
    ${ui.diag && ui.diag.some(d => !d.ok) ? `<p class="note" style="margin:0 0 10px;color:var(--neg)">Missing on your site: <b>${ui.diag.filter(d => !d.ok).map(d => esc(d.f)).join(', ')}</b>. Upload every file from the folder to the top level of your site, then reload.</p>` : ''}
    ${steps}
    <div class="btns" style="margin-top:12px"><button class="ghost" data-act="installDiag">Check files again</button></div></section>`;
}

/* ================================================================
   Event wiring (delegated)
   ================================================================ */
const ACTIONS = {
  newTx: () => openTxDialog(null),
  more: () => { ui.ledgerLimit += 150; renderLedgerList(); },
  newLoan: () => openLoanDialog(null),
  newFD: () => openFDDialog(null),
  fdMarkAll: () => {
    state.fds.forEach(F => { F.received = F.received || {}; fdEvents(F).forEach(d => { F.received[ymKey(d)] = true; }); });
    persist(); toast('All due interest marked received'); render();
  },
  installApp: async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    try { await deferredInstall.userChoice; } catch (e) { /* ignore */ }
    deferredInstall = null;
    render();
  },
  dismissInstall: () => { ui.hideInstall = true; render(); },
  installDiag: () => { ui.diag = null; runInstallDiag(); render(); },
  newGold: () => openGoldDialog(null),
  newStock: () => openStockDialog(null),
  stockPrices: () => openStockPricesDialog(),
  newLand: () => openLandDialog(null),
  uploadStocks: () => openImportDialog('stocks'),
  uploadLand: () => openImportDialog('land'),
  exportStocks,
  exportLand,
  exportLandMonths,
  retireSetup: () => openRetireDialog(),
  familySetup: () => openFamilyDialog(),
  goldRate: () => openGoldRateDialog(),
  dayEntry: () => openDayDialog(),
  downloadDaily,
  openMonthInDaily: () => { ui.ledgerMonth = String(ui.monthSel); ui.ledgerLimit = 150; navTo('ledger'); },
  upTemplate: uploadTemplate,
  upImport: runImport,
  upClear: () => { ui.up.rows = null; ui.up.fileName = ''; ui.up.sheet = ''; render(); },
  theme: () => { applyTheme(theme === 'dark' ? 'light' : 'dark'); render(); },
  recordAssets: () => openAssetDialog(),
  exportBackup,
  exportCsv,
  importPick: () => $('#importFile').click(),
  reset: resetData,
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-nav],[data-tx],[data-loan],[data-fd],[data-fdmark],[data-gold],[data-stock],[data-land],[data-act],[data-set],[data-up],[data-year]');
  if (!el) return;
  if (el.dataset.year) {
    ui.year = Math.min(2100, Math.max(2000, ui.year + Number(el.dataset.year)));
    return render();
  }
  if (el.dataset.nav) {
    if (el.dataset.invest) ui.investTab = el.dataset.invest;
    return navTo(el.dataset.nav);
  }
  if (el.dataset.up) {
    ui.up[el.dataset.up] = el.dataset.value;
    return render();
  }
  if (el.dataset.fdmark) {
    liveGuard(); return;
    const [fid, key] = el.dataset.fdmark.split('|');
    const F = state.fds.find(x => x.id === fid);
    if (F) {
      F.received = F.received || {};
      if (F.received[key]) delete F.received[key]; else F.received[key] = true;
      persist();
      toast(F.received[key] ? `${monthLong(key)} interest marked received` : `${monthLong(key)} marked pending`);
      render();
    }
    return;
  }
  if (el.dataset.gold) {
    const g = state.gold.find(x => x.id === el.dataset.gold);
    if (g) openGoldDialog(g);
    return;
  }
  if (el.dataset.stock) {
    const s = state.stocks.find(x => x.id === el.dataset.stock);
    if (s) openStockDialog(s);
    return;
  }
  if (el.dataset.land) {
    const l = state.land.find(x => x.id === el.dataset.land);
    if (l) openLandDialog(l);
    return;
  }
  if (el.dataset.tx) {
    const t = state.tx.find(x => x.id === el.dataset.tx);
    if (t) openTxDialog(t);
    return;
  }
  if (el.dataset.fd) {
    const F = state.fds.find(x => x.id === el.dataset.fd);
    if (F) openFDDialog(F);
    return;
  }
  if (el.dataset.loan) {
    const L = state.loans.find(x => x.id === el.dataset.loan);
    if (L) openLoanDialog(L);
    return;
  }
  if (el.dataset.set) {
    ui[el.dataset.set] = el.dataset.value;
    return render();
  }
  if (el.dataset.act && ACTIONS[el.dataset.act]) ACTIONS[el.dataset.act]();
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.input === 'loanQuery') {
    ui.loanQuery = el.value;
    const target = $('#loanList');
    if (target) target.innerHTML = loanListHTML();
    return;
  }
  if (el.dataset.input === 'ledgerQuery') {
    ui.ledgerQuery = el.value;
    ui.ledgerLimit = 150;
    renderLedgerList();
  }
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'importFile') { importFile(el.files[0]); el.value = ''; return; }
  if (el.id === 'upFile') { loadUploadFile(el.files[0]); el.value = ''; return; }
  if (el.dataset.upBind) { ui.up[el.dataset.upBind] = el.dataset.num ? Number(el.value) : el.value; return render(); }
  if (el.dataset.upCheck !== undefined) { ui.up.replace = el.checked; return; }
  if (el.dataset.bind) {
    ui[el.dataset.bind] = el.dataset.num ? Number(el.value) : el.value;
    if (el.dataset.bind === 'ledgerMonth' || el.dataset.bind === 'ledgerType') ui.ledgerLimit = 150;
    render();
  }
});

/* drag and drop for the upload page */
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => {
  const z = e.target.closest && e.target.closest('.dropzone');
  if (z) { e.preventDefault(); z.classList.add('over'); }
}));
document.addEventListener('dragleave', e => {
  const z = e.target.closest && e.target.closest('.dropzone');
  if (z) z.classList.remove('over');
});
document.addEventListener('drop', e => {
  const z = e.target.closest && e.target.closest('.dropzone');
  if (!z) return;
  e.preventDefault();
  z.classList.remove('over');
  loadUploadFile(e.dataTransfer.files[0]);
});

/* ================================================================
   Boot
   ================================================================ */
/* ================================================================
   Live mirror of AHA (read-only). This file only ever READS from Firestore.
   ================================================================ */
const AHA_CONFIG = {
  apiKey: 'AIzaSyDn_xEGexA556-Ed-HrHHVqkdSWiG3qA-Q',
  authDomain: 'aha-finance-a280d.firebaseapp.com',
  projectId: 'aha-finance-a280d',
  storageBucket: 'aha-finance-a280d.firebasestorage.app',
  messagingSenderId: '1077359687348',
  appId: '1:1077359687348:web:c20b9b3446c74b25d489e1',
};
const OWNER_KEY = 'cashflow-live:owner';
const AHA_ASSETS = { bank: 'Bank', hand: 'Hand', gold: 'Gold', stock: 'Stock', usd: 'Cash/INR', epf: 'EPF', land: 'Land', npa: 'NPA', amzn: 'Amazon Pay', goldloan: 'Gold Loan' };
const INC_MAP = { salary: 'Salary', interest: 'Interest', dividend: 'Dividend', hedging: 'Hedging', others: 'Others' };
const EXP_MAP = { food: 'Food', cloths: 'Cloths', medical: 'Medical', travel: 'Travel', education: 'Education', rent: 'Rent', others: 'Others' };
const live = { auth: null, db: null, user: null, unsubs: [], raw: {}, years: [], error: '', timer: null };

const liveOwnerSetting = () => { try { return (localStorage.getItem(OWNER_KEY) || '').trim(); } catch (e) { return ''; } };
const liveOwner = () => liveOwnerSetting() || (live.user ? live.user.uid : '');
function liveGuard() { toast('Read-only copy. Make the change in AHA and it appears here.'); return true; }

/* ---- turning AHA records into this app's records ---- */
function ahaDate(s) {
  if (!s) return '';
  s = String(s).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  return '';
}
const num = v => Number(v) || 0;
function ahaDaily(year, docs) {
  const out = [];
  docs.forEach(d => {
    const month = num(d.month), day = num(d.day);
    if (!(day >= 1 && day <= 31) || month < 0 || month > 11) return;
    const date = `${year}-${pad(month + 1)}-${pad(day)}`;
    [['income', d.income, d.incBreak, INC_MAP], ['expense', d.expense, d.expBreak, EXP_MAP]].forEach(([type, total, brk, map]) => {
      const parts = {};
      let used = 0;
      Object.entries(map).forEach(([k, label]) => { const v = num(brk && brk[k]); if (v > 0) { parts[label] = v; used += v; } });
      const rest = num(total) - used;                       // a total typed without a breakdown
      if (rest > 0.005) parts.Others = (parts.Others || 0) + rest;
      Object.entries(parts).forEach(([cat, amount]) => out.push({ id: `a:${year}:${d.id}:${type}:${cat}`, date, type, cat, amount: Math.round(amount * 100) / 100, note: d.note || '' }));
    });
  });
  return out;
}
function ahaFD(f) {
  const given = ahaDate(f.date), capital = num(f.capital);
  if (!given || !(capital > 0)) return null;
  const received = {};
  Object.entries(f.marks || {}).forEach(([k, v]) => { const m = k.match(/^(\d{4})-m(\d{1,2})$/); if (m && v === true) received[`${m[1]}-${pad(+m[2] + 1)}`] = true; });
  const monthly = f.monthly != null ? num(f.monthly) : capital * num(f.rate || 1.5) / 100;
  const closed = f.status === 'Closed';
  return { id: 'a:' + f.id, given, capital, rate: monthly / capital, release: closed ? (ahaDate(f.closeDate) || given) : null,
    finalAmount: f.finalAmount != null ? num(f.finalAmount) : null, note: [f.notes, f.closeNotes].filter(Boolean).join(' · '), received, ticks: true };
}
function ahaLoan(g) {
  const given = ahaDate(g.date), capital = num(g.capital);
  if (!given || !(capital > 0)) return null;
  let release = null;
  if (g.status === 'Closed') release = ahaDate(g.releaseDate) || iso(edate(parseISO(given), num(g.months)));
  return { id: 'a:' + g.id, ref: String(g.loanNo || ''), given, capital, rate: num(g.rate || 1.5) / 100, release, note: g.notes || '' };
}
function ahaGold(g) {
  const grams = num(g.grams), invested = num(g.invested), carat = num(g.carat);
  if (!(grams > 0) || !(carat > 0)) return null;
  return { id: 'a:' + g.id, date: ahaDate(g.date), carat, grams, invested, price: Math.round((invested / grams) * 100) / 100, note: g.note || '' };
}

/* replace a section only once every listener for it has answered from the server */
function liveApply() {
  const R = live.raw;
  const all = prefix => live.years.every(y => R[`${prefix}:${y}`]);
  let changed = false;
  if (all('daily')) { state.tx = live.years.flatMap(y => ahaDaily(y, R[`daily:${y}`])); changed = true; }
  if (all('portfolio')) {
    const assets = {};
    live.years.forEach(y => R[`portfolio:${y}`].forEach(d => {
      const m = d.month != null ? num(d.month) : num(String(d.id).slice(1));
      const row = {};
      Object.entries(AHA_ASSETS).forEach(([k, label]) => { if (num(d[k]) !== 0) row[label] = num(d[k]); });
      if (m >= 0 && m <= 11 && Object.keys(row).length) assets[`${y}-${pad(m + 1)}`] = row;
    }));
    state.assets = assets; state.assetNames = Object.values(AHA_ASSETS); changed = true;
  }
  if (R.fd) { state.fds = R.fd.map(ahaFD).filter(Boolean); changed = true; }
  if (R.gl) { state.loans = R.gl.map(ahaLoan).filter(Boolean); changed = true; }
  if (R.gold) { state.gold = R.gold.map(ahaGold).filter(Boolean); changed = true; }
  if (!changed) return;
  state.lastSync = new Date().toISOString();
  persist();
  liveRefreshView();
}
function liveRefreshView() {
  const a = document.activeElement;
  if (dlg.open || (a && a.tagName === 'INPUT' && a.type !== 'checkbox')) { clearTimeout(live.timer); live.timer = setTimeout(liveRefreshView, 1500); return; }
  render();
}
function liveSchedule() { clearTimeout(live.timer); live.timer = setTimeout(liveApply, 250); }

function liveStop() { live.unsubs.forEach(u => u()); live.unsubs = []; live.raw = {}; }
function liveListen(key, ref) {
  live.unsubs.push(ref.onSnapshot({ includeMetadataChanges: true }, snap => {
    if (snap.metadata.fromCache) return;                    // never wipe the saved copy with an offline answer
    live.raw[key] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    live.error = '';
    liveSchedule();
  }, err => {
    live.error = err.code === 'permission-denied' ? 'denied' : (err.message || 'Could not read the data.');
    liveRefreshView();
  }));
}
function liveSubscribe() {
  liveStop();
  live.error = '';
  const owner = liveOwner();
  if (!owner) return;
  if (state.ownerId && state.ownerId !== owner) clearMirror();   // never mix two people's figures
  state.ownerId = owner;
  const now = new Date().getFullYear();
  live.years = range(2020, now + 1);
  const base = `users/${owner}`;
  live.years.forEach(y => {
    liveListen(`daily:${y}`, live.db.collection(`${base}/years/${y}/daily`));
    liveListen(`portfolio:${y}`, live.db.collection(`${base}/years/${y}/portfolio`));
  });
  ['fd', 'gl', 'gold'].forEach(n => liveListen(n, live.db.collection(`${base}/${n}`)));
}
function clearMirror() {
  state.tx = []; state.assets = {}; state.loans = []; state.fds = []; state.gold = []; state.lastSync = null;
}
function liveInit() {
  if (!window.firebase) { live.error = 'The Google sign-in library did not load. Check your connection and reload.'; render(); return; }
  /* a named app keeps this sign-in separate from AHA's, even on the same website */
  const app = firebase.apps.find(a => a.name === 'cashflowLive') || firebase.initializeApp(AHA_CONFIG, 'cashflowLive');
  live.auth = app.auth();
  live.db = app.firestore();
  live.auth.onAuthStateChanged(user => {
    live.user = user;
    if (user) liveSubscribe(); else liveStop();
    render();
  });
}
function liveSignIn() {
  if (!live.auth) { toast('Sign-in is not ready yet'); return; }
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  live.auth.signInWithPopup(provider).catch(e => toast('Sign-in failed: ' + e.message));
}
function liveSignOut() {
  if (!confirm('Sign out and remove the copied data from this device?')) return;
  liveStop(); clearMirror(); state.ownerId = null; persist();
  live.auth.signOut();
}
function copyText(text) {
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => toast('Press and hold the text to copy it'));
}
function ruleText() {
  const owner = liveOwnerSetting() || 'OWNER_ID';
  const email = (liveOwnerSetting() && live.user && live.user.email) || 'second-account@gmail.com';
  return `match /users/${owner}/{document=**} {\n  allow read: if request.auth != null\n    && request.auth.token.email_verified\n    && request.auth.token.email == '${email}';\n}`;
}

function viewSync() {
  if (!live.user) {
    return `
      <section class="card dbl">
        <div class="dbl-big" style="font-size:52px">🔄</div>
        <h2 style="margin:8px 0 6px;font-size:18px">Connect to AHA</h2>
        <p class="note" style="margin:0 0 14px;text-align:left">Sign in with Google to see your AHA data here. It updates by itself when you add or edit something in AHA. This copy can only read.</p>
        <button class="primary" data-act="liveSignIn">Sign in with Google</button>
        ${live.error ? `<p class="note neg">${esc(live.error)}</p>` : ''}
      </section>`;
  }
  const other = !!liveOwnerSetting() && liveOwnerSetting() !== live.user.uid;
  const when = state.lastSync ? new Date(state.lastSync).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not yet';
  const denied = live.error === 'denied';
  return `
    <section class="card">
      <div class="card-head"><h2>AHA connection</h2><span class="pill ${live.error ? 'warn' : state.lastSync ? 'open' : ''}">${live.error ? 'Problem' : state.lastSync ? 'Live' : 'Connecting'}</span></div>
      <ul class="kv">
        <li><span>Signed in as</span><span>${esc(live.user.email || '')}</span></li>
        <li><span>Showing</span><span>${other ? 'Another account’s AHA' : 'Your own AHA'}</span></li>
        <li><span>Last updated</span><span>${esc(when)}</span></li>
        <li><span>Entries · FDs · loans · gold</span><span>${state.tx.length} · ${state.fds.length} · ${state.loans.length} · ${state.gold.length}</span></li>
      </ul>
      ${denied ? '<p class="note neg" style="margin:0 0 10px">This account is not allowed to read that data yet. Add the rule below in Firebase, then tap Refresh.</p>' : live.error ? `<p class="note neg" style="margin:0 0 10px">${esc(live.error)}</p>` : ''}
      ${!live.error && state.lastSync && !state.tx.length && !state.fds.length && !state.loans.length ? '<p class="note" style="margin:0 0 10px">No records found. If your AHA data is under a different Google account, enter that account’s ID below.</p>' : ''}
      <div class="btns"><button class="primary" data-act="liveRefresh">Refresh</button><button class="ghost" data-act="liveSignOut">Sign out</button></div>
    </section>
    <section class="card">
      <h2>Use a second Google account</h2>
      <p class="note" style="margin:0 0 8px">ID of the account you are signed in as now:</p>
      <p style="margin:0 0 10px;word-break:break-all;font-weight:600">${esc(live.user.uid)}</p>
      <button class="ghost" data-act="liveCopyId">Copy my ID</button>
      <div class="fields" style="margin-top:14px">
        <label>Read this account’s AHA data (ID, blank = your own)<input type="text" id="ownerId" value="${esc(liveOwnerSetting())}" placeholder="Paste the owner’s ID"></label>
      </div>
      <button class="ghost" data-act="liveSaveOwner" style="margin-top:10px">Save</button>
    </section>
    ${other || denied ? `<section class="card">
      <h2>Firebase rule for the second account</h2>
      <p class="note" style="margin:0 0 8px">In Firebase console → Firestore Database → Rules, add this inside the <b>documents</b> block, keep your existing rules, and publish.</p>
      <pre class="rule">${esc(ruleText())}</pre>
      <button class="ghost" data-act="liveCopyRule">Copy rule</button>
    </section>` : ''}`;
}

VIEWS.upload = viewSync;
TITLES.upload = ['Sync', 'Live from AHA'];
Object.assign(ACTIONS, {
  liveSignIn, liveSignOut,
  liveRefresh: () => { liveSubscribe(); toast('Refreshing…'); },
  liveCopyId: () => copyText(live.user.uid),
  liveCopyRule: () => copyText(ruleText()),
  liveSaveOwner: () => {
    const v = ($('#ownerId').value || '').trim();
    if (v && !/^[A-Za-z0-9_-]{6,128}$/.test(v)) { toast('That does not look like an account ID'); return; }
    try { localStorage.setItem(OWNER_KEY, v); } catch (e) { /* ignore */ }
    clearMirror(); state.ownerId = null; persist(); liveSubscribe(); render(); toast('Saved');
  },
});
function liveDecorate() {
  if (ui.view !== 'dashboard' || live.user) return;
  $('#view').insertAdjacentHTML('afterbegin', `<section class="card nudge"><div class="card-head" style="margin:0"><div><h2 style="margin:0">Connect to AHA</h2><small>${state.tx.length ? 'Showing the last copy. Sign in to update it.' : 'Sign in to load your data.'}</small></div><button class="primary" data-act="liveSignIn">Sign in</button></div></section>`);
}

applyTheme(theme);
render();
liveInit();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
