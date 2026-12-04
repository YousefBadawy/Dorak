# Connect Dorak to WhatsApp (Meta's official Cloud API)

This follows Meta's "WhatsApp Cloud API Get Started" guide, with what Dorak needs at each step. The steps in your
Meta account (1 to 5) are yours; `scripts/whatsapp-setup.ps1` does the rest on your computer. For the unofficial
trial gateway instead, see `WHATSAPP-TRIAL.md`.

## In your Meta account

1. **Create the app.** developers.facebook.com → My apps → Create app → use case **Connect with customers through
   WhatsApp** → choose or create your business portfolio → Create app.
2. **API Setup** (Customize use case → Connect on WhatsApp → API Setup): connect or create the WhatsApp (Messaging)
   account. Under **From**, use Meta's free test number for now, or add Dorak's real number. Copy the
   **Phone number ID** (the long number under it, not the phone number itself).
3. **Test recipients.** While the test number is used, Meta only delivers to numbers you add under
   **To → Manage phone number list**. Add your own WhatsApp number.
4. **App secret.** App settings → Basic → App secret → Show. Dorak uses it to reject webhook calls that aren't from Meta.
5. **Permanent token.** business.facebook.com → Business settings → Users → System users → Add (Admin) →
   Assign assets: your app (*Manage app*) and your WhatsApp account (*Manage WhatsApp Business accounts*) →
   Generate token with `business_management`, `whatsapp_business_messaging`, `whatsapp_business_management`.
   Don't use the temporary token on the API Setup page: it expires within a day.

## On this computer

6. Run, from the repo folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\whatsapp-setup.ps1 -SendTest
   ```

   It asks for the phone number ID, the token and the app secret (typed hidden), and your own number. It checks them
   with Meta, saves them to `apps/api/.env` (never committed), makes a webhook verify token, adds your number to
   `ADMIN_PHONES` (outside production Dorak only messages admins and `OPENWA_ALLOW_TO`), and with `-SendTest` sends
   Meta's `hello_world` message to your phone. **Reply to it** on WhatsApp: that opens the 24-hour window.
7. Start Dorak (`npm run dev`). The API log now says `WhatsApp: cloud`.
8. **Public address for Meta's webhook.** Meta can only call https. For a laptop test, in a second window:

   ```powershell
   cloudflared tunnel --url http://localhost:8787
   ```

   It prints a `https://….trycloudflare.com` address that lasts while the window is open (a new one each time).
   On a server, use its own https address instead.

## Back in Meta

9. WhatsApp → **Configuration → Webhook → Edit**: Callback URL `https://<that address>/webhooks/whatsapp`, Verify
   token = the one the script printed (`WA_VERIFY_TOKEN` in `apps/api/.env`). Verify and save, then **Subscribe** to
   the `messages` field.
10. **Point a clinic at the number.** Sign in to Dorak as an admin → the clinic → *WhatsApp phone number ID* → the
    same phone number ID → Save. Messages to a number no clinic owns are logged and ignored.
11. **Templates** (WhatsApp Manager → Message templates): submit `dorak_update` and `dorak_login` as listed in
    `ACCOUNTS.md`. Until they are approved, Dorak can only answer people who wrote in the last 24 hours, and sign-in
    codes fall back to SMS (or the on-screen code in development).

## Check it

Send "book" from your phone to the number. The API log shows the message, the clinic's desk sees the booking flow,
and the reply arrives on WhatsApp. If nothing arrives:

| Symptom | Likely cause |
|---|---|
| Meta says the callback URL couldn't be verified | Dorak or the tunnel isn't running, or the verify token differs from `WA_VERIFY_TOKEN` |
| Log: `bad_signature` | `WA_APP_SECRET` is from another app |
| Log: `to unknown number` | Step 10: no clinic has this phone number ID |
| Log: `not an allowed test number` | Outside production only `ADMIN_PHONES` and `OPENWA_ALLOW_TO` get messages |
| Log: `WhatsApp 401` | The token expired (a temporary one) or lacks the three permissions |
| Log: `message without a phone number` | The sender hides their number behind a WhatsApp username; Dorak needs a phone number to book |

## Going live

Business verification (Business settings → Security center) lifts the test-number limits; it takes 2 days to 2 weeks.
Then add Dorak's real number and each clinic's number under API Setup, put the same values in the server's settings
(`WA_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_APP_SECRET`, `WA_VERIFY_TOKEN`), and set each clinic's phone number ID on the
admin screen. In production every patient can get messages; `OPENWA_ALLOW_TO` limits that only if you set it.
