// Switches and drawing limits for the main Sew, changed on /sessions (Premium tab).
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'sewopts.json');

let data = { voice: true, search: true, draw: true, perPerson: 3, total: 15 };
try { data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') console.error('[sewopts] could not read the file:', e.message); }

function set(next) {
  for (const k of ['voice', 'search', 'draw']) if (typeof next?.[k] === 'boolean') data[k] = next[k];
  for (const k of ['perPerson', 'total']) {
    if (next?.[k] === undefined) continue;
    const n = Number(next[k]);
    if (String(next[k]).trim() === '' || !Number.isInteger(n) || n < 0 || n > 200) throw new Error('Drawing limit must be 0 - 200');
    data[k] = n;
  }
  fs.writeFileSync(FILE, JSON.stringify(data));
}
module.exports = { get: () => ({ ...data }), set };
