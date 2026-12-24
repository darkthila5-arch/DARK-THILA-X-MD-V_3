// "Catalog image" look for .menu, .alive and .ping (a product card, plus a status-style quote in the bot's OWN name)
const settings = require('./settings');

const ownJid = (sock) => sock.user.id.replace(/:\d+(?=@)/, '');

// null when the switch is off or there is no image
function productFor(sock, s, imageKey) {
  if (!s.menuCatalog && s.menuStyle !== 'catalog') return null;
  const image = settings.imageFor(s, imageKey)?.image;
  if (!image) return null;
  const own = ownJid(sock);
  const price = Number(s.catalogPrice);
  return {
    product: {
      productImage: image, productImageCount: 1, productId: '1234567890', retailerId: 'DARKTHILA', title: s.botName,
      currencyCode: /^[A-Za-z]{3}$/.test(s.catalogCurrency) ? s.catalogCurrency.toUpperCase() : 'USD',
      priceAmount1000: Number.isFinite(price) && price >= 0 ? Math.round(price * 1000) : 9990,
      url: `https://wa.me/${own.split('@')[0]}`
    },
    businessOwnerJid: own
  };
}

// the little box above the card: a status quote of the bot's own contact (its own number and name)
function quoteFor(sock, s) {
  const own = ownJid(sock), name = String(require('./channel').status().name || s.botName).replace(/[\r\n;]+/g, ' ');
  return {
    key: { remoteJid: 'status@broadcast', participant: own, fromMe: false, id: `CARD${Date.now()}` },
    message: { contactMessage: { displayName: name, vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;waid=${own.split('@')[0]}:+${own.split('@')[0]}\nEND:VCARD` } }
  };
}
module.exports = { productFor, quoteFor };
