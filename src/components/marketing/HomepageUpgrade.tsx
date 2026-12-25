"use client";

import { ArrowRight, ArrowUpRight, Baby, BookOpen, Check, ClipboardList, Eye, Flower2, HeartHandshake, LockKeyhole, MonitorSmartphone, Sprout } from "lucide-react";
import { InclusiveJourney } from "./InclusiveJourney";
import { SectionEyebrow } from "./SectionEyebrow";
import { TeamCarousel } from "./TeamCarousel";
import { useHome } from "./HomeContext";
import { copy, statusLabels, type CapabilityStatus, type Copy } from "./home-content";
import { MotherWindow, ProviderWindow } from "./ProductScreens";
import { moduleCatalog } from "./modules/module-catalog";

const MATERNAL_SOURCE = "https://www.unicef.org/bangladesh/en/press-releases/uncertainty-aid-commitments-threatens-bangladeshs-progress-maternal-health-unicef";
const BMMS_SOURCE = "https://pmc.ncbi.nlm.nih.gov/articles/PMC10248997/";
const NSPD_SOURCE = "https://www.tbsnews.net/bangladesh/28-total-population-have-disabilities-bbs-558590";
const UN_WOMEN_SOURCE = "https://www.unwomen.org/en/news/stories/2015/12/empowering-and-including-women-and-girls-with-disabilities";
const WHO_DISABILITY_SOURCE = "https://www.who.int/news/item/02-12-2022-health-inequities-lead-to-early-death-in-many-persons-with-disabilities";

type Stat = { value: Copy; label: Copy; source: string; href: string };
const statGroups: { id: string; title: Copy; stats: Stat[] }[] = [
  { id: "every", title: copy("Every mother in Bangladesh", "বাংলাদেশের প্রতিটি মা"), stats: [
    { value: copy("≈4,000", "≈৪,০০০"), label: copy("mothers died from pregnancy or childbirth causes in 2023", "মা ২০২৩ সালে গর্ভধারণ বা প্রসবজনিত কারণে মারা গেছেন"), source: "WHO · UNICEF · UNFPA · 2025", href: MATERNAL_SOURCE },
    { value: copy("1 in 3", "৩ জনে ১"), label: copy("women who died of maternal causes had sought care at three or more places", "মাতৃমৃত্যুর শিকার নারী তিন বা তার বেশি জায়গায় সেবা চেয়েছিলেন"), source: "BMMS 2016 · J Glob Health 2023", href: BMMS_SOURCE },
  ] },
  { id: "disability", title: copy("Mothers with disabilities", "প্রতিবন্ধিতা আছে এমন মা"), stats: [
    { value: copy("19.3 lakh", "১৯.৩ লাখ"), label: copy("women and girls in Bangladesh live with a disability", "নারী ও কিশোরী বাংলাদেশে প্রতিবন্ধিতা নিয়ে বাস করেন"), source: "BBS · NSPD 2021", href: NSPD_SOURCE },
    { value: copy("1 in 5", "৫ জনে ১"), label: copy("women worldwide live with a disability", "নারী বিশ্বজুড়ে প্রতিবন্ধিতা নিয়ে বাস করেন"), source: "UN Women · WHO", href: UN_WOMEN_SOURCE },
  ] },
];

function SourceLink({ href, children }: { href: string; children: string }) {
  return <a className="impact-source font-tag" href={href} target="_blank" rel="noreferrer" lang="en">{children}<ArrowUpRight size={14} aria-hidden="true" /><span className="home-sr-only"> (opens in a new tab)</span></a>;
}

