// Shared helpers for the download commands (temp files, fetch-to-file, ffmpeg, concurrency limit)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const MAX_MB = Number(process.env.MAX_DL_MB) || 100;           // biggest file we will download / send
const MAX_BYTES = MAX_MB * 1024 * 1024;
const TMP_ROOT = path.join(os.tmpdir(), 'mdbot-dl');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// an error whose message is safe to show to the WhatsApp user
class UserError extends Error {}

function workDir() {
  const dir = path.join(TMP_ROOT, crypto.randomBytes(6).toString('hex'));
  fs.mkdirSync(dir, { recursive: true });
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

let ff;
function ffmpegPath() {
  if (ff !== undefined) return ff;
  ff = null;
  const cands = [process.env.FFMPEG_PATH];
  try { cands.push(require('ffmpeg-static')); } catch {}
  cands.push('ffmpeg');
  for (const c of cands) {
    if (!c) continue;
    try { if (spawnSync(c, ['-version'], { timeout: 5000 }).status === 0) { ff = c; break; } } catch {}
  }
  return ff;
}

function exec(cmd, args, { timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timed out')); }, timeoutMs);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve(out);
      else reject(new Error(err.trim().split('\n').pop() || 'exit code ' + code));
    });
  });
}

async function fetchToFile(url, dest, { headers = {}, maxBytes = MAX_BYTES, timeoutMs = 120000 } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, ...headers }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > maxBytes) throw new UserError(`File is too big (${Math.max(1, Math.round(len / 1048576))}MB, limit ${Math.max(1, Math.round(maxBytes / 1048576))}MB).`);
  let got = 0;
  const body = Readable.fromWeb(res.body);
  body.on('data', (c) => { got += c.length; if (got > maxBytes) body.destroy(new UserError(`File is too big (limit ${Math.round(maxBytes / 1048576)}MB).`)); });
  await pipeline(body, fs.createWriteStream(dest));
  return dest;
}

// any audio/video file or URL -> mp3 (needs ffmpeg)
async function toMp3(input, dir) {
  const bin = ffmpegPath();
  if (!bin) { const e = new Error('ffmpeg not available'); e.code = 'NO_FFMPEG'; throw e; }
  const out = path.join(dir, 'audio.mp3');
  await exec(bin, ['-y', '-i', input, '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', out], { timeoutMs: 180000 });
  return out;
}

// at most DL_CONCURRENCY downloads at the same time (protects RAM / CPU on small servers)
const MAXC = Number(process.env.DL_CONCURRENCY) || 2;
let active = 0;
const queue = [];
function limited(fn) {
  return new Promise((resolve, reject) => {
    const go = async () => {
      active++;
      try { resolve(await fn()); } catch (e) { reject(e); } finally { active--; queue.shift()?.(); }
    };
    active < MAXC ? go() : queue.push(go);
  });
}

const safeName = (t, fallback = 'media') =>
  String(t || '').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || fallback;

module.exports = { UserError, MAX_MB, UA, workDir, ffmpegPath, exec, fetchToFile, toMp3, limited, safeName };
