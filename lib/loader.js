const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'commands');
const ORDER = ['main', 'group', 'download', 'news', 'status', 'owner'];
const registry = new Map(); // name/alias -> command
let unique = [];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function load() {
  registry.clear();
  unique = [];
  const folders = fs.readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    .sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  for (const folder of folders) {
    for (const file of fs.readdirSync(path.join(DIR, folder)).sort()) {
      if (!file.endsWith('.js') || file.startsWith('_')) continue; // files starting with _ are ignored
      try {
        const cmd = require(path.join(DIR, folder, file));
        if (!cmd.name || typeof cmd.run !== 'function') throw new Error('needs name + run()');
        cmd.category = cmd.category || cap(folder);
        [cmd.name, ...(cmd.aliases || [])].forEach((n) => registry.set(n.toLowerCase(), cmd));
        unique.push(cmd);
      } catch (e) {
        console.error(`❌ Failed to load ${folder}/${file}:`, e.message);
      }
    }
  }
  console.log(`📦 Loaded ${unique.length} commands`);
}

module.exports = { load, registry, list: () => unique };
