// Bot-image helper: saves an image (buffer or link) into the uploads folder and returns "/media/<file>".
// Used by the web settings page (upload / "use link") and by the .setimg command.
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const crypto = require('crypto');
const settings = require('./settings');

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const TIMEOUT_MS = 15000;
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

// real file type from the first bytes (never trust the file name / mime type)
function detect(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

function saveBuffer(buf) {
  if (!buf || !buf.length) throw new Error('Empty image');
  if (buf.length > MAX_BYTES) throw new Error('Image is too big (max 10MB)');
  const ext = detect(buf);
  if (!ext) throw new Error('Only JPG, PNG or WEBP images are supported');
  const file = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(settings.UPLOAD_DIR, file), buf);
  return '/media/' + file;
}

// block links that point at the server itself / private networks
function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === '::1' || v === '::') return true;
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function assertPublic(u) {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((x) => x.address);
  if (!ips.length || ips.some(isPrivateIp)) throw new Error('This link is not allowed');
}

// GET with manual redirects (every hop is checked) and a size cap
async function get(url, hops = 0) {
  let u;
  try { u = new URL(url); } catch { throw new Error('That is not a valid link'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Link must start with http:// or https://');
  await assertPublic(u);
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': UA, accept: 'image/*,text/html;q=0.8,*/*;q=0.5' } });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
    if (hops >= 4) throw new Error('Too many redirects');
    return get(new URL(r.headers.get('location'), u).href, hops + 1);
  }
  if (!r.ok) throw new Error(`The link answered with error ${r.status}`);
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MAX_BYTES * 2) throw new Error('File is too big');
  const chunks = []; let size = 0;
  for await (const c of r.body) {
    size += c.length;
    if (size > MAX_BYTES * 2) throw new Error('File is too big');
    chunks.push(c);
  }
  return { buf: Buffer.concat(chunks), type: r.headers.get('content-type') || '', url: u.href };
}

// image link, or a normal web page (postimg, pinterest, imgur page …) -> uses the page's main image
async function fromUrl(link) {
  link = String(link || '').trim();
  if (!link) throw new Error('Paste an image link first');
  let res = await get(link);
  if (!detect(res.buf)) {
    const html = res.buf.toString('utf8', 0, 400000);
    const meta = (html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i) || [])[0] || '';
    const found = (meta.match(/content=["']([^"']+)["']/i) || [])[1];
    if (!found) throw new Error('No image found at that link. Use a direct image link (ends with .jpg / .png / .webp)');
    res = await get(new URL(found.replace(/&amp;/g, '&'), res.url).href);
  }
  return saveBuffer(res.buf);
}

module.exports = { detect, saveBuffer, fromUrl, isPrivateIp, get };
