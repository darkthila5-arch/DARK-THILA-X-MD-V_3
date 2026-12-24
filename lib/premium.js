// Premium plan: the admin picks which commands are premium and which sessions have a plan.
// The admin's own "main" session is always premium. An expired plan simply stops counting.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'premium.json');
const FREE = ['menu', 'plan']; // can never be made premium

let data = { cmds: [], sessions: {} }; // sessions: id -> expiry time (0 = lifetime)
try { data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') console.error('[premium] could not read the file:', e.message); }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data, null, 2));

function plan(id) {
  if (id === 'main') return { active: true, until: 0 };
  if (!Object.hasOwn(data.sessions, id)) return { active: false, until: null };
  const until = data.sessions[id];
  return { active: until === 0 || until > Date.now(), until };
}
const locked = (id, name) => data.cmds.includes(name) && !plan(id).active;

function setCmd(name, on) {
  data.cmds = data.cmds.filter((n) => n !== name);
  if (on && !FREE.includes(name)) data.cmds.push(name);
  save();
}
// days > 0 adds time, 0 = lifetime, -1 = remove the plan
function give(id, days) {
  if (![-1, 0, 7, 30, 90, 365].includes(days)) throw new Error('Unknown plan length');
  if (days === -1) delete data.sessions[id];
  else if (days === 0) data.sessions[id] = 0;
  else {
    if (data.sessions[id] === 0) throw new Error('This session already has a lifetime plan. Remove it first.');
    data.sessions[id] = Math.max(Date.now(), data.sessions[id] || 0) + days * 864e5;
  }
  save();
}
const forget = (id) => { delete data.sessions[id]; save(); };
const when = (t) => new Date(t).toLocaleDateString('en-GB', { timeZone: process.env.TIMEZONE || 'Asia/Colombo' });

module.exports = { FREE, plan, locked, setCmd, give, forget, when, cmds: () => data.cmds };
