import { describe, expect, it } from 'vitest';
import {
  apply, availability, classify, clinicPulse, createDemoState, createDemoStates, demoEveningOver, specialtyOf, waitFor, type ClinicState, type Command,
} from '../src';

const T0 = Date.UTC(2026, 10, 19, 16, 5); // 6:05 PM Cairo
const MIN = 60_000;

const run = (s: ClinicState, cmds: Command[], at = T0) =>
  cmds.reduce((acc, cmd, i) => apply(acc.state, cmd, at + i * 1000), { state: s, notices: [], ok: true } as ReturnType<typeof apply>);

const fresh = () => createDemoState(T0);
const line = (s: ClinicState) => s.order.map((id) => s.entries[id]!.token);

describe('booking', () => {
  it('places bookings after earlier ranges and confirms with a live link', () => {
    const r = apply(fresh(), { type: 'book', patientId: 'p-laila', forName: 'Omar Ahmed', rangeId: 'r1', reason: 'followup', note: 'cough', source: 'app' }, T0);
    expect(r.ok).toBe(true);
    const e = r.state.entries[r.entryId!]!;
    expect(e.token).toBe(22);
    expect(e.expectedMin).toBe(8);
    expect(line(r.state)).toEqual([18, 19, 20, 22, 21]); // r1 booking goes before Mariam's r2 slot
    expect(r.notices[0]!.text).toContain('/#/live/');
    expect(r.state.messages.some((m) => m.channel === 'app' && m.direction === 'in' && m.entryId === r.entryId)).toBe(true);
  });

  it('books a video visit in the same line and says so', () => {
    const r = apply(fresh(), { type: 'book', patientId: 'p-laila', rangeId: 'r1', reason: 'followup', source: 'app', mode: 'video' }, T0);
    expect(r.ok).toBe(true);
    const e = r.state.entries[r.entryId!]!;
    expect(e.mode).toBe('video');
    expect(r.state.order).toContain(e.id);
    expect(r.notices[0]!.text).toContain('video call');
  });

  it('keeps the buffer free: a range is full before its full hour is sold', () => {
    let s = fresh();
    // r1 already holds 8 + 15 + 6 = 29 of 50 bookable minutes (60 minus a 10-minute buffer)
    expect(availability(s, 'new', T0).find((a) => a.range.id === 'r1')!.freeMin).toBe(21);
    s = apply(s, { type: 'book', name: 'A', phone: '1', rangeId: 'r1', reason: 'procedure', source: 'desk' }, T0).state; // 20
    const r = apply(s, { type: 'book', name: 'B', phone: '2', rangeId: 'r1', reason: 'followup', source: 'desk' }, T0);
    expect(r.ok).toBe(false);
    expect(r.error).toBe('range_full');
    expect(r.state).toBe(s); // a failed command changes nothing
  });
});

describe('check-in', () => {
  it('secretary-only mode: "I\'m here" waits for the desk to confirm', () => {
    let r = apply(fresh(), { type: 'claimHere', entryId: 'e20', via: 'whatsapp' }, T0);
    expect(r.state.entries.e20!.status).toBe('here_claimed');
    expect(r.state.alerts[0]!.kind).toBe('arrival');
    r = apply(r.state, { type: 'checkIn', entryId: 'e20' }, T0 + MIN);
    expect(r.state.entries.e20!.status).toBe('checked_in');
    expect(r.state.alerts.find((a) => a.kind === 'arrival')!.open).toBe(false);
  });

  it('patients can check themselves in only when the clinic allows it', () => {
    let s = apply(fresh(), { type: 'updateSettings', patch: { checkInBy: 'secretary_or_patient' } }, T0).state;
    s = apply(s, { type: 'claimHere', entryId: 'e20', via: 'app' }, T0).state;
    expect(s.entries.e20!.status).toBe('checked_in');
  });
});