export function ProductStrip() {
  const { t } = useHome();
  return <section className="impact-stats story-section" aria-labelledby="impact-title"><div className="home-container">
    <div className="impact-heading"><div><SectionEyebrow>{t(copy("Why this matters", "কেন এটি জরুরি"))}</SectionEyebrow><h2 id="impact-title">{t(copy("Every mother counts. ", "প্রতিটি মা গুরুত্বপূর্ণ। "))}<em>{t(copy("Including the ones care often misses.", "যাঁরা প্রায়ই যত্নের বাইরে থেকে যান, তাঁরাও।"))}</em></h2></div><p>{t(copy("PROHOR is built for mothers with disabilities and mothers without. One platform, the same care, no separate version.", "প্রহর তৈরি প্রতিবন্ধিতা আছে এবং নেই—দুই ধরনের মায়ের জন্যই। এক প্ল্যাটফর্ম, একই যত্ন, আলাদা কোনো সংস্করণ নেই।"))}</p></div>
    <div className="impact-groups">{statGroups.map(group => <article key={group.id} className={`impact-group impact-group-${group.id}`} aria-labelledby={`impact-${group.id}`}><h3 id={`impact-${group.id}`} className="font-tag">{t(group.title)}</h3><ul>{group.stats.map(stat => <li key={stat.source}><p className="impact-number">{t(stat.value)}</p><p className="impact-label">{t(stat.label)}</p><SourceLink href={stat.href}>{stat.source}</SourceLink></li>)}</ul></article>)}</div>
    <p className="impact-bridge"><HeartHandshake size={22} aria-hidden="true" /><span>{t(copy("One platform for both: no disability form, no separate sign-up, the same right to care.", "দুজনের জন্য এক প্ল্যাটফর্ম: প্রতিবন্ধিতার ফর্ম নেই, আলাদা নিবন্ধন নেই, যত্নের অধিকার একই।"))}</span></p>
  </div></section>;
}

export function MaternalFacts() {
  const { t } = useHome();
  return <div className="upgrade-maternal-facts"><p>{t(copy("Bangladesh cut its maternal mortality ratio by 79% since 2000, to 115 deaths per 100,000 live births in 2023.", "২০০০ সালের পর বাংলাদেশে মাতৃমৃত্যুর অনুপাত ৭৯% কমে ২০২৩ সালে প্রতি লাখ জীবিত জন্মে ১১৫-এ নেমেছে।"))} <SourceLink href={MATERNAL_SOURCE}>WHO · UNICEF · UNFPA · 2025</SourceLink></p><p>{t(copy("Persons with disabilities can die up to 20 years earlier, largely because of avoidable health inequities.", "প্রতিবন্ধী ব্যক্তিরা ২০ বছর পর্যন্ত আগে মারা যেতে পারেন, মূলত এড়ানো যায় এমন স্বাস্থ্যবৈষম্যের কারণে।"))} <SourceLink href={WHO_DISABILITY_SOURCE}>WHO · 2022</SourceLink></p></div>;
}

export { SupportStory } from "./HomepageCare";

export function JourneyStory() {
  const { t, openModule } = useHome();
  return <section id="features" tabIndex={-1} className="upgrade-journey story-section" aria-labelledby="journey-title"><div className="home-container"><div className="story-section-heading"><div><SectionEyebrow>{t(copy("Eight modules, one shared foundation", "আট মডিউল, একই ভিত্তি"))}</SectionEyebrow><h2 id="journey-title">{t(copy("One app for ", "এক অ্যাপ, "))}<em>{t(copy("the whole journey.", "পুরো যাত্রার জন্য।"))}</em></h2></div><p>{t(copy("From a first question to the chapters after birth. Your preferences and permissions stay part of the same experience.", "প্রথম প্রশ্ন থেকে জন্মের পরের অধ্যায়। আপনার পছন্দ ও অনুমতি থাকুক একই অভিজ্ঞতার অংশ।"))}</p></div><div className="upgrade-browser-banner"><MonitorSmartphone size={35} aria-hidden="true" /><div><strong>{t(copy("One web app. Works in your browser on any phone.", "একটি ওয়েব অ্যাপ। ফোনের ব্রাউজারেই ব্যবহার করুন।"))}</strong><p>{t(copy("Add to your home screen from your browser’s menu.", "ব্রাউজারের মেনু থেকে হোম স্ক্রিনে যোগ করুন।"))}</p></div><ArrowUpRight size={25} aria-hidden="true" /></div>
    <ul className="upgrade-module-grid" aria-label={t(copy("The eight PROHOR modules", "প্রহরের আটটি মডিউল"))}>{moduleCatalog.map(({ name, bn, icon: Icon }) => <li key={name} id={`module-${name.toLowerCase()}`}><button type="button" className="module-card" data-module-card={name.toLowerCase()} aria-haspopup="dialog" onClick={event => openModule(name, event.currentTarget)}><span className="story-screen-icon"><Icon size={25} aria-hidden="true" /></span><span className="module-card-label"><strong lang="en">{name}</strong><span lang="bn">{bn}</span></span><span className="module-card-open" aria-hidden="true"><Eye size={18} /></span><span className="home-sr-only">{t(copy(", open preview", ", নমুনা খুলুন"))}</span></button></li>)}</ul>
    <p className="module-grid-hint">{t(copy("Choose a module to see its preview.", "নমুনা দেখতে একটি মডিউল বেছে নিন।"))}</p>
    <div className="upgrade-provider-pills" aria-label={t(copy("Provider workspace concepts", "সেবাদাতার কর্মক্ষেত্রের ধারণা"))}>{[copy("Request queue", "অনুরোধের তালিকা"), copy("Consented records", "সম্মতিসহ রেকর্ড"), copy("Preferred contact", "পছন্দের যোগাযোগ"), copy("Audit trail", "কার্যকলাপের ইতিহাস")].map(text => <span key={text.en}><Check size={17} aria-hidden="true" />{t(text)}</span>)}</div></div></section>;
}


