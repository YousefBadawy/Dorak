import Anthropic from '@anthropic-ai/sdk';
import { classify, type Intent } from '@dorak/core';

const INTENTS: Intent[] = ['arrived', 'coming', 'late', 'pushBack', 'cancel', 'status', 'book', 'greeting', 'unknown'];

let client: Anthropic | null | undefined;
/** The Claude client, or null without ANTHROPIC_API_KEY (the app then runs on its rules alone). */
export const anthropic = (): Anthropic | null => {
  if (client === undefined) client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
  return client;
};

const SYSTEM =
  'You label WhatsApp messages sent to a doctor\'s clinic in Egypt (Egyptian Arabic or English). ' +
  `Answer with exactly one word from: ${INTENTS.join(', ')}. ` +
  'arrived = at the clinic now; coming = on the way; late = will be late; pushBack = wants a later turn; ' +
  'cancel = will not come; status = asks about their turn or wait; book = wants an appointment.';

/** Groq's OpenAI-compatible chat API: the label from a fast model, or throws (the caller falls back). */
const groqLabel = async (text: string): Promise<string> => {
  // Groq's small Llama is gone; gpt-oss spends 10 tokens thinking and answers nothing. Qwen with thinking off
  // labelled Egyptian Arabic and English test messages right in about 0.3 s (December 2026).
  const model = process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      max_tokens: 10,
      temperature: 0,
      ...(model.startsWith('qwen/') ? { reasoning_effort: 'none' } : {}),
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: text.slice(0, 500) }],
    }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  return data.choices?.[0]?.message?.content?.trim() ?? '';
};

/**
 * Understand a patient's WhatsApp message. Rules handle almost everything; when they give up, a small
 * model picks one of the fixed intents: Claude with ANTHROPIC_API_KEY, else Groq with GROQ_API_KEY.
 * The model never writes replies to patients — it only labels the message, so the clinic stays in
 * control of every word sent (and the bot stays a booking assistant, as WhatsApp's policy requires).
 */
export const understand = async (text: string): Promise<Intent> => {
  const ruled = classify(text);
  const ai = anthropic();
  const groq = !ai && !!process.env.GROQ_API_KEY;
  if (ruled !== 'unknown' || (!ai && !groq) || !text.trim()) return ruled;
  try {
    let word: string;
    if (ai) {
      const res = await ai.messages.create(
        {
          model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
          // Haiku 5.5 thinks before it answers and that counts here: a cap sized for one word would cut the answer off
          max_tokens: 1024,
          output_config: { effort: 'low' },
          system: SYSTEM,
          messages: [{ role: 'user', content: text.slice(0, 500) }],
        },
        { timeout: 4000, maxRetries: 0 }, // the webhook must answer fast; a slow label falls back to the rules
      );
      word = res.content.find((b) => b.type === 'text')?.text.trim() ?? '';
    } else {
      word = await groqLabel(text);
    }
    return (INTENTS.find((i) => i.toLowerCase() === word.toLowerCase()) ?? 'unknown');
  } catch {
    return 'unknown'; // any API failure (key, limit, network, timeout): the rules' answer stands
  }
};
