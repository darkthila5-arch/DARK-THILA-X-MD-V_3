// Reactions on a command message: one while it works, another when it ends.
//   working:  an emoji that fits the command        done:    an emoji that fits the result
//   👇 waiting for your choice (reply 1 / 2 / 3)    ❓ how to use it    ⚠️ could not do it    ❌ failed    🚫 not allowed
// To change an emoji, edit the list below: name: ['working', 'done']
const { AsyncLocalStorage } = require('async_hooks');

const EMOJIS = {
  // main
  menu: ['📜', '✨'], about: ['ℹ️', '✨'], alive: ['👋', '💚'], owner: ['👑', '🤝'], ping: ['🏓', '⚡'], runtime: ['⏱️', '✅'], status: ['📊', '✅'],
  plan: ['⭐', '✅'], channels: ['📢', '✅'],
  // group
  add: ['➕', '🤝'], kick: ['🚪', '👋'], promote: ['⬆️', '🎖️'], demote: ['⬇️', '✅'], mute: ['🔇', '🤫'], unmute: ['🔊', '🗣️'], tagall: ['📢', '✅'],
  hidetag: ['👻', '✅'], antilink: ['🔗', '🛡️'], welcome: ['👋', '✅'], goodbye: ['👋', '✅'], warn: ['⚠️', '📝'], warns: ['📋', '✅'], resetwarn: ['♻️', '✅'],
  warnlimit: ['🔢', '✅'], leave: ['👋', '✅'], link: ['🔗', '✅'], setdesc: ['📝', '✅'], setname: ['✏️', '✅'], settag: ['🏷️', '✅'],
  // download
  song: ['🔎', '🎧'], video: ['🔎', '🎬'], yts: ['🔍', '📃'], tt: ['📥', '🎶'], fb: ['📥', '📘'], ig: ['📥', '📸'], tw: ['📥', '🐦'], pin: ['📥', '📌'],
  apk: ['📥', '📦'], tts: ['🗣️', '🔊'],
  // sticker
  sticker: ['🎨', '🖼️'], ssticker: ['🎵', '🖼️'], take: ['🏷️', '✅'], toimg: ['🔄', '🖼️'], tovideo: ['🔄', '🎬'], tovnote: ['🔄', '⭕'],
  // auto
  antispam: ['🛡️', '✅'], autoreply: ['💬', '✅'], badword: ['🤐', '✅'], remind: ['⏰', '👌'], schedule: ['🗓️', '👌'],
  // status
  autostatus: ['🔄', '✅'], statusview: ['👀', '✅'], statusreact: ['💖', '✅'], statusemoji: ['😍', '✅'], send: ['📤', '✅'],
  // owner
  set: ['⚙️', '✅'], antidelete: ['🛡️', '✅'], viewonce: ['👁️', '✅'], vv: ['👁️', '✅'], block: ['⛔', '✅'], unblock: ['🔓', '✅'], panel: ['🖥️', '📬'],
  restart: ['♻️', '✅'], selftest: ['🧪', '✅'], setbotname: ['🤖', '✅'], setfooter: ['🖊️', '✅'], setimg: ['🖼️', '✅'], setmenuimg: ['🖼️', '✅'],
  setaliveimg: ['🖼️', '✅'], setalivevideo: ['🎬', '✅'], setalivevoice: ['🎙️', '✅'], fulldp: ['📐', '✅'], boom: ['💣', '💥'], sendto: ['📨', '✅'],
  inspect: ['🔍', '✅'], autodel: ['🧹', '✅'], afk: ['💤', '✅'], alwaysonline: ['🟢', '✅'],
  // fun
  ai: ['🤔', '💡'], sew: ['💬', '💚'], love: ['💌', '❤️'], heart: ['💓', '❤️'], art: ['🎨', '✨'], addart: ['➕', '✅'], delart: ['🗑️', '✅'],
  game: ['🎮', '🕹️'], tsnake: ['🐍', '🎮'], snake: ['🐍', '✅'], cat: ['🐱', '😻'], dog: ['🐶', '🐾'], dino: ['🦖', '✅'], face: ['🙂', '😄'],
  finger: ['👆', '✅'], big: ['🔠', '✅'], buddy: ['🧸', '💛'], sparkle: ['✨', '🌟']
};
const CATEGORY = { Main: '✨', Group: '👥', Download: '📥', News: '📰', Status: '📸', Owner: '👑' };

const emojiFor = (cmd) => cmd.react || EMOJIS[cmd.name.toLowerCase()]?.[0] || CATEGORY[cmd.category] || '⏳';
const doneFor = (cmd) => EMOJIS[cmd.name.toLowerCase()]?.[1] || '✅';

// reactions to one message are sent in order, so "done" never arrives before "working"
const queue = new Map();
// a react that fails never stops the command
function react(sock, jid, key, emoji) {
  const id = `${sock.sessionId}|${jid}|${key.id}`;
  const next = (queue.get(id) || Promise.resolve())
    .then(() => sock.sendMessage(jid, { react: { text: emoji, key } }))
    .catch((e) => console.warn('[react]', e.message))
    .finally(() => { if (queue.get(id) === next) queue.delete(id); });
  queue.set(id, next);
}

// ---- how did it go? commands report problems by replying with a message, so the replies are read ----
const running = new AsyncLocalStorage();
function judge(cmd, text) {
  const t = String(text || '').trim();
  if (/^(\S+\s+)?(\*[^*\n]+\*\s*)?(Usage:|Reply to )/u.test(t)) return 'usage';
  if (/\bOFF\b/.test(t) || /^warns?$/.test(cmd)) return null; // "❌ … OFF" and warning lists are normal answers
  if (t.startsWith('❌')) return 'failed';
  return t.startsWith('⚠️') ? 'problem' : null;
}
function watch(sock) {
  if (sock.reactWatched) return;
  sock.reactWatched = true;
  const send = sock.sendMessage.bind(sock);
  sock.sendMessage = (jid, content, ...rest) => {
    const run = running.getStore();
    if (run) {
      if (content?.react) { if (content.react.key?.id === run.key.id) run.own = true; } // the command reacted itself
      else {
        const found = judge(run.cmd.name, content?.text || content?.caption);
        if (found && run.result !== 'failed') run.result = found;
      }
    }
    return send(jid, content, ...rest);
  };
}

// runs work(), then puts the closing emoji on the command message
async function track(sock, jid, key, cmd, work) {
  watch(sock);
  const run = { cmd, key, result: null, own: false, choose: false };
  const end = (emoji) => { if (!run.own) react(sock, jid, key, emoji); return emoji; };
  try { await running.run(run, work); }
  catch (e) { end('❌'); throw e; }
  return end({ failed: '❌', problem: '⚠️', usage: '❓' }[run.result] || (run.choose ? '👇' : doneFor(cmd)));
}
// called by pending.js when a command shows a "reply 1 / 2 / 3" menu
function waiting() {
  const run = running.getStore();
  if (!run) return {};
  run.choose = true;
  return { cmd: run.cmd, key: run.key };
}

module.exports = { react, emojiFor, track, waiting };
