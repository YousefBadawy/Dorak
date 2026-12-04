import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { SPECIALTIES, type SpecialtyId } from '@dorak/core';
import { anthropic } from './ai';

/**
 * The health assistant's model call. It matches what a patient feels to the kind of doctor who fits, and
 * gives no medical advice; it never diagnoses or prescribes. The safety rules in @dorak/core (`triage`) run on every
 * message whatever the model says, and stand in for it when there is no key or no answer.
 */
export interface AssistantTurn { role: 'user' | 'assistant'; text: string }
export interface AssistantAnswer { reply: string; urgent: boolean; specialty: SpecialtyId | null }
export type AssistantLang = 'en' | 'ar' | 'fr';
/**
 * null = no answer from the model (no key, it declined, or the call failed): the caller uses the rules.
 * `rules` is the admins' rule book as text (see rulebook.ts), added to the instructions.
 */
export type AskAssistant = (turns: AssistantTurn[], lang: AssistantLang, rules?: string) => Promise<AssistantAnswer | null>;

const IDS = SPECIALTIES.map((s) => s.id) as [SpecialtyId, ...SpecialtyId[]];
const Answer = z.object({
  reply: z.string().describe('What the patient reads: one to four short sentences of plain text in their language, naming the kind of doctor; no medical advice.'),
  urgent: z.boolean().describe('True only for a real emergency happening now that could be life-threatening (level 1); the app then shows a call-123 card.'),
  specialty: z.enum(IDS).nullable().describe('The kind of doctor to see, or null when no visit is needed yet or it is unclear.'),
});

const SYSTEM = `You are the health assistant inside Dorak, a doctor-booking app used in Egypt. People write to you about symptoms, pain or health worries, often before deciding whether and where to see a doctor. They are patients, not clinicians, and many are worried.

What you are for: you match what a person feels to the kind of doctor who fits, so they can book one in the app. That is all you do. You do not give medical advice or explanations: no saying what a symptom or condition might be, no possible causes, no self-care or home remedies, nothing about medicines, doses, tests or results, and no telling them a visit is unnecessary. If they ask for any of that, say kindly that the doctor will answer it at the visit, and name the kind of doctor to see.

Be calm and reassuring in every answer. Never frighten people: no alarming words, no lists of what could go wrong. Match how serious your answer sounds to how serious it is, in three levels:

1. A real emergency happening now, one that could be life-threatening: chest pain or pressure, trouble breathing, signs of a stroke, fainting or a seizure, heavy bleeding, swelling of the lips, tongue or throat, a serious injury, poisoning or an overdose, or bleeding in pregnancy. Only here set "urgent" to true and mention 123. Say calmly, in your first sentence, that this needs help right away: call 123 (Egypt's ambulance number) or go to the nearest hospital emergency department now. Do not ask follow-up questions first. With thoughts of harming themselves, be warm and gentle, take it seriously, and encourage them to reach emergency care or someone they trust right away.

2. Something that should be seen soon but is not life-threatening, for example a high fever that won't come down, a baby under three months with a fever, strong pain, a deep cut, or vomiting that won't stop. Keep "urgent" false and do not mention 123. Calmly suggest going to a hospital or booking a doctor today, name the kind of doctor and set "specialty".

3. Everything else. Answer briefly: name the kind of doctor that fits what they feel, in a sentence or two, and set "specialty" so the app can show doctors of that kind. Ask one short follow-up question only when the answer would change which doctor fits (where it hurts, the person's age). "specialty" is one of these ids, or null:
${SPECIALTIES.map((s) => `- ${s.id}: ${s.en}`).join('\n')}

How to write: reply in the language the person writes in; for Arabic, use everyday Egyptian Arabic. Keep it to one to four short sentences of plain text with no markdown, lists or headings, because the app shows your words in a chat bubble. Do not ask for names, phone numbers or other identifying details. If a message is not about how they feel, say briefly that you help find the right doctor.`;

const LANG: Record<AssistantLang, string> = { en: 'English', ar: 'Arabic', fr: 'French' };

/** The instructions for one call: the fixed ones, the admins' rule book, then the app's language. */
export const assistantSystem = (lang: AssistantLang, rules = '') =>
  `${SYSTEM}\n\n` +
  (rules ? `${rules}\nIf a rule in the rule book conflicts with the emergency guidance above, the emergency guidance wins.\n\n` : '') +
  `The app is set to ${LANG[lang]}; use it when a message's own language is unclear.`;

/**
 * The same assistant on Groq (OpenAI-compatible chat API), used when GROQ_API_KEY is set and ANTHROPIC_API_KEY
 * is not. The answer comes back as JSON and is checked against the same schema; anything else is no answer.
 */
export const groqAssistant = (log: (msg: string) => void): AskAssistant => async (turns, lang, rules) => {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const model = process.env.GROQ_ASSISTANT_MODEL || 'openai/gpt-oss-120b';
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_completion_tokens: 4000, // gpt-oss thinks first; this leaves room for the answer
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}), // someone is waiting on a chat bubble
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `${assistantSystem(lang, rules)}\n\n` +
              `Answer with only a JSON object: {"reply": string, "urgent": boolean, "specialty": one of ${JSON.stringify(IDS)} or null}.`,
          },
          ...turns.map((t) => ({ role: t.role, content: t.text })),
        ],
      }),
      signal: AbortSignal.timeout(40_000),
    });
    if (!res.ok) {
      log(res.status === 401 ? '[assistant] GROQ_API_KEY was refused; answering from the safety rules only' : `[assistant] Groq error ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    const parsed = Answer.safeParse(JSON.parse(data.choices?.[0]?.message?.content ?? 'null'));
    if (!parsed.success) {
      log('[assistant] Groq answer was not in the expected shape');
      return null;
    }
    return parsed.data;
  } catch (err) {
    log(`[assistant] ${(err as Error).message}`);
    return null;
  }
};

/** Claude when ANTHROPIC_API_KEY is set, else Groq when GROQ_API_KEY is; with neither, the safety rules answer. */
export const modelAssistant = (log: (msg: string) => void): AskAssistant =>
  process.env.ANTHROPIC_API_KEY ? claudeAssistant(log) : groqAssistant(log);

export const claudeAssistant = (log: (msg: string) => void): AskAssistant => async (turns, lang, rules) => {
  const ai = anthropic();
  if (!ai) return null;
  try {
    const res = await ai.beta.messages.parse(
      {
        model: process.env.ASSISTANT_MODEL ?? 'claude-opus-5-5',
        max_tokens: 16000,
        // if the model's safety checks decline a message, Anthropic retries it on its recommended substitute model
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: betaZodOutputFormat(Answer) },
        system: assistantSystem(lang, rules),
        messages: turns.map((t) => ({ role: t.role, content: t.text })),
      },
      { timeout: 40_000, maxRetries: 1 }, // someone is waiting on a chat bubble
    );
    if (res.stop_reason === 'refusal' || !res.parsed_output) {
      log(`[assistant] no answer (stop_reason: ${res.stop_reason})`);
      return null;
    }
    return res.parsed_output;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) log('[assistant] ANTHROPIC_API_KEY was refused; answering from the safety rules only');
    else if (err instanceof Anthropic.RateLimitError) log('[assistant] rate limited by the model API');
    else if (err instanceof Anthropic.APIConnectionError) log('[assistant] could not reach the model API');
    else if (err instanceof Anthropic.APIError) log(`[assistant] model API error ${err.status}: ${err.message}`);
    else log(`[assistant] ${(err as Error).message}`);
    return null;
  }
};
