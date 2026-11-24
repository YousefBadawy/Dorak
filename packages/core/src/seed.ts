import type { ClinicState, Entry, Profile, Range, Reason } from './types';
import { REASONS } from './types';

const HOUR = 3_600_000;

/** Tonight's ranges start at the top of the current hour so the demo is always "live". */
const tonight = (now: number): Range[] => {
  const h0 = Math.floor(now / HOUR) * HOUR;
  return [0, 1, 2].map((i) => ({
    id: `r${i + 1}`,
    label: '',
    start: h0 + i * HOUR,
    end: h0 + (i + 1) * HOUR,
  }));
};

const profile = (p: Partial<Profile> & Pick<Profile, 'id' | 'name' | 'phone'>): Profile => ({
  allergies: [], conditions: [], medications: [], family: [], papers: [], visits: [], ...p,
});

/** A realistic evening at one pediatric clinic in Zamalek. */
export const createDemoState = (now: number): ClinicState => {
  const ranges = tonight(now);
  const avgByReason = Object.fromEntries(
    (Object.keys(REASONS) as Reason[]).map((r) => [r, REASONS[r].defaultMin]),
  ) as Record<Reason, number>;

  const laila = profile({
    id: 'p-laila',
    name: 'Laila Ahmed',
    phone: '+201001234567',
    birthYear: 1994,
    sex: 'female',
    bloodType: 'A+',
    allergies: [],
    conditions: [],
    medications: [],
    emergencyContact: 'Karim Ahmed · +201005556677',
    family: [
      { id: 'f-omar', name: 'Omar Ahmed', relation: 'Son', birthYear: 2022, allergies: ['Penicillin'], conditions: ['Mild asthma'] },
      { id: 'f-mama', name: 'Samia Fathy', relation: 'Mother', birthYear: 1965, conditions: ['Type 2 diabetes', 'High blood pressure'] },
    ],
    papers: [
      { id: 'pp1', kind: 'prescription', title: 'Salbutamol inhaler, 2 puffs as needed', date: '2026-11-02', forName: 'Omar Ahmed' },
      { id: 'pp2', kind: 'lab', title: 'Complete blood count', date: '2026-11-02', forName: 'Omar Ahmed' },
      { id: 'pp3', kind: 'imaging', title: 'Chest X-ray', date: '2026-10-18', forName: 'Omar Ahmed' },
      { id: 'pp4', kind: 'lab', title: 'HbA1c', date: '2026-09-09', forName: 'Samia Fathy' },
    ],
    visits: [
      { id: 'v1', date: '2026-11-02', doctor: 'Dr. Mona Hassan', forName: 'Omar Ahmed', reason: 'new', note: 'Cough and wheeze for 4 days', waitedMin: 9, durationMin: 14 },
      { id: 'v2', date: '2026-10-18', doctor: 'Dr. Mona Hassan', forName: 'Omar Ahmed', reason: 'results', note: 'X-ray review', waitedMin: 6, durationMin: 5 },
      { id: 'v3', date: '2026-09-09', doctor: 'Dr. Rania Ezz', forName: 'Samia Fathy', reason: 'followup', waitedMin: 12, durationMin: 9 },
    ],
  });

  const others: Profile[] = [
    profile({ id: 'p-youssef', name: 'Youssef Mahmoud', phone: '+201112223334' }),
    profile({ id: 'p-nadia', name: 'Nadia Samir', phone: '+201223334445', allergies: ['Ibuprofen'] }),
    profile({ id: 'p-hany', name: 'Hany Ramzy', phone: '+201234445556' }),
    profile({ id: 'p-mariam', name: 'Mariam Osama', phone: '+201005557788' }),
  ];

  const mk = (
    id: string, token: number, p: Profile, name: string, source: Entry['source'], rangeId: string, reason: Reason, note: string,
    status: Entry['status'], extra: Partial<Entry> = {},
  ): Entry => ({
    id, token, patientId: p.id, name, phone: p.phone, source, rangeId, reason, note,
    expectedMin: avgByReason[reason], status, pushes: 0, lateMoves: 0, urgent: false, asked: {},
    liveCode: `D${token}${id.toUpperCase()}`, times: { booked: now - 3 * HOUR, ...(status === 'checked_in' ? { checkedIn: now - 10 * 60_000 } : {}) },
    ...extra,
  });

  const [youssef, nadia, hany, mariam] = others as [Profile, Profile, Profile, Profile];
  const entries: Entry[] = [
    mk('e18', 18, youssef, 'Youssef Mahmoud', 'app', 'r1', 'followup', 'Ear infection check', 'checked_in'),
    mk('e19', 19, nadia, 'Adam Samir', 'app', 'r1', 'new', 'Fever for 3 days, not eating', 'checked_in'),
    mk('e20', 20, hany, 'Hany Ramzy', 'whatsapp', 'r1', 'results', 'Blood test results', 'booked'),
    mk('e21', 21, mariam, 'Mariam Osama', 'app', 'r2', 'procedure', '12-month vaccines', 'coming', { asked: { check: true } }),
  ];

  const state: ClinicState = {
    version: 1,
    seq: 100,
    clinic: { id: 'c-zamalek', name: 'Dr. Mona Hassan Clinic', area: 'Zamalek', address: '12 Brazil St, Zamalek, Cairo', deskPhone: '+20227350000', lat: 30.0626, lng: 31.2197 },
    doctor: {
      id: 'd-mona', name: 'Dr. Mona Hassan', specialty: 'Pediatrician', fee: 450, phone: '+201009998887',
      rating: 4.9, reviews: 312, years: 12, credentials: 'MBBS, MD (Cairo University)',
    },
    settings: {
      lateRuleMin: 5,
      checkAheadMin: 30,
      maxPushBacks: 2,
      bufferMinPerHour: 10,
      bufferPct: 0.1,
      checkInBy: 'secretary',
      learnDurations: true,
      avgByReason,
      timeZone: 'Africa/Cairo',
      room: 'Room 2',
    },
    ranges,
    doctorStatus: { status: 'not_arrived', lateMin: 0 },
    entries: Object.fromEntries(entries.map((e) => [e.id, e])),
    order: entries.map((e) => e.id),
    nowId: null,
    nextToken: 22,
    seen: 0,
    patients: Object.fromEntries([laila, ...others].map((p) => [p.id, p])),
    messages: [
      { id: 'm1', at: now - 40 * 60_000, phone: hany.phone, name: 'Hany Ramzy', direction: 'in', channel: 'whatsapp', by: 'patient', text: 'I might be 10 min late, traffic on 26th of July bridge', read: false, entryId: 'e20' },
      { id: 'm2', at: now - 40 * 60_000 + 4000, phone: hany.phone, name: 'Hany Ramzy', direction: 'out', channel: 'whatsapp', by: 'assistant', text: 'No problem, 10 min is fine. We’ll message you before your turn.', read: true, entryId: 'e20' },
      { id: 'm3', at: now - 8 * 60_000, phone: '+201150009988', name: 'Ahmed Kamal', direction: 'in', channel: 'whatsapp', by: 'patient', text: 'السلام عليكم، في ميعاد النهارده؟', read: false },
      { id: 'm4', at: now - 8 * 60_000 + 3000, phone: '+201150009988', name: 'Ahmed Kamal', direction: 'out', channel: 'whatsapp', by: 'assistant', text: "Welcome to Dr. Mona Hassan's clinic. I'm the booking assistant. What is the patient's full name?", read: true },
    ],
    alerts: [],
    convos: { '+201150009988': { step: 'name', updatedAt: now - 8 * 60_000 } },
    log: [{ at: now - 3 * HOUR, text: 'Evening opened: 3 ranges, 10 min buffer per hour' }],
  };
  return state;
};
