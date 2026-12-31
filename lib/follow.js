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
function readOpts() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')).opts || {}; } catch { return {}; } }
const save = (links, opts = readOpts()) => {
  const kept = Object.fromEntries(Object.entries(opts).filter(([l]) => links.includes(l)));
  fs.writeFileSync(FILE, JSON.stringify({ links, opts: kept })); return { links };
};
// per channel: follow / react switches and how many sessions may take part (0 = all)
const options = (link) => ({ follow: true, followMax: 0, react: true, reactMax: 0, ...readOpts()[link] });
function setOptions(link, o) {
  if (!list().includes(link)) throw new Error('Channel not found');
  const num = (v) => Math.min(500, Math.max(0, parseInt(v, 10) || 0));
  const next = { ...options(link) };
  for (const k of ['follow', 'react']) if (typeof o[k] === 'boolean') next[k] = o[k];
  for (const k of ['followMax', 'reactMax']) if (o[k] !== undefined) next[k] = num(o[k]);
  if (typeof o.pack === 'string') next.pack = o.pack.slice(0, 20);
  save(list(), { ...readOpts(), [link]: next });
}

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
const follow = async (sock, link) => {
  try { await limit(sock.newsletterFollow(await resolve(sock, link))); }
  catch (e) { if (!/not valid JSON/.test(e.message)) throw e; }
};

module.exports = { list, add, remove, follow, resolve, options, setOptions };
