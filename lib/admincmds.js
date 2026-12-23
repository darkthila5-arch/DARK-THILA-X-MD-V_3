// Commands switched off by the ADMIN (/sessions page). Kept apart from each session's own settings,
// so a session owner cannot switch them back on.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'admincmds.json');

let data = { all: [], sessions: {} };
try { data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') console.error('[admincmds] could not read the file:', e.message); }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
const own = (id) => (Object.hasOwn(data.sessions, id) ? data.sessions[id] : []);

const blocked = (id) => [...new Set([...data.all, ...own(id)])];
const view = (id) => ({ all: data.all, off: id === 'all' ? data.all : own(id) });

// scope = 'all' or a session id
function set(scope, names, on) {
  const list = new Set(scope === 'all' ? data.all : own(scope));
  for (const n of names) on ? list.delete(n) : list.add(n);
  if (scope === 'all') data.all = [...list];
  else data.sessions[scope] = [...list];
  save();
  return view(scope);
}
function forget(id) { if (Object.hasOwn(data.sessions, id)) { delete data.sessions[id]; save(); } }

module.exports = { blocked, view, set, forget };
