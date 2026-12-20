// y2mate-style converter (the classic "mates" flow):  analyzeV2 -> pick a format key -> convertV2 -> dlink -> download
// The site is unofficial and changes often, so every step is checked and logs what it got when something is different.
//   Y2MATE_BASE = comma separated site addresses to try (default: v48.www-y2mate.com, www.y2mate.com)
const fs = require('fs');
const path = require('path');
const media = require('./media');

const bases = () => String(process.env.Y2MATE_BASE || 'https://v48.www-y2mate.com,https://www.y2mate.com')
  .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
const ANALYZE = ['/mates/analyzeV2/ajax', '/mates/en870/analyzeV2/ajax', '/mates/en/analyzeV2/ajax'];

async function post(base, p, form) {
  const res = await fetch(base + p, {
    method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(25000),
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'user-agent': media.UA, accept: '*/*', 'x-requested-with': 'XMLHttpRequest', origin: base, referer: base + '/' },
    body: new URLSearchParams(form).toString()
  });
  const txt = await res.text();
  try { return JSON.parse(txt); }
  catch { throw new Error(`${p} -> HTTP ${res.status}, not JSON: ${txt.slice(0, 120).replace(/\s+/g, ' ')}`); }
}

const qNum = (x) => parseInt(String(x.q || x.q_text || x.f || '').replace(/\D/g, ''), 10) || 0;
function pickFormat(links, audio) {
  const items = Object.values((audio ? links?.mp3 : links?.mp4) || {}).filter((x) => x && x.k);
  if (!items.length) return null;
  if (audio) return items.find((x) => qNum(x) === 128) || items.filter((x) => qNum(x) >= 64).sort((a, b) => qNum(a) - qNum(b))[0] || items[0];
  return items.find((x) => qNum(x) === 360) || items.filter((x) => qNum(x) > 0 && qNum(x) <= 480).sort((a, b) => qNum(b) - qNum(a))[0] || items[0];
}

async function viaBase(base, url, audio) {
  let a, lastErr;
  for (const p of ANALYZE) {
    try { a = await post(base, p, { k_query: url, k_page: 'home', hl: 'en', q_auto: '0' }); if (a && a.links) break; lastErr = new Error(`${p} -> unexpected answer: ${JSON.stringify(a).slice(0, 120)}`); a = null; }
    catch (e) { lastErr = e; }
  }
  if (!a) throw lastErr || new Error('analyze failed');
  const f = pickFormat(a.links, audio);
  if (!f) throw new Error(`no ${audio ? 'mp3' : 'mp4'} format in answer`);
  const c = await post(base, '/mates/convertV2/index', { vid: a.vid, k: f.k });
  if (!c || !c.dlink) throw new Error(`convert gave no link: ${JSON.stringify(c).slice(0, 140)}`);
  return { dlink: c.dlink, title: a.title };
}

async function download(url, { audio, dir }) {
  const errs = [];
  for (const base of bases()) {
    try {
      const { dlink } = await viaBase(base, url, audio);
      const ext = audio ? '.mp3' : '.mp4';
      const dest = path.join(dir, 'y2' + ext);
      await media.fetchToFile(dlink, dest, { headers: { referer: base + '/' } });
      const buf = fs.readFileSync(dest);
      if (buf.length < 10 * 1024 || buf.slice(0, 1).toString() === '<') throw new Error('downloaded file is not media (' + buf.length + ' bytes)');
      return { buf, mime: audio ? 'audio/mpeg' : 'video/mp4', ext };
    } catch (e) { errs.push(`${base}: ${e.message}`); }
  }
  throw new Error(errs.join(' | '));
}

module.exports = { download };
