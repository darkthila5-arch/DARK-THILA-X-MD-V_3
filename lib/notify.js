// offline alerts (to the main session's own chat) and premium expiry reminders
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const premium = require('./premium');
const errlog = require('./errlog');
const { sendSelf } = require('./self');
const FILE = path.join(DATA_DIR, 'reminded.json');

let reminded = {};
try { reminded = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
const seen = new Map(); // session id -> { down: time it went offline, told: boolean }

async function tick(bot) {
  const main = bot.get('main');
  for (const x of bot.list()) {
    const s = bot.get(x.id);
    if (!s) continue;
    if (s.status === 'connected') {
      seen.set(s.id, { down: 0, told: false });
      const p = premium.plan(s.id);
      if (p.active && p.until && p.until - Date.now() < 3 * 864e5 && reminded[s.id] !== p.until) {
        await sendSelf(s.sock, { text: `⭐ Your premium plan ends on ${premium.when(p.until)}.` });
        reminded[s.id] = p.until;
        fs.writeFileSync(FILE, JSON.stringify(reminded));
      }
      continue;
    }
    const st = seen.get(s.id);
    if (!st || st.told) continue; // only sessions that were online before
    st.down = st.down || Date.now();
    if (Date.now() - st.down < 5 * 60e3 || main?.status !== 'connected' || s.id === 'main') continue;
    await sendSelf(main.sock, { text: `⚠️ Session “${x.label}” has been offline for 5 minutes (${s.status}).` });
    st.told = true;
    errlog.add(s.id, 'offline', s.status);
  }
}
const start = (bot) => setInterval(() => tick(bot).catch((e) => errlog.add('-', 'notify', e.message)), 60e3).unref();
module.exports = { start };
