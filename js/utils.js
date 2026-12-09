/* ============================================================
   Fluxo · utilitários
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const pad = (n) => String(n).padStart(2, '0');

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmt = (v) => BRL.format(Number.isFinite(v) ? v : 0);
const fmtShort = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return 'R$ ' + (v / 1e6).toFixed(1).replace('.', ',') + 'M';
  if (a >= 1e3) return 'R$ ' + (v / 1e3).toFixed(1).replace('.', ',') + 'k';
  return 'R$ ' + Math.round(v);
};
const pct = (v) => (Number.isFinite(v) ? Math.round(v * 100) : 0) + '%';

/** Aceita "1.234,56", "1234,56", "1234.56", "R$ 50" */
function parseMoney(str) {
  if (typeof str === 'number') return str;
  let s = String(str || '').replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
const moneyInput = (v) => (v ? String(v.toFixed(2)).replace('.', ',') : '');

const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const todayISO = () => iso(new Date());
const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const currentMonthKey = () => monthKey(new Date());
const addMonths = (key, n) => { const d = parseISO(key + '-01'); d.setMonth(d.getMonth() + n); return monthKey(d); };
const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const monthOf = (isoDate) => isoDate.slice(0, 7);
const clampDay = (key, day) => `${key}-${pad(Math.min(Math.max(1, day | 0), daysInMonth(key)))}`;

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return `${cap(MONTHS[m - 1])} ${y}`; };
const dateLabel = (s) => { const d = parseISO(s); return `${pad(d.getDate())} ${MONTHS_SHORT[d.getMonth()]}`; };
const dateBR = (s) => { const d = parseISO(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };

/** Semana (segunda a domingo) que contém a data */
function weekRange(isoDate) {
  const d = parseISO(isoDate);
  const dow = (d.getDay() + 6) % 7; // 0 = segunda
  const start = new Date(d); start.setDate(d.getDate() - dow);
  const end = new Date(start); end.setDate(start.getDate() + 6);
  return { from: iso(start), to: iso(end) };
}

function* eachMonth(fromISO, toISO) {
  let k = monthOf(fromISO); const last = monthOf(toISO);
  while (k <= last) { yield k; k = addMonths(k, 1); }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (f(x) || 0), 0);

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
