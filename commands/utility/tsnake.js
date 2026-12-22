// Turn-based snake inside the chat. Move with buttons (Buttons ON) or by sending w / a / s / d
const buttons = require('../../lib/buttons');
const games = new Map(); // chat|player -> game
const N = 8;
const DIR = { w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
const id = (ctx) => `${ctx.sock.sessionId}|${ctx.jid}|${ctx.senderKey}`;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

function food(body) {
  const free = [];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (!body.some((p) => same(p, [x, y]))) free.push([x, y]);
  return free[Math.floor(Math.random() * free.length)];
}
const draw = (g) => Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => {
  const i = g.body.findIndex((p) => same(p, [x, y]));
  return i === 0 ? '🟢' : i > 0 ? '🟩' : g.food && same(g.food, [x, y]) ? '🍎' : '⬛';
}).join('')).join('\n');

async function show(ctx, g, note) {
  const { sock, jid, s } = ctx;
  const text = `🐍 *SNAKE*   Score: ${g.score}\n\n${draw(g)}\n\n${note}`;
  const old = g.key;
  let sent;
  if (s.buttons && !g.over) {
    const rows = [['w', '⬆️'], ['a', '⬅️'], ['s', '⬇️'], ['d', '➡️']]
      .map(([k, icon]) => ({ title: icon, short: icon, rowId: `${ctx.prefix}tsnake ${k}` }));
    try { sent = await buttons.sendMenuCard(sock, jid, { text, footer: s.footer, rows, style: 'quick' }); }
    catch (e) { console.warn('[snake] buttons failed:', e.message); }
  }
  if (!sent) sent = await sock.sendMessage(jid, { text: s.buttons || g.over ? text : `${text}\nSend *w* ⬆️  *a* ⬅️  *s* ⬇️  *d* ➡️`, noStyle: true, noChannel: true });
  g.key = sent.key;
  if (old) sock.sendMessage(jid, { delete: old }).catch(() => {}); // only the newest board stays
}

async function move(ctx, k) {
  const g = games.get(id(ctx));
  if (!g || !DIR[k]) return false;
  const head = [g.body[0][0] + DIR[k][0], g.body[0][1] + DIR[k][1]];
  if (g.body[1] && same(head, g.body[1])) return true; // cannot turn back
  const eat = same(head, g.food);
  if (!eat) g.body.pop();
  if (head.some((v) => v < 0 || v >= N) || g.body.some((p) => same(p, head))) g.over = true;
  else {
    g.body.unshift(head);
    if (eat) { g.score++; g.food = food(g.body); g.over = !g.food; }
  }
  if (g.over) games.delete(id(ctx));
  await show(ctx, g, g.over ? `💥 Game over! Type ${ctx.prefix}tsnake to play again.` : 'Eat the 🍎');
  return true;
}

module.exports = {
  name: 'tsnake', desc: 'Play snake in the chat', noCooldown: true, move,
  async run(ctx) {
    const k = String(ctx.args[0] || '').toLowerCase();
    if (DIR[k] && await move(ctx, k)) return;
    const g = { body: [[3, 4], [2, 4]], score: 0, over: false };
    g.food = food(g.body);
    games.set(id(ctx), g);
    await show(ctx, g, 'Eat the 🍎');
  }
};
