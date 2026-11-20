/**
 * SMS fallback for login codes. Twilio is wired in; any provider with an HTTP API fits the same
 * one-function interface (Vonage, a local Egyptian aggregator, …).
 */
export interface Sms {
  name: string;
  send: (phone: string, text: string) => Promise<void>;
}

export const consoleSms = (log: (line: string) => void = console.log): Sms => ({
  name: 'console',
  send: async (phone, text) => log(`[sms:console] → ${phone}: ${text}`),
});

export const twilioSms = (o: { sid: string; token: string; from: string }): Sms => ({
  name: 'twilio',
  send: async (phone, text) => {
    const form = new URLSearchParams({ To: phone, Body: text });
    // A Messaging Service SID starts with "MG"; otherwise it is a sender number.
    form.set(o.from.startsWith('MG') ? 'MessagingServiceSid' : 'From', o.from);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${o.sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${o.sid}:${o.token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 300)}`);
  },
});
