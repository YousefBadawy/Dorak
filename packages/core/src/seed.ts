import type { ClinicState, Entry, Profile, Range, Reason } from './types';
import { REASONS } from './types';
import { isActive } from './estimate';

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
    convos: { '+201150009988': { step: 'name', lang: 'en', updatedAt: now - 8 * 60_000 } },
    log: [{ at: now - 3 * HOUR, text: 'Evening opened: 3 ranges, 10 min buffer per hour' }],
  };
  return state;
};

type Line = [name: string, range: 0 | 1 | 2, reason: Reason, note: string, status: Entry['status'], minutes?: number];
/**
 * Three more demo clinics beside Dr. Mona's, so the doctor list, the specialty cards and the skyline have
 * several doctors to show. Dr. Karim's evening is sold out on purpose (the "Full" pin).
 */
const MORE: { clinic: ClinicState['clinic']; doctor: ClinicState['doctor']; room: string; line: Line[] }[] = [
  {
    clinic: { id: 'c-rania', name: 'Dr. Rania Ezz Clinic', area: 'Zamalek', address: '5 Hassan Sabry St, Zamalek, Cairo', deskPhone: '+20227360000', lat: 30.0609, lng: 31.2192 },
    doctor: { id: 'd-rania', name: 'Dr. Rania Ezz', specialty: 'Internal medicine', fee: 500, phone: '+201009998886', rating: 4.8, reviews: 204, years: 15, credentials: 'MBBS, MD (Ain Shams University)' },
    room: 'Room 5',
    line: [
      ['Mahmoud Selim', 0, 'followup', 'Blood pressure follow-up', 'checked_in'],
      ['Tarek Nabil', 0, 'new', 'Stomach pain for a week', 'checked_in'],
      ['Heba Lotfy', 0, 'results', 'HbA1c result', 'booked'],
      ['Magdy Sorour', 1, 'new', 'Tired and dizzy', 'booked'],
      ['Dina Raouf', 1, 'followup', 'Thyroid follow-up', 'booked'],
    ],
  },
  {
    clinic: { id: 'c-karim', name: 'Dr. Karim Saleh Clinic', area: 'Zamalek', address: '21 Ismail Mohamed St, Zamalek, Cairo', deskPhone: '+20227370000', lat: 30.0655, lng: 31.2206 },
    doctor: { id: 'd-karim', name: 'Dr. Karim Saleh', specialty: 'Dermatologist', fee: 600, phone: '+201009998885', rating: 4.7, reviews: 158, years: 9, credentials: 'MBBS, MSc Dermatology (Cairo University)' },
    room: 'Room 1',
    line: [
      ['Farida Wael', 0, 'procedure', 'Laser session', 'checked_in', 25],
      ['Omar Shaker', 0, 'procedure', 'Mole removal', 'booked', 25],
      ['Nour Adel', 1, 'procedure', 'Laser session', 'booked', 25],
      ['Salma Hatem', 1, 'procedure', 'Wart treatment', 'booked', 25],
      ['Yara Maher', 2, 'procedure', 'Laser session', 'booked', 25],
      ['Khaled Amin', 2, 'procedure', 'Biopsy', 'booked', 25],
    ],
  },
  {
    clinic: { id: 'c-nour', name: 'Dr. Nour Farid Clinic', area: 'Garden City', address: '8 Kasr El Aini St, Garden City, Cairo', deskPhone: '+20227940000', lat: 30.0364, lng: 31.2312 },
    doctor: { id: 'd-nour', name: 'Dr. Nour Farid', specialty: 'Cardiologist', fee: 700, phone: '+201009998884', rating: 4.9, reviews: 267, years: 18, credentials: 'MBBS, MD Cardiology (Cairo University)' },
    room: 'Room 3',
    line: [
      ['Hassan Mostafa', 0, 'followup', 'After a stent, 3-month check', 'checked_in'],
      ['Injy Gamal', 0, 'new', 'Palpitations', 'booked'],
      ['Adel Fouad', 1, 'results', 'Echo result', 'booked'],
    ],
  },
];

/** Every demo clinic for one evening: Dr. Mona's full demo first, then the lighter ones. Demo data only. */
export const createDemoStates = (now: number): ClinicState[] => {
  const base = createDemoState(now);
  const people = Object.values(base.patients).filter((p) => p.id !== 'p-laila');
  return [base, ...MORE.map((m): ClinicState => {
    const entries = m.line.map(([name, range, reason, note, status, minutes], n): Entry => {
      const p = people[n % people.length]!;
      const token = n + 1;
      return {
        id: `e${token}`, token, patientId: p.id, name, phone: p.phone, source: n % 2 ? 'whatsapp' : 'app', rangeId: base.ranges[range]!.id, reason, note,
        expectedMin: minutes ?? base.settings.avgByReason[reason], status, pushes: 0, lateMoves: 0, urgent: false, asked: {},
        liveCode: `D${token}${m.clinic.id.slice(2).toUpperCase()}`, times: { booked: now - 3 * HOUR, ...(status === 'checked_in' ? { checkedIn: now - 10 * 60_000 } : {}) },
      };
    });
    return {
      ...base, clinic: m.clinic, doctor: m.doctor, settings: { ...base.settings, room: m.room },
      entries: Object.fromEntries(entries.map((e) => [e.id, e])), order: entries.map((e) => e.id), nextToken: entries.length + 1,
      messages: [], convos: {}, log: [{ at: now - 3 * HOUR, text: 'Evening opened: 3 ranges, 10 min buffer per hour' }],
    };
  })];
};

/**
 * A demo evening is the three hours after it was made. When it is over it starts again; one where this
 * patient still has a visit open gets two more hours first, so a visit is never wiped mid-way.
 */
export const demoEveningOver = (s: ClinicState, patientId: string, now: number): boolean => {
  const end = Math.max(...s.ranges.map((r) => r.end));
  return now >= end && (now >= end + 2 * HOUR || !Object.values(s.entries).some((e) => e.patientId === patientId && isActive(e)));
};
