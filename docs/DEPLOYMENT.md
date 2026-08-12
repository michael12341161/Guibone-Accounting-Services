# Deployment

A runbook for putting this system on a live domain, cheaply.

[SETUP.md](SETUP.md) explains how the pieces fit together and why. This one is
the order to do them in, with the commands, plus what it costs and how to check
each step actually worked.

---

## What it costs

The app is a static React build plus a PHP/MySQL API. **It needs no Node runtime
in production**, which is what keeps it cheap — ordinary shared hosting runs it.

| | Cost | Notes |
|---|---|---|
| Shared hosting (cPanel/LiteSpeed, Singapore) | **$2–5/mo**, billed yearly | Often ~$3/mo year one, more on renewal — check the renewal price, not the banner price |
| `.com` domain | **$10–12/yr** | Cloudflare Registrar sells at cost with no year-two jump. Many hosts bundle year one free |
| SSL certificate | **Free** | Let's Encrypt, one click in cPanel. Never pay for this |
| DNS | **Free** | Cloudflare |
| Email | **Free** to start | Gmail + App Password, which is what the code already expects |

**Realistic year one: about $40–60 (~₱2,300–3,500).** Renewals are similar once
the promo year ends.

### What not to do

- **Vercel, Netlify, Render, Railway.** Free, and they will break this app.
  Uploaded client documents and `backend/data/jwt_secret.php` live on disk;
  ephemeral filesystems wipe both on every deploy, logging everyone out and
  losing files. Worse, `backend/uploads/.htaccess` is ignored on nginx — the one
  thing stopping anyone from downloading a client's ID by guessing a URL.
- **Free PHP hosts (InfinityFree, 000webhost).** These do run PHP and MySQL, but
  they block outbound SMTP, so every email this system sends — password resets,
  document notices, payment reminders, reports — silently stops working. Only
  consider one for a screenshot demo where email is not shown.
- **A VPS**, unless you want to. $4–6/mo and full control, but you install and
  secure Apache, PHP, MySQL and certbot yourself. No benefit here over shared
  hosting.

---

## Before you pay: three checks

Hosting specs change, so test rather than trust the sales page. Use the trial or
refund window.

1. **PHP 8.2+ and MySQL 5.7+/MariaDB 10.4+**, `.htaccess` honoured
   (`AllowOverride All`).
2. **Outbound port 587 open.** Many shared hosts block it to fight spam. Upload
   a temporary `porttest.php`, open it, then delete it:
   ```php
   <?php var_dump(fsockopen('smtp.gmail.com', 587, $e, $s, 5));
   ```
   A resource means open. `false` means every email will fail — ask support to
   unblock it or pick another host.
3. **A Singapore or Asian datacenter.** Roughly 30–50 ms from Manila against
   200 ms+ from the US, on every request.

---

## Step by step

### 1. Build the frontend

```bash
cd monitoring
GENERATE_SOURCEMAP=false npm run build
```

`REACT_APP_API_BASE_URL=/backend/api/` is already correct in `.env` for a
domain-root deploy, and it is baked in **at build time** — changing it later
means rebuilding.

`GENERATE_SOURCEMAP=false` halves the upload (40 MB → ~21 MB here) and stops
your readable source being served to the public. Skip it only if you need to
debug the production bundle.

> Deploying into a subfolder instead of the domain root? Set `homepage` in
> `package.json` and `RewriteBase` in `public/.htaccess` to match *before*
> building. At the root — the normal case — leave both alone.

### 2. Prepare `vendor/` without needing SSH

The cheapest plans often have no SSH, so run Composer locally and upload the
result:

```bash
composer install --no-dev --optimize-autoloader
```

Upload the `vendor/` folder with everything else. Afterwards, restore your dev
tools locally:

```bash
composer install
```

> **`vendor/` is not optional.** PHPMailer loads through its autoloader, so a
> missing `vendor/` kills every email in the system without any visible error.

### 3. Upload

```
public_html/            ← contents of build/  (index.html, static/, .htaccess)
public_html/backend/    ← the backend/ folder, unbuilt
public_html/vendor/     ← from step 2
```

Zip the folders, upload one zip, extract in cPanel File Manager. Far faster than
FTP over thousands of small files.

### 4. Create the database and import

In cPanel: **MySQL Databases** → create a database and a user, and grant the user
**All Privileges** on it. Note the names — shared hosts prefix them with your
account, e.g. `guibone_monitoring`.

Then **phpMyAdmin** → select the database → **Import** → `database/monitoring.sql`.

> **Decide about the sample data first.** The dump carries the reference data the
> app needs (roles, statuses, permissions, document types, services) *and* about
> **17 user accounts and 12 clients** from development. Importing as-is puts
> those live, with whatever passwords you set while building.
>
> Safest: import everything, sign in as your admin, then delete the sample
> clients and users through the UI before handing the system over. Do not skip
> the reference tables — the app will not work without them.

