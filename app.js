(() => {
'use strict';

/* ================================================================
   Constants
   ================================================================ */
const SEED = window.SEED;
const STORE_KEY = 'cashflow-pwa:v1';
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
const THEME_KEY = 'cashflow-pwa:theme';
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
const fmtDate = s => { const d = parseISO(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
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
function fdInfo(F, year) {
  const ev = fdEvents(F);
  const perMonth = F.capital * F.rate;
  const inYear = ev.filter(d => d.getFullYear() === year);
  return { closed: !!F.release, months: ev.length, perMonth, interest: perMonth * ev.length, inYear, interestYear: perMonth * inYear.length };
}
function fdTotals(year) {
  const t = { openCount: 0, principal: 0, monthlyOpen: 0, interestYear: 0, interestAll: 0 };
  for (const F of state.fds) {
    const I = fdInfo(F, year);
    if (!I.closed) { t.openCount++; t.principal += F.capital; t.monthlyOpen += I.perMonth; }
    t.interestYear += I.interestYear;
    t.interestAll += I.interest;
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
    fds: SEED.fds.map(f => ({ ...f })),
    gold: [],
    goldRate: { rate24: null, premium: 0, updated: null },
  };
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.tx) && Array.isArray(s.loans) && s.assets && Array.isArray(s.assetNames)) {
        if (!Array.isArray(s.fds)) s.fds = SEED.fds.map(f => ({ ...f })); // migrate saves made before FDs existed
        if (!Array.isArray(s.gold)) s.gold = [];
        if (!s.goldRate) s.goldRate = { rate24: null, premium: 0, updated: null };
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
  monthSel: null,
  investTab: 'fds',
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
  pts.forEach(p => {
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

const kpi = (label, value, sub, cls = '') =>
  `<div class="kpi"><span>${esc(label)}</span><strong class="${cls}">${value}</strong><small>${esc(sub)}</small></div>`;

/* ================================================================
   Views
   ================================================================ */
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
  if (nwChange != null) insights.push(`Net worth is ${nwChange >= 0 ? 'up' : 'down'} <b>${inr(Math.abs(nwChange))}</b> since ${fmtDate(keys[0] + '-01')}.`);
  if (ls.openCount) insights.push(`Open gold loans earn about <b>${inr(ls.monthlyInterest)}</b> a month in interest.`);
  if (fd.openCount) insights.push(`Open fixed deposits pay about <b>${inr(fd.monthlyOpen)}</b> a month.`);

  const mrows = monthData(y);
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
      <div class="card-head"><h2>Fixed deposits</h2><button class="link" data-nav="invest" data-invest="fds">View all</button></div>
      <div class="stats" style="margin-bottom:0">
        ${kpi('Open principal', inr(fd.principal), `${fd.openCount} open deposit${fd.openCount === 1 ? '' : 's'}`)}
        ${kpi('Interest / month', inr(fd.monthlyOpen), 'From open deposits', 'pos')}
        ${kpi(`Interest in ${y}`, inr(fd.interestYear), periodLabel(), 'pos')}
        ${kpi('Interest to date', inr(fd.interestAll), 'All deposits', 'pos')}
      </div>
    </section>

    <section class="card">
      <h2>Insights</h2>
      ${insights.length ? `<ul class="insights">${insights.map(i => `<li>${i}</li>`).join('')}</ul>` : '<p class="muted">Add a few transactions to see insights.</p>'}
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
    <p class="note">Tap any entry to edit it. Use the + button to add one.</p>`;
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
  const latest = keys[keys.length - 1], prev = keys[keys.length - 2];
  const row = state.assets[latest], prow = prev ? state.assets[prev] : null;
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

  return `
    <section class="kpis" style="grid-template-columns:1fr">
      ${kpi('Net worth', inr(total), `As of ${MON_LONG[+latest.slice(5, 7) - 1]} ${latest.slice(0, 4)}${prevTotal != null ? ` · ${total - prevTotal >= 0 ? '+' : '−'}${inr(Math.abs(total - prevTotal))} vs previous month` : ''}`)}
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
    <p class="note">Values are month-end balances from your workbook and anything you record here. Gold Loan counts the capital you have lent out.</p>`;
}

function viewLoans() {
  const s = loanSummary();
  const filter = ui.loanFilter;
  const list = state.loans
    .map(L => ({ L, I: loanInfo(L) }))
    .filter(x => filter === 'all' || (filter === 'open' ? !x.I.closed : x.I.closed))
    .sort((a, b) => (a.I.closed - b.I.closed) || b.L.given.localeCompare(a.L.given));
  const chips = [['all', 'All'], ['open', 'Open'], ['closed', 'Closed']]
    .map(([v, l]) => `<button class="chip" data-set="loanFilter" data-value="${v}" aria-pressed="${filter === v}">${l}</button>`).join('');

  return `
    <section class="stats">
      ${kpi('Open loans', String(s.openCount), `${inr(s.openCapital)} lent out`)}
      ${kpi('Interest / month', inr(s.monthlyInterest), 'From open loans', 'pos')}
      ${kpi('Accrued on open', inr(s.accruedOpen), 'Up to today', 'pos')}
      ${kpi('Realised interest', inr(s.realised), `${s.closedCount} closed loan${s.closedCount === 1 ? '' : 's'}`, 'pos')}
    </section>
    <div class="toolrow">
      <div class="chips">${chips}</div>
      <button class="primary" data-act="newLoan">+ Add loan</button>
    </div>
    <div class="day">
      ${list.length ? list.map(({ L, I }) => `
        <button class="row" data-loan="${esc(L.id)}">
          <span class="row-main">
            <b>${esc(L.ref || 'Loan')}</b>
            <small>${fmtDate(L.given)} · ${inr(L.capital)} · ${Number((L.rate * 100).toFixed(2))}%/mo</small>
          </span>
          <span class="row-end">
            <b class="${I.closed ? '' : 'pos'}">${inr(I.interest)}</b>
            <span class="pill ${I.closed ? '' : 'open'}">${I.closed ? 'Closed' : 'Open'} · ${I.months} mo</span>
          </span>
        </button>`).join('') : '<div class="empty">No loans in this view.</div>'}
    </div>
    <p class="note">Interest is capital × monthly rate × months. A part month counts once it passes 5 days, as in your workbook. Open loans accrue up to today.</p>`;
}

function fdStrip(F, year) {
  const I = fdInfo(F, year);
  const rel = F.release ? parseISO(F.release) : null;
  const now = todayDate();
  const given = parseISO(F.given);
  let html = '';
  for (let m = 0; m < 12; m++) {
    const monthEnd = new Date(year, m + 1, 0);
    const notStarted = monthEnd < given;
    const future = new Date(year, m, 1) > now;
    const isRel = rel && rel.getFullYear() === year && rel.getMonth() === m;
    const hasEv = I.inYear.some(d => d.getMonth() === m);
    const cls = notStarted || future ? 'idle' : isRel ? 'star' : hasEv ? 'tick' : 'idle';
    html += `<span class="mc" title="${MON_LONG[m]}"><i class="${cls}"></i><em>${MON[m][0]}</em></span>`;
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
        <span class="pill ${I.closed ? '' : 'open'}">${I.closed ? 'Closed ' + fmtDate(F.release) : 'Open'}</span>
      </div>
      <div class="fd-strip">${fdStrip(F, y)}</div>
      <div class="fd-bot">
        <div><span>Per month</span><b>${inr(I.perMonth)}</b></div>
        <div><span>Interest in ${y}</span><b class="pos">${inr(I.interestYear)}</b></div>
        <div><span>${I.closed && F.finalAmount ? 'Final amount' : 'Interest received'}</span><b class="${I.closed && F.finalAmount ? '' : 'pos'}">${inr(I.closed && F.finalAmount ? F.finalAmount : I.interest)}</b></div>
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
  rows.forEach(r => r.I.inYear.forEach(d => { byMonth[d.getMonth()] += r.I.perMonth; }));

  return `
    <section class="stats">
      ${kpi('Open principal', inr(t.principal), `${t.openCount} open deposit${t.openCount === 1 ? '' : 's'}`)}
      ${kpi('Interest / month', inr(t.monthlyOpen), 'From open deposits', 'pos')}
      ${kpi(`Interest in ${y}`, inr(t.interestYear), 'Credited this year', 'pos')}
      ${kpi('Interest to date', inr(t.interestAll), `${state.fds.length} deposits in total`, 'pos')}
    </section>
    <section class="card">
      <div class="card-head"><h2>Interest credited · ${y}</h2></div>
      ${t.interestYear ? svgBars(MON, [{ name: 'Interest', values: byMonth, color: INCOME_COLOR }], { h: 180 })
        : '<p class="muted">No interest credited in this year.</p>'}
    </section>
    <div class="toolrow">
      <span class="muted" style="font-size:13px">Tap a deposit to edit or close it</span>
      <button class="primary" data-act="newFD">+ Add FD</button>
    </div>
    ${rows.length ? rows.map(r => fdCardHTML(r.F)).join('') : '<div class="card empty">No fixed deposits yet.</div>'}
    <p class="note">Each deposit pays its monthly interest on the anniversary of the given date. Filled dots are months credited, the star marks the month it closed, and hollow dots are not yet due. Closing dates for the two August 2026 deposits are assumed to be the same day as the given date.</p>`;
}

function openFDDialog(F) {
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
      ${I ? `<p class="note" style="margin:0">${I.months} monthly payout${I.months === 1 ? '' : 's'} so far · interest ${inr(I.interest)}</p>` : ''}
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
  const rec = { id: id || 'F' + newId(), given, capital, rate: Math.round(rate * 1e6) / 1e6, release, finalAmount: fa === '' ? null : Number(fa), note: String(form.elements.note.value || '').trim() };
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
function viewInvest() {
  const tabs = [['fds', 'Fixed deposits'], ['gold', 'Gold'], ['loans', 'Gold loans']];
  const chips = tabs.map(([v, l]) => `<button class="chip" data-set="investTab" data-value="${v}" aria-pressed="${ui.investTab === v}">${l}</button>`).join('');
  const body = ui.investTab === 'gold' ? viewGold() : ui.investTab === 'loans' ? viewLoans() : viewFDs();
  return `<div class="hscroll" role="group" aria-label="Investments">${chips}</div>${body}`;
}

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
  }
  return { items, errors, assetNames };
}

function previewTable(type, items) {
  const head = {
    daily: ['Date', 'Type', 'Category', 'Amount'], portfolio: ['Month', 'Assets', 'Total'],
    fds: ['Date', 'Capital', 'Rate', 'Closed'], loans: ['Loan', 'Given', 'Capital', 'Released'], gold: ['Date', 'Carat', 'Grams', 'Invested'],
  }[type];
  const cells = it => {
    switch (type) {
      case 'daily': return [fmtDate(it.date), it.type === 'income' ? 'Income' : 'Expense', it.cat, inr(it.amount, decimalsFor(it.amount))];
      case 'portfolio': return [it.month, Object.keys(it.values).length, inr(sum(Object.values(it.values)))];
      case 'fds': return [fmtDate(it.given), inr(it.capital), `${Number((it.rate * 100).toFixed(2))}%`, it.release ? fmtDate(it.release) : 'Open'];
      case 'loans': return [it.ref || '—', fmtDate(it.given), inr(it.capital), it.release ? fmtDate(it.release) : 'Open'];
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
    items.forEach(i => state.fds.push({ id: 'F' + newId(), ...i }));
  } else if (u.type === 'loans') {
    if (u.replace) state.loans = [];
    items.forEach(i => state.loans.push({ id: newId(), ...i }));
  } else if (u.type === 'gold') {
    if (u.replace) state.gold = [];
    items.forEach(i => state.gold.push({ id: 'G' + newId(), ...i }));
  }
  persist();
  uploadLog.unshift({ type: T.title, count: items.length, skipped: errors.length, file: u.fileName, when: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
  ui.up.rows = null; ui.up.fileName = ''; ui.up.sheet = '';
  toast(`${items.length} row${items.length === 1 ? '' : 's'} imported`);
  render();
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
      <p class="muted" style="margin:0 0 12px">Replace everything with the original data from Cash-Flow.xlsx and fd.xlsx. Your additions will be lost.</p>
      <button class="danger" data-act="reset">Restore original workbook data</button>
    </section>

    <section class="card">
      <h2>Install on your phone or computer</h2>
      <p class="muted" style="margin:0">Open this page in Chrome, Edge or Safari, then choose <b>Install app</b> or <b>Add to Home Screen</b>. It then opens full-screen and works offline.</p>
    </section>`;
}

const VIEWS = { dashboard: viewDashboard, ledger: viewLedger, monthly: viewMonthly, assets: viewAssets, invest: viewInvest, upload: viewUpload, settings: viewSettings };
const TITLES = {
  dashboard: ['Cash Flow', 'Your money at a glance'],
  ledger: ['Daily', 'Every income and expense'],
  monthly: ['Monthly', 'Month by month'],
  assets: ['Portfolio', 'Net worth and holdings'],
  invest: ['Invest', 'Deposits, gold and loans'],
  upload: ['Upload', 'Bulk import from Excel'],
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
    if (b.dataset.nav === ui.view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}
function render() {
  document.body.dataset.view = ui.view;
  renderHeader();
  $('#view').innerHTML = VIEWS[ui.view]();
  if (ui.view === 'ledger') renderLedgerList();
  updateTabs();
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
  const now = todayISO().slice(0, 7);
  const keys = assetKeys();
  const initial = keys.includes(now) ? now : (keys[keys.length - 1] || now);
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
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let s;
    try { s = JSON.parse(reader.result); } catch (e) { s = null; }
    if (s && !Array.isArray(s.fds)) s.fds = [];
    if (s && !Array.isArray(s.gold)) s.gold = [];
    if (s && !s.goldRate) s.goldRate = { rate24: null, premium: 0, updated: null };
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
  if (!confirm('Restore the original workbook data? Anything you added will be lost.')) return;
  state = seedState();
  persist();
  toast('Original data restored');
  render();
}

/* ================================================================
   Event wiring (delegated)
   ================================================================ */
const ACTIONS = {
  newTx: () => openTxDialog(null),
  more: () => { ui.ledgerLimit += 150; renderLedgerList(); },
  newLoan: () => openLoanDialog(null),
  newFD: () => openFDDialog(null),
  newGold: () => openGoldDialog(null),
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
  const el = e.target.closest('[data-nav],[data-tx],[data-loan],[data-fd],[data-gold],[data-act],[data-set],[data-up],[data-year]');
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
  if (el.dataset.gold) {
    const g = state.gold.find(x => x.id === el.dataset.gold);
    if (g) openGoldDialog(g);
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
applyTheme(theme);
render();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
