import Anthropic from '@anthropic-ai/sdk';
import { classify, type Intent } from '@dorak/core';

const INTENTS: Intent[] = ['arrived', 'coming', 'late', 'pushBack', 'cancel', 'status', 'book', 'greeting', 'unknown'];

let client: Anthropic | null | undefined;
/** The Claude client, or null without ANTHROPIC_API_KEY (the app then runs on its rules alone). */
export const anthropic = (): Anthropic | null => {
  if (client === undefined) client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
  return client;
};

/**
 * Understand a patient's WhatsApp message. Rules handle almost everything; when they give up
 * and ANTHROPIC_API_KEY is set, a small model picks one of the fixed intents. The model never
 * writes replies to patients — it only labels the message, so the clinic stays in control of
 * every word sent (and the bot stays a booking assistant, as WhatsApp's policy requires).
 */
export const understand = async (text: string): Promise<Intent> => {
  const ruled = classify(text);
  const ai = anthropic();
  if (ruled !== 'unknown' || !ai || !text.trim()) return ruled;
  try {
    const res = await ai.messages.create(
      {
        model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
        // Haiku 5.5 thinks before it answers and that counts here: a cap sized for one word would cut the answer off
        max_tokens: 1024,
        output_config: { effort: 'low' },
        system:
          'You label WhatsApp messages sent to a doctor\'s clinic in Egypt (Egyptian Arabic or English). ' +
          `Answer with exactly one word from: ${INTENTS.join(', ')}. ` +
          'arrived = at the clinic now; coming = on the way; late = will be late; pushBack = wants a later turn; ' +
          'cancel = will not come; status = asks about their turn or wait; book = wants an appointment.',
        messages: [{ role: 'user', content: text.slice(0, 500) }],
      },
      { timeout: 4000, maxRetries: 0 }, // the webhook must answer fast; a slow label falls back to the rules
    );
    const word = res.content.find((b) => b.type === 'text')?.text.trim() ?? '';
    return (INTENTS.find((i) => i.toLowerCase() === word.toLowerCase()) ?? 'unknown');
  } catch {
    return 'unknown'; // any API failure (key, limit, network, timeout): the rules' answer stands
  }
};
