// Text art saved from WhatsApp with .addart (kept per session, exactly as it was sent)
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'arts.json');

let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') console.error('[arts] could not read the file:', e.message); }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data));
const of = (sid) => (Object.hasOwn(data, sid) ? data[sid] : (data[sid] = {}));
const nameOk = (n) => /^[a-z0-9]{1,20}$/.test(n);

module.exports = {
  names: (sid) => Object.keys(of(sid)),
  get: (sid, n) => (Object.hasOwn(of(sid), n) ? of(sid)[n] : null),
  set(sid, n, text) {
    if (!nameOk(n)) throw new Error('Use a short name with letters and numbers only');
    if (text.length > 4000) throw new Error('That art is too long (max 4000 characters)');
    if (!Object.hasOwn(of(sid), n) && Object.keys(of(sid)).length >= 50) throw new Error('You can save up to 50 arts');
    of(sid)[n] = text; save();
  },
  del(sid, n) { if (!Object.hasOwn(of(sid), n)) return false; delete of(sid)[n]; save(); return true; }
};
