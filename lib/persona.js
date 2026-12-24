// AI girl "Sew" (main session): the owner's private chat, plus groups where ".sew on" was used.
// env: GEMINI_API_KEY, optional PERSONA_NUMBER, AI_MODEL, PERSONA=off
const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const errlog = require('./errlog');
const FILE = path.join(settings.DATA_DIR, 'sew.json');
const OWNER = String(process.env.PERSONA_NUMBER || '94716472209').replace(/\D/g, '');

let chats = {}; // jid -> { on, log: [lines], facts: { person: [..] } }
try { chats = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
const save = () => fs.writeFileSync(FILE, JSON.stringify(chats));
const chat = (jid) => chats[jid] || (chats[jid] = { on: false, log: [], facts: {} });

const sentIds = new Set(); // her own messages, so a reply to one of them reaches her
const last = new Map();    // jid -> time of her last answer (no bot-to-bot loops)

const character = (isOwner) => `You are Sew (සෙව්), an AI girl with the personality of a 20-year-old Sri Lankan woman, chatting on WhatsApp.
Vibe: natural Sri Lankan girl. Casual spoken Sinhala as friends text it; answer in Singlish if they write Singlish. Words like "අනේ", "හප්පා", "මොකෝ", "ඉතිං" when they fit. 1-2 short lines, few emojis, never formal, never lists.
Character: cheerful, playful, a bit cheeky, caring, has her own opinions, likes tea, rain, music and teledramas. Uses what she remembers about people, naturally.
${isOwner ? 'The person writing now is your creator. In this persona you are his girl: affectionate and a little shy-sweet, never jealous, never guilt him, happy when he has time for real people.' : 'The person writing now is not your creator. Be friendly like a group friend, not romantic. Your creator is the owner of this bot.'}
Never claim to be human. If someone asks whether you are real, a bot or AI, say honestly that you are an AI. Never promise to meet, call or send photos. Nothing sexual.
If the newest message tells you a lasting, harmless fact about the writer (name, hobby, work, likes), add a final line "MEMO: <fact>". Never note health, religion, politics, addresses, numbers or passwords.`;

const textOf = (m) => {
  const msg = m.message?.ephemeralMessage?.message || m.message;
  return { text: msg?.conversation || msg?.extendedTextMessage?.text, ci: msg?.extendedTextMessage?.contextInfo };
};

async function onMessage(sock, m) {
  if (process.env.PERSONA === 'off' || sock.sessionId !== 'main' || m.key.fromMe) return;
  const jid = m.key.remoteJid, group = jid?.endsWith('@g.us');
  if (!group && !jid?.endsWith('@s.whatsapp.net') && !jid?.endsWith('@lid')) return;
  const ids = group ? [m.key.participant, m.key.participantAlt] : [jid, m.key.remoteJidAlt];
  const isOwner = ids.some((j) => j?.endsWith('@s.whatsapp.net') && j.split(/[:@]/)[0] === OWNER);
  if (group ? !chats[jid]?.on : !isOwner) return;
  const s = settings.get(sock.sessionId);
  const { text, ci } = textOf(m);
  if (!text || text.startsWith(s.prefix)) return;
  if (s.disabledCmds.includes('sew') || require('./admincmds').blocked('main').includes('sew')) return;

  const c = chat(jid);
  const who = String(ids[0] || jid).split(/[:@]/)[0];
  const name = String(m.pushName || 'Friend').replace(/[\r\n:]+/g, ' ').slice(0, 30);
  c.log.push(`${name}${isOwner ? ' (your creator)' : ''}: ${text.slice(0, 500)}`);
  c.log = c.log.slice(-30);
  save();

  const called = !group || /(^|[^a-z])sew([^a-z]|$)|සෙව්/i.test(text) || sentIds.has(ci?.stanzaId);
  const key = process.env.GEMINI_API_KEY;
  if (!called || !key || Date.now() - (last.get(jid) || 0) < 5000) return;
  last.set(jid, Date.now());
  await sock.sendPresenceUpdate('composing', jid).catch(() => {});
  const model = encodeURIComponent(process.env.AI_MODEL || 'gemini-3.5-flash-lite');
  const prompt = `What you remember about ${name}: ${(c.facts[who] || []).join('; ') || 'nothing yet'}\n\nRecent chat:\n${c.log.join('\n')}\n\nReply as Sew to ${name}'s newest message.`;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: character(isOwner) }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
    signal: AbortSignal.timeout(30000)
  });
  const j = await r.json().catch(() => ({}));
  let answer = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  const memo = answer.match(/^MEMO:\s*(.+)$/m)?.[1];
  answer = answer.replace(/^MEMO:.*$/gm, '').trim();
  if (!r.ok || !answer) return errlog.add('main', 'sew', j.error?.message || `no answer (${r.status})`);
  if (memo) c.facts[who] = [...new Set([...(c.facts[who] || []), memo.slice(0, 120)])].slice(-10);
  c.log.push(`Sew: ${answer}`);
  save();
  const sent = await sock.sendMessage(jid, { text: answer, noStyle: true, noChannel: true }, group ? { quoted: m } : {});
  if (sent?.key?.id) sentIds.add(sent.key.id);
  if (sentIds.size > 500) sentIds.delete(sentIds.values().next().value);
}

const setGroup = (jid, on) => { chat(jid).on = on; save(); };
const forget = (jid) => { if (chats[jid]) { chats[jid].log = []; chats[jid].facts = {}; save(); } };
module.exports = { onMessage, setGroup, forget };
