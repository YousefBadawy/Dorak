import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Command } from '@dorak/core';
import { MIGRATIONS } from '../src/db/schema';
import { ADMIN, makeApp } from './helpers';

const MIN = 60_000;
let t: Awaited<ReturnType<typeof makeApp>>;
let admin: string;
let clock = Date.now();
beforeAll(async () => {
  t = await makeApp({ now: () => clock });
  admin = (await t.login(ADMIN, 'Admin')).accessToken;
  await t.createClinic(admin);
});
afterAll(() => t.close());

describe('case log', () => {
  it('logs every finished visit, plans from the median after 10 cases, and shows it to managers only', async () => {
    const day = t.tomorrow();
    const cmd = async (command: Command) => {
      const r = await t.ctx.evenings.dispatch('c-test', day, command, { kind: 'desk' });
      expect(r.ok, r.error).toBe(true);
    };
    const visit = async (minutes: number) => {
      await cmd({ type: 'walkIn', name: 'Walk In', reason: 'new' });
      await cmd({ type: 'callNext', by: 'desk' });
      clock += minutes * MIN;
      await cmd({ type: 'finishVisit', by: 'desk' });
    };
    const settings = async () => (await t.ctx.repos.clinics.byId('c-test'))!.settings;
    await cmd({ type: 'doctorArrived' });

    for (const m of [20, 20, 20, 20, 20, 20, 20, 60, 60]) await visit(m);
    expect((await settings()).highByReason).toBeUndefined(); // 9 cases: still the running average
    await visit(20);
    expect((await settings()).avgByReason.new).toBe(20); // one long evening doesn't move the median
    expect((await settings()).highByReason!.new).toBeCloseTo(28, 0);

    // an evening made earlier with old lengths plans from the new ones
    const old = (await t.ctx.repos.evenings.get('c-test', day))!;
    await t.ctx.repos.evenings.overwrite('c-test', day, { ...old.state, settings: { ...old.state.settings, avgByReason: { ...old.state.settings.avgByReason, new: 5 } } });
    expect((await t.ctx.evenings.get('c-test', day)).settings.avgByReason.new).toBe(20);

    clock = Date.now(); // sign-ins expire on the real clock
    const r = await t.call('GET', '/api/admin/clinics/c-test/insights', undefined, admin);
    expect(r.body.reasons).toMatchObject([{ reason: 'new', n: 10, median: 20 }]);
    expect(r.body.hours.length).toBeGreaterThan(0);
    const patient = await t.login('+201003000077', 'Nour');
    expect((await t.call('GET', '/api/admin/clinics/c-test/insights', undefined, patient.accessToken)).status).toBe(403);

    // the migration rebuilds the same rows from the saved evenings, for visits finished before the log existed
    const count = async () => (await t.db.one<{ n: number }>('SELECT count(*)::int AS n FROM case_log'))!.n;
    await t.db.query('DELETE FROM case_log');
    const backfill = MIGRATIONS.find((m) => m.name === 'case_log')!.sql.split(';\n').find((s) => s.includes('INSERT INTO case_log'))!;
    await t.db.query(backfill);
    expect(await count()).toBe(10);
    expect((await t.ctx.repos.cases.lengths('c-test', 'new')).median).toBe(20);
  });
});