export function TeamStory() {
  const { t } = useHome();
  return <section className="upgrade-team story-section" aria-labelledby="team-title"><div className="home-container"><div className="story-section-heading"><div><SectionEyebrow>{t(copy("The people behind PROHOR", "প্রহরের পেছনের মানুষ"))}</SectionEyebrow><h2 id="team-title">{t(copy("Built with care. ", "যত্ন নিয়ে গড়া। "))}<em>{t(copy("By people who care.", "যত্নশীল মানুষের হাতে।"))}</em></h2></div><p>{t(copy("Engineers, a designer and a clinician, building inclusive tools for pregnancy, birth and early motherhood in Bangladesh.", "প্রকৌশলী, ডিজাইনার ও একজন চিকিৎসক—বাংলাদেশে গর্ভকাল, প্রসব ও মাতৃত্বের শুরুর জন্য সবার উপযোগী টুল তৈরি করছেন।"))}</p></div><TeamCarousel /></div></section>;
}

export function FinalCTA() {
  const { t, openPreferences } = useHome();
  return <section className="upgrade-final story-section" aria-labelledby="final-title"><div className="home-container"><div className="upgrade-final-card"><InclusiveJourney /><div><SectionEyebrow>{t(copy("Your care. Your way.", "আপনার যত্ন। আপনার মতো।"))}</SectionEyebrow><h2 id="final-title">{t(copy("One care journey. ", "এক যত্নের যাত্রা। "))}<em>{t(copy("Every mother’s way.", "প্রতিটি মায়ের মতো।"))}</em></h2><p>{t(copy("A more connected future starts by making room for every mother.", "আরও সংযুক্ত ভবিষ্যতের শুরু প্রতিটি মায়ের জন্য জায়গা করে দিয়ে।"))}</p><div className="story-actions"><button className="home-button" onClick={openPreferences} aria-haspopup="dialog">{t(copy("Make PROHOR yours", "প্রহরকে আপনার মতো করুন"))}<ArrowUpRight size={21} aria-hidden="true" /></button><a className="home-button home-button-secondary" href="#features">{t(copy("Explore the journey", "যাত্রাটি ঘুরে দেখুন"))}<ArrowRight size={21} aria-hidden="true" /></a></div><p className="upgrade-final-disclaimer">{t(copy("A working demo with synthetic data: requests reach the connected demo provider queue, and clinician review of content is still pending. Not an emergency service — call 999.", "কৃত্রিম তথ্যসহ চলমান ডেমো: অনুরোধ সংযুক্ত ডেমো সেবাদাতার তালিকায় পৌঁছায়, আর বিষয়বস্তুর চিকিৎসকীয় পর্যালোচনা এখনও বাকি। জরুরি সেবা নয় — ৯৯৯-এ কল করুন।"))}</p></div></div></div></section>;
}

