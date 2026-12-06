// Public base URL of the website (used in the "settings page" message sent after linking)
let seen = '';
module.exports = {
  remember(req) {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (!host || /^(localhost|127\.|0\.0\.0\.0)/.test(host)) return;
    seen = `${req.headers['x-forwarded-proto'] || req.protocol}://${host}`.replace(/,.*$/, '');
  },
  base() {
    if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
    if (process.env.RAILWAY_PUBLIC_DOMAIN) return 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN;
    return seen || 'https://YOUR-DOMAIN';
  }
};
