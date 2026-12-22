# DARK THILA X MD V_3

Multi-session WhatsApp bot (Baileys) with a web panel: link numbers, manage sessions, and give every session its own settings + password.

---

## 1. Features
- **Multi-session** – many WhatsApp numbers in one deployment (admin manages them at `/sessions`).
- **Per-session settings** – bot name, footer, image, prefix, main owner, call-reject are separate for every session.
- **Settings password via WhatsApp** – after a number is linked the bot sends the settings link + a password to that number's own chat.
- **Auto menu** – drop a file in `commands/` and it shows up in the menu and on the website.
- **View-once saver** – the linked number's owner replies (emoji or any text) to a view-once photo / video / voice note and it is sent to their own inbox, silently (nothing is sent in the chat). `.viewonce on|off` or the settings page.
- **Anti-delete** – deleted messages (text, photo, video, voice, sticker, file, location, contact, view-once) are sent back to your inbox with the sender's details. `.antidelete on|off|inbox|chat` or the settings page.
- Group tools, YouTube / TikTok downloaders, owner commands, auto call reject.

---

## 2. Environment variables

| Variable | Required | Description |
|---|---|---|
| `ADMIN_PASSWORD` | ✅ yes | Admin password for `/sessions` (and any session's settings). **Change it** – if unset, a random one is printed in the logs. |
| `DATA_DIR` | ✅ on Railway | Where sessions + settings are stored. Use `/data` and mount a Volume there. |
| `MAIN_OWNER` | optional | Main-owner number for the admin's own `main` session only (visitor sessions never get it). |
| `PUBLIC_URL` | optional | Website URL used in the settings link (e.g. `https://mybot.up.railway.app`). Railway domain is detected automatically. |
| `MAX_SESSIONS` | optional | Max number of sessions in total (default `10`). |
| `MAX_PENDING` | optional | Visitors linking at the same time (default `5`). |
| `PENDING_TTL_MIN` | optional | Minutes before an unfinished link is deleted (default `15`). |
| `MAX_DL_MB` | optional | Biggest download the bot will fetch/send (default `100`). |
| `DL_CONCURRENCY` | optional | Downloads running at the same time (default `2`). |
| `YTDLP_COOKIES` / `YTDLP_COOKIES_B64` | optional | Browser cookies (Netscape `cookies.txt` text, or base64 of it) – makes **Instagram / Facebook** much more reliable on server IPs. |
| `YTDLP_PATH` / `FFMPEG_PATH` | optional | Use your own yt-dlp / ffmpeg binaries (otherwise yt-dlp is downloaded automatically and ffmpeg comes from `ffmpeg-static`). |
| `WA_VERSION` | optional | Force a WhatsApp Web version, e.g. `2,3000,1056658690` (only if `405 Connection Failure` persists). By default the current version is fetched automatically. |
| `ANTIDELETE_MAX_MB` / `ANTIDELETE_TTL_H` / `ANTIDELETE_MAX_MSGS` / `TIMEZONE` | optional | Anti-delete: biggest media file saved (default `25` MB), hours messages are remembered (default `6`), max remembered messages per session (default `2000`), time zone shown in details (default `Asia/Colombo`). |
| `VIEWONCE_MAX_MB` / `VIEWONCE_TTL_H` / `VIEWONCE_MAX_MSGS` | optional | View-once saver: biggest file saved (default `25` MB), hours a view-once is kept (default `12`), max kept per session (default `200`). |
| `PORT` | auto | Set by Railway. |

---

New: `INVITE_CODE` (only people with this code can link a number). `PUBLIC_URL` is required outside Railway.
New commands: `.autoreply`, `.remind`, `.schedule`, `.badword`, `.antispam`.

---

## 3. Deploy on Railway (step by step)

1. **Push to GitHub**
   - Extract the zip, then inside the `md-bot` folder:
   ```bash
   git init
   git add .
   git commit -m "init"
   git branch -M main
   git remote add origin https://github.com/YOURNAME/md-bot.git
   git push -u origin main
   ```
   (`.gitignore` already excludes `node_modules`, `data`, `session`, `.env` – your WhatsApp login is never uploaded.)

2. **Create the project** – [railway.app](https://railway.app) → *New Project* → *Deploy from GitHub repo* → pick the repo.

3. **Variables** – service → *Variables* → add:
   ```
   ADMIN_PASSWORD=your-strong-password
   DATA_DIR=/data
   MAIN_OWNER=94771234567        (optional)
   ```

4. **Volume (important!)** – service → *Settings* → *Volumes* → *New Volume* → mount path `/data`.
   Without this, every redeploy/restart deletes your WhatsApp sessions and settings and you must link again.

5. **Domain** – service → *Settings* → *Networking* → *Generate Domain*.

6. **Wait for the deploy** to finish (check *Deployments → Logs*; you should see `📦 Loaded … commands` and `🌐 Web running`).

---

## 4. How users link their bot (public Pair page = home page)

Anyone can open `https://YOUR-DOMAIN/` and create **their own bot session** – no admin password needed.

1. Visitor presses **🔗 Link my WhatsApp** (optional bot name).
2. They scan the **QR** or use a **Pair Code** (WhatsApp → *Linked devices*).
3. When it connects, the bot sends **2 messages to that number's own chat** ("Message yourself"):
   - 🔐 the **settings page link** – `https://YOUR-DOMAIN/settings?s=<sessionId>`
   - 🔑 the **password alone** in its own message (easy to long-press → copy), followed by a reply to it saying **Setting page password**
4. They open the link, enter the password, and can change **only their own session's** settings.

Protections: max `MAX_PENDING` visitors linking at the same time (default 5), unfinished links are deleted after `PENDING_TTL_MIN` minutes (default 15), 5 new links / 5 pair-code requests per IP per hour, one WhatsApp number can't be linked twice.

### Admin
`https://YOUR-DOMAIN/sessions` (link at the bottom of the home page) → login with `ADMIN_PASSWORD` → see every session (👤 = created by a visitor), restart / unlink / delete, issue a new settings password, or link a session yourself (**🔗 Link** → `/link?s=<id>`).

## 5. Settings & passwords
- Each session has its **own** settings page and its **own** password (stored hashed).
- The **admin password does NOT open the settings page.** Only the session owner (who got the password in their WhatsApp inbox) can change that session's settings. The admin only manages sessions at `/sessions` and can issue a new password (**🔑 New password**).
- **Forgot the password?**
  - Owner sends **`.panel`** in any chat → new link + password arrives in the bot number's inbox, or
  - Admin: `/sessions` → **🔑 New password** (shown to admin and sent to the number if it is online).
- A new password makes the old one stop working.
- If a number is unlinked and a different one is linked, a fresh password is created and sent automatically.
- 10 wrong passwords from one IP = 10-minute block.

## 6. Session management (`/sessions`)
| Button | What it does |
|---|---|
| 🔗 Link | QR / pair-code page for that session |
| ⚙️ Settings | Open that session's settings page |
| 🔑 New password | Generate + send a new settings password |
| 🔄 Restart | Reconnect only that session (others stay online) |
| ✏️ Rename | Change the label |
| ⛓️‍💥 Unlink | Log the number out and show a fresh QR |
| 🗑 Delete | Remove the session, its login and its settings (`main` cannot be deleted) |

---

## 7. Owners
- **Session owner** = the number linked to that session (automatic).
- **Main owner** = a separate number set in that session's Settings (or `MAIN_OWNER` default).
- Both can use 🔒 owner commands in that session.

## 8. Commands
```
main:     alive, ping, menu, owner
group:    kick, add, promote, demote, mute, unmute, setname, setdesc, link, tagall, hidetag, leave
download: song, video, tt, fb, ig
owner:    setbotname, setfooter, setimg, block, unblock, restart (this session only), panel
```
Default prefix is `.` (changeable in Settings).

**Change the bot image from WhatsApp** (owner only):
```
.setimg            (reply to a photo, or send a photo with this caption)
.setimg <link>     (direct image link, or a page link like postimg / pinterest)
.setimg remove
```
On the web settings page you can also pick a photo (phone or PC) or paste a link and press **⬇️ Use this link**.

## 8a. Download commands (TikTok / Facebook / Instagram)
```
.tt <link>    TikTok        (aliases: .tiktok)
.fb <link>    Facebook      (aliases: .facebook)
.ig <link>    Instagram     (aliases: .instagram, .insta)
```
1. Send the command with a link. The bot checks it and sends a menu:
   `1️⃣ Video · 2️⃣ Audio (MP3) · 3️⃣ Document (video file)`
2. **Reply to that menu with a number** (in a private chat you can also just type the number). In groups the number must be a *reply* to the menu, and only the person who sent the command can use it.
3. The menu stays active for 3 minutes, so you can ask for video and then audio from the same link.

How it works / limits
- TikTok: tikwm.com → falls back to yt-dlp. Facebook: yt-dlp → falls back to reading the page for HD/SD links. Instagram: yt-dlp.
- yt-dlp is downloaded automatically on first use (kept in `DATA_DIR/bin`, refreshed every 3 days). Audio uses ffmpeg (`ffmpeg-static`).
- Only **public** posts. **Instagram and Facebook often block server/datacenter IPs** (Railway included). If they fail, add `YTDLP_COOKIES` (export cookies.txt from a browser logged into a spare account).
- Photo-only posts (no video) can't be downloaded.
- Files above `MAX_DL_MB` are refused. Downloads are queued (`DL_CONCURRENCY`) to protect RAM.

### Add a new command
1. Copy `commands/_template.js` into `commands/<folder>/yourcmd.js` (folder name = menu category; a new folder = a new category).
2. Redeploy / restart. It appears in the menu and website automatically.
3. Files starting with `_` are ignored.

---

## 9. Run locally
```bash
npm install
ADMIN_PASSWORD=test npm start        # Windows PowerShell: $env:ADMIN_PASSWORD="test"; npm start
```
Open http://localhost:3000/sessions. Data is stored in `./data` (git-ignored). Needs Node 18+.

---

## 10. Troubleshooting
| Problem | Fix |
|---|---|
| Linked again after every deploy | Volume missing – mount it at `/data` and set `DATA_DIR=/data`. |
| `405 Connection Failure`, no QR | WhatsApp rejected an outdated client version. The bot now fetches the current version from web.whatsapp.com automatically (log: `[wa-version] using …`). If it still fails, set `WA_VERSION` and press **Get new QR**. |
| No QR / "Waiting for QR…" | Wait ~10 s; press **Restart** on the session. |
| Settings message didn't arrive | Check the bot number's own chat ("You"). Use `.panel` or admin **New password**. |
| Link in the message shows `YOUR-DOMAIN` | Set `PUBLIC_URL` (or open `/sessions` once from the real domain, then **New password**). |
| `Wrong password` (settings page) | Use the *latest* settings password from the WhatsApp inbox (or `.panel` for a new one). The admin password does not work there. |
| Too many attempts | Wait 10 minutes. |
| `.ig` / `.fb` say "Couldn't fetch" | The platform blocked the server IP, or the post is private. Set `YTDLP_COOKIES` (see section 8a) and try a public link. |
| `.song` / `.video` fail | YouTube changes often – update `@distube/ytdl-core` (`npm update @distube/ytdl-core`). |
| Bot crashes with many sessions | Each session uses RAM; lower `MAX_SESSIONS` or upgrade the Railway plan. |

## 11. Notes
- Uses an **unofficial** WhatsApp library (Baileys) – there is always some risk of the number being banned. Don't spam; a spare number is safer.
- Keep `ADMIN_PASSWORD` secret and never commit `data/` or `session/`.
- Sessions list is in `data/sessions.json`, logins in `data/sessions/<id>/`, settings in `data/settings/<id>.json` – back these up if you move servers.