export function AudiencePanels() {
  const { t, openModule } = useHome();
  const audiences = [
    { id: "mothers", label: copy("For mothers", "মায়েদের জন্য"), title: copy("A little more understood.", "আরও একটু বোঝাপড়া।"), body: copy("Your questions, records and preferences, with you at the centre.", "আপনার প্রশ্ন, রেকর্ড ও পছন্দের কেন্দ্রে থাকুন আপনি।"), points: [copy("Explore in Bangla or English", "বাংলা বা ইংরেজিতে ঘুরে দেখুন"), copy("Keep mother and baby records distinct", "মা ও শিশুর রেকর্ড আলাদা রাখুন"), copy("Choose the people you bring in", "কাকে যুক্ত করবেন, নিজে বেছে নিন")], module: "Adapt" as const, cta: copy("Explore your experience", "আপনার অভিজ্ঞতা দেখুন"), window: <MotherWindow /> },
    { id: "providers", label: copy("For care providers", "সেবাদাতাদের জন্য"), title: copy("A little more context.", "আরও একটু প্রাসঙ্গিক তথ্য।"), body: copy("The story a mother chooses to share, with its source and her permission.", "মায়ের বাছাই করা গল্প, তার সূত্র ও তাঁর অনুমতি।"), points: [copy("See the question in her own words", "তাঁর নিজের ভাষায় প্রশ্নটি দেখুন"), copy("Keep source and permission together", "সূত্র ও অনুমতি একসঙ্গে রাখুন"), copy("Prepare for a human conversation", "মানুষের সঙ্গে কথোপকথনের প্রস্তুতি নিন")], module: "Bondhon" as const, cta: copy("Explore the care connection", "যত্নের সংযোগ দেখুন"), window: <ProviderWindow /> },
  ];
  return <section className="upgrade-audiences story-section" id="for-you" aria-labelledby="audiences-title"><div className="home-container"><div className="story-section-heading"><div><SectionEyebrow>{t(copy("Two windows, the same care story", "দুটি জানালা, একই যত্নের গল্প"))}</SectionEyebrow><h2 id="audiences-title">{t(copy("For the mother. ", "মায়ের জন্য। "))}<em>{t(copy("For the people beside her.", "তাঁর পাশে থাকা মানুষের জন্য।"))}</em></h2></div><p>{t(copy("One shared foundation, with a different view for the person asking and the people preparing to support her.", "একই ভিত্তিতে প্রশ্ন করা মানুষ ও তাঁর সহায়তার প্রস্তুতি নেওয়া মানুষের জন্য আলাদা উপস্থাপনা।"))}</p></div><div className="upgrade-audience-panels">{audiences.map(({ id, label, title, body, points, module, cta, window }) => <article className={`upgrade-audience-${id}`} key={id}><span className="upgrade-audience-pill">{t(label)}</span><h3>{t(title)}</h3><p>{t(body)}</p><ul>{points.map(point => <li key={point.en}><Check size={19} aria-hidden="true" />{t(point)}</li>)}</ul>{window}<button type="button" className="home-button" aria-haspopup="dialog" onClick={event => openModule(module, event.currentTarget)}>{t(cta)}<ArrowUpRight size={20} aria-hidden="true" /></button></article>)}</div></div></section>;
}

