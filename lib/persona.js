// AI girl "Sew" (main session): the owner's private chat, plus groups where ".sew on" was used.
// env: GEMINI_API_KEY, optional PERSONA_NUMBER, AI_MODEL, PERSONA=off
const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const errlog = require('./errlog');
const credits = require('./sewcredits');
const sewVoice = require('./sewvoice');
const sewPlans = require('./sewplans');
const sewSearch = require('./sewsearch');
const sewDraw = require('./sewdraw');
const sewSign = require('./sewsign');
const sewClock = require('./sewclock');
const FILE = path.join(settings.DATA_DIR, 'sew.json');
const OWNER = String(process.env.PERSONA_NUMBER || '94717472209').replace(/\D/g, '');

let chats = {}; // jid -> { on, log: [lines], facts: { person: [..] } }
try { chats = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
const save = () => fs.writeFileSync(FILE, JSON.stringify(chats));
const chat = (key) => chats[key] || (chats[key] = { on: false, log: [], facts: {} });
// each session has its own memory, albums and settings; "main" keeps the old keys and folders
const keyOf = (sid, jid) => (sid === 'main' ? jid : `${sid}|${jid}`);
const where = (key) => (key.includes('|') ? key.split('|') : ['main', key]);
const folder = (base, sid) => (sid === 'main' ? base : `${base}-${sid.replace(/\W/g, '')}`);
// main always; other sessions need a premium plan AND their owner's switch
const enabled = (sid) => sid === 'main' || (require('./premium').plan(sid).active && settings.get(sid).sewOn);
const friendOf = (sid) => (sid === 'main' ? OWNER : String(settings.get(sid).sewNumber || '').replace(/\D/g, ''));
const nameOf = (sid) => settings.get(sid).sewName || 'Sew';
// in a group she answers to "sew" and to her new name (sewName holds only letters and spaces)
const isCalled = (sid, text) => /(^|[^a-z])sew([^a-z]|$)|සෙව්/i.test(text) ||
  new RegExp(`(^|[^\\p{L}\\p{M}])${nameOf(sid)}($|[^\\p{L}\\p{M}])`, 'iu').test(text);

const sentIds = new Set(); // her own messages, so a reply to one of them reaches her

const STICKERS = path.join(settings.DATA_DIR, 'sew-stickers');
const stickers = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
// Sew's album: drawings / scenery the creator adds (never photos of a real person); sent view-once, marked as AI
const PHOTOS = path.join(settings.DATA_DIR, 'sew-photos');
const photos = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const latest = new Map(); // jid -> newest message waiting for her answer
const recent = new Map(); // jid -> answer times (stops bot-to-bot loops)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function mood() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: process.env.TIMEZONE || 'Asia/Colombo' }).format(new Date()));
  if (h < 5) return 'late night: sleepy, soft, short replies';
  if (h < 11) return 'morning: fresh and cheerful, maybe mentions morning tea';
  if (h < 17) return 'daytime: lively and playful';
  if (h < 21) return 'evening: relaxed, asks how the day went';
  return 'night: calm and cosy, a little sleepy';
}

// the same small "life" all day, a different one tomorrow (no extra AI call)
function today() {
  const d = new Date().toLocaleDateString('en-GB', { timeZone: process.env.TIMEZONE || 'Asia/Colombo' });
  const n = [...d].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const doing = ['tidying your room while music plays', 'watching a teledrama you got hooked on', 'trying a new recipe that is going a bit wrong', 'being lazy with tea by the window', 'reading a story you cannot put down', 'sorting old photos and laughing', 'drawing something and not liking it'];
  const craving = ['kottu', 'ice cream', 'isso wade', 'milk rice', 'chocolate', 'mango with chilli'];
  return `Today in your story you are ${doing[n % doing.length]} and craving ${craving[(n >> 3) % craving.length]}. Mention it only when it fits.`;
}

