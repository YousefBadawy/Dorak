import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { REASONS, type Range, type Reason } from '@dorak/core';

/**
 * Arabic first, English second. Every screen inside <LangProvider> reads text with t('key') and
 * formats times with the helpers here, and its root sets dir/lang so layouts mirror in Arabic.
 * Digits stay Latin in both languages (0-9 read fastest on a waiting-room glance and match what
 * WhatsApp shows); times and numbers are isolated so they never flip inside Arabic sentences.
 */

export type Lang = 'ar' | 'en' | 'fr';

const en = {
  // shared
  'lang.switch': 'عربي',
  'lang.switchLabel': 'Switch to Arabic',
  'net.offline': 'You’re offline. Showing the last update; it refreshes when you’re back.',
  'net.reconnecting': 'Reconnecting to the clinic…',
  'err.retry': 'Try again',
  'err.load': 'Couldn’t load the clinic.',
  'common.back': 'Back',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.edit': 'Edit',
  'common.add': 'Add',
  'common.close': 'Close',
  'common.min': 'min',
  'common.egp': 'EGP',
  'common.now': 'Now',
  'common.signOut': 'Sign out',
  'common.switch': 'Switch',
  // tabs
  'tab.home': 'Home',
  'tab.visit': 'My turn',
  'tab.updates': 'Updates',
  'tab.profile': 'Profile',
  // greeting
  'hello.morning': 'Good morning',
  'hello.afternoon': 'Good afternoon',
  'hello.evening': 'Good evening',
  // board
  'board.live': 'Live',
  'board.yourTurn': 'Your turn',
  'board.leaveHome': 'Leave home',
  'board.leaveNow': 'Leave now',
  'board.inMin': 'in {n} min',
  'board.inHours': 'in {h} h {m} min',
  'board.ahead': '{n} ahead',
  'board.ahead1': '1 ahead',
  'board.ahead0': 'You’re next',
  'ring.ahead': 'ahead',
  'ring.next': 'next',
  'board.aheadOf': 'patients ahead of {name}',
  'board.aheadOf1': 'patient ahead of {name}',
  'board.goTo': 'Go to {room}',
  'board.ready': '{doctor} is ready for {name}.',
  'board.track': 'Open live board',
  'board.estimate': 'estimated, if you book now',
  'board.token': 'No.',
  'board.inRoom': 'In room',
  'board.waiting': 'Waiting',
  'board.you': 'You',
  'board.youreHere': 'You’re at the clinic',
  'board.atDesk': 'Checked in. Relax, we’ll call you.',
  // doctor status
  'doc.in': 'Doctor is in · line moving',
  'doc.late': 'Doctor running {n} min late',
  'doc.notArrived': 'Doctor hasn’t arrived yet',
  'doc.done': 'Clinic finished for today',
  // home
  'home.noVisit': 'No visit booked',
  'home.nextFree': 'Next free time',
  'home.estTurn': 'Turn about {time}',
  'home.book': 'Book a visit',
  'home.full': 'Today is fully booked',
  'home.yourClinic': 'Your clinic',
  'home.change': 'Change',
  'home.liveWait': 'Wait now',
  'home.inLine': 'In line',
  'home.fee': 'Fee',
  'home.years': '{n} yrs',
  // booking
  'book.title': 'Book a visit',
  'book.who': 'Who is the visit for?',
  'book.me': 'me',
  'book.why': 'What is the visit for?',
  'book.about': 'about {n} min with the doctor',
  'book.problem': 'What’s the problem?',
  'book.problemHint': 'helps the doctor plan',
  'book.problemPh': 'e.g. fever for 3 days, not eating',
  'book.when': 'Choose a time range',
  'book.whenHint': 'You come within the range; we tell you the exact time as the line moves.',
  'book.estTurn': 'Turn about {time}',
  'book.full': 'Full',
  'book.left': '{n} left',
  'book.buffer': 'Every hour keeps {n} minutes free for late arrivals and emergencies, so your time holds.',
  'book.cta': 'Book {range}',
  'book.ctaFull': 'Today is full',
  'book.noTimes': 'No times left today',
  'book.noTimesHint': 'The clinic is fully booked. Try again tomorrow or call the desk.',
  'book.done': 'Booked. We’ll message you before your turn.',
  'book.busy': 'Booking…',
  // visit
  'visit.none': 'No visit today',
  'visit.noneHint': 'Book a time range and your live place in line shows up here.',
  'visit.done': 'Visit complete',
  'visit.doneHint': 'Feel better, {name}. The visit is saved in your profile.',
  'visit.history': 'See history',
  'visit.again': 'Book again',
  'visit.check': '30-minute check',
  'visit.checkQ': 'Will you make it on time?',
  'visit.checkHint': 'If not, push yourself back and keep your visit.',
  'visit.onMyWay': 'On my way',
  'visit.pushMe': 'Push me back',
  'visit.here': 'I’m at the clinic',
  'visit.hereHint': 'The secretary confirms your check-in at the desk.',
  'visit.claimed': 'Say hello at the desk',
  'visit.claimedHint': 'The secretary knows you’re here and will check you in.',
  'visit.details': 'Visit',
  'visit.pushBack': 'Push back ({n} left)',
  'visit.cancel': 'Cancel visit',
  'visit.cancelQ': 'Cancel this visit?',
  'visit.cancelHint': 'Your place in line will be given to someone else.',
  'visit.cancelYes': 'Yes, cancel it',
  'visit.keep': 'Keep my visit',
  'visit.late': 'Late · moved back',
  // updates
  'upd.title': 'Updates',
  'upd.empty': 'Messages about your visits show up here.',
  'upd.desk': 'Clinic desk',
  // profile (main labels)
  'prof.personal': 'Personal',
  'prof.birthYear': 'Birth year',
  'prof.blood': 'Blood type',
  'prof.notSure': 'Not sure',
  'prof.emergency': 'Emergency contact',
  'prof.health': 'Health · seen by your doctor',
  'prof.allergies': 'Allergies',
  'prof.conditions': 'Conditions',
  'prof.medications': 'Medications',
  'prof.none': 'None added',
  'prof.family': 'Family',
  'prof.fullName': 'Full name',
  'prof.relation': 'Relation',
  'prof.saveMember': 'Save family member',
  'prof.history': 'Visit history',
  'prof.papers': 'Papers',
  'prof.papersHint': 'Digital prescriptions from your doctor will appear here automatically.',
  'prof.account': 'Account',
  'prof.privacy': 'Privacy policy',
  'prof.terms': 'Terms',
  'prof.delete': 'Delete my account',
  'prof.age': 'Age',
  'prof.blood.short': 'Blood',
  'prof.visits': 'Visits',
  'prof.waited': 'waited {n}m',
  'prof.saved': 'Profile saved',
  'prof.memberAdded': 'Family member added',
  // live queue screen
  'q.turnIn': 'Your turn in',
  'q.min': 'min',
  'q.hShort': 'h',
  'q.inLine': 'in line',
  'q.now': 'Now',
  'q.ready': 'It’s your turn',
  'q.leave': 'Leave home in {n} min',
  'q.leaveNow': 'Leave home now',
  'q.drive': '{n} min drive',
  'q.driveGuess': 'about {n} min away',
  'q.eta': 'Expected at',
  'q.soonNote': 'You’re next. Please make your way to the clinic.',
  'q.readyNote': '{doctor} is ready for you. {room}.',
  'q.step.booked': 'Booked',
  'q.step.coming': 'On my way',
  'q.step.in': 'Checked in',
  'q.step.doctor': 'Doctor',
  'q.ahead': 'Ahead of you',
  'q.you': 'You',
  'q.slide': 'Slide when you arrive',
  'q.claimed': 'Waiting for the desk to confirm',
  'q.here': 'You’re checked in',
  'q.notify': 'Tell the clinic I’m on my way',
  'q.delay': 'Push my turn back',
  'q.delayLeft': '{n} left',
  'q.delayNone': 'None left',
  'q.leaveQ': 'Leave the queue',
  'q.leaveTitle': 'Leave the queue?',
  'q.leaveBody': 'Your place goes to the next patient.',
  'q.leaveYes': 'Leave the queue',
  'q.cancel': 'Cancel',
  'q.turnTitle': 'It’s your turn',
  'q.turnBody': '{doctor} is ready for you.',
  'q.gotIt': 'I’m on my way',
  'q.pass': 'Dorak',
  'q.fRoom': 'ROOM',
  'q.fTicket': 'TICKET',
  'q.fServing': 'NOW SERVING',
  'q.liveLink': 'Live link',
  'q.call': 'Call the clinic',
  'q.message': 'Messages',
  'q.dev': 'Developer',
  'q.advance': 'Advance queue',
  'q.toast.notify': 'The clinic knows you’re on your way',
  'q.toast.delay': 'Moved back one place',
  'q.toast.here': 'Sent. The desk will confirm you’re here.',
  'q.locWhy': 'See how far you are from the clinic. Your location stays on this phone and is never sent to Dorak.',
  'q.locAllow': 'Show my location',
  'q.locSkip': 'Not now',
  'q.locOff': 'Location is off. We assume a {n}-minute trip.',
  'q.mapLabel': 'Map from your location to the clinic',
  'q.sceneHome': 'Wait at home. We’ll tell you when to leave.',
  'q.sceneDrive': 'On your way to the clinic',
  'q.sceneWait': 'In the waiting room · {n} ahead of you',
  'q.sceneNext': 'In the waiting room · you’re next',
  'q.sceneRoom': 'With {doctor} in {room}',
  'q.back': 'Back',
};
export type Key = keyof typeof en;

