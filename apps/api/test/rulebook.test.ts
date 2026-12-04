import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskAssistant } from '../src/assistant';
import { assistantSystem } from '../src/assistant';
import { intentSystem, understand } from '../src/ai';
import { DEFAULT_RULEBOOK, rulebookText } from '../src/rulebook';
import { ADMIN, makeApp } from './helpers';

const book = { shared: ['Always greet the patient by name.', '  ', 'Never talk about prices.'], health: ['Suggest drinking water.'], whatsapp: ['Messages are about one clinic.'] };

describe('assistant rule book', () => {
  it('only admins can read or change it; it starts with the default rules', async () => {
    const t = await makeApp();
    expect((await t.call('GET', '/api/admin/rulebook')).status).toBe(401);
    const patient = await t.login('+201005550201', 'Mona');
    expect((await t.call('GET', '/api/admin/rulebook', undefined, patient.accessToken)).status).toBe(403);
    expect((await t.call('PUT', '/api/admin/rulebook', { rulebook: book }, patient.accessToken)).status).toBe(403);
    expect((await t.call('DELETE', '/api/admin/rulebook', undefined, patient.accessToken)).status).toBe(403);

    const admin = await t.login(ADMIN, 'Admin');
    const start = await t.call('GET', '/api/admin/rulebook', undefined, admin.accessToken);
    expect(start.body).toMatchObject({ ok: true, isDefault: true, updatedAt: null, rulebook: DEFAULT_RULEBOOK });
    await t.close();
  });

  it('saves, drops blank lines, and goes back to the starting rules', async () => {
    const t = await makeApp();
    const admin = await t.login(ADMIN, 'Admin');
    const saved = await t.call('PUT', '/api/admin/rulebook', { rulebook: book }, admin.accessToken);
    expect(saved.status).toBe(200);
    expect(saved.body.isDefault).toBe(false);
    expect(saved.body.rulebook.shared).toEqual(['Always greet the patient by name.', 'Never talk about prices.']);
    expect(typeof saved.body.updatedAt).toBe('string');
    expect((await t.call('GET', '/api/admin/rulebook', undefined, admin.accessToken)).body.rulebook.health).toEqual(['Suggest drinking water.']);

    const reset = await t.call('DELETE', '/api/admin/rulebook', undefined, admin.accessToken);
    expect(reset.body).toMatchObject({ isDefault: true, rulebook: DEFAULT_RULEBOOK });
    await t.close();
  });

  it('refuses a rule book that is too long or malformed', async () => {
    const t = await makeApp();
    const admin = await t.login(ADMIN, 'Admin');
    const put = (rulebook: unknown) => t.call('PUT', '/api/admin/rulebook', { rulebook }, admin.accessToken);
    expect((await put({ ...book, shared: Array(41).fill('x') })).status).toBe(400);
    expect((await put({ ...book, shared: ['x'.repeat(301)] })).status).toBe(400);
    expect((await put({ ...book, shared: Array(30).fill('y'.repeat(300)) })).status).toBe(400); // 9000 characters in all
    expect((await put({ shared: [], health: [] })).status).toBe(400);
    expect((await put({ ...book, extra: [] })).status).toBe(400);
    await t.close();
  });

  it('the health assistant gets the saved rules on its next message', async () => {
    const seen: (string | undefined)[] = [];
    const assistant: AskAssistant = async (_turns, _lang, rules) => {
      seen.push(rules);
      return { reply: 'ok', urgent: false, specialty: null };
    };
    const t = await makeApp({ assistant });
    const patient = await t.login('+201005550202', 'Sara');
    await t.call('POST', '/api/me/consents', { consents: [{ kind: 'ai_assistant', version: '2026-12', granted: true }] }, patient.accessToken);
    const ask = () => t.call('POST', '/api/me/assistant', { lang: 'en', messages: [{ role: 'user', text: 'I have a cough' }] }, patient.accessToken);

    await ask();
    expect(seen[0]).toContain(DEFAULT_RULEBOOK.shared[0]);
    expect(seen[0]).toContain(DEFAULT_RULEBOOK.health[0]);
    expect(seen[0]).not.toContain(DEFAULT_RULEBOOK.whatsapp[0]);

    const admin = await t.login(ADMIN, 'Admin');
    await t.call('PUT', '/api/admin/rulebook', { rulebook: book }, admin.accessToken);
    await ask();
    expect(seen[1]).toContain('1. Always greet the patient by name.');
    expect(seen[1]).toContain('3. Suggest drinking water.');
    expect(seen[1]).not.toContain('Messages are about one clinic.');
    await t.close();
  });

  it('the rules sit between the fixed instructions and the language, and emergencies still win', () => {
    const rules = rulebookText(book, 'health');
    const system = assistantSystem('ar', rules);
    expect(system.indexOf('A real emergency happening now')).toBeLessThan(system.indexOf(rules));
    expect(system).toContain('the emergency guidance wins');
    expect(system.trimEnd().endsWith("use it when a message's own language is unclear.")).toBe(true);
    expect(assistantSystem('en')).not.toContain('rule book');
    expect(rulebookText({ shared: [], health: [], whatsapp: [] }, 'health')).toBe('');
  });

  it('the health assistant only matches feelings to a kind of doctor: no medical advice', () => {
    const system = assistantSystem('en', rulebookText(DEFAULT_RULEBOOK, 'health'));
    expect(system).toContain('You do not give medical advice');
    expect(system).toContain('Do not give medical advice. Only suggest which kind of doctor fits what the patient feels.');
    expect(system).not.toMatch(/self-care \(rest|common side effects/);
  });

  it('is calm: 123 only for a real emergency, a hospital or a doctor today for what should be seen soon', () => {
    const system = assistantSystem('en');
    expect(system).toContain('Never frighten people');
    expect(system).toMatch(/real emergency happening now[^]*Only here set "urgent" to true and mention 123/);
    expect(system).toMatch(/should be seen soon[^]*do not mention 123[^]*going to a hospital or booking a doctor today/);
  });

  describe('WhatsApp labels', () => {
    const saved = { ...process.env };
    afterEach(() => {
      process.env = { ...saved };
      vi.unstubAllGlobals();
    });

    it('the labeler sees the WhatsApp rules, and still answers with one word', async () => {
      delete process.env.ANTHROPIC_API_KEY;
      process.env.GROQ_API_KEY = 'gsk_test';
      const fetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'late' } }] })));
      vi.stubGlobal('fetch', fetch);
      expect(await understand('the microbus broke down near the bridge', rulebookText(book, 'whatsapp'))).toBe('late');
      const system = JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body)).messages[0].content as string;
      expect(system).toContain('Messages are about one clinic.');
      expect(system).not.toContain('Suggest drinking water.');
      expect(system).toContain('answer with exactly one word');
      expect(intentSystem('')).not.toContain('rule book');
    });
  });
});
