// Channel list for the "follow our channels" option (managed on /sessions).
// Follows happen only for the admin's own sessions, and for visitors who agreed (Pair page tick box or ".channels follow").
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'follow.json');
const RE = /^https:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9]+)\/?(?:\?.*)?$/;
const MAX = 10;
const clean = (link) => { const m = String(link || '').trim().match(RE); return m ? `https://whatsapp.com/channel/${m[1]}` : ''; };

function list() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return (d.links || (d.link ? [d.link] : [])).map(clean).filter(Boolean); // d.link = old single-channel file
  } catch { return []; }
}
const save = (links) => { fs.writeFileSync(FILE, JSON.stringify({ links })); return { links }; };

function add(link) {
  const l = clean(link), all = list();
  if (!l) throw new Error('Paste a channel link like https://whatsapp.com/channel/XXXX');
  if (all.includes(l)) throw new Error('This channel is already added');
  if (all.length >= MAX) throw new Error(`Channel limit reached (${MAX})`);
  return save([...all, l]);
}
const remove = (link) => save(list().filter((l) => l !== clean(link)));

const limit = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000).unref())]);

async function resolve(sock, link) {
  const code = link.match(RE)[1];
  let jid;
  try { jid = (await limit(sock.newsletterMetadata('invite', code)))?.id; } catch {}
  if (!jid) jid = (await limit(require('./channel').viaRaw(sock, 'INVITE', code))).jid;
  return jid;
}
const follow = async (sock, link) => { await limit(sock.newsletterFollow(await resolve(sock, link))); };

module.exports = { list, add, remove, follow, resolve };
