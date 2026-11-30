import { describe, expect, it } from 'vitest';
import { triage } from '../src';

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
