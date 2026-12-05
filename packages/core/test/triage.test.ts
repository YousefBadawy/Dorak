import { describe, expect, it } from 'vitest';
import { triage, prescribes } from '../src';

describe('health assistant safety rules', () => {
  it('flags warning signs in English, Egyptian Arabic and French', () => {
    for (const text of [
      'I have chest pain and my arm hurts', 'my father can’t breathe', 'she passed out and won’t wake up', 'his face is drooping and slurred speech',
      'he is vomiting blood', 'my lips are swelling after the injection', 'I want to die', 'my daughter swallowed a battery',
      'عندي ألم شديد في الصدر', 'بابا مش قادر يتنفس', 'ماما أغمى عليها ومش بترد', 'وشه مايل وفي تقل في الكلام', 'بيرجع دم', 'لسانه ورم',
      'عايز أموت', 'ابني بلع بطارية', 'أنا حامل وعندي نزيف', 'نزيف شديد مش بيقف',
      'douleur dans la poitrine', 'il n’arrive pas à respirer', 'elle a perdu connaissance',
    ]) expect(triage(text).urgent, text).toBe(true);
  });

  it('stays calm for everyday complaints', () => {
    for (const text of [
      'I have a cough and a mild fever', 'my knee hurts when I climb stairs', 'what time does the clinic open?', 'I need a refill of my prescription',
      'عندي كحة وسخونية بسيطة', 'ضهري بيوجعني من يومين', 'عايز أحجز ميعاد', 'تطعيم شلل الأطفال امتى؟', 'عندي تشنجات في البطن',
      'j’ai de la fièvre et je tousse',
    ]) expect(triage(text).urgent, text).toBe(false);
  });

  it('points to the kind of doctor the words name', () => {
    const cases: [string, string | null][] = [
      ['my son has a rash', 'pediatrics'], ['toothache since yesterday', 'dentistry'], ['my eyes are blurry', 'ophthalmology'], ['sore throat and ear pain', 'ent'],
      ['itchy skin on my arms', 'dermatology'], ['I think I sprained my ankle', 'orthopedics'], ['my period is late', 'gynecology'], ['palpitations at night', 'cardiology'],
      ['burning when urinating', 'urology'], ['a migraine for two days', 'neurology'], ['I can’t sleep and feel anxious', 'psychiatry'], ['stomach pain and diarrhea', 'internal'],
      ['fever and a cough', 'general'], ['how do I book?', null],
      ['بنتي عندها سخونية', 'pediatrics'], ['ضرسي بيوجعني', 'dentistry'], ['عيني بتحرقني', 'ophthalmology'], ['زوري واجعني وودني كمان', 'ent'],
      ['عندي هرش وطفح', 'dermatology'], ['ركبتي بتوجعني', 'orthopedics'], ['قلبي بيدق جامد', 'cardiology'], ['حرقان في البول', 'urology'],
      ['صداع من الصبح', 'neurology'], ['مش عارف أنام وعندي قلق', 'psychiatry'], ['معدتي وجعاني وعندي إسهال', 'internal'], ['عندي برد وكحة', 'general'],
    ];
    for (const [text, want] of cases) expect(triage(text).specialty, text).toBe(want);
  });

  it('does not match Arabic look-alikes inside other words', () => {
    expect(triage('عايز ازور الدكتور بعد الضهر').specialty).toBe(null); // "ازور" (visit) is not "زور" (throat); "الضهر" here is noon
    expect(triage('وانا بردو مستني').specialty).toBe(null); // "بردو" (also) is not "برد" (a cold)
    expect(triage('معدتي قلبت عليا').specialty).toBe('internal'); // "قلبت" (turned) is not "قلب" (heart)
    expect(triage('عندي ألم حارق').specialty).toBe(null); // "حارق" (burning) is not "ارق" (insomnia)
  });
});

describe('prescription check', () => {
  it('catches doses, counted tablets and how often, in the three languages', () => {
    for (const text of [
      'Take paracetamol 500 mg.', 'Give him 5ml of the syrup', 'two tablets after food', 'Take one tablet at night', 'use it twice a day', 'every 8 hours',
      'خد قرصين بعد الأكل', 'باراسيتامول ٥٠٠ مجم', 'مرتين في اليوم', 'كل ٨ ساعات', 'حباية واحدة قبل النوم', '5 مل من الشراب',
      'Prenez 2 comprimés', '3 fois par jour', 'toutes les 6 heures',
    ]) expect(prescribes(text), text).toBe(true);
  });

  it('lets the assistant’s normal answers through', () => {
    for (const text of [
      'A skin doctor (dermatologist) can look at that. You can book one in the app.',
      'This needs help right away: call 123 or go to the nearest emergency department now.',
      'How old is your son, and where does it hurt?', 'The doctor will answer that at the visit.',
      'دكتور الباطنة هو الأنسب، تقدر تحجز من التطبيق.', 'اتصل بـ ١٢٣ دلوقتي أو روح أقرب طوارئ.', 'ابنك عنده كام سنة؟', 'الأفضل تحجز عند دكتور أطفال النهارده.',
      'Un dermatologue pourra voir cela. Vous pouvez réserver dans l’application.', 'Has it lasted more than 2 days?',
    ]) expect(prescribes(text), text).toBe(false);
  });
});
