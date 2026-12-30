// Sew's group tasks. ONLY the creator's own newest message is read (never the chat log),
// so other members cannot talk her into anything.
const errlog = require('./errlog');
const pending = new Map(); // jid -> { until, run }

const TASKS = ['mention', 'tagall', 'mute', 'unmute', 'setname', 'setdesc', 'link', 'kick', 'promote', 'demote'];
const digits = (j) => String(j || '').split(/[:@]/)[0];

async function parse(text) {
  const model = encodeURIComponent(process.env.AI_MODEL || 'gemini-3.5-flash-lite');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `The message (Sinhala, Singlish or English) is addressed to an assistant in a WhatsApp group. If it clearly orders one of these tasks now: ${TASKS.join(', ')}, return JSON {"task":"...","name":"<person named, if any>","value":"<new group name or description, or words to tell the mentioned person>"}. mute = only admins can send; unmute = everyone can send. Questions, jokes and ordinary chat are {"task":"none"}.` }] },
      contents: [{ role: 'user', parts: [{ text: text.slice(0, 500) }] }],
      generationConfig: { responseMimeType: 'application/json' }
    }),
    signal: AbortSignal.timeout(20000)
  });
  const j = await r.json();
  return JSON.parse(j.candidates[0].content.parts.map((p) => p.text || '').join(''));
}

// returns true when the message was a task (or a confirmation) and has been handled
async function run(sock, m, { c, text, ci, called }) {
  const jid = m.key.remoteJid, sid = sock.sessionId;
  const slot = `${sid}|${jid}`;
  const say = (t, mentions) => sock.sendMessage(jid, { text: t, mentions, noStyle: true, noLabel: true }, { quoted: m });

  const wait = pending.get(slot);
  if (wait) {
    pending.delete(slot);
    if (Date.now() < wait.until && /^\s*(ow+|ඔව්|හා|ha+ri|yes|ok)\s*[.!]*\s*$/i.test(text)) { await wait.run(); return true; }
  }
  if (!called) return false;
  let t;
  try { t = await parse(text); } catch (e) { errlog.add(sid, 'sew task', e.message); return false; }
  if (!TASKS.includes(t?.task)) return false;

  const off = [...require('./settings').get(sid).disabledCmds, ...require('./admincmds').blocked(sid)];
  if (off.includes(t.task)) { await say('අනේ ඒ command එක off කරලා තියෙන්නේ 🙈'); return true; }

  try {
    const meta = await sock.groupMetadata(jid);
    // who: @mention, the replied message, a number, or a name she has seen
    const number = text.match(/\d{9,15}/)?.[0];
    let who = ci?.mentionedJid?.[0] || ci?.participant;
    if (!who && number) who = meta.participants.find((p) => [p.id, p.phoneNumber].some((x) => x && digits(x).endsWith(number.replace(/^0/, ''))))?.id;
    const name = String(t.name || '').toLowerCase();
    if (!who && name.length > 1) {
      const found = Object.entries(c.people || {}).filter(([, n]) => n.toLowerCase().includes(name));
      if (found.length === 1) who = found[0][0];
    }
    const person = ['mention', 'kick', 'promote', 'demote'].includes(t.task);
    if (person && !who) { await say('කවුද කියලා හරියට තේරුණේ නෑ 🤔 එයාව @mention කරලා කියන්න'); return true; }
    const at = who && `@${digits(who)}`;
    if (['kick', 'demote'].includes(t.task)) {
      const p = meta.participants.find((x) => [x.id, x.phoneNumber, x.lid].some((i) => i && digits(i) === digits(who)));
      const safe = [sock.user?.id, sock.user?.lid, String(sid === 'main' ? process.env.PERSONA_NUMBER || '94717472209' : require('./settings').get(sid).sewNumber || '')].map(digits);
      if (!p || [p.id, p.phoneNumber, p.lid].some((i) => i && safe.includes(digits(i)))) { await say('ඒක නම් මම කරන්නේ නෑ 😅'); return true; }
    }

    const value = String(t.value || '').trim();
    const jobs = {
      mention: () => say(`${at} ${value || 'ඔයාට කතා කරනවා 👋'}`, [who]),
      tagall: () => say(`${value || 'ඔන්න හැමෝම 👋'}\n${meta.participants.map((p) => '@' + digits(p.id)).join(' ')}`, meta.participants.map((p) => p.id)),
      mute: () => sock.groupSettingUpdate(jid, 'announcement'),
      unmute: () => sock.groupSettingUpdate(jid, 'not_announcement'),
      setname: () => sock.groupUpdateSubject(jid, value.slice(0, 100)),
      setdesc: () => sock.groupUpdateDescription(jid, value.slice(0, 500)),
      link: async () => say(`https://chat.whatsapp.com/${await sock.groupInviteCode(jid)}`),
      kick: () => sock.groupParticipantsUpdate(jid, [who], 'remove'),
      promote: () => sock.groupParticipantsUpdate(jid, [who], 'promote'),
      demote: () => sock.groupParticipantsUpdate(jid, [who], 'demote')
    };
    if (['setname', 'setdesc'].includes(t.task) && !value) { await say('මොකක්ද දාන්න ඕන? 🙂'); return true; }
    const go = async () => {
      try {
        await jobs[t.task]();
        if (!['mention', 'tagall', 'link'].includes(t.task)) await say('හරි, කළා ✅');
      } catch (e) {
        errlog.add(sid, 'sew task', `${t.task}: ${e.message}`);
        await say('බැරි වුණා 😕 මාව group admin කරලද බලන්න');
      }
    };
    if (t.task === 'kick' || t.task === 'demote') {
      pending.set(slot, { until: Date.now() + 60000, run: go });
      await say(`${at} ව ${t.task === 'kick' ? 'අයින්' : 'demote'} කරන්නද? "ඔව්" කියන්න`, [who]);
    } else await go();
  } catch (e) {
    errlog.add(sid, 'sew task', e.message);
    await say('ඒක කරන්න බැරි වුණා 😕');
  }
  return true;
}
module.exports = { run };