describe('queue rules', () => {
  it('nothing moves until the doctor arrives', () => {
    const r = apply(fresh(), { type: 'callNext', by: 'desk' }, T0);
    expect(r.error).toBe('doctor_not_in');
  });

  it('late rule: a patient not checked in at their turn moves behind the one called, and the desk can call them', () => {
    const r = run(fresh(), [
      { type: 'doctorArrived' },
      { type: 'callNext', by: 'doctor' }, // #18
      { type: 'callNext', by: 'doctor' }, // #19
      { type: 'walkIn', name: 'Walk In', reason: 'followup' }, // #22, checked in
      { type: 'callNext', by: 'doctor' }, // #20 Hany not here → #22 called, Hany moved
    ]);
    const s = r.state;
    expect(s.entries[s.nowId!]!.token).toBe(22);
    expect(s.entries.e20!.lateMoves).toBe(1);
    expect(line(s)[0]).toBe(20);
    expect(s.alerts.some((a) => a.kind === 'late' && a.entryId === 'e20' && a.open)).toBe(true);
    expect(s.messages.some((m) => m.entryId === 'e20' && m.buttons?.some((b) => b.id === 'push'))).toBe(true);
  });

  it('three late moves become a no-show', () => {
    let s = run(fresh(), [{ type: 'doctorArrived' }]).state;
    for (let i = 0; i < 3; i++) {
      s = apply(s, { type: 'walkIn', name: `W${i}`, reason: 'followup' }, T0 + i * MIN).state;
      // move the walk-in to just behind Hany so Hany is always skipped
      s = run(s, [{ type: 'callNext', by: 'desk' }], T0 + i * MIN + 1).state;
    }
    // the two seeded check-ins get called first; keep calling until Hany has been skipped 3 times
    for (let i = 0; i < 4 && s.entries.e20!.status !== 'no_show'; i++) {
      s = apply(s, { type: 'walkIn', name: `X${i}`, reason: 'followup' }, T0 + 10 * MIN + i).state;
      s = apply(s, { type: 'callNext', by: 'desk' }, T0 + 10 * MIN + i + 1).state;
    }
    expect(s.entries.e20!.status).toBe('no_show');
    expect(s.order).not.toContain('e20');
  });

  it('push back swaps with the next patient, at most twice', () => {
    let r = apply(fresh(), { type: 'pushBack', entryId: 'e19' }, T0);
    expect(line(r.state)).toEqual([18, 20, 19, 21]);
    r = apply(r.state, { type: 'pushBack', entryId: 'e19' }, T0);
    expect(line(r.state)).toEqual([18, 20, 21, 19]);
    r = apply(r.state, { type: 'pushBack', entryId: 'e19' }, T0);
    expect(r.error).toBe('no_pushes_left');
  });

  it('urgent cases go to the front', () => {
    const r = apply(fresh(), { type: 'urgent', name: 'Baby Salma', note: 'Breathing difficulty' }, T0);
    expect(r.state.entries[r.state.order[0]!]!.urgent).toBe(true);
    expect(r.state.alerts[0]!.kind).toBe('urgent');
  });

  it('the doctor can call the desk', () => {
    const r = apply(fresh(), { type: 'callDesk' }, T0);
    expect(r.state.alerts[0]).toMatchObject({ kind: 'doctor_call', open: true });
  });
});

