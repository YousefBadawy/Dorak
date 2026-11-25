import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, makeApp } from './helpers';
import { apnsPayload, MIN_GAP_MS } from '../src/messaging/live';

let clock = Date.now();
let t: Awaited<ReturnType<typeof makeApp>>;
let day: string;
const ahead: { token: string; entryId: string }[] = [];
let me: { token: string; entryId: string; userId: string };
const DEVICE = 'ios-activity-token-0001';

const cmd = (token: string, command: unknown) => t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`, { command }, token);
const settle = () => new Promise((r) => setTimeout(r, 50)); // updates go out after the command answers

beforeAll(async () => {
  t = await makeApp({ now: () => clock });
  const admin = await t.login(ADMIN, 'Admin');
  await t.createClinic(admin.accessToken);
  day = t.tomorrow();
  for (let n = 0; n < 4; n++) {
    const p = await t.login(`+20100400000${n}`, `Ahead ${n}`);
    const r = await cmd(p.accessToken, { type: 'book', patientId: p.user.id, rangeId: 'r19', reason: 'followup', source: 'app' });
    expect(r.body.ok).toBe(true);
    ahead.push({ token: p.accessToken, entryId: r.body.entryId });
  }
  const mine = await t.login('+201004000009', 'Me Patient');
  const r = await cmd(mine.accessToken, { type: 'book', patientId: mine.user.id, rangeId: 'r19', reason: 'followup', source: 'app' });
  me = { token: mine.accessToken, entryId: r.body.entryId, userId: mine.user.id };
});
afterAll(() => t.close());

describe('lock-screen live status', () => {
  it('only the patient can register a device for their own booking', async () => {
    const other = ahead[0]!;
    const body = { token: DEVICE, platform: 'ios', clinicId: 'c-test', day, entryId: me.entryId };
    expect((await t.call('POST', '/api/me/live-activity-tokens', body, other.token)).status).toBe(403);
    expect((await t.call('POST', '/api/me/live-activity-tokens', body, me.token)).status).toBe(200);
    expect(t.liveSent).toHaveLength(1); // the new device gets the current numbers at once
    expect(t.liveSent[0]).toMatchObject({ token: DEVICE, event: 'update', content: { position: 5, stage: 'waiting' } });
    t.liveSent.length = 0;
  });

  it('a queue move sends exactly one update; a second move within 30 s is held back', async () => {
    await cmd(ahead[0]!.token, { type: 'cancel', entryId: ahead[0]!.entryId });
    await settle();
    expect(t.liveSent).toHaveLength(1);
    expect(t.liveSent[0]).toMatchObject({ event: 'update', urgent: false, content: { position: 4, patientsAhead: 3 } });
    clock += 5_000;
    await cmd(ahead[1]!.token, { type: 'cancel', entryId: ahead[1]!.entryId });
    await settle();
    expect(t.liveSent).toHaveLength(1);
  });

  it('becoming next goes out at once, with high priority', async () => {
    clock += 1_000; // still inside the 30 s window
    expect(MIN_GAP_MS).toBe(30_000);
    await cmd(ahead[2]!.token, { type: 'cancel', entryId: ahead[2]!.entryId });
    await settle();
    expect(t.liveSent).toHaveLength(2);
    expect(t.liveSent[1]).toMatchObject({ urgent: true, content: { position: 2, stage: 'next' } });
  });

  it('ends the activity when the visit is cancelled and forgets the device', async () => {
    await cmd(me.token, { type: 'cancel', entryId: me.entryId });
    await settle();
    expect(t.liveSent.at(-1)).toMatchObject({ token: DEVICE, event: 'end' });
    expect(await t.ctx.repos.live.forEvening('c-test', day)).toHaveLength(0);
  });

  it('builds the ActivityKit payload Apple expects', () => {
    const content = t.liveSent[1]!.content;
    const p = apnsPayload(content, 'end', clock);
    expect(p.aps).toMatchObject({ event: 'end', timestamp: Math.floor(clock / 1000), 'content-state': content });
    expect(p.aps['dismissal-date']).toBeGreaterThan(p.aps.timestamp);
  });
});