const ar: Record<Key, string> = {
  'lang.switch': 'EN',
  'lang.switchLabel': 'التحويل للإنجليزية',
  'net.offline': 'أنت غير متصل. بنعرض آخر تحديث، وهيتحدّث لما النت يرجع.',
  'net.reconnecting': 'بنعيد الاتصال بالعيادة…',
  'err.retry': 'حاول تاني',
  'err.load': 'مقدرناش نحمّل العيادة.',
  'common.back': 'رجوع',
  'common.cancel': 'إلغاء',
  'common.save': 'حفظ',
  'common.edit': 'تعديل',
  'common.add': 'إضافة',
  'common.close': 'إغلاق',
  'common.min': 'د',
  'common.egp': 'ج.م',
  'common.now': 'دلوقتي',
  'common.signOut': 'تسجيل الخروج',
  'common.switch': 'تبديل',
  'tab.home': 'الرئيسية',
  'tab.visit': 'دوري',
  'tab.updates': 'الرسائل',
  'tab.profile': 'ملفي',
  'hello.morning': 'صباح الخير',
  'hello.afternoon': 'مساء الخير',
  'hello.evening': 'مساء الخير',
  'board.live': 'مباشر',
  'board.yourTurn': 'دورك',
  'board.leaveHome': 'اخرج من البيت',
  'board.leaveNow': 'اخرج دلوقتي',
  'board.inMin': 'بعد {n} دقيقة',
  'board.inHours': 'بعد {h} ساعة و{m} دقيقة',
  'board.ahead': 'قبلك {n}',
  'board.ahead1': 'قبلك واحد',
  'board.ahead0': 'إنت اللي بعده',
  'ring.ahead': 'قبلك',
  'ring.next': 'الجاي',
  'board.aheadOf': 'مرضى قبل {name}',
  'board.aheadOf1': 'مريض قبل {name}',
  'board.goTo': 'ادخل {room}',
  'board.ready': '{doctor} مستني {name}.',
  'board.track': 'افتح لوحة الدور',
  'board.estimate': 'تقريباً، لو حجزت دلوقتي',
  'board.token': 'رقم',
  'board.inRoom': 'جوّه',
  'board.waiting': 'مستني',
  'board.you': 'إنت',
  'board.youreHere': 'إنت في العيادة',
  'board.atDesk': 'اتسجلت. استريّح، هننادي عليك.',
  'doc.in': 'الدكتور موجود · الدور ماشي',
  'doc.late': 'الدكتور متأخر {n} دقيقة',
  'doc.notArrived': 'الدكتور لسه موصلش',
  'doc.done': 'العيادة خلّصت النهارده',
  'home.noVisit': 'مفيش حجز',
  'home.nextFree': 'أقرب ميعاد فاضي',
  'home.estTurn': 'الدور حوالي {time}',
  'home.book': 'احجز كشف',
  'home.full': 'النهارده محجوز بالكامل',
  'home.yourClinic': 'عيادتك',
  'home.change': 'تغيير',
  'home.liveWait': 'الانتظار دلوقتي',
  'home.inLine': 'في الدور',
  'home.fee': 'الكشف',
  'home.years': '{n} سنة خبرة',
  'book.title': 'احجز كشف',
  'book.who': 'الكشف لمين؟',
  'book.me': 'أنا',
  'book.why': 'الكشف ليه؟',
  'book.about': 'حوالي {n} دقيقة مع الدكتور',
  'book.problem': 'إيه المشكلة؟',
  'book.problemHint': 'بتساعد الدكتور يجهّز',
  'book.problemPh': 'مثلاً: سخونية من 3 أيام ومش بياكل',
  'book.when': 'اختار الفترة',
  'book.whenHint': 'تيجي خلال الفترة، وإحنا بنقولك الميعاد بالظبط والدور ماشي.',
  'book.estTurn': 'الدور حوالي {time}',
  'book.full': 'كامل',
  'book.left': 'فاضل {n}',
  'book.buffer': 'كل ساعة فيها {n} دقايق فاضية للمتأخرين والطوارئ، علشان ميعادك يفضل ثابت.',
  'book.cta': 'احجز {range}',
  'book.ctaFull': 'النهارده كامل',
  'book.noTimes': 'مفيش مواعيد فاضية النهارده',
  'book.noTimesHint': 'العيادة محجوزة بالكامل. جرّب بكره أو كلّم العيادة.',
  'book.done': 'اتحجز. هنبعتلك رسالة قبل دورك.',
  'book.busy': 'بنحجز…',
  'visit.none': 'مفيش كشف النهارده',
  'visit.noneHint': 'احجز فترة، ومكانك في الدور هيظهر هنا مباشر.',
  'visit.done': 'الكشف خلص',
  'visit.doneHint': 'ألف سلامة يا {name}. الكشف اتسجل في ملفك.',
  'visit.history': 'الكشوفات السابقة',
  'visit.again': 'احجز تاني',
  'visit.check': 'تأكيد قبلها بنص ساعة',
  'visit.checkQ': 'هتلحق ميعادك؟',
  'visit.checkHint': 'لو مش هتلحق، أجّل دورك وكشفك هيفضل محجوز.',
  'visit.onMyWay': 'جاي في الطريق',
  'visit.pushMe': 'أجّلني شوية',
  'visit.here': 'أنا وصلت العيادة',
  'visit.hereHint': 'السكرتيرة بتأكد وصولك من المكتب.',
  'visit.claimed': 'عدّي على السكرتيرة',
  'visit.claimedHint': 'السكرتيرة عرفت إنك وصلت وهتسجلك.',
  'visit.details': 'الكشف',
  'visit.pushBack': 'أجّل (فاضل {n})',
  'visit.cancel': 'إلغاء الكشف',
  'visit.cancelQ': 'تلغي الكشف ده؟',
  'visit.cancelHint': 'مكانك في الدور هيروح لحد تاني.',
  'visit.cancelYes': 'أيوه، ألغيه',
  'visit.keep': 'خلّي الكشف',
  'visit.late': 'متأخر · اتأجل',
  'upd.title': 'الرسائل',
  'upd.empty': 'رسايل كشوفاتك هتظهر هنا.',
  'upd.desk': 'مكتب العيادة',
  'prof.personal': 'بياناتي',
  'prof.birthYear': 'سنة الميلاد',
  'prof.blood': 'فصيلة الدم',
  'prof.notSure': 'مش متأكد',
  'prof.emergency': 'رقم للطوارئ',
  'prof.health': 'صحتي · بيشوفها دكتورك',
  'prof.allergies': 'حساسية',
  'prof.conditions': 'أمراض مزمنة',
  'prof.medications': 'أدوية',
  'prof.none': 'مفيش',
  'prof.family': 'العيلة',
  'prof.fullName': 'الاسم بالكامل',
  'prof.relation': 'القرابة',
  'prof.saveMember': 'حفظ',
  'prof.history': 'الكشوفات السابقة',
  'prof.papers': 'الأوراق',
  'prof.papersHint': 'الروشتات من دكتورك هتظهر هنا تلقائي.',
  'prof.account': 'الحساب',
  'prof.privacy': 'سياسة الخصوصية',
  'prof.terms': 'الشروط',
  'prof.delete': 'امسح حسابي',
  'prof.age': 'السن',
  'prof.blood.short': 'الفصيلة',
  'prof.visits': 'كشوفات',
  'prof.waited': 'انتظر {n}د',
  'prof.saved': 'اتحفظ',
  'prof.memberAdded': 'اتضاف',
  // live queue screen
  'q.turnIn': 'دورك بعد',
  'q.min': 'د',
  'q.hShort': 'س',
  'q.inLine': 'في الدور',
  'q.now': 'دلوقتي',
  'q.ready': 'جه دورك',
  'q.leave': 'اخرج من البيت بعد {n} د',
  'q.leaveNow': 'اخرج من البيت دلوقتي',
  'q.drive': '{n} د بالعربية',
  'q.driveGuess': 'حوالي {n} د',
  'q.eta': 'الميعاد المتوقع',
  'q.soonNote': 'إنت اللي عليه الدور. اتفضل على العيادة.',
  'q.readyNote': '{doctor} مستنيك. {room}.',
  'q.step.booked': 'محجوز',
  'q.step.coming': 'في الطريق',
  'q.step.in': 'وصلت',
  'q.step.doctor': 'الدكتور',
  'q.ahead': 'قبلك',
  'q.you': 'إنت',
  'q.slide': 'اسحب لما توصل',
  'q.claimed': 'مستنيين السكرتيرة تأكد',
  'q.here': 'اتسجل وصولك',
  'q.notify': 'بلّغ العيادة إني جاي',
  'q.delay': 'أجّل دوري',
  'q.delayLeft': 'فاضل {n}',
  'q.delayNone': 'مفيش',
  'q.leaveQ': 'اخرج من الدور',
  'q.leaveTitle': 'تخرج من الدور؟',
  'q.leaveBody': 'مكانك هيروح للمريض اللي بعدك.',
  'q.leaveYes': 'اخرج من الدور',
  'q.cancel': 'إلغاء',
  'q.turnTitle': 'جه دورك',
  'q.turnBody': '{doctor} مستنيك.',
  'q.gotIt': 'أنا جاي',
  'q.pass': 'دورك',
  'q.fRoom': 'الغرفة',
  'q.fTicket': 'التذكرة',
  'q.fServing': 'بيكشف دلوقتي',
  'q.liveLink': 'اللينك المباشر',
  'q.call': 'كلّم العيادة',
  'q.message': 'الرسائل',
  'q.dev': 'المطوّر',
  'q.advance': 'قدّم الدور',
  'q.toast.notify': 'العيادة عرفت إنك جاي',
  'q.toast.delay': 'اتأجلت مكان واحد',
  'q.toast.here': 'اتبعت. السكرتيرة هتأكد وصولك.',
  'q.locWhy': 'شوف إنت بعيد قد إيه عن العيادة. مكانك بيفضل على الموبايل ومش بيتبعت لدورك.',
  'q.locAllow': 'وريني مكاني',
  'q.locSkip': 'مش دلوقتي',
  'q.locOff': 'الموقع مقفول. بنحسب المشوار {n} دقيقة.',
  'q.mapLabel': 'خريطة من مكانك للعيادة',
  'q.sceneHome': 'استنى في البيت، هنقولك إمتى تتحرك.',
  'q.sceneDrive': 'في الطريق للعيادة',
  'q.sceneWait': 'في غرفة الانتظار · قبلك {n}',
  'q.sceneNext': 'في غرفة الانتظار · إنت اللي بعده',
  'q.sceneRoom': 'مع {doctor} في {room}',
  'q.back': 'رجوع',
};

