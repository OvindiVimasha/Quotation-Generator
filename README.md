# Quote Generator

Offline-first quoting for AC technicians and plumbers in Sri Lanka.
A technician picks items from their own price list, makes a PDF quote, and sends it
on WhatsApp. The customer opens a link and taps **Approve**.

Sinhala, Tamil and English. Built to work in a basement with no signal.

---

## Status

| Milestone | What | State |
|---|---|---|
| **PDF spike** | Prove Playwright renders Sinhala + Tamil inside 1 GB | **done** — see [spike/FINDINGS.md](spike/FINDINGS.md) |
| **1** | Scaffold, design tokens, 3 languages, installable PWA shell | **done** |
| 2 | Phone + 6-digit PIN login, Dexie, sync engine, plan limit, admin CLI | **done** |
| 3 | Price list + AC/plumbing templates | **done** |
| 4 | Quote builder, fully offline | **done** |
| 5 | Autosave, server PDF, WhatsApp send, public approval page | **done** |
| 6 | Customers, job history, revised copies, reopen / change answer | **done** |
| 7 | Service-due list + WhatsApp reminders | **done** |

---

## Prerequisites (Windows)

| Tool | Version used | Notes |
|---|---|---|
| [Node.js](https://nodejs.org/) | 22.15 | 20+ works |
| [Git](https://git-scm.com/) | 2.50 | |
| [Python](https://www.python.org/) | 3.13 | **only** to rebuild fonts; not needed to run the app |

Check them:

```powershell
node -v; npm -v; git --version
```

---

## Setup

```powershell
npm install
```

Then download the headless browser used for PDFs (about 250 MB, one time):

```powershell
npx playwright install chromium
```

> If `npm install` fails with `ECONNRESET` or a later command complains that a `.exe`
> is "not a valid application for this OS platform", a download was truncated. Clear it
> and retry with fewer parallel connections:
>
> ```powershell
> Remove-Item -Recurse -Force node_modules; npm cache clean --force; npm install --maxsockets=3 --fetch-retries=6
> ```

---

## Run it on your computer

```powershell
npm run dev
```

The app talks to the backend, so start that too, in a second window:

```powershell
npm run dev:server
```

Open <http://localhost:5173> and create an account (phone number and a 6-digit PIN).
No `.env` is needed for development; copy `.env.example` to `.env` only if you want to
change a value. The database is created at `data/app.db` on first start.

Forgot a PIN? There is no SMS, so reset it from the server side:

```powershell
npm run admin --workspace=apps/server -- reset-pin 0771234567
```

Other admin commands: `list`, `show <phone>`, `unlock <phone>`, `set-plan <phone> <free|pro>`.

To check the production build and the service worker:

```powershell
npm run build --workspace=apps/web
```

```powershell
npm run preview --workspace=apps/web
```

---

## Run it on your phone

The dev server already listens on your network (`--host`). The catch: **a PWA only
installs and works offline on a secure origin**, and `http://192.168.x.x` is not one.
So pick one of these.

### Option A — USB cable (recommended; full PWA, installable, offline)

Chrome forwards a port over USB, so the phone sees it as `http://localhost:5173`,
which *is* a secure origin.

1. On the phone: **Settings → About phone →** tap **Build number** 7 times, then
   **Settings → Developer options → USB debugging** on.
2. Plug the phone into the PC and accept the "Allow USB debugging?" prompt.
3. On the PC, start the dev server:

```powershell
npm run dev
```

   and the backend in a second window:

```powershell
npm run dev:server
```

4. In desktop Chrome, go to `chrome://inspect/#devices`, click **Port forwarding…**,
   tick **Enable port forwarding**, and add **both** ports (the app is on 5173 and
   its API is on 8080):

   | Port | IP address and port |
   |---|---|
   | `5173` | `localhost:5173` |
   | `8080` | `localhost:8080` |

5. On the phone, open Chrome and go to **http://localhost:5173**.
6. Chrome menu **⋮ → Add to Home screen**. It installs, and then works with
   mobile data and Wi-Fi off.

### Option B — Wi-Fi, no cable (quick look, no install)

Both devices must be on the same network.

1. Find your PC's address:

```powershell
(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.PrefixOrigin -ne 'WellKnown' }).IPAddress
```

2. Allow the port through the firewall once (needs an admin PowerShell):

```powershell
New-NetFirewallRule -DisplayName "Quote dev 5173" -Direction Inbound -LocalPort 5173 -Protocol TCP -Action Allow -Profile Private
```

3. On the phone, open `http://<that-address>:5173`.

The UI, fonts and languages all work. **"Add to Home screen" and offline will not**,
because the origin is insecure. Use Option A for those.

> Ignore any `172.x` address belonging to WSL or Docker's virtual adapter —
> pick the one on your real Wi-Fi network.

### What to check on the phone

- All three languages switch, and Sinhala and Tamil render with no empty boxes.
- Tap targets are comfortable one-handed.
- (Option A) Turn on aeroplane mode after installing — the app still opens, and you can
  still create quotes, complete jobs and see who is due. Everything syncs when the signal returns.

> Creating accounts is limited to 5 per hour per address. If you test a lot and hit it,
> restart `npm run dev:server`.

---

## Project layout

```
apps/web/          React + TypeScript PWA (Vite)
  src/app/           shell, routes
  src/features/      auth, pricelist, quotes, customers, jobs, due, settings
  src/db/            Dexie schema + outbox (the "waiting to sync" flag)
  src/sync/          push/pull engine
  src/i18n/          setup + locales/{en,si,ta}.json
  src/styles/        tokens.css  <- all colours, fonts, sizes
  public/fonts/      vendored woff2 + fonts.css
apps/server/       Node + TypeScript + SQLite: auth, sync, PDF, public quote page, admin CLI
packages/shared/   types, zod schemas, money, IDs, quote numbers, policy
assets/fonts/      vendored TTF + fonts-pdf.css (for server PDF)
  src/               variable source fonts
scripts/           build-fonts.py, build-icons.mjs, backup.mjs
spike/             PDF spike + findings
```

**`packages/shared` is the single source of truth** for anything the phone and the
server must agree on: money arithmetic, quote numbering, the free-plan limit, PIN
rules. Neither side re-implements them.

---

## Design tokens

Every colour, font, size and tap target lives in
[`apps/web/src/styles/tokens.css`](apps/web/src/styles/tokens.css). Change a value
there and it changes everywhere.

| Token | Value | Use |
|---|---|---|
| `--c-bg` | `#F4F8FC` | page background |
| `--c-main` | `#1C5FD0` | primary actions, headers |
| `--c-text` | `#14213D` | body text |
| `--c-accent` | `#F5A524` | **"due soon" only**, always with navy text |
| `--tap-min` | `48px` | Android accessibility minimum |
| `--tap-primary` | `56px` | primary buttons — used one-handed on site |

The body font switches with `<html lang>`: Inter for English, Noto Sans Sinhala,
Noto Sans Tamil. No component ever names a font.

---

## Money

All money is stored as **integer cents**, never a float. `Rs. 1,250.50` is `125050`.
Use `parseRupees`, `formatRs` and `computeTotals` from `@qg/shared` — adding floats
drifts by a cent or two on long quotes, and technicians notice.

---

## Quote numbers

```
2512-K7F-004
^^^^ ^^^ ^^^
 |    |   +-- per-device counter, resets monthly
 |    +------ this install's device code (3 Crockford base32 chars)
 +----------- year and month created
```

Quotes are created offline on possibly several devices, so a plain counter would
collide and a server-assigned number could change *after* the customer has seen the
document. Instead each install draws its own 3-character code, and the server
guarantees uniqueness by rejecting a duplicate code at first sync and handing back a
free one. Full reasoning in
[`packages/shared/src/quote-number.ts`](packages/shared/src/quote-number.ts).

---

## Fonts

Already vendored into the repo — you only need this to update them.

```powershell
pip install fonttools brotli
```

```powershell
python scripts/build-fonts.py
```

This instances the variable source fonts into **static** Regular and Bold faces.
That is not cosmetic: Chromium cannot embed a *variable* font into a PDF and silently
falls back to Type3 glyph drawings, which made one A4 quote **324 KB instead of 45 KB**.
The script asserts the output is static. See [spike/FINDINGS.md](spike/FINDINGS.md).

Icons:

```powershell
node scripts/build-icons.mjs
```

---

## Backups

Snapshot the SQLite database (safe while the server is running — it uses
`VACUUM INTO`, not a file copy, so WAL contents are included):

```powershell
node scripts/backup.mjs
```

Writes `backups/app-YYYY-MM-DDTHHMM.db.gz`, keeps the last 14 days plus one per week
for 8 weeks, and refuses to write if the integrity check fails.

Options: `--db ./data/app.db --out ./backups --keep 14 --keep-weeks 8`

**Restore:**

```powershell
node -e "const z=require('zlib'),f=require('fs');f.writeFileSync('data/app.db',z.gunzipSync(f.readFileSync('backups/app-2026-12-17T0300.db.gz')))"
```

Stop the server first, and move the old `app.db`, `app.db-wal` and `app.db-shm` aside.

**On the VPS**, run it nightly with cron:

```bash
crontab -e
```

```cron
# 3:15am daily, log to a file
15 3 * * * cd /srv/quote && /usr/bin/node scripts/backup.mjs >> /var/log/quote-backup.log 2>&1
```

Backups sit on the same disk, so copy them off the box too — e.g. a nightly
`rsync` or `scp` to your own machine. A backup on the server that dies with the
server is not a backup.

---

## Deploying to a VPS

A 1 GB / 1 vCPU box is enough. The spike measured ~225 MB peak for a PDF render and it
survived a hard 384 MB cap, failing only at 256 MB. Add 1 GB of swap as a margin:

```bash
fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Chromium needs some system libraries:

```bash
npx playwright install --with-deps chromium
```

### HTTPS with Caddy

HTTPS is not optional here: the PWA will not install or work offline without it, and
the customer approval link must not be plain HTTP.

Caddy gets and renews Let's Encrypt certificates on its own, with no configuration.

1. Point an A record for your domain at the VPS, then:

```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install caddy
```

2. Put this in `/etc/caddy/Caddyfile` (replace the domain and e-mail):

```caddyfile
quotes.example.lk {
	encode zstd gzip

	# The built PWA.
	root * /srv/quote/apps/web/dist
	file_server

	# API and the public approval pages go to Node.
	@backend path /api/* /q/* /q-assets/*
	reverse_proxy @backend localhost:8080

	# Single-page app: unknown paths fall back to index.html, but never
	# for /api, /q or /q-assets, which the server owns.
	@spa {
		not path /api/* /q/* /q-assets/*
		file {
			try_files {path} /index.html
		}
	}
	rewrite @spa {http.matchers.file.relative}

	# The service worker must never be cached, or phones get stuck on an
	# old build; hashed assets can be cached forever.
	@sw path /sw.js /registerSW.js
	header @sw Cache-Control "no-cache"
	@assets path /assets/*
	header @assets Cache-Control "public, max-age=31536000, immutable"

	header {
		Strict-Transport-Security "max-age=31536000;"
		X-Content-Type-Options "nosniff"
		# "?" = only if the server did not set one. The public quote page sets
		# its own "no-referrer" so the secret link is never leaked.
		?Referrer-Policy "strict-origin-when-cross-origin"
	}
}
```

3. Reload and watch it get a certificate:

```bash
sudo systemctl reload caddy && sudo journalctl -u caddy -f
```

For a staging run that avoids Let's Encrypt rate limits, add
`acme_ca https://acme-staging-v02.api.letsencrypt.org/directory` inside the site block.

---

## Sending quotes and the customer page (milestone 5)

**How it fits together**

1. The technician builds a quote. It autosaves 1.2 s after every edit (and the moment the
   app is switched away from), so nothing is lost if the phone dies. **Save draft** still works.
2. The quote syncs to the server. Until then the **Send to customer** panel says *Not synced yet*,
   because the PDF and the customer link need the server's copy.
3. **Send on WhatsApp** opens `wa.me/<customer number>?text=...` with a short message in the language
   chosen in the panel (English, Sinhala or Tamil) and the link. Tapping it marks the quote *Sent*.
4. The customer opens `/q/<token>` (no login), picks a language, and taps **Approve** (optional name)
   or **Decline**. Your list shows the new status after the next sync.
5. **Print / Save as PDF** uses the phone's own print, built from data on the phone, so it works offline.
   **Download PDF** asks the server and needs the quote to have synced.

**Safety of the public link**

- The token is 22 random base32 characters (110 bits): it cannot be guessed.
- It stops working after the quote's *valid until* date (HTTP 410, with the technician's name and
  number so the customer knows who to ask). A malformed or unknown token gives 404.
- Limits (in `packages/shared/src/policy.ts`): 30 views a minute per link, 120 a minute per IP, and
  10 approve/decline taps an hour per IP. Over the limit gives 429 with `Retry-After`.
- A customer's answer can be changed until the valid-until date, but only by the customer (see below).
  A technician's stale unsynced copy can never overwrite it.
- The page sends `no-store`, `noindex`, `no-referrer` and a strict Content-Security-Policy.

**Changing your mind, revising and finishing** (milestone 6)

- A customer can **change their answer** (approve <-> decline) from the same link until the valid-until
  date. Once you mark the job **completed**, an approval is final and the page says so. Undoing the job
  unlocks it again.
- **Reopen** a declined quote to put it back to *Sent* so the customer can answer again. The server accepts
  this only because the reopen carries its own timestamp; an old unsynced copy of the quote can never
  undo a customer's answer.
- **Create revised copy** (on any quote that has gone out) makes a new draft with the same customer and
  items, linked both ways. The original is untouched. It takes a new number and uses one of the month's
  allowance.
- **Customers** tab: name, phone, address, notes, every quote and every completed job. Each quote keeps a
  **snapshot** of the customer's name and phone from when it was saved, so renaming a customer never
  changes a quote they already have (their page, PDF and your list all keep the old name). A *new* quote
  uses the customer's current details.

### Testing the customer page from another phone (free Cloudflare quick tunnel)

A quick tunnel gives your PC a temporary public `https://<random>.trycloudflare.com` address. No
account, no cost. It only exists while the script runs.

1. Install the tunnel program once:

```powershell
winget install --id Cloudflare.cloudflared
```

2. Close and reopen PowerShell, then start the backend and the tunnel (two windows):

```powershell
npm run dev:server
```

```powershell
npm run tunnel
```

3. The tunnel window prints the address and writes it to `data/public-origin.txt`. The server reads that
   file on every request, so new quote links use the tunnel straight away. No restart.
4. Stop the tunnel with Ctrl+C. The file is deleted and links go back to normal.

For a real deployment set `PUBLIC_ORIGIN=https://quotes.example.lk` in `.env` instead.

---

## Service due and reminders (milestone 7)

When a technician marks an approved job **completed**, a sheet asks when to follow up:

- The suggestion comes from the work on the quote: AC items give **AC service in 6 months**, a quote
  built from the *deep clean* template gives **12 months**, plumbing gives a **plumbing check in 12 months**.
  The intervals are in `SERVICE_INTERVALS_MONTHS` in `packages/shared/src/policy.ts`.
- The date is editable, and so is the kind of service. Changing the kind recalculates the date.
  Untick the box to record the job with no reminder.
- Month arithmetic keeps the day sensible: 31 August plus six months is 28 February, not 3 March.

The **Due** tab lists everyone with an open reminder, soonest first:

| State | Meaning | Look |
|---|---|---|
| **Overdue** | the date has passed | amber badge with a warning mark, "Overdue by 10 days" |
| **Due soon** | within the next 30 days (`DUE_SOON_DAYS`) | amber badge, "In 20 days" |
| **Later** | further away | grey badge |

Amber always carries dark navy text, as the design asks. Overdue also has the warning mark so the
two are not told apart by colour alone. The Due tab shows a count of overdue plus due soon.

On each card:

- **Send WhatsApp reminder** opens `wa.me/<number>?text=...` with a short message naming the customer,
  you, the service and the date. The language is chosen at the top of the screen (English, Sinhala or
  Tamil) and remembered on the phone. If the customer has no number, WhatsApp opens its own contact
  picker. Tapping marks the card *reminded* and records when; the button then reads *Remind again*.
- **Done** closes it (the customer was serviced). **Skip** closes it without a service.
  Both show an **Undo** for a few seconds.
- **Change date** moves it, for example when the customer asks for next month.

Undoing the completed job also removes the reminder it created, so you never chase a service for
work that was not done. Everything works offline and syncs later.

> The wording of the Sinhala and Tamil reminders and screens was written by the developer, not a
> native speaker. Have a Sinhala and a Tamil speaker read `packages/shared/src/doc-strings.ts`
> (customer-facing messages) and the `due` block of `apps/web/src/i18n/locales/` before launch.

---

## Running it for real (production)

Build everything, then start the one Node process (Caddy, above, serves the web files and
forwards `/api`, `/q` and `/q-assets` to it):

```bash
cp .env.example .env
npm ci
npx playwright install --with-deps chromium
npm run build
```

Edit `.env` on the server:

```ini
NODE_ENV=production
HOST=127.0.0.1
PORT=8080
PUBLIC_ORIGIN=https://quotes.example.lk
# Required. Generate one:  node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
JWT_SECRET=
# Caddy is the one proxy in front of Node. Keep this at 1 and keep port 8080 closed
# to the internet, or a caller could fake their IP and dodge the public-link limits.
TRUST_PROXY_HOPS=1
```

Then run it. `/etc/systemd/system/quote.service`:

```ini
[Unit]
Description=Quote app
After=network.target

[Service]
WorkingDirectory=/srv/quote
ExecStart=/usr/bin/npm run start
Restart=always
User=quote

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now quote
```

Reset a PIN on the server: `npm run admin:prod --workspace=apps/server -- reset-pin 0771234567`.

To move a customer to a paid plan later: `... -- set-plan 0771234567 pro` (there is no payment
integration yet; this only flips the field).

---

## Tests

The checks drive a real browser at phone size and the real API. Start both servers (the second
setting lifts the 5-accounts-an-hour limit, which the tests would otherwise hit):

```powershell
$env:REGISTER_RATE_MAX = '1000'; npm run dev:server
```

```powershell
npm run dev
```

Then in a third window:

```powershell
npm run test:e2e
```

It runs date maths, the server (PDF, public page, expiry, rate limits), price list, quote builder,
sending and approval, customers and jobs, and service due, and prints one line per suite.

---

## Scripts

| Command | What |
|---|---|
| `npm run dev` | web app on <http://localhost:5173> |
| `npm run dev:server` | API server with reload, on <http://localhost:8080> |
| `npm run start` | run the built API server (production) |
| `npm run admin --workspace=apps/server -- <cmd>` | reset a PIN, unlock, set plan, list |
| `npm run test:e2e` | every automated check (see Tests) |
| `npm run build` | build everything |
| `npm run typecheck` | TypeScript across all workspaces |
| `npm run tunnel` | free Cloudflare quick tunnel for testing the customer page |
| `npm run backup` | SQLite snapshot |
| `npm run spike:pdf` | re-run the PDF spike |

---

## Costs

Hosting only. No paid APIs, no SMS, no e-mail service. WhatsApp is plain `wa.me`
links. The fonts are SIL Open Font License.
