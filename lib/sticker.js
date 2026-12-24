// Sticker maker: picture / short video -> WebP sticker (512x512) with the pack name + author written into it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const media = require('./media');

const MAX_ANIMATED = 500 * 1024; // WhatsApp's limit for animated stickers

// ---- pack name / author live in an EXIF chunk of the WebP -----------------------------------------------------------
function exifFor(pack, author) {
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
    'sticker-pack-name': String(pack || '').slice(0, 60),
    'sticker-pack-publisher': String(author || '').slice(0, 60),
    emojis: ['😀']
  }), 'utf8');
  const head = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
  const exif = Buffer.concat([head, json]);
  exif.writeUIntLE(json.length, 14, 4);
  return exif;
}

function chunksOf(buf) {
  if (buf.length < 16 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
  const out = [];
  for (let o = 12; o + 8 <= buf.length;) {
    const size = buf.readUInt32LE(o + 4);
    out.push({ type: buf.toString('ascii', o, o + 4), data: Buffer.from(buf.subarray(o + 8, o + 8 + size)) });
    o += 8 + size + (size & 1);
  }
  return out;
}
function build(chunks) {
  const parts = [];
  for (const c of chunks) {
    const h = Buffer.alloc(8); h.write(c.type, 0, 'ascii'); h.writeUInt32LE(c.data.length, 4);
    parts.push(h, c.data); if (c.data.length & 1) parts.push(Buffer.alloc(1));
  }
  const body = Buffer.concat(parts);
  const riff = Buffer.alloc(12); riff.write('RIFF', 0, 'ascii'); riff.writeUInt32LE(body.length + 4, 4); riff.write('WEBP', 8, 'ascii');
  return Buffer.concat([riff, body]);
}

function withExif(webp, pack, author) {
  const chunks = chunksOf(webp).filter((c) => c.type !== 'EXIF');
  let vp8x = chunks.find((c) => c.type === 'VP8X');
  if (!vp8x) { // a plain (non-extended) WebP: add the extended header first
    const img = chunks.find((c) => c.type === 'VP8 ' || c.type === 'VP8L');
    if (!img) throw new Error('unsupported WebP');
    let w, h, alpha = 0;
    if (img.type === 'VP8L') { const b = img.data.readUInt32LE(1); w = (b & 0x3fff) + 1; h = ((b >> 14) & 0x3fff) + 1; alpha = (b >> 28) & 1; }
    else { w = img.data.readUInt16LE(6) & 0x3fff; h = img.data.readUInt16LE(8) & 0x3fff; }
    const d = Buffer.alloc(10); d[0] = alpha ? 0x10 : 0; d.writeUIntLE(w - 1, 4, 3); d.writeUIntLE(h - 1, 7, 3);
    vp8x = { type: 'VP8X', data: d }; chunks.unshift(vp8x);
  }
  vp8x.data[0] |= 0x08; // "has EXIF"
  chunks.push({ type: 'EXIF', data: exifFor(pack, author) });
  return build(chunks);
}

// ---- picture / video -> webp ----------------------------------------------------------------------------------------
const FIT = 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000';

async function make(buf, { animated, pack, author, fast }) {
  const ff = media.ffmpegPath();
  if (!ff) throw new media.UserError('ffmpeg is not available on this server.');
  const w = media.workDir();
  try {
    const input = path.join(w.dir, 'in.bin'), out = path.join(w.dir, 'out.webp');
    fs.writeFileSync(input, buf);
    if (!animated) {
      await media.exec(ff, ['-y', '-i', input, '-frames:v', '1', '-vf', FIT, '-c:v', 'libwebp', '-lossless', '0', '-quality', '80', '-an', out], { timeoutMs: 60000 });
      return withExif(fs.readFileSync(out), pack, author);
    }
    let last;
    for (const q of fast ? [40, 15] : [50, 30, 15]) { // lower the quality until it fits the animated-sticker limit
      await media.exec(ff, ['-y', '-t', '8', '-i', input, '-vf', `fps=${fast ? 8 : 15},${FIT}`, '-c:v', 'libwebp', '-loop', '0', '-lossless', '0', '-quality', String(q), '-compression_level', fast ? '1' : '6', '-an', '-vsync', '0', out], { timeoutMs: 120000 });
      last = fs.readFileSync(out);
      if (last.length <= MAX_ANIMATED) break;
    }
    if (last.length > 1024 * 1024) throw new media.UserError('That video is too heavy for a sticker. Try a shorter / simpler one.');
    return withExif(last, pack, author);
  } finally { w.cleanup(); }
}

// sticker -> picture (png) ; animated -> mp4 (best effort)
async function toImage(webp) {
  const ff = media.ffmpegPath();
  if (!ff) throw new media.UserError('ffmpeg is not available on this server.');
  const w = media.workDir();
  try {
    const input = path.join(w.dir, 'in.webp');
    fs.writeFileSync(input, webp);
    const animated = chunksOf(webp).some((c) => c.type === 'ANIM');
    if (!animated) {
      const out = path.join(w.dir, 'out.png');
      await media.exec(ff, ['-y', '-i', input, '-frames:v', '1', out], { timeoutMs: 60000 });
      return { kind: 'image', buf: fs.readFileSync(out) };
    }
    const out = path.join(w.dir, 'out.mp4');
    try { await media.exec(ff, ['-y', '-i', input, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-movflags', 'faststart', out], { timeoutMs: 120000 }); }
    catch { throw new media.UserError("Animated stickers can't be converted here. Normal (still) stickers work."); }
    return { kind: 'video', buf: fs.readFileSync(out) };
  } finally { w.cleanup(); }
}

module.exports = { make, withExif, toImage, chunksOf };
