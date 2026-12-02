import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VisitSize } from '@dorak/core';
import { ADMIN, makeApp } from './helpers';

// The AI's guess of how long a visit takes, from the patient's note: shown while booking and planned into the line.
let t: Awaited<ReturnType<typeof makeApp>>;
let day: string;
let answer: VisitSize | null = 'long';
const asked: string[] = [];
beforeAll(async () => {
  t = await makeApp({ sizeVisit: async (note) => { asked.push(note); return answer; } });
  const admin = await t.login(ADMIN, 'Admin');
  await t.createClinic(admin.accessToken);
  day = t.tomorrow();
});
afterAll(() => t.close());

const consent = { consents: [{ kind: 'ai_assistant', version: '2026-12', granted: true }] };
const book = async (phone: string, name: string, note: string, agreed: boolean, rangeId: string) => {
  const p = await t.login(phone, name);
  if (agreed) await t.call('POST', '/api/me/consents', consent, p.accessToken);
  const r = await t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, { command: { type: 'book', rangeId, reason: 'new', note, source: 'app' } }, p.accessToken);
  expect(r.body.error).toBeUndefined();
  const ev = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, p.accessToken);
  return { token: p.accessToken, min: (ev.body.state.entries as Record<string, { expectedMin: number }>)[r.body.entryId]!.expectedMin };
};

describe('visit length from the patient’s note', () => {
  it('plans the AI’s size into the booking only for patients who agreed to the AI, and the rules otherwise', async () => {
    const plain = await book('+201007770001', 'Plain', 'fever', false, 'r10');
    expect(asked).toEqual([]); // no consent: the note never leaves the server
    const many = await book('+201007770002', 'Many', 'fever, cough, headache', false, 'r11');
    expect(many.min).toBe(Math.round(plain.min * 1.4)); // three problems: a long visit by the rules
    const ai = await book('+201007770003', 'Agreed', 'fever', true, 'r12');
    expect(asked).toEqual(['fever']);
    expect(ai.min).toBe(Math.round(plain.min * 1.4)); // the AI said long
  });

  it('answers the booking screen’s preview, falling back to the rules', async () => {
    const p = await t.login('+201007770004', 'Preview');
    const ask = (note: string) => t.call('POST', '/api/me/visit-size', { note, reason: 'new', specialty: 'Pediatrics' }, p.accessToken);
    expect((await ask('fever')).status).toBe(403);
    await t.call('POST', '/api/me/consents', consent, p.accessToken);
    answer = 'quick';
    expect((await ask('fever')).body).toEqual({ ok: true, size: 'quick', ai: true });
    answer = null;
    expect((await ask('fever, cough, rash')).body).toEqual({ ok: true, size: 'long', ai: false });
  });
});
