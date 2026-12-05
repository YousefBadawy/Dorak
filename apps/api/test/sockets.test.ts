import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { io } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import { ADMIN, makeApp } from './helpers';

let t: Awaited<ReturnType<typeof makeApp>>;
let url = '';
let admin = '';
let day = '';
beforeAll(async () => {
  t = await makeApp();
  admin = (await t.login(ADMIN, 'Admin')).accessToken;
  await t.createClinic(admin);
  day = t.tomorrow();
  await t.app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(t.app.server.address() as AddressInfo).port}`;
});
afterAll(() => t.close());

interface Update { role: string; state: { entries: Record<string, { name: string; phone: string }> } }

/** Connect, watch the test clinic, and collect every update the server pushes. */
const watch = async (token?: string) => {
  const s = io(url, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
  const got: Update[] = [];
  s.on('evening', (e: Update) => got.push(e));
  const ack = await new Promise<{ ok: boolean }>((res, rej) => {
    s.on('connect_error', rej);
    s.emit('subscribe', { clinicId: 'c-test', day }, res);
  });
  expect(ack.ok).toBe(true);
  return { s, got };
};

it('pushes a change to signed-out, patient and desk screens, each with its own view', async () => {
  const patient = await t.login('+201005550001', 'Mona Adel');
  const [anon1, anon2, pat, desk] = await Promise.all([watch(), watch(), watch(patient.accessToken), watch(admin)]);
  const all = [anon1, anon2, pat, desk];
  await vi.waitFor(() => expect(all.map((w) => w.got.length)).toEqual([1, 1, 1, 1])); // the view on connecting
  const r = await t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, { command: { type: 'walkIn', name: 'Karim Fathy', phone: '01005550002', reason: 'followup' } }, admin);
  expect(r.body.ok).toBe(true);
  await vi.waitFor(() => expect(all.map((w) => w.got.length)).toEqual([2, 2, 2, 2]));
  expect(desk.got[1]!.state.entries[r.body.entryId]).toMatchObject({ name: 'Karim Fathy', phone: '+201005550002' });
  for (const w of [anon1, anon2, pat]) {
    expect(w.got[1]!.role).toBe('patient');
    expect(w.got[1]!.state.entries[r.body.entryId]).toBeDefined(); // they see the line grow
    expect(JSON.stringify(w.got[1])).not.toMatch(/Karim Fathy|\+201005550002/); // but not who it is
  }
  for (const w of all) w.s.close();
});

it('refuses a live connection with a bad token', async () => {
  await expect(watch('not-a-token')).rejects.toThrow('unauthorized');
});
