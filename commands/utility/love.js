// .love -> one message that is edited step by step into ASCII art:  I -> heart -> U
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Set(); // one animation per chat

const I = [
  '  ###########',
  '      ###',
  '      ###',
  '      ###',
  '      ###',
  '      ###',
  '  ###########'
];
const HEART = [
  '   ***     ***',
  ' *******  ******',
  '*****************',
  ' ***************',
  '   ***********',
  '     *******',
  '       ***',
  '        *'
];
const U = [
  '  ###     ###',
  '  ###     ###',
  '  ###     ###',
  '  ###     ###',
  '  ###     ###',
  '   ###   ###',
  '     #####'
];
const LOVE = [ // heart with the words inside
  '   ,d88b.d88b,',
  '   88888888888',
  "   `Y8888888Y'",
  "     `Y888Y'",
  "       `Y'",
  '',
  '  I  LOVE  YOU'
];

// monospace block, so the art keeps its shape
const box = (lines, note) => '```\n' + lines.join('\n') + '\n```' + (note ? `\n${note}` : '');

// each art appears in 3 steps (top to bottom)
const steps = (art, note) => [0.34, 0.67, 1].map((p) => {
  const n = Math.ceil(art.length * p);
  return box([...art.slice(0, n), ...Array(art.length - n).fill('')], p === 1 ? note : '');
});

module.exports = {
  name: 'love',
  desc: 'Animated ASCII love art',
  async run({ sock, jid, m, s }) {
    if (running.has(jid)) return;
    running.add(jid);
    try {
      const frames = [
        ...steps(I, '*I* ...'),
        ...steps(HEART, '*I ❤️* ...'),
        box(HEART.map((l) => l.replace(/\*/g, '@')), '*I ❤️* ...'), // heartbeat
        box(HEART, '*I ❤️* ...'),
        ...steps(U, '*I ❤️ U*'),
        box(LOVE, `💖 *I LOVE YOU* 💖\n\n> ${s.footer}`)
      ];
      const plain = { noStyle: true, noChannel: true };
      const sent = await sock.sendMessage(jid, { text: box(['', '    . . .', '']), ...plain }, { quoted: m });
      for (const text of frames) {
        await sleep(1200); // slower edits are safer against WhatsApp limits
        await sock.sendMessage(jid, { text, edit: sent.key, ...plain });
      }
    } finally { running.delete(jid); }
  }
};
