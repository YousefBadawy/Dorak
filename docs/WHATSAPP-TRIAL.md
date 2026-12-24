# WhatsApp trial on OpenWA

While Meta verifies the business for the official WhatsApp Cloud API, Dorak can run a short pilot
through [OpenWA](https://github.com/rmyndharis/OpenWA), a free gateway you host yourself.

> **Read this first.** OpenWA works by linking a normal WhatsApp account, the same way WhatsApp Web
> does. That is against WhatsApp's terms and **the number can be banned at any time**, without
> warning. So:
> - Use a **spare SIM** bought for the trial, never the clinic's real number or your own.
> - Keep the trial small (one clinic, patients you know) and short.
> - Move to the Cloud API (`WA_PROVIDER=cloud`) as soon as Meta approves the business.
>
> Production refuses to start with OpenWA unless you set `ALLOW_UNOFFICIAL_WHATSAPP=true`, so it
> can't be switched on by accident.

## How it differs from the Cloud API

| | Cloud API | OpenWA trial |
|---|---|---|
| Buttons | Real WhatsApp buttons | A numbered list: patients reply `1`, `١` or `1️⃣` (typing the option also works) |
| Login codes | Authentication template with a copy button | A plain message with the code |
| Messages outside 24 hours | Needs an approved template | Sent as normal text |
| Cost | Meta's per-message prices | Free (you pay for the server) |
| Risk | None | Number can be banned, and the gateway can break when WhatsApp updates |

**Known limits:**
- **The first message to someone new is sometimes dropped by WhatsApp.** OpenWA still reports
  success. If a trial patient signs in to the app before ever writing to the number, the login code
  may not arrive. Ask trial patients to send "hi" to the clinic number first.
- **Hidden senders.** WhatsApp sometimes hides a sender's phone behind a privacy id (`@lid`). Dorak
  needs the phone, so set `RESOLVE_LID_TO_PHONE=true` in OpenWA. A message OpenWA still can't map
  is skipped, and the API log says so.
- **Menus are kept in memory.** After an API restart, a bare `1` sent in reply to an old menu goes
  to the assistant as plain text, and it answers with fresh options.
- **One API instance only**, as everywhere else in Dorak.

## Setup

### 1. Run OpenWA

On your own PC, `docker compose -f docker-compose.openwa.yml up -d` starts it with the settings below
(dashboard on `http://localhost:2785`, data in the Docker volume `openwa-data`).

On a server, follow OpenWA's own quick start or production guide (Docker). Set these in its `.env`:

```
RESOLVE_LID_TO_PHONE=true
```

If OpenWA must reach Dorak by an internal name (for example both on one Docker network, or Dorak
on your PC during testing), allow that host, because OpenWA blocks internal addresses by default:

```
SSRF_ALLOWED_HOSTS=api                     # same Docker network as Dorak's "api" service
# SSRF_ALLOWED_HOSTS=host.docker.internal  # Dorak running on your PC (npm run dev)
```

With a public HTTPS URL for Dorak (the normal production setup), you don't need this.

### 2. Link the spare SIM

1. Open the OpenWA dashboard (`http://<server>:2785`) and create an **operator** API key.
2. Create a session and scan its QR code with WhatsApp on the spare phone
   (WhatsApp → Settings → Linked devices → Link a device).
3. Copy the **session id**.

One session is Dorak's own number (login codes). For the trial this can be the same session the
clinic uses.

### 3. Point OpenWA's webhook at Dorak

Pick a random secret (16+ characters) and register the webhook. In PowerShell:

```powershell
$secret = [Convert]::ToBase64String((1..32 | % { Get-Random -Max 256 }))
$body = @{
  url    = 'https://your-domain/webhooks/openwa'   # or http://host.docker.internal:8787/webhooks/openwa when testing locally
  events = @('message.received')
  secret = $secret
} | ConvertTo-Json
Invoke-RestMethod -Method Post "http://<server>:2785/api/sessions/<session id>/webhooks" `
  -Headers @{ 'X-API-Key' = '<operator key>' } -ContentType 'application/json' -Body $body
$secret   # put this in OPENWA_WEBHOOK_SECRET
```

### 4. Configure Dorak

In `.env` (Docker) or `apps/api/.env` (local):

```
WA_PROVIDER=openwa
ALLOW_UNOFFICIAL_WHATSAPP=true        # production only
OPENWA_URL=http://openwa:2785         # the gateway's root URL, no /api
OPENWA_API_KEY=<operator key>
OPENWA_SESSION_ID=<session id>
OPENWA_WEBHOOK_SECRET=<the secret from step 3>
OPENWA_ALLOW_TO=+2010XXXXXXXX,+2011XXXXXXXX   # the trial patients and staff
```

**`OPENWA_ALLOW_TO` matters, especially on a number that is also someone's personal WhatsApp.**
Messages from anyone not on it are ignored (friends and family never get bot replies), and
nothing is sent to them. Outside production it always applies, with `ADMIN_PHONES` added. That
way the demo patients and test numbers in development never message real people.

Restart the API. The log says `WhatsApp: openwa` and prints a trial warning.

### 5. Connect the clinic

Admin console → the clinic → **WhatsApp number ID** → paste the **session id** → Save. Messages
arriving on that session now go to that clinic, and its notices go out from it.

### 6. Check it

- `https://your-domain/api/health` shows `"whatsapp":"openwa"`.
- From another phone, send `عايز احجز` to the spare number. The assistant should ask for a name,
  then offer numbered reasons and times.

## Moving to the Cloud API

1. Set `WA_PROVIDER=cloud` and fill in the `WA_*` settings (see `docs/RELEASE.md`).
2. In the admin console, replace each clinic's session id with its Meta **phone number id**.
3. Remove the `OPENWA_*` settings and `ALLOW_UNOFFICIAL_WHATSAPP`, then unlink the spare phone in
   WhatsApp → Linked devices.

Patients, bookings and history are keyed by phone number, so nothing else changes. Patients do
need to message the new official number, since it is a different number.

## Privacy

Messages go through WhatsApp as they would with the Cloud API, plus your own OpenWA server. Host
OpenWA on the same server as Dorak (or one you control equally), keep its dashboard off the public
internet, and treat its database as patient data: it stores message history.
