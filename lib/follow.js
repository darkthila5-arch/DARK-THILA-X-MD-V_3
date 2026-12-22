// Optional "follow our channel" for people who link a bot. Admin sets the channel on /sessions.
// A number follows it ONLY when its owner ticked the box on the Pair page.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const FILE = path.join(DATA_DIR, 'follow.json');
const RE = /^https:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9]+)\/?(?:\?.*)?$/;

const get = () => {
  try { const { link } = JSON.parse(fs.readFileSync(FILE, 'utf8')); return RE.test(link) ? link : ''; }
  catch { return ''; }
};

function set(link) {
  link = String(link || '').trim();
  if (link && !RE.test(link)) throw new Error('Paste a channel link like https://whatsapp.com/channel/XXXX (empty = off)');
  fs.writeFileSync(FILE, JSON.stringify({ link }));
  return { link };
}

const limit = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000).unref())]);

async function follow(sock, link) {
  const code = link.match(RE)[1];
  let jid;
  try { jid = (await limit(sock.newsletterMetadata('invite', code)))?.id; } catch {}
  if (!jid) jid = (await limit(require('./channel').viaRaw(sock, 'INVITE', code))).jid;
  await limit(sock.newsletterFollow(jid));
}

module.exports = { get, set, follow };
