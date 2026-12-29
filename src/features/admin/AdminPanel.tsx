"use client";
import { useLanguage } from "@/i18n/use-language";
import { pricingPlans } from "@/lib/membership/catalog";
import {
  BadgeCheck, CircleAlert, HandHeart, HeartPulse, Inbox, ShieldCheck,
  Stethoscope, UserRound, Users,
} from "lucide-react";
import { useMemo, useState } from "react";

/** Admin panel: overview, users and the business model at a glance.
 * Account metadata only — an admin manages the platform and never sees
 * a mother's health records, diary or reports; those move only through
 * Bondhon consent. Business figures labelled demo/illustrative are
 * proposals from the blueprint, never live revenue. */

export type AdminOverview = {
  totalUsers: number;
  mothers: number;
  doctors: number;
  healthWorkers: number;
  supporters: number;
  pendingProviders: number;
  feedbackNew: number;
  feedbackTotal: number;
  admins: number;
};

export type AdminUser = {
  userId: string;
  displayName: string;
  email: string | null;
  role: string;
  roles: string[];
  providerKinds: string[];
  providerStatus: string | null;
  isAdmin: boolean;
  createdAt: string;
  lastSignInAt: string | null;
};

export type AdminBusiness = {
  demoByPlan: Record<string, number>;
  demoActive: number;
  demoEnded: number;
};

const ROLE_LABELS: Record<string, { en: string; bn: string }> = {
  mother: { en: "Mother", bn: "মা" },
  provider: { en: "Care provider", bn: "সেবাদাতা" },
  supporter: { en: "Supporter", bn: "সহায়ক" },
  member: { en: "Member", bn: "সদস্য" },
  doctor: { en: "Doctor", bn: "ডাক্তার" },
  chw: { en: "Health worker", bn: "স্বাস্থ্যকর্মী" },
  admin: { en: "Admin", bn: "অ্যাডমিন" },
};

const ROLE_PILL: Record<string, string> = {
  mother: "bg-emerald-100 text-emerald-900",
  doctor: "bg-sky-100 text-sky-900",
  chw: "bg-teal-100 text-teal-900",
  supporter: "bg-amber-100 text-amber-900",
  member: "bg-stone-200 text-stone-800",
  provider: "bg-sky-100 text-sky-900",
  admin: "bg-rose-100 text-rose-900",
};

function useNumber() {
  const { language } = useLanguage();
  return (value: number) =>
    new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-GB").format(value);
}

