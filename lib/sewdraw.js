// Sew draws pencil sketches (main session only). The creator has no limit; other people (in groups) get
// a daily number each, and there is also a daily total for all of them, because every picture costs money.
// If Gemini refuses (its image model needs billing), the free Pollinations service draws instead.
// env (optional): IMAGE_MODEL, SEW_DRAW_STYLE, CF_ACCOUNT_ID + CF_API_TOKEN (Cloudflare Workers AI: free daily allowance, no watermark)
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./settings');
const opts = require('./sewopts');
const errlog = require('./errlog');
const media = require('./media');
const FILE = path.join(DATA_DIR, 'sewdraw.json');
const STYLE = 'A pencil drawing made by hand by a person on sketchbook paper: clearly visible pencil lines and outlines, cross-hatched shading, a few loose construction lines and small smudges, plenty of white paper left around it. A flat drawing, not a photograph, not photorealistic, not a 3D render, no text.';

let data = { day: '', total: 0, people: {} };
try { data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') console.error('[sewdraw] could not read the file:', e.message); }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data));
function today() {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: process.env.TIMEZONE || 'Asia/Colombo' });
  if (data.day !== day) data = { day, total: 0, people: {} };
  return data;
}
const on = (sid) => sid === 'main' && opts.get().draw;
function left(who, owner) {
  if (owner) return Infinity;
  const d = today(), o = opts.get();
  return Math.max(0, Math.min(o.perPerson - (d.people[who] || 0), o.total - d.total));
}
// counts one drawing before it is made; false = no drawings left
function take(who, owner) {
  if (!left(who, owner)) return false;
  if (!owner) { const d = today(); d.people[who] = (d.people[who] || 0) + 1; d.total++; save(); }
  return true;
}
function refund(who, owner) {
  const d = today();
  if (!owner && d.people[who] > 0) { d.people[who]--; d.total--; save(); }
}

const note = (can) => (can
  ? '\nYou can draw pencil sketches. Only when they ask you to draw something, say a short happy line and add a line "DRAW: <what to draw, described in English>". Never draw anything sexual, gory or hateful, and never a real or named person; say no kindly instead.'
  : '\nYou can draw pencil sketches, but the drawings for today are used up. If they ask you to draw, say kindly that you will draw tomorrow.');
const request = (answer) => (answer.match(/^DRAW:\s*(.{3,400})$/m)?.[1] || '').trim();

async function gemini(what, key, photo) {
  const model = encodeURIComponent(process.env.IMAGE_MODEL || 'gemini-3.1-flash-lite-image');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: photo ? [{ text: what }, photo] : [{ text: `${process.env.SEW_DRAW_STYLE || STYLE}\nDraw: ${what}` }] }],
      generationConfig: { responseModalities: ['IMAGE'] }
    }),
    signal: AbortSignal.timeout(60000)
  });
  const j = await r.json().catch(() => ({}));
  const image = (j.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data && !p.thought);
  if (!r.ok || !image) throw Object.assign(new Error(j.error?.message || `no picture (${r.status})`), { refused: r.ok });
  return Buffer.from(image.inlineData.data, 'base64');
}

// free, no key: slower and less exact than Gemini, and limited to about one picture per 45 seconds
async function free(what) {
  const prompt = encodeURIComponent(`${process.env.SEW_DRAW_STYLE || STYLE} ${what}`);
  const r = await fetch(`https://image.pollinations.ai/prompt/${prompt}?width=768&height=768&nologo=true&safe=true&private=true&seed=${Math.floor(Math.random() * 1e6)}`,
    { signal: AbortSignal.timeout(90000) });
  if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error(`free drawing service refused (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

// Cloudflare Workers AI (FLUX schnell), used when its two variables are set
async function cloudflare(what) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(process.env.CF_ACCOUNT_ID)}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.CF_API_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: `${process.env.SEW_DRAW_STYLE || STYLE} The drawing shows: ${what}`.slice(0, 2000), steps: 6 }),
    signal: AbortSignal.timeout(60000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.result?.image) throw new Error(j.errors?.[0]?.message || `no picture (${r.status})`);
  return Buffer.from(j.result.image, 'base64');
}

let pausedUntil = 0; // after Gemini refuses for billing / quota, do not ask it again for an hour
async function make(what, key) {
  if (Date.now() >= pausedUntil) {
    try { return await gemini(what, key); }
    catch (e) {
      if (/quota|billing|permission|not found|not supported/i.test(e.message)) pausedUntil = Date.now() + 3600e3;
      errlog.add('main', 'sew draw', `Gemini: ${e.message} – trying a free service`);
    }
  }
  if (process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN) {
    try { return await cloudflare(what); }
    catch (e) { errlog.add('main', 'sew draw', `Cloudflare: ${e.message}`); }
  }
  return free(what);
}

// ---- portraits from a photo they send ----
const PORTRAIT_NOTE = '\nIf the newest message has a photo (or replies to one) and they ask you to draw it or make a portrait, do not use DRAW: say a short happy line and add the line "PORTRAIT: yes". Only do that when nobody in the photo is naked, in underwear or posed sexually; otherwise say no kindly. Never say who a person in a photo is.';
const wantsPortrait = (answer) => /^PORTRAIT:\s*yes/im.test(answer);
const PORTRAIT = 'Redraw this photo as a pencil portrait drawn by hand by a person on sketchbook paper: visible pencil lines, cross-hatched shading, white paper around the edges. Keep the same people, faces, expressions, clothes, pose and background exactly; add and remove nothing. No text.';

// no AI and no third party: ffmpeg turns the photo itself into a sketch, so the face stays the same
async function localSketch(buf) {
  const bin = media.ffmpegPath();
  if (!bin) throw new Error('ffmpeg not available');
  const w = media.workDir();
  try {
    const from = path.join(w.dir, 'in.img'), to = path.join(w.dir, 'out.jpg');
    fs.writeFileSync(from, buf);
    await media.exec(bin, ['-y', '-i', from, '-filter_complex',
      "scale='min(1080,iw)':-2,format=gray,split[a][b];[b]negate,gblur=sigma=12[c];[c][a]blend=all_mode=dodge,curves=all='0/0 0.6/0.35 0.9/0.82 1/1',noise=alls=9:allf=u,format=yuvj420p",
      '-frames:v', '1', '-q:v', '3', to]);
    return fs.readFileSync(to);
  } finally { w.cleanup(); }
}

// the server sketch is used unless SEW_PORTRAIT=ai: an image model can change the face into someone else's
async function portrait(buf, mime, key) {
  if (process.env.SEW_PORTRAIT === 'ai' && Date.now() >= pausedUntil) {
    try { return await gemini(PORTRAIT, key, { inlineData: { mimeType: mime || 'image/jpeg', data: buf.toString('base64') } }); }
    catch (e) {
      if (e.refused) throw e; // it would not draw this photo: do not draw it another way
      if (/quota|billing|permission|not found|not supported/i.test(e.message)) pausedUntil = Date.now() + 3600e3;
      errlog.add('main', 'sew draw', `Gemini portrait: ${e.message} – sketching on the server`);
    }
  }
  return localSketch(buf);
}

module.exports = { on, left, take, refund, note, request, make, portrait, localSketch, wantsPortrait, PORTRAIT_NOTE };
