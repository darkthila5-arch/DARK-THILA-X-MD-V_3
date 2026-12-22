// Public base URL (used in the settings link sent on WhatsApp). Only trusted env values:
// request headers can be faked, which would put a phishing domain into that message.
module.exports = {
  remember() {},
  base() {
    if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
    if (process.env.RAILWAY_PUBLIC_DOMAIN) return 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN;
    return 'https://YOUR-DOMAIN';
  }
};
