import { classify, type Intent } from '@dorak/core';

const INTENTS: Intent[] = ['arrived', 'coming', 'late', 'pushBack', 'cancel', 'status', 'book', 'greeting', 'unknown'];

/**
 * Understand a patient's WhatsApp message. Rules handle almost everything; when they give up
 * and ANTHROPIC_API_KEY is set, a small model picks one of the fixed intents. The model never
 * writes replies to patients — it only labels the message, so the clinic stays in control of
 * every word sent (and the bot stays a booking assistant, as WhatsApp's policy requires).
 */
export const understand = async (text: string): Promise<Intent> => {
  const ruled = classify(text);
  const key = process.env.ANTHROPIC_API_KEY;
  if (ruled !== 'unknown' || !key || !text.trim()) return ruled;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
        max_tokens: 10,
        system:
          'You label WhatsApp messages sent to a doctor\'s clinic in Egypt (Egyptian Arabic or English). ' +
          `Answer with exactly one word from: ${INTENTS.join(', ')}. ` +
          'arrived = at the clinic now; coming = on the way; late = will be late; pushBack = wants a later turn; ' +
          'cancel = will not come; status = asks about their turn or wait; book = wants an appointment.',
        messages: [{ role: 'user', content: text.slice(0, 500) }],
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return 'unknown';
    const data = (await res.json()) as { content?: { text?: string }[] };
    const word = (data.content?.[0]?.text ?? '').trim();
    return (INTENTS.find((i) => i.toLowerCase() === word.toLowerCase()) ?? 'unknown');
  } catch {
    return 'unknown';
  }
};