export function AdminOverviewCards({ overview }: { overview: AdminOverview }) {
  const { t } = useLanguage();
  const number = useNumber();
  const attention = overview.pendingProviders + overview.feedbackNew;
  const cards = [
    { icon: Users, label: { en: "Total users", bn: "মোট ব্যবহারকারী" }, value: overview.totalUsers, href: "#users" },
    { icon: HeartPulse, label: { en: "Mothers", bn: "মা" }, value: overview.mothers, href: "#users" },
    { icon: Stethoscope, label: { en: "Doctors", bn: "ডাক্তার" }, value: overview.doctors, href: "#approvals" },
    { icon: BadgeCheck, label: { en: "Health workers", bn: "স্বাস্থ্যকর্মী" }, value: overview.healthWorkers, href: "#approvals" },
    { icon: HandHeart, label: { en: "Supporters", bn: "সহায়ক" }, value: overview.supporters, href: "#users" },
    { icon: ShieldCheck, label: { en: "Admins", bn: "অ্যাডমিন" }, value: overview.admins, href: "#users" },
  ];
  return (
    <div className="grid gap-4">
      {attention > 0 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          <span className="inline-flex items-center gap-2 font-semibold">
            <CircleAlert size={18} aria-hidden="true" />
            {t({ en: "Needs your attention", bn: "আপনার মনোযোগ দরকার" })}
          </span>
          {overview.pendingProviders > 0 && (
            <a className="font-semibold underline" href="#approvals">
              {number(overview.pendingProviders)}{" "}
              {t({ en: "doctor/CHW approvals waiting", bn: "ডাক্তার/স্বাস্থ্যকর্মী অনুমোদন বাকি" })}
            </a>
          )}
          {overview.feedbackNew > 0 && (
            <a className="font-semibold underline" href="#feedback">
              {number(overview.feedbackNew)}{" "}
              {t({ en: "new feedback to read", bn: "নতুন মতামত পড়া বাকি" })}
            </a>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => (
          <a
            key={card.label.en}
            href={card.href}
            className="grid gap-1 rounded-card border border-pro-border bg-pro-bg p-4 no-underline transition hover:border-pro-primary"
          >
            <card.icon size={20} aria-hidden="true" className="text-pro-primary" />
            <span className="text-3xl font-bold leading-none">{number(card.value)}</span>
            <span className="text-sm font-medium text-pro-muted">{t(card.label)}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

export function AdminUsers({ users }: { users: AdminUser[] }) {
  const { t, language } = useLanguage();
  const number = useNumber();
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const roleOf = (user: AdminUser): string[] => {
    if (user.isAdmin) return ["admin"];
    const roles = new Set<string>();
    for (const kind of user.providerKinds) roles.add(kind);
    for (const role of user.roles) if (role !== "provider") roles.add(role);
    if (roles.size === 0) roles.add(user.role);
    return [...roles];
  };

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: users.length };
    for (const user of users) for (const role of roleOf(user)) map[role] = (map[role] ?? 0) + 1;
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter !== "all" && !roleOf(user).includes(roleFilter)) return false;
      if (!needle) return true;
      return (
        user.displayName.toLowerCase().includes(needle) ||
        (user.email ?? "").toLowerCase().includes(needle)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, query, roleFilter]);

  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
          dateStyle: "medium",
        }).format(new Date(value))
      : t({ en: "Never", bn: "কখনো নয়" });

  const initials = (user: AdminUser) =>
    (user.displayName.trim() || user.email || "?")
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("");

  const filters = ["all", "mother", "doctor", "chw", "supporter", "member", "admin"];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t({ en: "Search name or email…", bn: "নাম বা ইমেইল খুঁজুন…" })}
          aria-label={t({ en: "Search users", bn: "ব্যবহারকারী খুঁজুন" })}
          className="min-h-11 w-full max-w-xs rounded-control border border-pro-border bg-pro-bg px-3"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label={t({ en: "Role filter", bn: "পরিচয়ের ছাঁকনি" })}>
          {filters.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={roleFilter === value}
              onClick={() => setRoleFilter(value)}
              className={`min-h-11 rounded-pill border px-3 font-semibold ${
                roleFilter === value
                  ? "border-pro-primary bg-pro-primary text-pro-on-primary"
                  : "border-pro-border bg-pro-bg"
              }`}
            >
              {value === "all" ? t({ en: "All", bn: "সব" }) : t(ROLE_LABELS[value])}
              {" "}({number(counts[value] ?? 0)})
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-pro-muted">
        {t({
          en: "Account details only. Health records, diary and reports are never shown to admins — a mother shares those only through Bondhon consent.",
          bn: "শুধু অ্যাকাউন্টের তথ্য। স্বাস্থ্য রেকর্ড, ডায়েরি ও রিপোর্ট অ্যাডমিন কখনো দেখতে পান না — মা সেগুলো শুধু বন্ধনের অনুমতিতেই ভাগ করেন।",
        })}
      </p>
      <div className="max-h-[32rem] overflow-auto rounded-card border border-pro-border">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-pro-surface">
            <tr className="border-b border-pro-border">
              <th className="px-4 py-3">{t({ en: "User", bn: "ব্যবহারকারী" })}</th>
              <th className="px-4 py-3">{t({ en: "Role", bn: "পরিচয়" })}</th>
              <th className="px-4 py-3">{t({ en: "Joined", bn: "যোগ দিয়েছেন" })}</th>
              <th className="px-4 py-3">{t({ en: "Last sign-in", bn: "শেষ সাইন ইন" })}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((user, index) => (
              <tr key={user.userId} className={index % 2 ? "bg-pro-surface/50" : "bg-pro-bg"}>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-pro-primary font-bold text-pro-on-primary">
                      {initials(user) || <UserRound size={16} />}
                    </span>
                    <span className="grid">
                      <span className="font-semibold">
                        {user.displayName || t({ en: "No name yet", bn: "নাম দেওয়া হয়নি" })}
                        {user.providerStatus === "pending" && (
                          <span className="ml-2 rounded-pill bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                            {t({ en: "Approval waiting", bn: "অনুমোদন বাকি" })}
                          </span>
                        )}
                      </span>
                      <span className="text-pro-muted" lang="en">{user.email ?? "—"}</span>
                    </span>
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap gap-1">
                    {roleOf(user).map((role) => (
                      <span key={role} className={`rounded-pill px-2 py-0.5 text-xs font-semibold ${ROLE_PILL[role] ?? ROLE_PILL.member}`}>
                        {t(ROLE_LABELS[role] ?? ROLE_LABELS.member)}
                      </span>
                    ))}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3">{date(user.createdAt)}</td>
                <td className="whitespace-nowrap px-4 py-3">{date(user.lastSignInAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="p-4 text-pro-muted">
            {t({ en: "No users match.", bn: "কোনো ব্যবহারকারী মেলেনি।" })}
          </p>
        )}
      </div>
      <p className="text-sm text-pro-muted">
        {t({ en: "Showing", bn: "দেখানো হচ্ছে" })} {number(visible.length)} / {number(users.length)}
      </p>
    </div>
  );
}

/** Business model as the admin needs to see it: six plans, what is live
 * vs demo, Care Benefits subsidy rules, and the illustrative financial
 * scenarios from the blueprint (labelled, never presented as revenue). */
export function AdminBusinessSection({ business }: { business: AdminBusiness | null }) {
  const { t } = useLanguage();
  const number = useNumber();
  const taka = (value: number) => `৳${number(value)}`;
  const billing = (plan: (typeof pricingPlans)[number]) =>
    plan.billing === "forever"
      ? t({ en: "Free forever", bn: "সবসময় ফ্রি" })
      : plan.billing === "monthly"
        ? `${taka(plan.price)} / ${t({ en: "month", bn: "মাস" })}`
        : `${taka(plan.price)} / ${number(plan.durationMonths ?? 0)} ${t({ en: "months", bn: "মাস" })}`;

  const modules = [
    { name: "Adapt", free: { en: "All accessibility", bn: "সব অ্যাক্সেসিবিলিটি" }, plus: null },
    { name: "Shonket", free: { en: "Urgent help and warnings", bn: "জরুরি সাহায্য ও সতর্কতা" }, plus: null },
    { name: "Poth", free: { en: "Checklist, print, questions", bn: "চেকলিস্ট, ছাপা, প্রশ্ন" }, plus: { en: "Named reusable visit layouts (live organizer)", bn: "নাম দেওয়া সাক্ষাতের ছক (চালু)" } },
    { name: "Jibonrekha", free: { en: "Records, timeline, export", bn: "রেকর্ড, টাইমলাইন, রপ্তানি" }, plus: { en: "Custom views and tags (later)", bn: "নিজের ভিউ ও ট্যাগ (পরে)" } },
    { name: "Bujhi", free: { en: "Report review and explanation", bn: "রিপোর্ট যাচাই ও ব্যাখ্যা" }, plus: { en: "Batch filing, collections (later)", bn: "একসাথে ফাইল, সংগ্রহ (পরে)" } },
    { name: "Barta", free: { en: "Reviewed education with sources", bn: "উৎসসহ যাচাই করা শিক্ষা" }, plus: { en: "Saved question collections (later)", bn: "সংরক্ষিত প্রশ্নের সংগ্রহ (পরে)" } },
    { name: "Shusthota", free: { en: "Private notes and history", bn: "ব্যক্তিগত নোট ও ইতিহাস" }, plus: { en: "Custom journal layouts (later)", bn: "নিজের জার্নাল ছক (পরে)" } },
    { name: "Bondhon", free: { en: "Invitation, consent, requests", bn: "আমন্ত্রণ, অনুমতি, অনুরোধ" }, plus: { en: "Eligible savings, scheduling (later)", bn: "যোগ্য সাশ্রয়, সময়সূচি (পরে)" } },
  ];

  const scenarios = [
    { label: { en: "Active mothers / paid (5%)", bn: "সক্রিয় মা / পেইড (৫%)" }, pilot: "1,000 / 50", growth: "10,000 / 500" },
    { label: { en: "Doctor Pro subscribers", bn: "ডক্টর প্রো গ্রাহক" }, pilot: "10", growth: "50" },
    { label: { en: "Subscription revenue / month", bn: "সাবস্ক্রিপশন আয় / মাস" }, pilot: taka(13440), growth: taka(104450) },
    { label: { en: "Modeled monthly result", bn: "মডেল করা মাসিক ফল" }, pilot: `−${taka(3313)}`, growth: `+${taka(10316)}` },
  ];

  return (
    <div className="grid gap-6">
      <div className="rounded-card border border-pro-border bg-pro-bg p-4">
        <p className="font-semibold">
          {t({
            en: "Essential care stays free. Membership sells optional convenience and organization — never medical accuracy, priority care, accessibility, or access to a mother's records.",
            bn: "অপরিহার্য যত্ন ফ্রি থাকবে। সদস্যপদ বিক্রি করে ঐচ্ছিক সুবিধা ও গোছানো — কখনো চিকিৎসার নির্ভুলতা, অগ্রাধিকার, অ্যাক্সেসিবিলিটি বা মায়ের রেকর্ডে প্রবেশ নয়।",
          })}
        </p>
        <p className="mt-1 text-sm text-pro-muted">
          {t({
            en: "No live payment yet: paid plans run as a no-charge demo. Prices below are proposed (blueprint v2, 24 Dec 2026).",
            bn: "এখনো লাইভ পেমেন্ট নেই: পেইড প্ল্যান বিনা খরচের ডেমো হিসেবে চলছে। নিচের দাম প্রস্তাবিত (ব্লুপ্রিন্ট v2, ২৪ ডিসেম্বর ২০২৬)।",
          })}
        </p>
        {business && (
          <p className="mt-2 text-sm">
            <strong>{number(business.demoActive)}</strong>{" "}
            {t({ en: "demo memberships active now", bn: "ডেমো সদস্যপদ এখন সক্রিয়" })} ·{" "}
            <strong>{number(business.demoEnded)}</strong>{" "}
            {t({ en: "ended", bn: "শেষ হয়েছে" })}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {pricingPlans.map((plan) => (
          <article
            key={plan.id}
            className={`grid content-start gap-2 rounded-card border p-4 ${
              plan.featured ? "border-pro-primary bg-pro-surface" : "border-pro-border bg-pro-bg"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-bold">{t(plan.name)}</h3>
              <span className={`rounded-pill px-2 py-0.5 text-xs font-semibold ${
                plan.price === 0 ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"
              }`}>
                {plan.price === 0
                  ? t({ en: "Live · free", bn: "চালু · ফ্রি" })
                  : t({ en: "Demo only", bn: "শুধু ডেমো" })}
              </span>
            </div>
            <p className="text-2xl font-bold">{billing(plan)}</p>
            <p className="text-sm text-pro-muted">{t(plan.description)}</p>
            <ul className="grid gap-1 text-sm">
              {plan.features.map((feature) => (
                <li key={feature.en}>✓ {t(feature)}</li>
              ))}
            </ul>
            {business && plan.price > 0 && (
              <p className="text-sm font-semibold">
                {number(business.demoByPlan[plan.id] ?? 0)}{" "}
                {t({ en: "demo activations", bn: "ডেমো চালু হয়েছে" })}
              </p>
            )}
          </article>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-card border border-pro-border bg-pro-bg p-4">
          <h3 className="mb-2 font-bold">{t({ en: "Care Benefits (proposed)", bn: "কেয়ার বেনিফিট (প্রস্তাবিত)" })}</h3>
          <ul className="grid gap-1 text-sm">
            <li>✓ {t({ en: "Consultation subsidy: ৳25 membership + ৳25 invited-doctor, capped ৳50 per completed eligible consultation", bn: "পরামর্শে ভর্তুকি: সদস্যপদে ৳২৫ + আমন্ত্রিত ডাক্তারে ৳২৫, যোগ্য পরামর্শপ্রতি সর্বোচ্চ ৳৫০" })}</li>
            <li>✓ {t({ en: "One discounted consultation per paid month; invitation part once per verified connection", bn: "পেইড মাসে একটি ছাড়ের পরামর্শ; আমন্ত্রণের অংশ যাচাই করা সংযোগপ্রতি একবার" })}</li>
            <li>✓ {t({ en: "Doctor receives the agreed fee; PROHOR funds the subsidy. No consultation commission.", bn: "ডাক্তার সম্মত ফি পান; ভর্তুকি দেয় প্রহর। পরামর্শে কোনো কমিশন নয়।" })}</li>
            <li>✓ {t({ en: "Gift of Care (future): family sponsors a pass; mother accepts or declines; no record access for the purchaser.", bn: "গিফট অব কেয়ার (ভবিষ্যৎ): পরিবার পাসের খরচ দেয়; মা গ্রহণ বা প্রত্যাখ্যান করেন; ক্রেতা রেকর্ড দেখতে পান না।" })}</li>
          </ul>
        </div>
        <div className="rounded-card border border-pro-border bg-pro-bg p-4">
          <h3 className="mb-2 font-bold">
            {t({ en: "Illustrative monthly scenarios — not forecasts", bn: "উদাহরণমূলক মাসিক হিসাব — পূর্বাভাস নয়" })}
          </h3>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-pro-border">
                <th className="py-2 pr-3"></th>
                <th className="py-2 pr-3">{t({ en: "Pilot", bn: "পাইলট" })}</th>
                <th className="py-2">{t({ en: "Growth", bn: "প্রবৃদ্ধি" })}</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.map((row) => (
                <tr key={row.label.en} className="border-b border-pro-border">
                  <td className="py-2 pr-3">{t(row.label)}</td>
                  <td className="py-2 pr-3 font-semibold">{row.pilot}</td>
                  <td className="py-2 font-semibold">{row.growth}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-sm text-pro-muted">
            {t({
              en: "Pilot break-even ≈ 88 paid mothers (8.8% of 1,000) under blueprint assumptions. Costs are assumptions to validate, not observed expenses.",
              bn: "ব্লুপ্রিন্টের হিসাবে পাইলটে লাভ-ক্ষতি সমান হতে ≈ ৮৮ জন পেইড মা (১,০০০-এর ৮.৮%) লাগবে। খরচগুলো যাচাই করার মতো অনুমান, প্রকৃত খরচ নয়।",
            })}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-card border border-pro-border">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-pro-surface">
            <tr className="border-b border-pro-border">
              <th className="px-4 py-3">{t({ en: "Module", bn: "মডিউল" })}</th>
              <th className="px-4 py-3">{t({ en: "Always free", bn: "সবসময় ফ্রি" })}</th>
              <th className="px-4 py-3">{t({ en: "Plus addition", bn: "প্লাসে যোগ" })}</th>
            </tr>
          </thead>
          <tbody>
            {modules.map((module, index) => (
              <tr key={module.name} className={index % 2 ? "bg-pro-surface/50" : "bg-pro-bg"}>
                <td className="px-4 py-3 font-semibold">{module.name}</td>
                <td className="px-4 py-3">{t(module.free)}</td>
                <td className="px-4 py-3">
                  {module.plus ? t(module.plus) : t({ en: "None — never paywalled", bn: "নেই — কখনো পে-ওয়াল নয়" })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="inline-flex items-center gap-2 text-sm text-pro-muted">
        <Inbox size={16} aria-hidden="true" />
        {t({
          en: "Growth engine: Bring Your Own Doctor — mother invites her own doctor, approval and consent stay separate, payment never grants approval or record access.",
          bn: "প্রবৃদ্ধির ইঞ্জিন: নিজের ডাক্তারকে আমন্ত্রণ — মা নিজের ডাক্তারকে ডাকেন, অনুমোদন ও অনুমতি আলাদা থাকে, পেমেন্ট কখনো অনুমোদন বা রেকর্ডে প্রবেশ দেয় না।",
        })}
      </p>
    </div>
  );
}