export function ResponsibleCards() {
  const { t } = useHome();
  const cards = [
    { icon: BookOpen, title: copy("Evidence you can open.", "খুলে পড়ার মতো প্রমাণ।"), body: copy("Keep sources beside explanations. Say when the information does not cover the question.", "ব্যাখ্যার পাশে সূত্র থাকুক। উত্তর দেওয়ার মতো তথ্য না থাকলে সেটিও স্পষ্ট হোক।") },
    { icon: HeartHandshake, title: copy("People keep the judgment.", "বিচারবোধ থাকুক মানুষের।"), body: copy("AI helps explain information. Clinical decisions and real care belong with qualified people.", "এআই তথ্য বুঝতে সাহায্য করে। চিকিৎসার সিদ্ধান্ত ও প্রকৃত যত্ন যোগ্য মানুষের কাজ।") },
    { icon: LockKeyhole, title: copy("Permission stays with you.", "অনুমতি থাকুক আপনারই।"), body: copy("Choose the person, purpose and records. Diary and AI conversations stay outside default sharing.", "প্রাপক, উদ্দেশ্য ও রেকর্ড বেছে নিন। ডায়েরি ও এআই কথোপকথন স্বাভাবিকভাবে শেয়ার হবে না।") },
  ];
  return <section id="responsible-ai" tabIndex={-1} className="upgrade-responsible story-section" aria-labelledby="responsible-title"><div className="home-container"><div className="story-section-heading"><div><SectionEyebrow>{t(copy("Thoughtful technology", "বিবেচনাপূর্ণ প্রযুক্তি"))}</SectionEyebrow><h2 id="responsible-title">{t(copy("AI helps explain. ", "এআই বুঝতে সাহায্য করে। "))}<em>{t(copy("People provide care.", "মানুষই যত্ন দেন।"))}</em></h2></div><p>{t(copy("Useful technology starts with clear boundaries. Keep evidence, human oversight and your permission in the picture.", "উপকারী প্রযুক্তির শুরু স্পষ্ট সীমায়। সঙ্গে থাকুক প্রমাণ, মানুষের তত্ত্বাবধান ও আপনার অনুমতি।"))}</p></div><div className="upgrade-responsible-cards">{cards.map(({ icon: Icon, title, body }) => <article key={title.en}><span className="story-screen-icon"><Icon size={31} aria-hidden="true" /></span><h3>{t(title)}</h3><p>{t(body)}</p><div className="upgrade-principle-chips">{[copy("Evidence", "প্রমাণ"), copy("Human review", "মানুষের পর্যালোচনা"), copy("No diagnosis", "রোগ নির্ণয় নয়")].map(text => <span key={text.en}>{t(text)}</span>)}</div></article>)}</div></div></section>;
}

/** Proposed plans only: no payment is taken today, and safety/accessibility are never paywalled. */
export function PlansStory() {
  const { t } = useHome();
  const plans = [
    { name: copy("Free", "ফ্রি"), price: copy("৳0", "০ টাকা"), per: copy("forever", "সবসময়"),
      body: copy("For every mother, from the first day.", "প্রতিটি মায়ের জন্য, প্রথম দিন থেকেই।"),
      points: [copy("Safety information & 999", "সুরক্ষার তথ্য ও ৯৯৯"), copy("All accessibility preferences", "সব ব্যবহার-পছন্দ"), copy("Pregnancy tracker & diary", "গর্ভকালীন যাত্রা ও ডায়েরি"), copy("Source-grounded education", "সূত্রসহ স্বাস্থ্যশিক্ষা")] },
    { name: copy("Plus", "প্লাস"), price: copy("৳149", "১৪৯ টাকা"), per: copy("per month · proposed", "প্রতি মাসে · প্রস্তাবিত"),
      body: copy("For mothers who want more room and reminders.", "যে মায়েরা আরও জায়গা ও মনে করিয়ে দেওয়া চান।"),
      points: [copy("Everything in Free", "ফ্রির সবকিছু"), copy("More report history", "আরও বেশি রিপোর্টের ইতিহাস"), copy("Visit reminders", "সাক্ষাতের মনে করিয়ে দেওয়া"), copy("Family sharing extras", "পরিবারের সঙ্গে শেয়ারের বাড়তি সুবিধা")] },
    { name: copy("Doctor Pro", "ডাক্তার প্রো"), price: copy("৳599", "৫৯৯ টাকা"), per: copy("per month · proposed", "প্রতি মাসে · প্রস্তাবিত"),
      body: copy("For doctors and health workers supporting mothers.", "মায়েদের সহায়তাকারী ডাক্তার ও স্বাস্থ্যকর্মীদের জন্য।"),
      points: [copy("Consented request queue", "সম্মতিভিত্তিক অনুরোধের তালিকা"), copy("Follow-up workspace", "ফলোআপের কর্মক্ষেত্র"), copy("Audit history", "কার্যকলাপের ইতিহাস"), copy("Accessibility-aware replies", "ব্যবহার-পছন্দ অনুযায়ী উত্তর")] },
  ];
  return <section id="plans" tabIndex={-1} className="upgrade-plans story-section" aria-labelledby="plans-title"><div className="home-container">
    <div className="story-section-heading"><div><SectionEyebrow>{t(copy("Plans", "পরিকল্পনা"))}</SectionEyebrow><h2 id="plans-title">{t(copy("Free where it matters. ", "যেখানে দরকার, সেখানে ফ্রি। "))}<em>{t(copy("Honest about the rest.", "বাকিটা নিয়ে স্পষ্ট।"))}</em></h2></div><p>{t(copy("These are proposed prices for a future launch — no payment is taken today, and nothing here can be bought yet. Safety information and every accessibility preference stay free and are never paywalled.", "এগুলো ভবিষ্যৎ চালুর প্রস্তাবিত দাম — আজ কোনো টাকা নেওয়া হয় না, এখানে এখন কিছু কেনাও যায় না। সুরক্ষার তথ্য ও সব ব্যবহার-পছন্দ সবসময় ফ্রি থাকবে, কখনও পেওয়ালের পেছনে যাবে না।"))}</p></div>
    <div className="upgrade-responsible-cards">{plans.map(plan => <article key={plan.name.en} aria-label={t(plan.name)}>
      <span className="story-screen-icon"><HeartHandshake size={31} aria-hidden="true" /></span>
      <h3>{t(plan.name)}</h3>
      <p><strong>{t(plan.price)}</strong> · {t(plan.per)}</p>
      <p>{t(plan.body)}</p>
      <div className="upgrade-principle-chips">{plan.points.map(point => <span key={point.en}><Check size={16} aria-hidden="true" /> {t(point)}</span>)}</div>
    </article>)}</div>
  </div></section>;
}