### 5. Set the backend environment

Copy `backend/.htaccess.example` to `backend/.htaccess` **on the server** and
fill in:

```apache
SetEnv DB_HOST localhost
SetEnv DB_NAME your_cpanel_dbname
SetEnv DB_USER your_cpanel_dbuser
SetEnv DB_PASS your_real_password
SetEnv ALLOWED_ORIGINS https://yourdomain.com
```

`APP_TIMEZONE` defaults to `Asia/Manila` and needs no entry unless you want a
different one.

This file lives in `backend/`, not the web root, because `npm run build`
regenerates the web-root `.htaccess` and would wipe credentials put there.

> **The PHP-FPM trap:** on some hosts `SetEnv` reaches `$_SERVER` but not
> `getenv()`, and the app then falls back to `root` with no password and reports
> the database as unreachable. Verify with a temporary file:
> ```php
> <?php var_dump(getenv('DB_NAME'), getenv('ALLOWED_ORIGINS'));
> ```
> If they come back `false`, use your host's environment-variable panel instead
> of `SetEnv`. Delete the file afterwards.

### 6. Permissions

`backend/uploads/` and `backend/data/` must be writable by PHP — `755` is
usually right, `775` if the host runs PHP as a different user.

`backend/data/jwt_secret.php` is generated on first run and **signs every
login**. If it disappears, everyone is logged out. Confirm it exists after your
first sign-in and that it is inside a backup.

### 7. SSL, then force HTTPS

In cPanel: **SSL/TLS Status** → **Run AutoSSL** (Let's Encrypt, free). Wait for
the certificate, then confirm `https://yourdomain.com` loads.

**Only then** uncomment the HTTPS redirect block at the top of the web-root
`.htaccess`. Doing it before the certificate exists makes the site unreachable —
every request redirects to an address that cannot yet be served.

Getting HTTPS working is also what makes the session and JWT cookies carry their
`Secure` flag; the code sets it from the request automatically, including behind
a Cloudflare-style proxy.

### 8. Email

Sign in as admin → **System Configuration** → SMTP:

- Host `smtp.gmail.com`, port `587`
- Username: the Gmail address
- Password: a Google **App Password**, not the account password
  (Google Account → Security → 2-Step Verification → App passwords)
- Set a **support email** you actually read — it becomes the Reply-To and the
  `List-Unsubscribe` target on every message

Then press **Send Test Email** on that page and confirm it arrives.

---

## Verify the deploy

```bash
curl -I https://yourdomain.com/admin/client-reports        # 200, not 404
curl -i  https://yourdomain.com/backend/api/client_list.php # 401 JSON, not HTML
curl -I  https://yourdomain.com/backend/uploads/            # 403
```

Each one catches a specific failure:

1. **404** means the SPA rewrite did not deploy — every deep link and refresh
   breaks.
2. **HTML instead of JSON** means `/backend/` is being swallowed by that same
   rewrite, and the app will report the backend and database as down while both
   are fine.
3. **Anything but 403** means `.htaccess` is being ignored and **every uploaded
   client document is publicly downloadable**. Stop and fix this before putting
   real client data in.

Then in the browser: sign in, upload a document to a test client, and check the
notification appears and the email arrives.

---

## Troubleshooting

| Symptom | Cause |
|---|---|
| Blank page | `homepage` in `package.json` does not match where you deployed |
| 404 on refresh, works from the menu | Web-root `.htaccess` missing — it comes from `build/`, not the repo root |
| "Backend unreachable", API returns HTML | The `RewriteRule ^backend/ - [L]` line is missing or not first |
| Database unreachable, credentials look right | The `getenv()` trap in step 5 |
| No emails at all | `vendor/` missing, or port 587 blocked |
| Emails arrive in spam | Support email not set, or you switched to a custom sending domain without adding SPF/DKIM/DMARC |
| Timestamps hours off | `SET time_zone` was rejected — check the error log, see `backend/timezone.php` |
| Logged out constantly | `backend/data/jwt_secret.php` is not persisting |

---

## Later, when it matters

- **Custom sending domain.** Sending as `noreply@yourdomain.com` looks better
  than a personal Gmail. Add the mailbox, set it as the SMTP user, and **add the
  SPF, DKIM and DMARC records before switching** — a fresh domain without them
  delivers *worse* than the Gmail address you have now. No code change: the app
  requires the From address to be the account it authenticates as.
- **Backups.** cPanel's scheduled backup covers files and database. The pieces
  that hurt to lose are `backend/uploads/`, `backend/data/jwt_secret.php`, and
  the database.
- **Gmail's sending cap** is roughly 500/day on a free account. If reminders and
  document notices start bouncing, move to Brevo or Mailgun.
