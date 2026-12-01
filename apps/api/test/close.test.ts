import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays } from '@dorak/core';
import { ADMIN, makeApp } from './helpers';

// The clock starts now (sign-in tokens are checked against real time) and then jumps two days ahead.
let clock = Date.now();
let t: Awaited<ReturnType<typeof makeApp>>;
beforeAll(async () => { t = await makeApp({ now: () => clock }); });
afterAll(() => t.close());

describe('past evenings', () => {
  it('closes bookings left open once the day is over', async () => {
    const admin = await t.login(ADMIN, 'Admin');
    await t.createClinic(admin.accessToken);
    const patient = await t.login('+201003000009', 'Laila Ahmed');
    const day = t.tomorrow();
    const ev = await t.call('GET', `/api/clinics/c-test/evenings/${day}`, undefined, patient.accessToken);
    const rangeId = ev.body.state.ranges.at(-1).id;
    const booked = await t.call('POST', `/api/clinics/c-test/evenings/${day}/commands`,
      { command: { type: 'book', patientId: patient.user.id, rangeId, reason: 'new', source: 'app' } }, patient.accessToken);
    expect(booked.body.ok).toBe(true);

    await t.tick(); // the day hasn't passed: nothing changes
    // read straight from the database: the jump below also expires the sign-in
    const mine = () => t.ctx.repos.bookings.forUser(patient.user.id, day);
    expect((await mine())[0]?.status).toBe('booked');

    clock += 3 * 86_400_000;
    await t.tick();
    expect((await mine())[0]?.status).toBe('no_show');
    expect(await t.ctx.repos.bookings.openBefore('c-test', addDays(day, 2))).toEqual([]);
  });
});
