// yt-dlp wrapper. The standalone binary is downloaded on first use (and refreshed every 3 days),
// so no Python / extra build step is needed on Railway.
const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const media = require('./media');

const BIN_DIR = path.join(settings.DATA_DIR, 'bin');

function asset() {
  const { platform, arch } = process;
  if (platform === 'linux') return arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
  if (platform === 'darwin') return 'yt-dlp_macos';
  if (platform === 'win32') return 'yt-dlp.exe';
  throw new Error('yt-dlp is not available for this platform');
}

async function fetchBin(file) {
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const tmp = file + '.part';
  console.log('[yt-dlp] downloading ' + asset());
  await media.fetchToFile(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset()}`, tmp,
    { maxBytes: 250 * 1048576, timeoutMs: 180000 });
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, file);
}

let loading = null;
async function ensure() {
  if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
  const file = path.join(BIN_DIR, asset() === 'yt-dlp.exe' ? 'yt-dlp.exe' : 'yt-dlp');
  const exists = fs.existsSync(file);
  if (exists && Date.now() - fs.statSync(file).mtimeMs < 3 * 86400e3) return file;
  loading ||= fetchBin(file)
    .catch((e) => { if (!exists) throw e; console.warn('[yt-dlp] update failed, using the old binary:', e.message); })
    .finally(() => { loading = null; });
  await loading;
  return file;
}

// optional login cookies (Instagram / Facebook block most server IPs without them)
//  YTDLP_COOKIES = Netscape cookies.txt content (or a path to the file),  YTDLP_COOKIES_B64 = same, base64
function cookieArgs() {
  let c = process.env.YTDLP_COOKIES;
  if (process.env.YTDLP_COOKIES_B64) c = Buffer.from(process.env.YTDLP_COOKIES_B64, 'base64').toString('utf8');
  if (!c) return [];
  if (c.includes('\n')) {
    fs.mkdirSync(BIN_DIR, { recursive: true });
    const f = path.join(BIN_DIR, 'cookies.txt');
    if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== c) fs.writeFileSync(f, c, { mode: 0o600 });
    return ['--cookies', f];
  }
  return fs.existsSync(c) ? ['--cookies', c] : [];
}

// optional proxy (YouTube blocks most datacenter IPs): YTDLP_PROXY = http://user:pass@host:port  (or socks5://...)
function proxyArgs() { const p = String(process.env.YTDLP_PROXY || '').trim(); return p ? ['--proxy', p] : []; }

// YouTube now needs a JavaScript runtime to solve its player challenge: the Node.js we are running in
function youtubeArgs() {
  const a = ['--js-runtimes', `node:${process.execPath}`, '--remote-components', 'ejs:github'];
  const client = String(process.env.YTDLP_YT_CLIENT || '').trim(); // optional, e.g. "tv,web_safari"
  if (client) a.push('--extractor-args', `youtube:player_client=${client}`);
  return a;
}

function baseArgs(site) {
  const cookies = cookieArgs();
  const a = ['--no-playlist', '--no-warnings', '--no-progress', '--socket-timeout', '20', '--retries', '2', ...proxyArgs(), ...cookies];
  if (site === 'instagram' && !cookies.length) a.push('--user-agent', 'facebookexternalhit/1.1'); // works from many server IPs
  return a;
}

// metadata only (fails fast when the link can't be fetched)
async function probe(url, site) {
  const bin = await ensure();
  const out = await media.exec(bin, [...baseArgs(site), '--skip-download', '--dump-single-json', url], { timeoutMs: 60000 });
  const j = JSON.parse(out);
  const thumb = j.thumbnail || ((j.thumbnails || []).filter((t) => t && t.url).slice(-1)[0] || {}).url || '';
  return { title: j.title || j.description || '', duration: j.duration, uploader: j.uploader || j.channel || '', thumb };
}

const MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.opus': 'audio/ogg', '.ogg': 'audio/ogg' };

async function download(url, { site, audio = false, dir }) {
  const bin = await ensure();
  const ff = media.ffmpegPath();
  const args = [...baseArgs(site), '--max-filesize', media.MAX_MB + 'M', '-o', path.join(dir, 'media.%(ext)s')];
  if (ff) args.push('--ffmpeg-location', ff);
  if (audio) {
    if (ff) args.push('-x', '--audio-format', 'mp3', '--audio-quality', '128K');
    else args.push('-f', 'ba[ext=m4a]/ba/b');
  } else {
    args.push('-f', ff ? 'b[ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b' : 'b[ext=mp4]/b');
    if (ff) args.push('--merge-output-format', 'mp4');
  }
  if (site === 'youtube') {
    try { await media.exec(bin, [...args, ...youtubeArgs(), url], { timeoutMs: 240000 }); }
    catch (e) {
      if (!/no such option|unrecognized arguments|unknown option/i.test(e.message)) throw e;
      await media.exec(bin, [...args, url], { timeoutMs: 240000 }); // an older yt-dlp without those options
    }
  } else await media.exec(bin, [...args, url], { timeoutMs: 240000 });
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('media.') && !/\.(part|ytdl)$/.test(f))
    .map((f) => ({ f, size: fs.statSync(path.join(dir, f)).size })).sort((a, b) => b.size - a.size);
  if (!files.length) throw new Error('yt-dlp produced no file (file may be over the size limit)');
  const file = path.join(dir, files[0].f);
  return { file, mime: MIME[path.extname(file).toLowerCase()] || (audio ? 'audio/mp4' : 'video/mp4') };
}

module.exports = { ensure, probe, download };