describe('estimates and timed checks', () => {
  it('estimates add visit lengths by reason plus the buffer, and doctor delays', () => {
    let s = apply(fresh(), { type: 'doctorArrived' }, T0).state;
    const w = waitFor(s, 'e21', T0)!; // ahead: 8 + 15 + 6 = 29 min, +10% = 31.9
    expect(w.ahead).toBe(3);
    expect(w.minutes).toBe(32);
    s = fresh();
    s = apply(s, { type: 'doctorLate', minutes: 15 }, T0).state;
    expect(waitFor(s, 'e21', T0)!.minutes).toBeGreaterThan(w.minutes + 14);
  });

  it('sends the 30-minute check once, with buttons', () => {
    let s = apply(fresh(), { type: 'doctorArrived' }, T0).state; // Hany has 23 min ahead → inside 30
    const checks = s.messages.filter((m) => m.entryId === 'e20' && m.text.includes('Will you make it'));
    expect(checks).toHaveLength(1);
    s = apply(s, { type: 'tick' }, T0 + MIN).state;
    expect(s.messages.filter((m) => m.entryId === 'e20' && m.text.includes('Will you make it'))).toHaveLength(1);
  });

  it('warns the desk when the next patient is not checked in', () => {
    const s = run(fresh(), [{ type: 'doctorArrived' }, { type: 'callNext', by: 'desk' }, { type: 'callNext', by: 'desk' }]).state;
    // #19 with the doctor, #20 Hany is next and not here
    expect(s.alerts.some((a) => a.kind === 'next_absent' && a.entryId === 'e20')).toBe(true);
  });

  it('learns real visit lengths', () => {
    let s = run(fresh(), [{ type: 'doctorArrived' }, { type: 'callNext', by: 'desk' }]).state;
    s = apply(s, { type: 'callNext', by: 'desk' }, T0 + 20 * MIN).state; // follow-up took ~20 min
    expect(s.settings.avgByReason.followup).toBeCloseTo(0.8 * 8 + 0.2 * 20, 0);
    expect(s.patients['p-youssef']!.visits[0]!.durationMin).toBe(20);
  });
});

