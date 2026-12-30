import type { ReactNode } from 'react';
import { LEGAL_VERSION } from '../lib/session';
import { Logo } from '../lib/ui';

/**
 * Privacy policy, terms and account-deletion pages. They are public (no sign-in) because the
 * store listings link to them: https://<your-domain>/#privacy, #terms and #delete-account.
 *
 * BEFORE RELEASE: replace the bracketed placeholders and have a lawyer review the text
 * (Egypt Personal Data Protection Law 151/2020 and its executive regulations).
 */
const COMPANY = '[COMPANY LEGAL NAME]';
const CONTACT = '[privacy@your-domain]';
const ADDRESS = '[REGISTERED ADDRESS, CAIRO, EGYPT]';

const Page = ({ title, titleAr, children }: { title: string; titleAr: string; children: ReactNode }) => (
  <div className="dk lt ap fx" style={{ minHeight: '100vh', paddingTop: 'var(--sat)' }}>
    <article className="col" style={{ maxWidth: 720, margin: '0 auto', padding: '28px 22px 60px', gap: 12, lineHeight: 1.6 }}>
      <a href="#" aria-label="Back" style={{ textDecoration: 'none' }}><Logo /></a>
      <h1 className="display" style={{ margin: '8px 0 0', fontSize: 30 }}>{title}</h1>
      <div className="muted" dir="rtl" lang="ar" style={{ fontSize: 18 }}>{titleAr}</div>
      <div className="faint" style={{ fontSize: 12.5 }}>Version {LEGAL_VERSION}</div>
      {children}
    </article>
  </div>
);

