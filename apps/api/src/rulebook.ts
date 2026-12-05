import type { Repos } from './db/repos';

/**
 * Dorak's rule book: the rules both assistants follow. Admins edit it on the admin screen
 * (/api/admin/rulebook); until one saves it, the starting rules below apply.
 *
 * - The health assistant (assistant.ts) writes its own replies, so every rule shapes what patients read.
 * - The WhatsApp assistant (ai.ts) only labels messages; its replies are written by the code. There the
 *   rules help it understand what a patient means.
 *
 * The rule book explains the product's rules to the AI; it does not enforce them. The engine
 * (packages/core) still decides what is allowed, and the emergency guidance in the health assistant's
 * own instructions wins over any rule here.
 */
export interface Rulebook {
  /** For both assistants. */
  shared: string[];
  /** Only the in-app health assistant. */
  health: string[];
  /** Only the WhatsApp assistant. */
  whatsapp: string[];
}
export type RulebookFor = 'health' | 'whatsapp';

export const RULEBOOK_LIMITS = { rules: 40, ruleChars: 300, totalChars: 8000 } as const;

export const DEFAULT_RULEBOOK: Rulebook = {
  shared: [
    'You work for Dorak, a doctor-booking and live clinic queue service in Egypt, on behalf of the clinic and its patients.',
    'Stay calm and reassuring; never frighten the patient.',
    'Mention 123 (ambulance) only for a real emergency happening now. When something should be seen soon, suggest going to a hospital or booking a doctor today.',
    'Never ask for or repeat national ID numbers, passwords, sign-in codes or payment details, and never share anything about another patient.',
    'Only the clinic secretary checks a patient in. A patient can only say "I\'m here"; the secretary confirms it.',
    'A patient who misses their turn moves behind the person being called. Three misses count as a no-show.',
    'A patient can ask for a later turn ("push back") at most 2 times.',
    'Waiting times are estimates with a safety margin. Never promise an exact time.',
    'Prices, discounts, refunds and exceptions are the clinic\'s decision. Never promise them; tell the patient to ask the clinic.',
  ],
  health: [
    'Do not give medical advice. Only suggest which kind of doctor fits what the patient feels.',
    'Never prescribe: do not name a medicine to take, a dose, or how often to take it, and never tell a patient to start, stop or change a medicine.',
    'Never diagnose: do not say what illness the patient has or might have, and never say a visit is not needed.',
    'Keep it short: one to four sentences, one question at most. Do not lecture or give long guidance.',
    'Do not explain symptoms, causes, medicines, tests or results, and do not suggest home remedies; say the doctor will answer that at the visit.',
    'Suggest booking that kind of doctor in the Dorak app; never promise that a time is free.',
  ],
  whatsapp: [
    'Messages come from patients of one clinic, about their booking or their place in the queue.',
  ],
};

/** The rule book as numbered text to append to an assistant's instructions ('' when it has no rules). */
export const rulebookText = (book: Rulebook, who: RulebookFor): string => {
  const rules = [...book.shared, ...(who === 'health' ? book.health : book.whatsapp)].map((r) => r.trim()).filter(Boolean);
  return rules.length ? `Dorak rule book, set by Dorak's admins (always follow these):\n${rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}` : '';
};

/**
 * The live rule book, read through a short cache so a WhatsApp message doesn't wait on the database.
 * A save on this server applies at once; other API instances pick it up within `ttlMs`.
 */
export const rulebookStore = (repos: Repos, now: () => number, ttlMs = 30_000) => {
  let cached: { book: Rulebook; at: number } | null = null;
  const get = async (): Promise<Rulebook> => {
    if (cached && now() - cached.at < ttlMs) return cached.book;
    const saved = await repos.rulebook.get();
    cached = { book: saved?.book ?? DEFAULT_RULEBOOK, at: now() };
    return cached.book;
  };
  return {
    get,
    text: async (who: RulebookFor) => rulebookText(await get(), who),
    /** What the admin screen shows: the rules in force, whether they are the starting ones, and the last change. */
    detail: async () => {
      const saved = await repos.rulebook.get();
      return { rulebook: saved?.book ?? DEFAULT_RULEBOOK, isDefault: !saved, updatedAt: saved?.updatedAt ?? null, defaults: DEFAULT_RULEBOOK };
    },
    save: async (book: Rulebook, userId: string) => {
      await repos.rulebook.save(book, userId);
      cached = null;
    },
    /** Back to the starting rules. */
    reset: async () => {
      await repos.rulebook.clear();
      cached = null;
    },
  };
};
export type RulebookStore = ReturnType<typeof rulebookStore>;