describe('WhatsApp assistant', () => {
  it('understands Egyptian Arabic and English', () => {
    expect(classify('وصلت')).toBe('arrived');
    expect(classify('انا في الطريق')).toBe('coming');
    expect(classify('هتأخر ١٠ دقايق')).toBe('late');
    expect(classify('عايز احجز')).toBe('book');
    expect(classify('how many before me?')).toBe('status');
    expect(classify('الغي الحجز')).toBe('cancel');
  });

  it('books end to end over chat: name → reason → problem → range', () => {
    const phone = '+201150009988'; // seeded mid-conversation at the "name" step
    const s = run(fresh(), [
      { type: 'inbound', phone, text: 'Ahmed Kamal' },
      { type: 'inbound', phone, text: '', buttonId: 'reason:new' },
      { type: 'inbound', phone, text: 'سخونية من امبارح' },
      { type: 'inbound', phone, text: '', buttonId: 'range:r2' },
    ]).state;
    const e = Object.values(s.entries).find((x) => x.phone === phone)!;
    expect(e).toMatchObject({ name: 'Ahmed Kamal', source: 'whatsapp', reason: 'new', note: 'سخونية من امبارح', rangeId: 'r2' });
    expect(s.messages.at(-1)!.text).toContain(`Token #${e.token}`);
  });

  it('a new chat starts with the language, then answers the first message and keeps that language', () => {
    const phone = '+201007770001';
    const last = (s: ClinicState) => s.messages.filter((m) => m.phone === phone && m.direction === 'out').at(-1)!;
    let s = apply(fresh(), { type: 'inbound', phone, text: 'عايز احجز' }, T0).state;
    expect(last(s).buttons?.map((b) => b.id)).toEqual(['lang:ar', 'lang:en']);
    // anything but a language is asked again, and the first message is not lost
    s = apply(s, { type: 'inbound', phone, text: 'ok' }, T0).state;
    expect(last(s).buttons?.[0]?.id).toBe('lang:ar');
    const ar = run(s, [
      { type: 'inbound', phone, text: '١' }, // a typed option number, as on a text-only channel
      { type: 'inbound', phone, text: 'سارة علي' },
      { type: 'inbound', phone, text: '', buttonId: 'reason:new' },
      { type: 'inbound', phone, text: '', buttonId: 'skip' },
    ]).state;
    expect(ar.messages.filter((m) => m.phone === phone && m.direction === 'out').map((m) => m.text).slice(2).join('\n').replaceAll(ar.doctor.name, '')).not.toMatch(/[a-z]{4}/i); // no English left, the doctor's name aside
    expect(last(ar).buttons?.[0]?.title).toMatch(/م · فاضل \d+$/);
    const booked = apply(ar, { type: 'inbound', phone, text: '', buttonId: 'range:r2' }, T0).state;
    expect(last(booked).text).toMatch(/^تم الحجز: سارة علي/);
    expect(booked.convos[phone]).toMatchObject({ step: 'idle', lang: 'ar' });
    // the clinic's own messages to that number follow it too
    const e = Object.values(booked.entries).find((x) => x.phone === phone)!;
    expect(last(apply(booked, { type: 'checkIn', entryId: e.id }, T0).state).text).toMatch(/^تم تسجيل الحضور/);

    const en = run(s, [{ type: 'inbound', phone, text: '', buttonId: 'lang:en' }]).state;
    expect(last(en).text).toMatch(/full name/);
    expect(last(apply(en, { type: 'inbound', phone, text: 'عربي' }, T0).state).text).toMatch(/^أهلًا/); // and it can be changed
  });

  it('asks which day when the server offers more than tonight, and hands the chat to the day picked', () => {
    const phone = '+201007770002';
    const calendar = { day: '2026-11-19', today: '2026-11-19', open: ['2026-11-19', '2026-11-20', '2026-11-22'] };
    const say = (text: string, buttonId?: string): Command => ({ type: 'inbound', phone, text, buttonId, calendar });
    const out = (s: ClinicState) => s.messages.filter((m) => m.phone === phone && m.direction === 'out').at(-1)!;
    const asked = run(fresh(), [say('book'), say('', 'lang:en'), say('Mona Adel'), say('', 'reason:followup'), say('cough')]).state;
    expect(out(asked).text).not.toMatch(/\d+ min/);
    expect(out(asked).buttons).toEqual([
      { id: 'day:2026-11-19', title: 'Today' }, { id: 'day:2026-11-20', title: 'Tomorrow' }, { id: 'day:2026-11-22', title: 'Sun, Nov 22' },
    ]);
    // tonight: its own times
    expect(out(apply(asked, say('1'), T0).state).buttons![0]!.id).toMatch(/^range:/);
    // another day: nothing more is said here; the server carries the answers to that evening
    const moved = apply(asked, say('', 'day:2026-11-20'), T0);
    expect(moved.forward).toMatchObject({ day: '2026-11-20', convo: { step: 'range', lang: 'en', name: 'Mona Adel', reason: 'followup', note: 'cough' } });
    expect(moved.state.convos[phone]).toMatchObject({ step: 'idle', movedTo: '2026-11-20', lang: 'en' });
    expect(moved.notices).toHaveLength(0);
    const there = apply(fresh(), { type: 'inbound', phone, text: '', resume: moved.forward!.convo, calendar: { ...calendar, day: '2026-11-20' } }, T0).state;
    expect(out(there).text).toBe('Which time works for you (Tomorrow)?');
    expect(there.messages.some((m) => m.phone === phone && m.direction === 'in')).toBe(false);
    const booked = apply(there, { type: 'inbound', phone, text: '', buttonId: 'range:r3', calendar: { ...calendar, day: '2026-11-20' } }, T0).state;
    expect(Object.values(booked.entries).find((e) => e.phone === phone)).toMatchObject({ name: 'Mona Adel', rangeId: 'r3', note: 'cough' });
  });

  it('a visit on an evening that opens many hours from now is expected when it opens, not hours off', () => {
    const s = fresh();
    s.nowId = null;
    const opens = s.ranges[0]!.start;
    const w = waitFor(s, s.order[0]!, opens - 20 * 60 * 60_000)!;
    expect(w.etaLow).toBe(opens);
    expect(w.etaHigh - w.etaLow).toBe(5 * 60_000);
    // and the chat says so: booked the day before, the turn is at the range, on that day
    const phone = '+201007770004';
    const convo = { step: 'range' as const, lang: 'en' as const, name: 'Mona Adel', reason: 'followup' as const, updatedAt: 0 };
    const empty = { ...fresh(), entries: {}, order: [], nowId: null };
    const at = opens - 20 * 60 * 60_000;
    const calendar = { day: '2026-11-19', today: '2026-11-18', open: ['2026-11-18', '2026-11-19'] };
    const booked = run(empty, [{ type: 'inbound', phone, text: '', resume: convo, calendar }, { type: 'inbound', phone, text: '', buttonId: 'range:r1', calendar }], at).state;
    expect(booked.messages.filter((m) => m.phone === phone).at(-1)!.text).toMatch(/^Booked: Mona Adel with .+, Tomorrow, 6 – 7\s?PM\. .+ Your turn is expected around 6:00\sPM – 6:05\sPM\./);
  });

  it('a day with no room left is not offered: a full evening goes straight to the other days', () => {
    const phone = '+201007770003';
    const calendar = { day: '2026-11-19', today: '2026-11-19', open: ['2026-11-19', '2026-11-20'] };
    const full = fresh();
    full.ranges = full.ranges.map((r) => ({ ...r, end: T0 - 1 }));
    const s = run(full, [{ type: 'inbound', phone, text: 'book' }, { type: 'inbound', phone, text: '', buttonId: 'lang:en' },
      { type: 'inbound', phone, text: 'Mona Adel' }, { type: 'inbound', phone, text: '', buttonId: 'reason:new' }, { type: 'inbound', phone, text: '', buttonId: 'skip', calendar }]).state;
    expect(s.messages.filter((m) => m.phone === phone).at(-1)!.buttons).toEqual([{ id: 'day:2026-11-20', title: 'Tomorrow' }]);
  });

  it('a booked patient who writes for the first time is asked the language, then answered', () => {
    const phone = '+201234445556';
    const s = run(fresh(), [{ type: 'inbound', phone, text: 'دوري امتى' }, { type: 'inbound', phone, text: '', buttonId: 'lang:ar' }]).state;
    expect(s.messages.find((m) => m.direction === 'out' && /^#\d+ /.test(m.text))!.text).toMatch(/قدامكم|الدور عليكم/);
  });

  it('"وصلت" tells the desk, which confirms the check-in', () => {
    const s = run(fresh(), [{ type: 'inbound', phone: '+201234445556', text: 'وصلت' }, { type: 'inbound', phone: '+201234445556', text: '', buttonId: 'lang:ar' }]).state;
    expect(s.entries.e20!.status).toBe('here_claimed');
    expect(s.alerts[0]!.text).toContain('WhatsApp');
  });

  it('a short delay that still fits keeps the place; a long one pushes back', () => {
    const chat = (phone: string, text: string) => run(fresh(), [{ type: 'inbound', phone, text }, { type: 'inbound', phone, text: '', buttonId: 'lang:en' }]).state;
    let s = chat('+201005557788', 'late 5 min'); // Mariam, far away
    expect(s.entries.e21!.pushes).toBe(0);
    s = chat('+201234445556', "I'm stuck in traffic, 45 min late"); // Hany, near
    expect(s.entries.e20!.pushes).toBe(1);
  });
});

describe('booking limits from the app', () => {
  const bookFor = (s: ClinicState, forName?: string) => apply(s, { type: 'book', patientId: 'p-laila', forName, rangeId: 'r3', reason: 'results', source: 'app' }, T0);
  it('gives one person one open visit an evening, and one account four', () => {
    let r = bookFor(fresh());
    expect(r.ok).toBe(true);
    expect(bookFor(r.state)).toMatchObject({ ok: false, error: 'already_booked' });
    for (const name of ['Omar Ahmed', 'Samia Fathy', 'Karim Ahmed']) {
      r = bookFor(r.state, name);
      expect(r.ok, name).toBe(true);
    }
    expect(bookFor(r.state, 'A fifth person')).toMatchObject({ ok: false, error: 'too_many_bookings' });
    // a cancelled visit frees its place
    const mine = Object.values(r.state.entries).find((e) => e.patientId === 'p-laila' && e.name === 'Omar Ahmed')!;
    const freed = apply(r.state, { type: 'cancel', entryId: mine.id }, T0).state;
    expect(bookFor(freed, 'Omar Ahmed').ok).toBe(true);
  });
});

describe('clinic pulse (public clinic list)', () => {
  it('sums the line with the buffer and names the next range a visit still fits in', () => {
    const s = fresh();
    const p = clinicPulse(s, T0);
    expect(p.inLine).toBe(s.order.length + (s.nowId ? 1 : 0));
    const queued = s.order.reduce((m, id) => m + s.entries[id]!.expectedMin, 0);
    expect(p.waitMin).toBeGreaterThanOrEqual(Math.round(queued * (1 + s.settings.bufferPct)));
    expect(p.next?.start).toBe(availability(s, 'followup', T0).find((a) => a.canFit)!.range.start);
    expect(JSON.stringify(p)).not.toMatch(/Laila|Mariam|\+20/); // no names or phones
  });
});

describe('closing a past evening', () => {
  it('leaves nothing open: no-shows, the unseen cancelled, the one in the room done', () => {
    let s = run(fresh(), [{ type: 'doctorArrived' }, { type: 'callNext', by: 'desk' }]).state;
    const inRoom = s.nowId!;
    s = apply(s, { type: 'closeDay' }, T0 + 24 * 60 * MIN).state;
    const all = Object.values(s.entries);
    expect(all.some((e) => ['booked', 'coming', 'here_claimed', 'checked_in', 'with_doctor'].includes(e.status))).toBe(false);
    expect(s.entries[inRoom]!.status).toBe('done');
    expect(all.some((e) => e.status === 'no_show')).toBe(true);
    expect(s.order).toEqual([]);
    expect(s.nowId).toBeNull();
  });
});

describe('demo clinics', () => {
  it('are four doctors of four specialties, one of them sold out', () => {
    const all = createDemoStates(T0);
    expect(all.map((s) => specialtyOf(s.doctor.specialty).id)).toEqual(['pediatrics', 'internal', 'dermatology', 'cardiology']);
    expect(new Set(all.map((s) => s.clinic.id)).size).toBe(4);
    expect(all.map((s) => clinicPulse(s, T0).next === null)).toEqual([false, false, true, false]);
    for (const s of all) expect(s.order.every((id) => s.entries[id]?.patientId && s.patients[s.entries[id]!.patientId])).toBe(true);
  });

  it('an evening is over when its last range ends, unless the patient still has a visit open in it', () => {
    const s = fresh();
    const end = Math.max(...s.ranges.map((r) => r.end));
    expect(demoEveningOver(s, 'p-laila', end - 1)).toBe(false);
    expect(demoEveningOver(s, 'p-laila', end)).toBe(true);
    const booked = apply(s, { type: 'book', patientId: 'p-laila', rangeId: 'r3', reason: 'followup', source: 'app' }, T0).state;
    expect(demoEveningOver(booked, 'p-laila', end + 60 * 60_000)).toBe(false); // their visit is still open
    expect(demoEveningOver(booked, 'p-laila', end + 2 * 60 * 60_000)).toBe(true); // but not for ever
  });
});

describe('talking to the secretary on WhatsApp', () => {
  it('pauses the assistant, alerts the desk, and the desk reply keeps it quiet', () => {
    let s = createDemoState(T0);
    const phone = '+201009998877';
    const send = (text: string) => { const r = apply(s, { type: 'inbound', phone, text }, T0 + 1000); s = r.state; return r; };
    send('عربي');
    const asked = send('عايز اكلم السكرتيرة');
    expect(asked.notices.at(-1)?.text).toContain('السكرتارية');
    expect(s.alerts.some((a) => a.open && a.kind === 'human')).toBe(true);
    expect(send('دوري امتى؟').notices).toHaveLength(0); // the assistant stays quiet
    s = apply(s, { type: 'deskReply', phone, text: 'أهلًا، أقدر أساعدك إزاي؟' }, T0 + 2000).state;
    expect(s.alerts.some((a) => a.open && a.kind === 'human')).toBe(false);
    expect(s.convos[phone]?.humanUntil).toBeGreaterThan(T0 + 2000);
  });
});