/**
 * The five motherhood stages on one account. Status chips reuse the roadmap
 * vocabulary (Working / Limited / Future) and say plainly what is not live
 * yet — visit reminders, for example, are Limited (daily check, delivery not guaranteed).
 */
export function MotherhoodStagesStory() {
  const { t } = useHome();
  const stages: { icon: typeof Sprout; title: Copy; body: Copy; status: CapabilityStatus; points: Copy[] }[] = [
    { icon: Sprout, status: "Limited",
      title: copy("Stage 1 · Early pregnancy", "পর্যায় ১ · প্রাথমিক গর্ভাবস্থা"),
      body: copy("Learn what is changing, set up your health record, and prepare for your first appointments — in a form you can actually use.", "কী বদলাচ্ছে তা জানুন, স্বাস্থ্য রেকর্ড তৈরি করুন, আর প্রথম সাক্ষাতের প্রস্তুতি নিন — আপনার ব্যবহারের উপযোগীভাবে।"),
      points: [copy("Education", "স্বাস্থ্যশিক্ষা"), copy("Health-record setup", "স্বাস্থ্য রেকর্ড তৈরি"), copy("Appointment preparation", "সাক্ষাতের প্রস্তুতি"), copy("Accessible information", "সবার জন্য ব্যবহারযোগ্য তথ্য")] },
    { icon: HeartHandshake, status: "Working",
      title: copy("Stage 2 · Pregnancy continuity", "পর্যায় ২ · গর্ভাবস্থার ধারাবাহিকতা"),
      body: copy("Ask Barta, understand reports with Bujhi, and keep your Jibonrekha record together as pregnancy continues. Planned appointments are Limited (your own plan, not a booking); direct consultations are Future — today requests reach a demo queue.", "বার্তাকে প্রশ্ন করুন, বুঝি দিয়ে রিপোর্ট বুঝুন, আর গর্ভকাল এগোনোর সঙ্গে জীবনরেখার রেকর্ড একসঙ্গে রাখুন। পরিকল্পিত সাক্ষাৎ সীমিত (নিজের পরিকল্পনা, বুকিং নয়); সরাসরি পরামর্শ ভবিষ্যতের — আজ অনুরোধ ডেমো তালিকায় পৌঁছায়।"),
      points: [copy("Barta", "বার্তা"), copy("Bujhi", "বুঝি"), copy("Jibonrekha", "জীবনরেখা"), copy("Appointments · Limited", "সাক্ষাৎ · সীমিত"), copy("Direct consultations · Future", "সরাসরি পরামর্শ · ভবিষ্যৎ")] },
    { icon: ClipboardList, status: "Limited",
      title: copy("Stage 3 · Birth preparation", "পর্যায় ৩ · জন্মের প্রস্তুতি"),
      body: copy("Build a personal care plan, choose facilities, write your questions down, and keep support contacts close before the birth.", "জন্মের আগে ব্যক্তিগত যত্নের পরিকল্পনা করুন, প্রতিষ্ঠান বেছে নিন, প্রশ্ন লিখে রাখুন, আর সহায়তার যোগাযোগ কাছে রাখুন।"),
      points: [copy("Personal care plan", "ব্যক্তিগত যত্নের পরিকল্পনা"), copy("Selected facilities", "বেছে নেওয়া প্রতিষ্ঠান"), copy("Questions", "প্রশ্ন"), copy("Support contacts", "সহায়তার যোগাযোগ")] },
    { icon: Flower2, status: "Limited",
      title: copy("Stage 4 · Postpartum recovery", "পর্যায় ৪ · প্রসব-পরবর্তী সুস্থতা"),
      body: copy("Your own recovery stays in view after birth: maternal records, well-being, follow-up appointments and reviewed education.", "জন্মের পর আপনার নিজের সুস্থতাও চোখের সামনে থাকুক: মায়ের রেকর্ড, ভালো থাকা, ফলোআপ সাক্ষাৎ ও পর্যালোচিত শিক্ষা।"),
      points: [copy("Maternal records", "মায়ের রেকর্ড"), copy("Well-being", "ভালো থাকা"), copy("Follow-up appointments · Limited", "ফলোআপ সাক্ষাৎ · সীমিত"), copy("Reviewed education", "পর্যালোচিত শিক্ষা")] },
    { icon: Baby, status: "Limited",
      title: copy("Stage 5 · Early motherhood", "পর্যায় ৫ · প্রাথমিক মাতৃত্ব"),
      body: copy("Baby records and care organisation continue on the same account. Visit reminders are Limited: you can plan a visit and ask for a reminder, checked once a day — delivery is not guaranteed.", "একই অ্যাকাউন্টে শিশুর রেকর্ড ও যত্নের আয়োজন চলতে থাকে। সাক্ষাতের মনে করিয়ে দেওয়া সীমিত: সাক্ষাতের পরিকল্পনা করে মনে করিয়ে দিতে বলা যায়, দিনে একবার দেখা হয় — পৌঁছানো নিশ্চিত নয়।"),
      points: [copy("Baby records", "শিশুর রেকর্ড"), copy("Visit reminders · Limited", "সাক্ষাতের মনে করিয়ে দেওয়া · সীমিত"), copy("Care organisation", "যত্নের আয়োজন"), copy("Access to appropriate professionals", "উপযোগী পেশাজীবীর কাছে পৌঁছানো")] },
  ];
  return <section id="motherhood-stages" tabIndex={-1} className="upgrade-responsible story-section" aria-labelledby="stages-title"><div className="home-container"><div className="story-section-heading"><div><SectionEyebrow>{t(copy("Five motherhood stages", "মাতৃত্বের পাঁচ পর্যায়"))}</SectionEyebrow><h2 id="stages-title">{t(copy("One account. ", "এক অ্যাকাউন্ট। "))}<em>{t(copy("Multiple motherhood stages.", "মাতৃত্বের একাধিক পর্যায়।"))}</em></h2></div><p>{t(copy("The same account follows you from early pregnancy to early motherhood — no new sign-up at each stage. The labels say honestly what works today and what is still limited in this prototype.", "একই অ্যাকাউন্ট প্রাথমিক গর্ভাবস্থা থেকে প্রাথমিক মাতৃত্ব পর্যন্ত আপনার সঙ্গে থাকে — প্রতিটি পর্যায়ে নতুন নিবন্ধন নয়। লেবেলগুলো সৎভাবে বলে আজ কী কাজ করে, আর এই প্রোটোটাইপে কী এখনও সীমিত।"))}</p></div><div className="upgrade-responsible-cards">{stages.map(({ icon: Icon, title, body, status, points }) => <article key={title.en}><span className="story-screen-icon"><Icon size={31} aria-hidden="true" /></span><h3>{t(title)}</h3><p>{t(body)}</p><div className="upgrade-principle-chips"><span>{t(statusLabels[status])}</span>{points.map(point => <span key={point.en}>{t(point)}</span>)}</div></article>)}</div></div></section>;
}