const H = ({ children }: { children: ReactNode }) => <h2 className="display" style={{ fontSize: 19, margin: '14px 0 0' }}>{children}</h2>;
const Ar = ({ children }: { children: ReactNode }) => (
  <p dir="rtl" lang="ar" style={{ margin: 0, fontFamily: 'var(--arabic)', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 14px' }}>{children}</p>
);

export const PrivacyPage = () => (
  <Page title="Privacy policy" titleAr="سياسة الخصوصية">
    <Ar>
      دورك بيحفظ رقم موبايلك واسمك وبيانات الحجز، والبيانات الصحية اللي انت بتكتبها (زي الحساسية والأمراض وسبب الزيارة)،
      وبيشاركها بس مع العيادة اللي انت حاجز عندها. تقدر تمسح حسابك وكل بياناتك في أي وقت من صفحة البروفايل.
      لو استخدمت المساعد الصحي، رسايلك بتتبعت لمزوّد الذكاء الاصطناعي (Groq أو Anthropic) عشان يكتب الرد، ودورك مش بيحتفظ بالمحادثة. وبعد موافقتك، اللي بتكتبه عن شكوتك وانت بتحجز بيتبعت له كمان عشان يقدّر الكشف هياخد قد إيه.
    </Ar>
    <p>
      {COMPANY} (“Dorak”, “we”) runs the Dorak apps, the Dorak WhatsApp booking assistant and the clinic tools. This policy explains
      what we collect, why, who sees it and the choices you have. Contact: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, {ADDRESS}.
    </p>
    <H>What we collect</H>
    <ul>
      <li><strong>Account:</strong> your mobile number and name. We sign you in with a one-time code; we never ask for a password.</li>
      <li><strong>Bookings:</strong> the clinic, day and time range, the reason for the visit and the short note you write, your place in line, when you arrive, the day your doctor asks you to come back, the amount the clinic records that you paid, visits you missed (a clinic may ask for a deposit after repeated misses; you pay the clinic directly), and the stars you give the visit. The doctor sees stars only as totals, once at least three patients have rated.</li>
      <li><strong>Health details you choose to add:</strong> birth year, sex, blood type, allergies, conditions, medications, emergency contact, family members and their health details, papers (titles of prescriptions and tests, and the photos or PDFs of them you add, which only you can open) and your visit history.</li>
      <li><strong>Messages:</strong> WhatsApp messages you send to a clinic’s Dorak number, and the updates we send you.</li>
      <li><strong>Medicines:</strong> the medicines you add (name, dose, form, times, who they are for) and each dose you mark taken or skipped. If you turn on WhatsApp updates, we send a WhatsApp alert with the medicine’s name and dose when each dose is due. Your phone also shows its own alert, which never leaves the phone.</li>
      <li><strong>Health assistant (optional, only after you agree in the chat):</strong> the messages you write to the health assistant. They are sent to our AI provider to write the answer and are not stored by Dorak. Once you agree, what you write about your problem when you book is also sent to it, without your name or number, to estimate how long the visit will take; the chat stays on your screen and is gone when you close the app. If you report an answer, that answer and the message it replied to are saved so we can review it.</li>
      <li><strong>Device:</strong> a push-notification token if you allow notifications. We do not collect contacts or advertising identifiers, and we do not use analytics or advertising SDKs.</li>
      <li><strong>Crash reports:</strong> if the app breaks, it sends us the technical error and the name of the screen, without your name, number or account, so we can fix it.</li>
      <li><strong>Doctors who ask to join:</strong> name, specialty, medical syndicate number, clinic address and phone, so we can check and list the clinic.</li>
      <li><strong>Location, only if you allow it:</strong> while your live-turn screen is open, the app reads your phone’s location to show how far you are from the clinic and when to leave home. Your exact location stays on your phone: it is never sent to Dorak or stored on our servers, and the app stops reading it when you leave that screen. The map pictures for the area on screen are downloaded from our map provider (OpenFreeMap), which therefore sees the rough area being viewed. You can say no, or turn it off in your phone’s settings; the app works without it.</li>
    </ul>
    <H>Why we use it</H>
    <p>To book your visit, keep you updated on your turn, let the clinic prepare for your visit, keep your own medical record and keep the service secure (for example, limiting sign-in attempts). We do not sell your data and we do not use it for advertising.</p>
    <H>Who sees it</H>
    <ul>
      <li><strong>The clinic you book</strong> (the doctor and the secretary) sees your name, number, visit reason and note, and the health details in your profile so the doctor can treat you safely.</li>
      <li><strong>Other patients</strong> never see your name or number; the line shows only token numbers.</li>
      <li><strong>Service providers</strong> who process data for us under contract: our hosting and database provider, Meta (WhatsApp Business), our SMS provider for sign-in codes, Google Firebase for push notifications, OpenFreeMap for map pictures (it sees only the map area shown), Anthropic or Groq, to label the intent of unclear WhatsApp messages (the message text is sent, nothing else from your profile) and, if you use the AI medical assistant, to write its answers (the chat text is sent, without your name, number or profile).</li>
      <li><strong>Authorities</strong> when Egyptian law requires it.</li>
    </ul>
    <H>Where and how long</H>
    <p>Your data is stored encrypted in transit and at rest with our hosting provider [HOSTING REGION]. We keep your account until you delete it. Clinic activity logs without your profile are kept up to [N] months for security and dispute resolution, then deleted. Sign-in codes are deleted after one day.</p>
    <H>Your rights</H>
    <p>
      You can see and correct your data in the app at any time, withdraw optional consents, and delete your account and data from
      Profile → Delete my account (or see <a href="#delete-account">how to delete your account</a>). You can also email us to ask for a copy of
      your data or to object to any use. You may complain to Egypt’s Personal Data Protection Center.
    </p>
    <H>Children</H>
    <p>Accounts are for adults (18+). Parents and guardians add children as family members and manage their details.</p>
    <H>Changes</H>
    <p>If we change this policy we will show the new version in the app and ask you to accept it again when the change matters.</p>
  </Page>
);

export const TermsPage = () => (
  <Page title="Terms of use" titleAr="شروط الاستخدام">
    <Ar>
      دورك أداة حجز ومتابعة دور في العيادة، ومش بديل عن الطبيب أو الطوارئ. في حالة طارئة اتصل بـ ١٢٣ أو روح أقرب مستشفى.
    </Ar>
    <p>These terms are an agreement between you and {COMPANY}. By using Dorak you accept them.</p>
    <H>The service</H>
    <p>Dorak lets you book a time range at a clinic, follow your place in line and keep your health record. Times are estimates: doctors run late, urgent cases come first and visits take as long as they need. The clinic, not Dorak, provides medical care and is responsible for it.</p>
    <H>Not for emergencies</H>
    <p>Do not use Dorak for emergencies. Call 123 (ambulance) or go to the nearest emergency department.</p>
    <H>The health assistant</H>
    <p>The health assistant is an optional guide written by an AI model. It helps you judge how soon to be seen and which kind of doctor fits. It can be wrong, it is not a diagnosis or a prescription, and it never replaces a doctor. Do not rely on it in an emergency: call 123.</p>
    <H>Your account</H>
    <p>Use your own mobile number and keep sign-in codes private. Tell us if you think someone else used your account. You are responsible for the details you enter, including for family members you add with their permission.</p>
    <H>Bookings and the line</H>
    <p>If you are not checked in when your turn comes, you move behind the patient being called; after three missed turns the visit counts as missed. You can push yourself back twice per visit. Clinics may cancel or move bookings when needed; we will tell you.</p>
    <H>Fair use</H>
    <p>Don’t book visits you don’t intend to keep, abuse clinic staff, or try to break or overload the service. We may suspend accounts that do.</p>
    <H>Liability</H>
    <p>Dorak is provided as is. To the extent Egyptian law allows, we are not liable for waiting times, a clinic’s decisions or medical outcomes.</p>
    <H>Law</H>
    <p>These terms are governed by the laws of the Arab Republic of Egypt. Contact: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
  </Page>
);

export const DeleteAccountPage = () => (
  <Page title="Delete your account" titleAr="مسح الحساب">
    <Ar>من التطبيق: البروفايل ← مسح حسابي ← اكتب DELETE. أو ابعتلنا إيميل من رقمك المسجل وهنمسحه خلال ٣٠ يوم.</Ar>
    <p><strong>In the app:</strong> open Dorak, sign in, go to <strong>Profile → Delete my account</strong> and type DELETE to confirm.</p>
    <p><strong>Without the app:</strong> email <a href={`mailto:${CONTACT}?subject=Delete%20my%20dorak%20account`}>{CONTACT}</a> from any address with the mobile number of your account. We will confirm by sending a code to that number and delete the account within 30 days.</p>
    <H>What is deleted</H>
    <p>Your profile and health details, family members, papers, visit history, push tokens and sessions. Upcoming visits are cancelled. Your mobile number is freed, so you can sign up again later with a fresh account.</p>
    <H>What is kept</H>
    <p>Clinic activity logs that no longer identify you (the booking shows as “Deleted”) for up to [N] months, for security and to resolve disputes, then they are removed.</p>
  </Page>
);
