// commands used per session (shown on the /sessions admin page). Saved in DATA_DIR/stats.json
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'stats.json');

let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch {}

module.exports = {
  hit(id) {
    data[id] = (data[id] || 0) + 1;
    try { fs.writeFileSync(FILE, JSON.stringify(data)); } // a full disk must never stop a command
    catch (e) { console.warn('[stats] not saved:', e.message); }
  },
  all: () => ({ ...data })
};