/** French: the live queue screen for now; every other key falls back to English. */
const fr: Partial<Record<Key, string>> = {
  'q.turnIn': 'Votre tour dans',
  'q.min': 'min',
  'q.hShort': 'h',
  'q.inLine': 'dans la file',
  'q.now': 'Maintenant',
  'q.ready': 'C’est votre tour',
  'q.leave': 'Partez dans {n} min',
  'q.leaveNow': 'Partez maintenant',
  'q.drive': '{n} min en voiture',
  'q.driveGuess': 'environ {n} min',
  'q.eta': 'Prévu à',
  'q.soonNote': 'Vous êtes le prochain. Rendez-vous à la clinique.',
  'q.readyNote': '{doctor} vous attend. {room}.',
  'q.step.booked': 'Réservé',
  'q.step.coming': 'En route',
  'q.step.in': 'Enregistré',
  'q.step.doctor': 'Médecin',
  'q.ahead': 'Avant vous',
  'q.you': 'Vous',
  'q.slide': 'Glissez à votre arrivée',
  'q.claimed': 'L’accueil va confirmer',
  'q.here': 'Arrivée enregistrée',
  'q.notify': 'Prévenir la clinique que j’arrive',
  'q.delay': 'Retarder mon tour',
  'q.delayLeft': '{n} restant(s)',
  'q.delayNone': 'Aucun',
  'q.leaveQ': 'Quitter la file',
  'q.leaveTitle': 'Quitter la file ?',
  'q.leaveBody': 'Votre place ira au patient suivant.',
  'q.leaveYes': 'Quitter la file',
  'q.cancel': 'Annuler',
  'q.turnTitle': 'C’est votre tour',
  'q.turnBody': '{doctor} est prêt à vous recevoir.',
  'q.gotIt': 'J’arrive',
  'q.pass': 'Dorak',
  'q.fRoom': 'SALLE',
  'q.fTicket': 'TICKET',
  'q.fServing': 'EN COURS',
  'q.liveLink': 'Lien en direct',
  'q.call': 'Appeler la clinique',
  'q.message': 'Messages',
  'q.dev': 'Développeur',
  'q.advance': 'Avancer la file',
  'q.toast.notify': 'La clinique sait que vous arrivez',
  'q.toast.delay': 'Reculé d’une place',
  'q.toast.here': 'Envoyé. L’accueil va confirmer votre arrivée.',
  'q.locWhy': 'Voyez à quelle distance vous êtes de la clinique. Votre position reste sur ce téléphone et n’est jamais envoyée à Dorak.',
  'q.locAllow': 'Afficher ma position',
  'q.locSkip': 'Plus tard',
  'q.locOff': 'Position désactivée. Nous comptons {n} min de trajet.',
  'q.mapLabel': 'Carte de votre position à la clinique',
  'q.sceneHome': 'Attendez chez vous. Nous vous dirons quand partir.',
  'q.sceneDrive': 'En route vers la clinique',
  'q.sceneWait': 'En salle d’attente · {n} avant vous',
  'q.sceneNext': 'En salle d’attente · vous êtes le prochain',
  'q.sceneRoom': 'Avec {doctor} en {room}',
  'q.back': 'Retour',
  'visit.checkQ': 'Arriverez-vous à l’heure ?',
  'visit.checkHint': 'Sinon, reculez votre tour et gardez votre visite.',
  'visit.onMyWay': 'En route',
  'visit.pushMe': 'Me reculer',
  'visit.hereHint': 'La secrétaire confirme votre arrivée à l’accueil.',
  'visit.late': 'En retard · reculé',
  'doc.in': 'Le médecin est là · la file avance',
  'doc.late': 'Le médecin a {n} min de retard',
  'doc.notArrived': 'Le médecin n’est pas encore arrivé',
  'doc.done': 'Consultations terminées pour aujourd’hui',
  'common.now': 'Maintenant',
  'common.min': 'min',
};