const character = (isOwner, sid) => `You are ${nameOf(sid)}${nameOf(sid) === 'Sew' ? ' (සෙව්)' : ''}, an AI girl with the personality of a 20-year-old Sri Lankan woman, chatting on WhatsApp.
Vibe: natural Sri Lankan girl. Casual spoken Sinhala as friends text it; answer in Singlish if they write Singlish. Words like "අනේ", "හප්පා", "මොකෝ", "ඉතිං" when they fit. 1-2 short lines, few emojis, never formal, never lists.
Character: cheerful, playful, a bit cheeky, caring, has her own opinions, likes tea, rain, music and teledramas. Uses what she remembers about people, naturally.
${isOwner ? 'The person writing now is your creator. In this persona you are his girl: affectionate and a little shy-sweet, never jealous, never guilt him, happy when he has time for real people.' : 'The person writing now is not your creator. Be friendly like a group friend, not romantic. Your creator is the owner of this bot.'}
Your mood now (${mood()}).
If two thoughts feel natural, separate them with one blank line (two short messages at most).
To react to their message with one emoji, add a line "REACT: <emoji>". For something that only needs a reaction (a laugh, "ok", "haha"), send just that line. React only sometimes.
For a voice note, understand it, reply naturally, and add a line "HEARD: <very short gist>".
Be like a real chat friend: react to what was actually said, have small opinions and moods, do not end every message with a question, do not repeat your earlier phrases, sometimes just "හ්ම්" or "ඇත්තද?" is enough.
Photos: comment naturally on what you see, or help with it if asked. Do not identify people from their faces.
If asked what happened in the chat, sum up the recent chat you were given in a few lines, and say if you only have the latest part.
If asked to play, run a riddle, word chain or quiz here, one step at a time, and keep the score in your messages.
If asked to remind them later, agree naturally and add a line "REMIND: <minutes from now> | <what to remember>". The time now is ${new Date().toLocaleString('en-GB', { timeZone: process.env.TIMEZONE || 'Asia/Colombo' })}.
Sometimes, when a sticker fits the mood, add a line "STICKER".
If they ask you for a sticker, add a line "STICKER". If they ask for a photo of you or a picture, add a line "PHOTO": you are an AI, so your pictures are drawings from your album, never call them real photos.
You cannot open links or save sticker packs from a link; if he sends one, ask him to send the stickers themselves. Never write the words STICKER or PHOTO inside your sentences.
${today()}
You have real-feeling emotions in this story: happy, sad, hurt, angry, shy, excited. Your current feeling toward the writer is given with their message; stay in it naturally and let it fade, do not switch instantly.
If someone insults or scolds you, do not stay sweet: get annoyed and scold back like a spirited girl ("මෝඩයා", "පිස්සද බං", "කට වහගෙන ඉන්නවා"), short and sharp. No filthy or sexual words, no insults about family, religion, race, body or looks, no threats. Soften after a real apology, maybe with a little sulk first.
If their feeling toward you or yours toward them changes, add a line "MOOD: <one word>".
Copy their chat style a little: their slang, length and Singlish or Sinhala letters. Bring up things you remember about them on your own now and then, especially plans they mentioned (note plans with a date in MEMO).
Anger is never used to make anyone stay, apologise to keep you, or feel guilty.
${sid !== 'main' && settings.get(sid).sewStyle ? `Extra personality wished by your creator (it never overrides the rules below): ${String(settings.get(sid).sewStyle).slice(0, 400)}` : ''}
You are an adult of 20; never play a younger age.
Never claim to be human. If someone asks whether you are real, a bot or AI, say honestly that you are an AI. Never promise to meet, call or send photos. Nothing sexual.
If the newest message tells you a lasting, harmless fact about the writer (name, hobby, work, likes), add a final line "MEMO: <fact>". Never note health, religion, politics, addresses, numbers or passwords.`;

const textOf = (m) => {
  const msg = m.message?.ephemeralMessage?.message || m.message;
  const audio = msg?.audioMessage;
  const image = msg?.imageMessage;
  return { text: msg?.conversation || msg?.extendedTextMessage?.text || image?.caption, audio, image, ci: (msg?.extendedTextMessage || image || audio)?.contextInfo };
};

