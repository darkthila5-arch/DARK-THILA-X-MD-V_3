// Sew credits: 1 credit = 1 AI reply. Each session gets a daily limit (resets at midnight), plus bonus credits the admin
// can add, which are used only after the daily ones run out. "main" has no limit, its use is only counted.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'sewcredits.json');
const DEFAULT = Number(process.env.SEW_DAILY_LIMIT) || 150;
const KEEP_DAYS = 30;

let data = {}; // id -> { limit?, bonus, total, days: { 'YYYY-MM-DD': used }, told }
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') console.error('[sewcredits] could not read the file:', e.message); }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data));
const dayOf = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: process.env.TIMEZONE || 'Asia/Colombo' });
const row = (id) => (Object.hasOwn(data, id) ? data[id] : (data[id] = { bonus: 0, total: 0, days: {} }));
const limitOf = (r) => r.limit ?? DEFAULT;

// takes one credit before the AI call; returns null when there is none left
function take(id) {
  const r = row(id), day = dayOf(Date.now()), n = r.days[day] || 0;
  let bonus = false;
  if (id !== 'main' && n - (r.bonusDays?.[day] || 0) >= limitOf(r)) {
    if (r.bonus <= 0) return null;
    r.bonus--; bonus = true;
    r.bonusDays = { [day]: (r.bonusDays?.[day] || 0) + 1 };
  }
  r.days[day] = n + 1;
  r.total++;
  for (const old of Object.keys(r.days).sort().slice(0, -KEEP_DAYS)) delete r.days[old];
  save();
  return { day, bonus };
}
// the AI call failed: give the credit back
function refund(id, t) {
  const r = row(id);
  if (r.days[t.day] > 0) r.days[t.day]--;
  if (r.total > 0) r.total--;
  if (t.bonus) { r.bonus++; if (r.bonusDays?.[t.day] > 0) r.bonusDays[t.day]--; }
  save();
}
// true only the first time each day, so the "no credits" message is not repeated
function tellOnce(id) {
  const r = row(id), day = dayOf(Date.now());
  if (r.told === day) return false;
  r.told = day; save(); return true;
}
function view(id) {
  const r = Object.hasOwn(data, id) ? data[id] : { bonus: 0, total: 0, days: {} };
  const today = dayOf(Date.now()), from = dayOf(Date.now() - 6 * 864e5);
  const used = r.days[today] || 0;
  return {
    limit: id === 'main' ? null : limitOf(r), bonus: r.bonus, used, total: r.total,
    week: Object.entries(r.days).filter(([d]) => d >= from).reduce((a, [, n]) => a + n, 0),
    left: id === 'main' ? null : Math.max(0, limitOf(r) - (used - (r.bonusDays?.[today] || 0))) + r.bonus
  };
}
function set(id, { limit, add }) {
  const r = row(id);
  if (limit !== undefined) {
    const n = Number(limit);
    if (String(limit).trim() === '' || !Number.isInteger(n) || n < 0 || n > 5000) throw new Error('Daily limit must be 0 - 5000');
    r.limit = n;
  }
  if (add !== undefined) {
    const n = Number(add);
    if (!Number.isInteger(n) || Math.abs(n) > 100000) throw new Error('Bad credit amount');
    r.bonus = Math.max(0, r.bonus + n);
  }
  save();
}
const forget = (id) => { delete data[id]; save(); };

module.exports = { take, refund, tellOnce, view, set, forget };
