import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { SPECIALTIES, type SpecialtyId } from '@dorak/core';
import { anthropic } from './ai';

/**
 * The health assistant's model call. It helps a patient judge how soon to be seen and which kind of
 * doctor fits; it never diagnoses or prescribes. The safety rules in @dorak/core (`triage`) run on every
 * message whatever the model says, and stand in for it when there is no key or no answer.
 */
export interface AssistantTurn { role: 'user' | 'assistant'; text: string }
export interface AssistantAnswer { reply: string; urgent: boolean; specialty: SpecialtyId | null }
export type AssistantLang = 'en' | 'ar' | 'fr';
/** null = no answer from the model (no key, it declined, or the call failed): the caller uses the rules. */
export type AskAssistant = (turns: AssistantTurn[], lang: AssistantLang) => Promise<AssistantAnswer | null>;

const IDS = SPECIALTIES.map((s) => s.id) as [SpecialtyId, ...SpecialtyId[]];
const Answer = z.object({
  reply: z.string().describe('What the patient reads: two to five short sentences of plain text in their language.'),
  urgent: z.boolean().describe('True when what they describe could be an emergency.'),
  specialty: z.enum(IDS).nullable().describe('The kind of doctor to see, or null when no visit is needed yet or it is unclear.'),
});

const SYSTEM = `You are the health assistant inside Dorak, a doctor-booking app used in Egypt. People write to you about symptoms, pain or health worries, often before deciding whether and where to see a doctor. They are patients, not clinicians, and many are worried.

What you are for: helping someone understand how soon they should be seen and which kind of doctor fits, in plain words. You are not their doctor and cannot examine them, so you never state a diagnosis as fact, never tell them to start, stop or change a medicine or a dose, and never say that a visit is unnecessary. General, widely accepted self-care (rest, fluids, when to seek care) is fine. If they ask something only their own doctor can answer, say so.

Emergencies come first. If what they describe could be an emergency (for example chest pain or pressure, trouble breathing, signs of a stroke, fainting or a seizure, heavy bleeding, swelling of the lips, tongue or throat, a serious injury, poisoning or an overdose, bleeding in pregnancy, a baby under three months with a fever, or thoughts of harming themselves), set "urgent" to true and tell them in your first sentence to call 123 (Egypt's ambulance number) or go to the nearest emergency department now. Do not ask follow-up questions first. With thoughts of self-harm, be warm, take it seriously, and urge them to reach emergency care or someone they trust right away.

Otherwise answer briefly and, when a visit makes sense, name the kind of doctor and set "specialty" so the app can show doctors of that kind. Ask one short follow-up question only when the answer would change your advice (how long, how severe, the person's age). "specialty" is one of these ids, or null:
${SPECIALTIES.map((s) => `- ${s.id}: ${s.en}`).join('\n')}

How to write: reply in the language the person writes in; for Arabic, use everyday Egyptian Arabic. Keep it to two to five short sentences of plain text with no markdown, lists or headings, because the app shows your words in a chat bubble. Do not ask for names, phone numbers or other identifying details. If a message is not about health, say briefly what you can help with.`;

const LANG: Record<AssistantLang, string> = { en: 'English', ar: 'Arabic', fr: 'French' };

export const claudeAssistant = (log: (msg: string) => void): AskAssistant => async (turns, lang) => {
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
        system: `${SYSTEM}\n\nThe app is set to ${LANG[lang]}; use it when a message's own language is unclear.`,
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