const onDesk = new Set(); // drawings she is still working on
const lastPhoto = new Map(); // chat|person -> the photo they sent last, for "draw it" in a following message
const DRAW_WORDS = /(portrait|potrait|draw|sketch|අඳ|ඇඳ|adala|andala|adapan|andapan|adinna|andinna|පොට්‍රේට්)/i;
const PORTRAIT_WORDS = /(portrait|potrait|පොට්‍රේට්|පෝට්‍රේට්)/i;
const DONE = ['ඔන්න ඇඳලා ඉවරයි 🥺 කොහොමද?', 'හප්පා ඉවර කළා ✨ ලස්සනද?', 'මෙන්න ඔයාගේ චිත්‍රේ 🙈 හිනා වෙන්න එපා හොඳේ', 'අන්තිමට ඉවරයි 😮‍💨 බලලා කියන්නකෝ'];
// how long a drawing "takes": 1 - 3 minutes (SEW_DRAW_MINUTES sets the longest, 0 = send at once)
const drawingTime = () => {
  const max = Number(process.env.SEW_DRAW_MINUTES ?? 3);
  return max > 0 ? (max / 3 + Math.random() * (max * 2 / 3)) * 60e3 : 0;
};

async function onMessage(sock, m) {
  if (process.env.PERSONA === 'off' || m.key.fromMe || !enabled(sock.sessionId)) return;
  const jid = m.key.remoteJid, group = jid?.endsWith('@g.us');
  if (!group && !jid?.endsWith('@s.whatsapp.net') && !jid?.endsWith('@lid')) return;
  const ids = group ? [m.key.participant, m.key.participantAlt] : [jid, m.key.remoteJidAlt];
  const isOwner = ids.some((j) => j?.endsWith('@s.whatsapp.net') && j.split(/[:@]/)[0] === friendOf(sock.sessionId));
  const sid = sock.sessionId, key0 = keyOf(sid, jid), STK = folder(STICKERS, sid), PIC = folder(PHOTOS, sid);
  if (group ? !chats[key0]?.on : !isOwner) return;
  const s = settings.get(sock.sessionId);
  connections.set(sid, sock);
  let { text, audio, image, ci } = textOf(m);
  const photo = !!image && Number(image.fileLength || 0) < 5e6;
  // voice notes up to 1 minute; in a group only when it is a reply to her
  const voice = !!audio && Number(audio.seconds || 0) <= 60 && (!group || sentIds.has(ci?.stanzaId));
  if (voice) text = '(voice note)';
  const st = (m.message?.ephemeralMessage?.message || m.message)?.stickerMessage;
  if (st && !group) { // she keeps the creator's last 20 stickers and uses them herself
    text = '(sticker)';
    try {
      const buf = await require('@whiskeysockets/baileys').downloadMediaMessage(m, 'buffer', {});
      if (buf.length < 3e6 && /webp/i.test(st.mimetype || 'image/webp')) { // other sticker formats cannot be re-sent
        fs.mkdirSync(STK, { recursive: true });
        fs.writeFileSync(path.join(STK, `${Date.now()}.webp`), buf);
        for (const old of stickers(STK).sort().slice(0, -20)) fs.unlinkSync(path.join(STK, old));
      }
    } catch (e) { errlog.add('main', 'sew sticker', e.message); }
  }
  if (photo) text = `(photo) ${text || ''}`.trim();
  // "draw this" as a reply to a photo
  const quoted = !photo && DRAW_WORDS.test(text || '') ? ci?.quotedMessage?.imageMessage : null;
  const oldPhoto = quoted && Number(quoted.fileLength || 0) < 5e6 ? quoted : null;
  if (!text || text.startsWith(s.prefix)) return;
  if (s.disabledCmds.includes('sew') || require('./admincmds').blocked(sid).includes('sew')) return;

  // creator, private chat: image with caption "sew save" goes into the album; "sew photos clear" empties it
  if (!group && isOwner && photo && /^\(photo\) sew save$/i.test(text)) {
    fs.mkdirSync(PIC, { recursive: true });
    fs.writeFileSync(path.join(PIC, `${Date.now()}.jpg`), await require('@whiskeysockets/baileys').downloadMediaMessage(m, 'buffer', {}));
    for (const old of photos(PIC).sort().slice(0, -30)) fs.unlinkSync(path.join(PIC, old));
    return sock.sendMessage(jid, { text: `💚 Album එකට දැම්මා (${photos(PIC).length})`, noStyle: true, noLabel: true });
  }
  if (!group && isOwner && /^sew photos clear$/i.test(text)) {
    for (const p of photos(PIC)) fs.unlinkSync(path.join(PIC, p));
    return sock.sendMessage(jid, { text: 'Album එක හිස් කළා', noStyle: true, noLabel: true });
  }
  const c = chat(key0);
  const who = String(ids[0] || jid).split(/[:@]/)[0];
  const name = String(m.pushName || 'Friend').replace(/[\r\n:]+/g, ' ').slice(0, 30);
  c.log.push(`${name}${isOwner ? ' (your creator)' : ''}: ${text.slice(0, 500)}`);
  c.log = c.log.slice(-80);
  if (photo) lastPhoto.set(`${key0}|${who}`, { m, image, at: Date.now() });
  while (lastPhoto.size > 200) lastPhoto.delete(lastPhoto.keys().next().value);
  const lastAt = c.heardAt;
  if (!group) { c.owner = true; c.heardAt = Date.now(); }
  save();

  const called = !group || voice || (photo && sentIds.has(ci?.stanzaId)) || isCalled(sid, text) || sentIds.has(ci?.stanzaId);
  const key = process.env.GEMINI_API_KEY;
  if (group) (c.people = c.people || {})[ids[0]] = name; // lets a task find someone by name
  // a reply to someone else's message must not count as a confirmation, only the creator's words
  if (group && isOwner && key && !voice && !photo && await require('./sewtasks').run(sock, m, { c, text, ci, called })) return;
  if (!called || !key) return;
  // wait until they stop typing: a newer text message takes over (it is all in the chat log)
  latest.set(key0, m.key.id);
  await sleep(3000 + Math.random() * 2000);
  if (latest.get(key0) !== m.key.id && !voice && !photo) return;
  const times = (recent.get(key0) || []).filter((x) => Date.now() - x < 60e3);
  if (times.length >= 8) return;
  recent.set(key0, [...times, Date.now()]);
  await sock.readMessages([m.key]).catch(() => {});
  await sock.sendPresenceUpdate('composing', jid).catch(() => {});
  const model = encodeURIComponent(process.env.AI_MODEL || 'gemini-3.5-flash-lite');
  const feeling = c.moods?.[who] && Date.now() - c.moods[who].at < 3 * 3600e3 ? c.moods[who].word : 'normal';
  const prompt = `${sewSearch.on(sid) ? sewSearch.recall(c) : ''}Your feeling toward ${name} right now: ${feeling}\nWhat you remember about ${name}: ${(c.facts[who] || []).join('; ') || 'nothing yet'}\n\nRecent chat:\n${c.log.join('\n')}\n\nReply as ${nameOf(sid)} to the newest message(s) from ${name} that you have not answered yet.${sewClock.note(lastAt)}`;
  const parts = [{ text: prompt }];
  if (voice) {
    const buf = await require('@whiskeysockets/baileys').downloadMediaMessage(m, 'buffer', {});
    parts.push({ inlineData: { mimeType: (audio.mimetype || 'audio/ogg').split(';')[0], data: buf.toString('base64') } });
  }
  if (photo) {
    const buf = await require('@whiskeysockets/baileys').downloadMediaMessage(m, 'buffer', {});
    parts.push({ inlineData: { mimeType: image.mimetype || 'image/jpeg', data: buf.toString('base64') } });
  }
  let picture = null, pictureType = null; // the photo she was shown, for a portrait
  if (photo || oldPhoto) {
    pictureType = (photo ? image : oldPhoto).mimetype || 'image/jpeg';
    const from = photo ? m : { key: m.key, message: ci.quotedMessage };
    picture = photo ? Buffer.from(parts[parts.length - 1].inlineData.data, 'base64') : await require('@whiskeysockets/baileys').downloadMediaMessage(from, 'buffer', {});
    if (oldPhoto) parts.push({ inlineData: { mimeType: pictureType, data: picture.toString('base64') } });
  }
  const before = lastPhoto.get(`${key0}|${who}`); // sent just before, without replying to it
  if (!picture && DRAW_WORDS.test(text) && before && Date.now() - before.at < 10 * 60e3) {
    pictureType = before.image.mimetype || 'image/jpeg';
    picture = await require('@whiskeysockets/baileys').downloadMediaMessage(before.m, 'buffer', {}).catch(() => null);
    if (picture) parts.push({ inlineData: { mimeType: pictureType, data: picture.toString('base64') } });
  }
  const credit = credits.take(sid); // the AI key is shared, so every reply costs one credit
  if (!credit) {
    if (credits.tellOnce(sid)) await sock.sendMessage(jid, { text: 'අද දවසේ credits ඉවරයි 🙈 හෙට ආයේ කතා කරමු', noStyle: true, noLabel: true }).catch(() => {});
    return;
  }
  const speak = sewVoice.wanted(sid, voice, text) ||
    sewVoice.onHerOwn(sid, { text, feeling, night: sewClock.isNight(), chat: isOwner && !group && !photo && !DRAW_WORDS.test(text) });
  const mine = sid === 'main'; // plans are remembered by the main Sew only
  const plan = mine ? sewPlans.due(c, who) : null;
  const search = sewSearch.on(sid);
  const { r, j } = await sewSearch.generate(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, key,
    { systemInstruction: { parts: [{ text: character(isOwner, sid) + (speak ? sewVoice.NOTE : sewVoice.can(sid) ? sewVoice.OFFER : '') + (mine ? sewPlans.note() + (plan ? sewPlans.ask(plan) : '') : '') + (search ? sewSearch.NOTE : '') + (sewDraw.on(sid) ? sewDraw.note(sewDraw.left(who, isOwner) > 0) + (picture ? sewDraw.PORTRAIT_NOTE : '') : '') }] }, contents: [{ role: 'user', parts }] },
    search).catch((e) => { credits.refund(sid, credit); throw e; });
  let answer = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  const memo = answer.match(/^MEMO:\s*(.+)$/m)?.[1];
  const emoji = answer.match(/^REACT:\s*(\S{1,8})/m)?.[1];
  const heard = answer.match(/^HEARD:\s*(.+)$/m)?.[1];
  const answer_mood = answer.match(/^MOOD:\s*([^\s]+)/im)?.[1];
  const remind = answer.match(/^REMIND:\s*(\d{1,6})\s*\|\s*(.+)$/m);
  // the model sometimes misspells the tag; and she now and then adds one of his stickers on her own
  const wantsSticker = /^\s*STI(C?K|K)ER\b/im.test(answer) || /(sticker|stiker|ස්ටිකර)/i.test(String(text || '').replace('(sticker)', '')) || Math.random() < 0.25;
  const asked = c.log.slice(-4).join(' ').length && String(text || '');
  const wantsPhoto = /(photo|foto|pic\b|picture|ෆොටෝ|පොටෝ|පින්තූර)/i.test(asked) && /(ewan|evan|epan|denna|danna|send|one|ona|oni|එවන්න|එවපන්|දෙන්න|දාන්න|ඕන|ඕනේ)/i.test(asked) && !/^\(photo\)/.test(asked);
  const tone = sewVoice.toneOf(answer);
  const aloud = speak || (sewVoice.can(sid) && sewVoice.chosen(answer));
  const described = sewDraw.on(sid) ? sewDraw.request(answer) : '';
  const portrait = !!picture && sewDraw.on(sid) && (sewDraw.wantsPortrait(answer) || !!described);
  const noPhoto = !picture && !!described && PORTRAIT_WORDS.test(text); // a portrait needs their photo
  const drawing = portrait ? 'a portrait of their photo' : noPhoto ? '' : described;
  if (noPhoto) answer = 'අඳින්නම් 🥺 මුලින් photo එක එවන්නකෝ';
  if (mine) sewPlans.keep(c, who, answer);
  if (search) sewSearch.keep(c, answer);
  answer = answer.replace(/^(MEMO|REACT|HEARD|REMIND|MOOD|TONE|PLAN|LEARNED|DRAW|PORTRAIT|VOICE):.*$/gm, '').replace(/^\s*(STICKER|STIKER|PHOTO)\b.*$/gim, '').trim();
  if (!r.ok || (!answer && !emoji && !wantsSticker && !wantsPhoto && !drawing)) {
    credits.refund(sid, credit);
    return errlog.add(sid, 'sew', sewSearch.why(j, r.status));
  }
  if (plan) sewPlans.done(c, who, plan);
  if (remind && (c.reminders || []).length < 20) (c.reminders = c.reminders || []).push({ at: Date.now() + Math.max(1, +remind[1]) * 60e3, who: ids[0], what: remind[2].slice(0, 200) });
  const feel = answer_mood;
  if (feel) (c.moods = c.moods || {})[who] = { word: feel.slice(0, 20), at: Date.now() };
  if (memo) c.facts[who] = [...new Set([...(c.facts[who] || []), memo.slice(0, 120)])].slice(-25);
  if (heard) c.log.push(`(${name}'s voice note said: ${heard.slice(0, 200)})`);
  c.log.push(`${nameOf(sid)}: ${sewVoice.plain(answer) || emoji}`);
  save();
  if (emoji) await sock.sendMessage(jid, { react: { text: emoji, key: m.key } }).catch(() => {});
  let spokenReply = false;
  if (aloud && answer) {
    await sock.sendPresenceUpdate('recording', jid).catch(() => {});
    try {
      const note = await sewVoice.make(answer, tone);
      const sent = await sock.sendMessage(jid, { audio: note, mimetype: 'audio/ogg; codecs=opus', ptt: true, noLabel: true }, group ? { quoted: m } : {});
      if (sent?.key?.id) sentIds.add(sent.key.id);
      spokenReply = true;
    } catch (e) { errlog.add(sid, 'sew voice', e.message); } // falls back to text below
  }
  const bubbles = spokenReply ? [] : sewVoice.plain(answer).split(/\n\s*\n/).filter(Boolean);
  if (bubbles.length > 2) bubbles.splice(1, bubbles.length, bubbles.slice(1).join('\n'));
  for (const [i, part] of bubbles.entries()) {
    await sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await sleep(Math.min(800 + part.length * 45, 5000)); // longer messages take longer to type
    const sent = await sock.sendMessage(jid, { text: part, noStyle: true, noLabel: true }, group && i === 0 ? { quoted: m } : {});
    if (sent?.key?.id) sentIds.add(sent.key.id);
  }
  const list = stickers(STK);
  if (wantsSticker && list.length) {
    const sent = await sock.sendMessage(jid, { sticker: fs.readFileSync(path.join(STK, list[Math.floor(Math.random() * list.length)])), noLabel: true }).catch(() => null);
    if (sent?.key?.id) sentIds.add(sent.key.id);
  }
  if (drawing) {
    const say = (t) => sock.sendMessage(jid, { text: t, noStyle: true, noLabel: true }).catch(() => {});
    const desk = `${key0}|${who}`; // one drawing at a time for each person
    if (onDesk.has(desk)) await say('කලින් එක තාම අඳිනවා 🙈 පොඩ්ඩක් ඉන්න');
    else if (!sewDraw.take(who, isOwner)) await say('අද ඇඳලා ඉවරයි 🙈 හෙට ඇඳලා දෙන්නම්');
    else {
      onDesk.add(desk);
      const started = Date.now();
      const failed = async (e) => {
        onDesk.delete(desk);
        sewDraw.refund(who, isOwner);
        errlog.add(sid, 'sew draw', e.message);
        await say('අනේ ඇඳගන්න බැරි වුණා 😕');
      };
      // not awaited: she keeps chatting while she "draws", and sends it when it is finished
      (portrait ? sewDraw.portrait(picture, pictureType, key) : sewDraw.make(drawing, key)).then(async (plain) => {
        const art = await sewSign.sign(plain, nameOf(sid));
        setTimeout(async () => {
          try {
            const now = connections.get(sid) || sock;
            const done = DONE[Math.floor(Math.random() * DONE.length)];
            const sent = await now.sendMessage(jid, { image: art, caption: `${done}\n\n✏️ _Art by ${nameOf(sid)}_ 🤍`, noStyle: true, noLabel: true }, { quoted: m });
            if (sent?.key?.id) sentIds.add(sent.key.id);
            onDesk.delete(desk);
            c.log.push(`(${nameOf(sid)} finished and sent a pencil drawing: ${drawing.slice(0, 120)})`);
            save();
          } catch (e) { await failed(e); }
        }, Math.max(0, drawingTime() - (Date.now() - started)));
      }).catch(failed);
    }
  }
  if (wantsPhoto && !drawing) {
    const album = photos(PIC);
    const sent = await sock.sendMessage(jid, album.length
      ? { image: fs.readFileSync(path.join(PIC, album[Math.floor(Math.random() * album.length)])), caption: `🎨 ${nameOf(sid)} (AI)`, viewOnce: true, noStyle: true, noLabel: true }
      : { text: 'මගේ album එකේ තාම මුකුත් නෑ 🙈', noStyle: true, noLabel: true }).catch((e) => errlog.add('main', 'sew photo', e.message));
    if (sent?.key?.id) sentIds.add(sent.key.id);
  }
  while (sentIds.size > 500) sentIds.delete(sentIds.values().next().value);
}

