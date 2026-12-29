# Accounts checklist

Everything Dorak needs from the outside world. Each row says what it costs, how long it usually takes, and where
the result goes. Start the slow ones (marked ⏳) first. They take days to weeks and block the store launch.

Prices are as of late 2026 and change; check each site.

| # | Account | Cost | Lead time | What you get | Where it goes |
|---|---|---|---|---|---|
| 1 | **Company registration + D-U-N-S number** ⏳ | Free (D-U-N-S via Apple/Dun & Bradstreet) | 1–4 weeks | Legal entity name, D-U-N-S | Store accounts as an organisation; `[COMPANY LEGAL NAME]` in `apps/web/src/surfaces/Legal.tsx` |
| 2 | **Domain** (e.g. `dorak.app`) | ~$15–25/yr | Minutes | `your-domain`, `api.your-domain` | DNS → your server; `CORS_ORIGINS`; `VITE_API_URL`; store listing URLs |
| 3 | **Email** (support@, privacy@) | Free–$6/user/mo | Minutes | Contact addresses | Legal pages, store listings |
| 4 | **Hosting**: a VPS or cloud VM + managed PostgreSQL | ~$10–60/mo to start | Hours | Server IP, `DATABASE_URL` | `docker compose` or your platform; see RELEASE.md |
| 5 | **Meta Business Manager + WhatsApp Business Platform** ⏳ | Free account; per-conversation fees (utility and authentication conversations are billed per message in Egypt) | Business verification 2 days–2 weeks | App ID, **app secret**, permanent **system-user token**, a **phone number ID** for Dorak plus one per clinic, approved templates | `WA_TOKEN`, `WA_APP_SECRET`, `WA_PHONE_NUMBER_ID`, `WA_VERIFY_TOKEN`; each clinic's number ID in the admin console |
| 6 | **SMS provider** (Twilio, Vonage, or a local Egyptian aggregator) ⏳ | Pay per SMS (~$0.05–0.20 to Egypt) | Sender ID registration for Egypt can take 1–3 weeks | Account SID, token, sender | `SMS_PROVIDER=twilio`, `TWILIO_*` |
| 7 | **Firebase project** (for push) | Free | Minutes | `google-services.json` (Android), service-account key JSON | `apps/web/android/app/google-services.json`; `FCM_SERVICE_ACCOUNT_JSON`; `VITE_PUSH=on` |
| 8 | **Google Play Console** ⏳ | $25 once | Identity verification 1–7 days. New **personal** accounts must run a closed test with 12 testers for 14 days before production; **organisation** accounts skip this. Use an organisation account | Developer account | Upload the `.aab`; fill in docs/store/google-play.md |
| 9 | **Apple Developer Program** ⏳ | $99/yr | Organisation enrolment 1–2 weeks (needs D-U-N-S) | Team ID, certificates, App Store Connect | Xcode signing; docs/store/apple.md |
| 10 | **A Mac with Xcode** (or a cloud Mac / CI such as Codemagic) | Own Mac, or ~$0–100/mo for cloud | — | iOS builds | RELEASE.md → iOS |
| 11 | **Anthropic API key** (optional) | Pay per use: tiny for unclear WhatsApp messages; the health assistant costs per message (our estimate: 1 to 3 US cents each on the default model, far less on `claude-haiku-5-5`). Set a monthly spend limit in the Anthropic console | Minutes | `ANTHROPIC_API_KEY`, `ASSISTANT_MODEL` | apps/api env. Without it the assistant answers from its built-in safety rules only |
| 12 | **Lawyer review** ⏳ | Varies | 1–3 weeks | Approved privacy policy and terms; advice on the Personal Data Protection Law (151/2020) licence and on hosting health data outside Egypt | Replace placeholders in `Legal.tsx` |

## Secrets you generate yourself

| Secret | How | Where |
|---|---|---|
| `JWT_SECRET` | 48 random bytes, base64 (see below) | API env |
| `OTP_PEPPER` | Another 48 random bytes, different from `JWT_SECRET` | API env. Changing it invalidates codes in flight and signs everyone out |
| `POSTGRES_PASSWORD` | Random | `.env` next to docker-compose.yml |
| `WA_VERIFY_TOKEN` | Any random string | API env and Meta webhook settings |
| Android upload key | `keytool` (see `apps/web/android/keystore.properties.example`) | Keep the `.jks` file and passwords in a password manager **and** an offline backup. Losing them blocks app updates until Google resets the upload key |
| `REVIEW_PHONE` / `REVIEW_CODE` | A number you control + 6 digits | API env, and the review notes in both stores |

PowerShell, for a random secret:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

## WhatsApp templates to submit

Easiest: Dorak **Admin → WhatsApp templates → Send missing ones to Meta** (English). By hand: Meta Business Manager → WhatsApp Manager → Message templates.

| Name | Category | Language | Body |
|---|---|---|---|
| `dorak_login` | Authentication | en, ar | Use Meta's authentication template with the **Copy code** button. Body: *{{1}} is your verification code.* Expiry: 5 minutes |
| `dorak_update` | Utility | en (add ar as `dorak_update` with language ar and set `WA_TEMPLATE_LANG`) | *Update from your clinic: {{1}}* |

`dorak_update` carries clinic messages when the patient hasn't written in the last 24 hours (Meta's rule). Inside the
24-hour window the assistant sends normal messages and buttons.
