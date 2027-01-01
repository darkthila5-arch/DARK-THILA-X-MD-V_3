// Encrypted backup of DATA_DIR (logins, settings, premium, media). It can open every linked account,
// so it is always encrypted with ADMIN_PASSWORD. Env: BACKUP_DAILY=off stops the daily copy.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { DATA_DIR } = require('./settings');
const MAGIC = Buffer.from('DTBK1');
const MAX = 90 * 1024 * 1024;

const password = () => {
  if (!process.env.ADMIN_PASSWORD) throw new Error('Set ADMIN_PASSWORD on the server first');
  return process.env.ADMIN_PASSWORD;
};
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.isFile()) out.push(p);
  }
  return out;
}
function make() {
  let size = 0;
  const files = {};
  for (const f of walk(DATA_DIR)) {
    let buf;
    try { buf = fs.readFileSync(f); } catch { continue; } // a key file may vanish while we read
    if ((size += buf.length) > MAX) throw new Error('The data folder is too big to back up (over 90 MB)');
    files[path.relative(DATA_DIR, f).split(path.sep).join('/')] = buf.toString('base64');
  }
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(password(), salt, 32), iv);
  const body = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(files))), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
function restore(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 50 || !buf.subarray(0, 5).equals(MAGIC)) throw new Error('This is not a backup file');
  let files;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(password(), buf.subarray(5, 21), 32), buf.subarray(21, 33));
    d.setAuthTag(buf.subarray(33, 49));
    files = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(buf.subarray(49)), d.final()])));
  } catch { throw new Error('Wrong password or damaged file (use the ADMIN_PASSWORD the backup was made with)'); }
  const root = path.resolve(DATA_DIR);
  for (const [name, data] of Object.entries(files)) {
    const to = path.resolve(root, name);
    if (!to.startsWith(root + path.sep)) throw new Error('Bad file name in the backup');
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, Buffer.from(data, 'base64'));
  }
  return Object.keys(files).length;
}
const fileName = () => `backup-${new Date().toISOString().slice(0, 10)}.dtbk`;

// once a day, to the admin bot's own chat
function start(bot) {
  let last = '';
  setInterval(async () => {
    const main = bot.get('main'), day = new Date().toISOString().slice(0, 10);
    if (process.env.BACKUP_DAILY === 'off' || last === day || main?.status !== 'connected') return;
    last = day;
    try {
      await require('./self').sendSelf(main.sock, { document: make(), fileName: fileName(), mimetype: 'application/octet-stream', caption: '🗄️ Daily backup. Keep it private and do not forward it.' });
    } catch (e) { require('./errlog').add('main', 'backup', e.message); }
  }, 10 * 60e3).unref();
}
module.exports = { make, restore, fileName, start };