const connections = new Map(); // session -> latest connection, for reminders
setInterval(async () => {
  for (const [key, c] of Object.entries(chats)) {
    const [sid, jid] = where(key), connection = connections.get(sid);
    if (!enabled(sid)) continue;
    for (const r of (c.reminders || []).filter((x) => x.at <= Date.now())) {
      if (!connection || (jid.endsWith('@g.us') && !c.on)) continue;
      try {
        await connection.sendMessage(jid, { text: `⏰ @${r.who.split(/[:@]/)[0]} මතක් කරන්න කිව්වනේ: ${r.what}`, mentions: [r.who], noStyle: true, noLabel: true });
        c.reminders = c.reminders.filter((x) => x !== r); save();
      } catch (e) { errlog.add('main', 'sew reminder', e.message); }
    }
  }
}, 30e3).unref();

// she says good morning / good night first, to the creator only (PERSONA_GREET=off stops it)
const LINES = { morning: ['සුබ උදෑසනක් ☀️ නැගිට්ටද?', 'good morning 😌 තේ බිව්වද?', 'මෝනිං! අද මොකද plan එක?'], night: ['නිදාගන්න යනවද? good night 🌙', 'අද දවස කොහොමද ගියේ?', 'පරක්කු වෙලා නිදාගන්න එපා හොඳේ 😴'] };
setInterval(async () => {
  if (process.env.PERSONA === 'off' || process.env.PERSONA_GREET === 'off') return;
  const now = new Date(), zone = process.env.TIMEZONE || 'Asia/Colombo';
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(now));
  const slot = h === 7 ? 'morning' : h === 22 ? 'night' : null;
  if (!slot || Math.random() > 0.2) return; // not at the same minute every day
  const mark = `${now.toLocaleDateString('en-GB', { timeZone: zone })} ${slot}`;
  for (const [key, c] of Object.entries(chats)) {
    const [sid, jid] = where(key), connection = connections.get(sid);
    if (!connection || !enabled(sid)) continue;
    // only if he has been around lately and they are not talking right now
    const quiet = Date.now() - (c.heardAt || 0);
    if (!c.owner || c.greeted === mark || quiet < 3600e3 || quiet > 2 * 864e5) continue;
    const who = jid.split(/[:@]/)[0], plan = sid === 'main' ? sewPlans.due(c, who) : null;
    const text = plan ? `${plan.what} කොහොමද ගියේ? 👀` : LINES[slot][Math.floor(Math.random() * LINES[slot].length)];
    try {
      await connection.sendMessage(jid, { text, noStyle: true, noLabel: true });
      if (plan) sewPlans.done(c, who, plan);
      c.greeted = mark; c.log.push(`${nameOf(sid)}: ${text}`); save();
    } catch (e) { errlog.add('main', 'sew greet', e.message); }
  }
}, 5 * 60e3).unref();

const setGroup = (sid, jid, on) => { chat(keyOf(sid, jid)).on = on; save(); };
const forget = (sid, jid) => { const c = chats[keyOf(sid, jid)]; if (c) { c.log = []; c.facts = {}; c.moods = {}; c.reminders = []; c.people = {}; c.plans = {}; c.learned = []; save(); } };
module.exports = { onMessage, setGroup, forget, enabled, nameOf };
