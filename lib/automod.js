// auto replies, bad-word filter, anti-spam, cooldown, reminders. One file per session: data/auto/<sessionId>.json
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const groupcfg = require('./groupcfg');
const { num, getText } = require('./helpers');
const DIR = path.join(DATA_DIR, 'auto');
fs.mkdirSync(DIR, { recursive: true });
const cache = new Map();
const file = (id) => path.join(DIR, String(id).replace(/[^\w-]/g, '_') + '.json');
function load(id) {
  if (!cache.has(id)) {
    let d = {}; try { d = JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch {}
    cache.set(id, { replies: {}, jobs: [], groups: {}, words: [], badAction: 'delete', ...d });
  }
  return cache.get(id);
}
const save = (id) => fs.writeFileSync(file(id), JSON.stringify(load(id), null, 2));
const group = (id, jid) => (load(id).groups[jid] ||= { words: [], antispam: false });

// lower case, no hidden characters, punctuation and line breaks become spaces
const plain = (t) => ` ${String(t).toLowerCase().replace(/[\u200b\u200c\ufeff]/g, '').replace(/[\s.,!?;:'"()\[\]{}*_~`|\/\\<>+=-]+/g, ' ').trim()} `;
// English words must match as whole words; Sinhala words also match with endings attached
function hasBad(text, words) {
  const t = plain(text);
  return words.some((w) => { const p = plain(w); return p.trim() && (/[\u0d80-\u0dff]/.test(w) ? t.includes(p.trim()) : t.includes(p)); });
}

const last = new Map(); // key -> time, or list of times
function cooled(key, ms) {
  if (Date.now() - (last.get(key) || 0) < ms) return false;
  last.set(key, Date.now()); return true;
}

// returns true when the message was removed (nothing else should handle it)
async function guard(sock, m) {
  const k = m.key, jid = k.remoteJid, sid = sock.sessionId;
  if (!jid.endsWith('@g.us') || k.fromMe) return false;
  const d = load(sid);
  const g = d.groups[jid] || { words: [], antispam: false };
  const words = [...d.words, ...g.words]; // web list (every group) + this group's .badword list
  if (!g.antispam && !words.length) return false;
  const bad = words.length > 0 && hasBad(getText(m), words);
  let spam = false;
  if (g.antispam) { // more than 6 messages in 10 seconds
    const key = `spam:${sid}:${jid}:${k.participant}`;
    const t = (last.get(key) || []).filter((x) => Date.now() - x < 10000);
    t.push(Date.now()); last.set(key, t); spam = t.length > 6;
  }
  if (!bad && !spam) return false;
  const meta = await sock.groupMetadata(jid);
  const ids = (p) => [p.id, p.phoneNumber, p.jid, p.lid].filter(Boolean).map(num);
  const admins = meta.participants.filter((p) => p.admin).flatMap(ids);
  const sender = [k.participant, k.participantAlt, k.participantPn].filter(Boolean).map(num);
  const me = [sock.user.id, sock.user.lid].filter(Boolean).map(num);
  const main = String(require('./settings').get(sid).mainOwner || '');
  if (sender.some((n) => admins.includes(n) || n === main)) return false;
  if (!me.some((n) => admins.includes(n))) {
    if (cooled(`noadmin:${sid}:${jid}`, 3600e3)) require('./errlog').add(sid, 'bad word', 'Could not delete: the bot is not an admin of that group');
    return false;
  }
  await sock.sendMessage(jid, { delete: k });
  if (bad && d.badAction === 'delete') return true; // just remove it, no warning or kick
  if (cooled(`warned:${sid}:${jid}:${k.participant}`, 10000)) {
    const who = num(k.participant), cfg = groupcfg.get(sid, jid);
    const n = groupcfg.addWarn(sid, jid, who);
    const out = n >= cfg.warnLimit;
    if (out) { groupcfg.clearWarn(sid, jid, who); await sock.groupParticipantsUpdate(jid, [k.participant], 'remove'); }
    await sock.sendMessage(jid, { text: `${out ? '🚫 Removed' : '⚠️ Warning'} @${who} (${n}/${cfg.warnLimit}): ${bad ? 'bad word' : 'spam'}`, mentions: [k.participant] });
  }
  return true;
}

async function autoReply(sock, m, text) {
  if (m.key.fromMe) return;
  const all = load(sock.sessionId).replies, key = text.toLowerCase();
  if (!Object.hasOwn(all, key)) return;
  if (cooled(`auto:${sock.sessionId}:${m.key.remoteJid}:${key}`, 30000)) await sock.sendMessage(m.key.remoteJid, { text: all[key] }, { quoted: m });
}

function addJob(sid, job) {
  const d = load(sid);
  if (d.jobs.filter((j) => j.by === job.by).length >= 10) throw new Error('You already have 10 pending reminders');
  d.jobs.push(job); save(sid);
}

// sends due reminders; a job stays saved until it has been sent
let busy = false;
setInterval(async () => {
  if (busy) return; busy = true;
  try {
    const bot = require('./bot');
    for (const { id } of bot.list().filter((s) => s.status === 'connected')) {
      const d = load(id);
      for (const j of d.jobs.filter((x) => x.at <= Date.now())) {
        try {
          await bot.get(id).sock.sendMessage(j.jid, { text: `⏰ ${j.text}` });
          d.jobs.splice(d.jobs.indexOf(j), 1); save(id);
        } catch (e) { console.warn(`[${id}] reminder failed:`, e.message); }
      }
    }
  } finally { busy = false; }
}, 20000).unref();

module.exports = { load, save, group, cooled, guard, autoReply, addJob };
