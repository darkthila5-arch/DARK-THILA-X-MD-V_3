// total command usage
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'extras.json');
let d = { total: 0, byName: {} };
try { d = { ...d, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
const save = () => fs.writeFileSync(FILE, JSON.stringify(d));

module.exports = {
  hit(name) { d.total++; d.byName[name] = (d.byName[name] || 0) + 1; save(); },
  usage: () => ({ total: d.total, top: Object.entries(d.byName).sort((a, b) => b[1] - a[1]).slice(0, 5) })
};
