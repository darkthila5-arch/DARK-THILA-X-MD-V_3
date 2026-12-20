// Per-group settings of ONE session: antilink, welcome / goodbye, warns.   data/groups/<sessionId>.json
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');

const DIR = path.join(DATA_DIR, 'groups');
fs.mkdirSync(DIR, { recursive: true });
const cache = new Map(); // sessionId -> { groupJid: {...} }

const fileOf = (id) => path.join(DIR, String(id).replace(/[^\w.-]/g, '_') + '.json');
function load(id) {
  if (!cache.has(id)) { let d = {}; try { d = JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch {} cache.set(id, d && typeof d === 'object' ? d : {}); }
  return cache.get(id);
}
const save = (id) => { try { fs.writeFileSync(fileOf(id), JSON.stringify(load(id), null, 2)); } catch (e) { console.warn('[groups] save failed:', e.message); } };

const DEFAULTS = {
  antilink: 'off',      // off | delete | warn | kick
  antilinkAll: false,   // false = only WhatsApp group invite links, true = every link
  welcome: false, welcomeText: '',
  goodbye: false, goodbyeText: '',
  warnLimit: 3,
  warns: {}             // number -> count
};

function get(sid, group) {
  const d = load(sid)[group] || {};
  return { ...DEFAULTS, ...d, warns: { ...(d.warns || {}) } };
}
function set(sid, group, patch) {
  const all = load(sid);
  all[group] = { ...(all[group] || {}), ...patch };
  save(sid);
  return get(sid, group);
}
function addWarn(sid, group, who) {
  const c = (load(sid)[group] = load(sid)[group] || {});
  c.warns = c.warns || {};
  c.warns[who] = (c.warns[who] || 0) + 1;
  save(sid);
  return c.warns[who];
}
function clearWarn(sid, group, who) {
  const c = load(sid)[group];
  if (c?.warns && who in c.warns) { delete c.warns[who]; save(sid); }
}

module.exports = { get, set, addWarn, clearWarn, DEFAULTS };
