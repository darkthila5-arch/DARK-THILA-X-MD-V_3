// Extra download sources used by .tts .tw .pin .apk  (no API keys needed)
const path = require('path');
const media = require('./media');
const ytdlp = require('./ytdlp');
const { UserError } = media;

const J = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { 'user-agent': media.UA, ...(opts.headers || {}) }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
const T = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { 'user-agent': media.UA, 'accept-language': 'en-US,en;q=0.9', ...(opts.headers || {}) }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return { text: await r.text(), url: r.url };
};
const decode = (s) => String(s || '').replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const fmtSize = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const abs = (u) => (!u ? null : u.startsWith('http') ? u : 'https://www.tikwm.com' + u);

async function audioFromVideo(getVideo, dir) {
  const v = await getVideo(dir);
  try { return { file: await media.toMp3(v.file, dir), mime: 'audio/mpeg' }; }
  catch (e) { if (e.code === 'NO_FFMPEG') return { file: v.file, mime: 'audio/mp4' }; throw e; }
}

// ───── TikTok search (tikwm) ─────
async function tiktokSearch(q, n = 3) {
  const body = new URLSearchParams({ keywords: q, count: String(n), cursor: '0', web: '1', hd: '1' });
  const j = await J('https://www.tikwm.com/api/feed/search', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const vids = j?.data?.videos;
  if (j.code !== 0 || !Array.isArray(vids) || !vids.length) throw new UserError('No TikTok videos found for that search.');
  return vids.slice(0, n).map((v) => ({
    title: v.title || '', author: v.author?.nickname || v.author?.unique_id || '', duration: v.duration, plays: v.play_count,
    url: abs(v.hdplay) || abs(v.play) || abs(v.wmplay), cover: abs(v.cover)
  })).filter((v) => v.url);
}

// ───── Twitter / X (fxtwitter API, yt-dlp as fallback) ─────
async function tweet(url) {
  let u = url;
  if (/(^|\/\/)t\.co\//i.test(u)) { try { u = (await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(15000) })).url; } catch {} }
  const m = u.match(/(?:twitter|x|fxtwitter|vxtwitter)\.com\/([^/?#]+)\/status(?:es)?\/(\d+)/i);
  if (!m) throw new UserError('That doesn\'t look like a tweet link (…/status/123).');
  let data = null;
  try { data = (await J(`https://api.fxtwitter.com/${m[1]}/status/${m[2]}`)).tweet; } catch (e) { console.warn('[tw] fxtwitter failed:', e.message); }
  return { url: u, data };
}

async function twitter(url) {
  const { url: u, data } = await tweet(url);
  const vid = data?.media?.videos?.[0];
  if (vid?.url) {
    const getVideo = async (dir) => { const f = path.join(dir, 'video.mp4'); await media.fetchToFile(vid.url, f); return { file: f, mime: 'video/mp4' }; };
    return { title: data.text, author: data.author?.name, duration: vid.duration, thumb: vid.thumbnail_url || data.media?.thumbnail_url, getVideo, getAudio: (dir) => audioFromVideo(getVideo, dir) };
  }
  const info = await ytdlp.probe(u, 'twitter').catch(() => null);
  if (!info) throw new UserError("Couldn't find a video in that tweet (it may be private, deleted, or photos only).");
  return {
    title: info.title, author: info.uploader, duration: info.duration, thumb: info.thumb,
    getVideo: (dir) => ytdlp.download(u, { site: 'twitter', dir }),
    getAudio: (dir) => ytdlp.download(u, { site: 'twitter', audio: true, dir })
  };
}

// ───── Pinterest (page scrape, yt-dlp as fallback) ─────
async function pinterest(url) {
  const { text: html, url: finalUrl } = await T(url);
  const meta = (p) => decode((html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]+content=["']([^"']+)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${p}["']`, 'i')) || [])[1]);
  const title = meta('og:title') || '';
  const video = meta('og:video') || meta('og:video:url') || (decode(html).match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\\\s]+?\.mp4/) || [])[0];
  const ogImg = meta('og:image');
  if (video && /\.mp4/i.test(video)) return { type: 'video', url: video, title, thumb: ogImg };
  if (/\.m3u8|pinimg\.com\/videos|"V_(HLSV|EXP)/i.test(html) || /"video_list"/.test(html)) return { type: 'ytdlp', url: finalUrl, title, thumb: ogImg };
  const img = meta('og:image');
  if (img) return { type: 'image', url: img.replace(/\/(?:\d+x\d*|\d+x)\//, '/originals/'), fallback: img, title };
  throw new UserError("Couldn't read that Pinterest link. Make sure it's a public pin.");
}

// ───── APK search (Aptoide) ─────
async function apkSearch(q) {
  const j = await J(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(q)}&limit=5`);
  const app = (j?.datalist?.list || []).find((a) => a?.file?.path);
  if (!app) throw new UserError(`No app found for "${q}".`);
  return {
    name: app.name, pkg: app.package, version: app.file.vername, size: Number(app.file.filesize || app.size || 0),
    icon: app.icon, url: app.file.path, downloads: app.stats?.downloads, rating: app.stats?.rating?.avg, updated: app.updated
  };
}

module.exports = { tiktokSearch, twitter, tweet, pinterest, apkSearch, fmtSize };
