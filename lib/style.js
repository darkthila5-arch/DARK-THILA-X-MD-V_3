// Makes every text / caption the bot sends bold (WhatsApp *bold*), line by line.
// Skipped: lines with links, `code`, and anything sent with noStyle / noChannel (passwords, recovered messages).
const boldLine = (line) => {
  if (/https?:\/\/|`/.test(line)) return line;
  const t = line.replace(/\*/g, '').trim();
  return t ? `*${t}*` : line;
};
const bold = (text) => String(text).split('\n').map(boldLine).join('\n');

function apply(sock) {
  const orig = sock.sendMessage.bind(sock);
  sock.sendMessage = (jid, content, opts) => {
    if (!content) return orig(jid, content, opts);
    const { noStyle, ...c } = content;
    if (!noStyle && !c.noChannel) {
      if (typeof c.text === 'string' && !c.edit) c.text = bold(c.text);
      if (typeof c.caption === 'string') c.caption = bold(c.caption);
    }
    return orig(jid, c, opts);
  };
}

module.exports = { apply, bold };
