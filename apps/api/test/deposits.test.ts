import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, dayKey } from '@dorak/core';
import { chatInbound } from '../src/chat';
import { ADMIN, makeApp } from './helpers';

const start = Date.parse('2026-11-02T10:00:00Z'); // noon in Cairo
const HOUR = 3_600_000;
const today = dayKey(start, 'Africa/Cairo');
const tomorrow = addDays(today, 1);
let clock = start;
let t: Awaited<ReturnType<typeof makeApp>>;
let doctor: string, desk: string;
let misser: { accessToken: string; user: { id: string } }, reliable: typeof misser;
const PHONE = '+201003000001';

const state = async (day: string) => t.ctx.evenings.get('c-me', day, { allowPast: true });
const command = (token: string, day: string, c: unknown) => t.call('POST', `/api/clinics/c-me/evenings/${day}/commands`, { command: c }, token);
const book = async (who: typeof misser, day: string, n = 1) => {
  const r = await command(who.accessToken, day, { type: 'book', rangeId: (await state(day)).ranges.at(-n)!.id, reason: 'new', source: 'app' });
  return r.body.entryId as string;
};
const entry = async (day: string, id: string) => (await state(day)).entries[id]!;
const setDeposit = (token: string, deposit: unknown) => t.call('PUT', '/api/clinics/c-me/deposit', { deposit }, token);
const lastText = () => t.whatsappSent.at(-1)!.text;

/** An evening the misser booked and never came to; `seen` says whether the doctor saw anyone. */
const missed = async (daysAgo: number, seen: boolean) => {
  clock = start - daysAgo * 24 * HOUR;
  const day = addDays(today, -daysAgo);
  const id = await book(misser, day);
  if (seen) {
    for (const c of [{ type: 'doctorArrived' }, { type: 'walkIn', name: 'Walk', reason: 'new' }, { type: 'callNext', by: 'desk' }, { type: 'finishVisit', by: 'desk' }]) await command(desk, day, c);
  }
  await command(desk, day, { type: 'markNoShow', entryId: id });
  clock = start;
};

beforeAll(async () => {
  clock = start - 10 * 24 * HOUR;
  t = await makeApp({ now: () => clock });
  const admin = (await t.login(ADMIN)).accessToken;
  await t.createClinic(admin, 'c-me');
  await t.call('POST', '/api/admin/clinics/c-me/staff', { phone: '+201002000002', name: 'd', role: 'doctor' }, admin);
  await t.call('POST', '/api/admin/clinics/c-me/staff', { phone: '+201002000003', name: 's', role: 'secretary' }, admin);
  const sign = async () => {
    doctor = (await t.login('+201002000002')).accessToken;
    desk = (await t.login('+201002000003')).accessToken;
    misser = await t.login(PHONE, 'Miss Er');
    reliable = await t.login('+201003000002', 'Reli Able');
  };
  await sign();
  await missed(8, true);
  await missed(7, false); // the doctor saw nobody: not the patient's miss
  await t.ctx.notify.idle();
});
afterAll(() => t.close());

describe('deposits', () => {
  it('only the doctor turns them on, never above the fee, and the public list says nothing', async () => {
    const d = { amount: 100, payTo: 'dr.test@instapay' };
    expect((await setDeposit(desk, d)).status).toBe(403);
    expect((await setDeposit(doctor, { ...d, amount: 301 })).body.error).toBe('deposit_over_fee');
    expect((await setDeposit(doctor, d)).status).toBe(200);
    expect(JSON.stringify((await t.call('GET', '/api/clinics')).body)).not.toContain('instapay');
  });

  it('are asked after two real misses, from that patient alone, and other patients never see it', async () => {
    const first = await book(misser, today);
    expect((await entry(today, first)).deposit).toBeUndefined(); // one real miss so far
    await command(misser.accessToken, today, { type: 'cancel', entryId: first });
    await missed(6, true);

    const id = await book(misser, today);
    expect((await entry(today, id)).deposit).toMatchObject({ amount: 100, payTo: 'dr.test@instapay' });
    const other = await book(reliable, today, 2);
    expect((await entry(today, other)).deposit).toBeUndefined();
    const seen = await t.call('GET', `/api/clinics/c-me/evenings/${today}`, undefined, reliable.accessToken);
    expect(JSON.stringify(seen.body)).not.toContain("instapay");

    // the patient says it was sent, the time stays; only the desk confirms it
    expect((await command(misser.accessToken, today, { type: 'depositReceived', entryId: id })).body.ok).not.toBe(true);
    expect((await command(misser.accessToken, today, { type: 'depositSent', entryId: id })).body.ok).toBe(true);
    clock = start + 8 * HOUR;
    await t.tick();
    expect((await entry(today, id)).status).toBe('booked');
    expect((await command(desk, today, { type: 'depositReceived', entryId: id })).body.ok).toBe(true);
    expect((await entry(today, id)).deposit).toEqual({ amount: 100, payTo: 'dr.test@instapay', paid: true });
    clock = start;
  });

  it('release the time on a later day when nothing was sent', async () => {
    const id = await book(misser, tomorrow);
    await t.tick();
    expect((await entry(tomorrow, id)).status).toBe('booked');
    clock = start + 13 * HOUR;
    await t.tick();
    expect((await entry(tomorrow, id)).status).toBe('cancelled');
    clock = start;
  });

  it('work in the WhatsApp chat, typed or tapped, for a visit on a later day', async () => {
    const say = async (text: string, buttonId?: string) => {
      await chatInbound(t.ctx, (await t.ctx.repos.clinics.byId('c-me'))!, { phone: PHONE, text, buttonId });
      await t.ctx.notify.idle();
    };
    const day = addDays(today, 2);
    const r = await t.ctx.evenings.dispatch('c-me', day, { type: 'book', patientId: misser.user.id, phone: PHONE, rangeId: (await state(day)).ranges.at(-1)!.id, reason: 'new', source: 'whatsapp' }, { kind: 'whatsapp' });
    await t.ctx.notify.idle();
    expect(lastText()).toMatch(/^Held: .*deposit of 100 EGP to dr\.test@instapay by /s);
    expect(t.whatsappSent.at(-1)!.buttons!.map((b) => b.id)).toEqual(['sent', 'cancel']);
    await say('I sent it');
    expect((await entry(day, r.entryId!)).deposit).toEqual({ amount: 100, payTo: 'dr.test@instapay' });
    expect(lastText()).toMatch(/while the clinic checks/);
  });

  it('stop when the doctor turns them off', async () => {
    await setDeposit(doctor, null);
    const id = await book(misser, addDays(today, 3));
    expect((await entry(addDays(today, 3), id)).deposit).toBeUndefined();
  });
});