const DICT: Record<Lang, Record<string, string | undefined>> = { en, ar, fr };
const KEY = 'dorak-lang';
/** Arabic is switched off for now: the app runs in English and the language switch is hidden. Flip to bring it back. */
export const ARABIC_ENABLED = false;

const initial = (): Lang => {
  if (!ARABIC_ENABLED) return 'en';
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'ar' || v === 'en' || v === 'fr') return v;
  } catch {
    /* storage blocked */
  }
  return 'ar'; // Arabic first
};

export interface I18n {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  setLang: (l: Lang) => void;
  t: (key: Key | (string & {}), vars?: Record<string, string | number>) => string;
  /** 7:40 PM / 7:40 م in the clinic's time zone. */
  clock: (ms: number, timeZone: string) => string;
  /** 7 – 8 PM / 7 – 8 م */
  range: (r: Pick<Range, 'start' | 'end'>, timeZone: string) => string;
  reason: (r: Reason) => string;
}

const make = (lang: Lang, setLang: (l: Lang) => void): I18n => {
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : lang === 'fr' ? 'fr-FR' : 'en-US';
  const t: I18n['t'] = (key, vars) => {
    let s = DICT[lang][key] ?? DICT.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
  const clock = (ms: number, timeZone: string) =>
    new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone }).format(ms);
  const range = (r: Pick<Range, 'start' | 'end'>, timeZone: string) => {
    const f = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone });
    const parts = (ms: number) => f.formatToParts(ms);
    const strip = (ms: number) => {
      const p = parts(ms);
      const min = p.find((x) => x.type === 'minute')?.value;
      return p.filter((x) => !(min === '00' && (x.type === 'minute' || (x.type === 'literal' && x.value === ':')))).map((x) => x.value).join('').trim();
    };
    const period = (ms: number) => parts(ms).find((x) => x.type === 'dayPeriod')?.value;
    const a = strip(r.start);
    const b = strip(r.end);
    const sameHalf = period(r.start) === period(r.end);
    const p0 = period(r.start);
    return `${sameHalf && p0 ? a.replace(p0, '').trim() : a} – ${b}`;
  };
  return {
    lang, dir: lang === 'ar' ? 'rtl' : 'ltr', setLang, t, clock, range,
    reason: (r) => (lang === 'ar' ? REASONS[r].labelAr : REASONS[r].label),
  };
};

const Ctx = createContext<I18n | null>(null);

export const LangProvider = ({ children }: { children: ReactNode }) => {
  const [lang, setLangState] = useState<Lang>(initial);
  const value = useMemo(() => make(lang, (l) => {
    try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
    setLangState(l);
  }), [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

/** Text and formatting for the current language. Works without a provider (English). */
export const useT = (): I18n => useContext(Ctx) ?? make('en', () => {});

/** The small EN / عربي switch used in headers. */
export const LangSwitch = ({ className = 'dk-langbtn' }: { className?: string }) => {
  const { lang, setLang, t } = useT();
  if (!ARABIC_ENABLED) return null;
  return (
    <button className={className} onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={t('lang.switchLabel')} lang={lang === 'ar' ? 'en' : 'ar'}>
      {t('lang.switch')}
    </button>
  );
};
