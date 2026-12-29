import Anthropic from '@anthropic-ai/sdk';
import { classify, REASONS, type Intent, type Reason, type VisitSize } from '@dorak/core';

const INTENTS: Intent[] = ['human', 'arrived', 'coming', 'late', 'pushBack', 'cancel', 'status', 'book', 'greeting', 'unknown'];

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
  'cancel = will not come; status = asks about their turn or wait; book = wants an appointment; human = wants to talk to the secretary or a real person.';

/** Groq's OpenAI-compatible chat API: the label from a fast model, or throws (the caller falls back). */
const groqLabel = async (system: string, text: string): Promise<string> => {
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
      messages: [{ role: 'system', content: system }, { role: 'user', content: text.slice(0, 500) }],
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
export const understand = async (text: string, rules = ''): Promise<Intent> => {
  const ruled = classify(text);
  if (ruled !== 'unknown' || !text.trim()) return ruled;
  return (await pickWord(intentSystem(rules), text, INTENTS)) ?? 'unknown';
};

/** The labeler's instructions with the admins' rule book (rulebook.ts) for context; the answer is still one word. */
export const intentSystem = (rules = '') =>
  rules ? `${SYSTEM}\n\n${rules}\n\nWhatever the rules say, answer with exactly one word from the list.` : SYSTEM;

/**
 * One word from `words` for `text`, from Claude with ANTHROPIC_API_KEY, else Groq with GROQ_API_KEY; null with
 * neither key, on an answer outside the list, or on any API failure (key, limit, network, timeout).
 */
const pickWord = async <W extends string>(system: string, text: string, words: readonly W[]): Promise<W | null> => {
  const ai = anthropic();
  if (!ai && !process.env.GROQ_API_KEY) return null;
  try {
    let word: string;
    if (ai) {
      const res = await ai.messages.create(
        {
          model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
          // Haiku 5.5 thinks before it answers and that counts here: a cap sized for one word would cut the answer off
          max_tokens: 1024,
          output_config: { effort: 'low' },
          system,
          messages: [{ role: 'user', content: text.slice(0, 500) }],
        },
        { timeout: 4000, maxRetries: 0 }, // someone is waiting (a webhook, a booking); a slow label falls back to the rules
      );
      word = res.content.find((b) => b.type === 'text')?.text.trim() ?? '';
    } else {
      word = await groqLabel(system, text);
    }
    return words.find((w) => w.toLowerCase() === word.toLowerCase().replace(/[^a-z]/g, '')) ?? null;
  } catch {
    return null;
  }
};

const SIZES: VisitSize[] = ['quick', 'usual', 'long', 'extra'];
const SIZE_SYSTEM =
  'A patient in Egypt booked a doctor visit and wrote what is wrong (Egyptian Arabic or English). ' +
  'Judge how long the doctor will likely need compared with a typical visit of that type, from how many problems ' +
  'there are, how long they have lasted and how much there is to examine or explain. ' +
  `Answer with exactly one word from: ${SIZES.join(', ')}. ` +
  'quick = one small thing (a single result, a prescription renewal); usual = a typical visit; ' +
  'long = several problems or a complicated story; extra = many problems, long-standing or needing a full examination.';

/** Whose problem, what was written and its visit size: the same note is not sent twice (the preview, then the booking). */
const sized = new Map<string, VisitSize>();

/** The AI's visit size for a patient's note, or null (no key, no answer): the caller then uses `sizeByRules`. */
export type SizeVisit = (note: string, reason: Reason, specialty: string) => Promise<VisitSize | null>;
export const modelSize: SizeVisit = async (note, reason, specialty) => {
  const key = `${reason}|${specialty}|${note}`;
  const known = sized.get(key);
  if (known) return known;
  const size = await pickWord(SIZE_SYSTEM, `Doctor: ${specialty}. Visit type: ${REASONS[reason].label}. The patient wrote: ${note}`, SIZES);
  if (size) {
    if (sized.size >= 500) sized.delete(sized.keys().next().value!); // the oldest goes first
    sized.set(key, size);
  }
  return size;
};
