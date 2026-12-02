import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { understand } from '../src/ai';

// Groq labels unclear WhatsApp messages when there is no Anthropic key; the network is faked here.
describe('WhatsApp intent with Groq', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    process.env.GROQ_API_KEY = 'gsk_test';
    delete process.env.GROQ_MODEL;
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  const reply = (content: string, ok = true) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: ok ? 200 : 500 }));

  it('asks a small model for one word when the rules give up', async () => {
    const fetch = reply('late');
    vi.stubGlobal('fetch', fetch);
    expect(await understand('the microbus broke down near the bridge')).toBe('late');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer gsk_test');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ model: 'qwen/qwen3.8-27b', max_tokens: 10, reasoning_effort: 'none' });
    expect(body.messages[0].role).toBe('system');
  });

  it('keeps the rules first, and falls back to unknown on a bad answer or an error', async () => {
    const fetch = reply('banana');
    vi.stubGlobal('fetch', fetch);
    expect(await understand('book')).toBe('book'); // the rules answered: no call
    expect(fetch).not.toHaveBeenCalled();
    expect(await understand('the microbus broke down near the bridge')).toBe('unknown');
    vi.stubGlobal('fetch', reply('', false));
    expect(await understand('the microbus broke down near the bridge')).toBe('unknown');
  });
});
