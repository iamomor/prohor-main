"use client";
import { useLanguage } from "@/i18n/use-language";
import { useMemo, useState } from "react";

/** Admin panel overview + user list. Account metadata only: an admin
 * manages the platform and never sees a mother's health records, diary
 * or reports — those move only through Bondhon consent. */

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

const ROLE_LABELS: Record<string, { en: string; bn: string }> = {
  mother: { en: "Mother", bn: "মা" },
  provider: { en: "Care provider", bn: "সেবাদাতা" },
  supporter: { en: "Supporter", bn: "সহায়ক" },
  member: { en: "Member", bn: "সদস্য" },
  doctor: { en: "Doctor", bn: "ডাক্তার" },
  chw: { en: "Health worker", bn: "স্বাস্থ্যকর্মী" },
  admin: { en: "Admin", bn: "অ্যাডমিন" },
};

export function AdminOverviewCards({ overview }: { overview: AdminOverview }) {
  const { t, language } = useLanguage();
  const number = (value: number) =>
    new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-GB").format(value);
  const cards: { label: { en: string; bn: string }; value: number; href?: string }[] = [
    { label: { en: "Total users", bn: "মোট ব্যবহারকারী" }, value: overview.totalUsers, href: "#users" },
    { label: { en: "Mothers", bn: "মা" }, value: overview.mothers },
    { label: { en: "Doctors", bn: "ডাক্তার" }, value: overview.doctors },
    { label: { en: "Health workers", bn: "স্বাস্থ্যকর্মী" }, value: overview.healthWorkers },
    { label: { en: "Supporters", bn: "সহায়ক" }, value: overview.supporters },
    { label: { en: "Approvals waiting", bn: "অনুমোদন বাকি" }, value: overview.pendingProviders, href: "#approvals" },
    { label: { en: "New feedback", bn: "নতুন মতামত" }, value: overview.feedbackNew, href: "#feedback" },
    { label: { en: "Admins", bn: "অ্যাডমিন" }, value: overview.admins },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cards.map((card) => {
        const body = (
          <>
            <span className="text-2xl font-bold">{number(card.value)}</span>
            <span className="text-sm text-pro-muted">{t(card.label)}</span>
          </>
        );
        const className =
          "flex flex-col gap-1 rounded-control border border-pro-border bg-pro-surface px-4 py-3";
        return card.href ? (
          <a key={card.label.en} href={card.href} className={`${className} no-underline`}>
            {body}
          </a>
        ) : (
          <div key={card.label.en} className={className}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function AdminUsers({ users }: { users: AdminUser[] }) {
  const { t, language } = useLanguage();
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

  const filters = ["all", "mother", "doctor", "chw", "supporter", "member", "admin"];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t({ en: "Search name or email", bn: "নাম বা ইমেইল খুঁজুন" })}
          aria-label={t({ en: "Search users", bn: "ব্যবহারকারী খুঁজুন" })}
          className="min-h-11 rounded-control border border-pro-border bg-pro-surface px-3"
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
                  : "border-pro-border"
              }`}
            >
              {value === "all" ? t({ en: "All", bn: "সব" }) : t(ROLE_LABELS[value])}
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
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-pro-border">
              <th className="py-2 pr-3">{t({ en: "Name", bn: "নাম" })}</th>
              <th className="py-2 pr-3">{t({ en: "Email", bn: "ইমেইল" })}</th>
              <th className="py-2 pr-3">{t({ en: "Role", bn: "পরিচয়" })}</th>
              <th className="py-2 pr-3">{t({ en: "Joined", bn: "যোগ দিয়েছেন" })}</th>
              <th className="py-2">{t({ en: "Last sign-in", bn: "শেষ সাইন ইন" })}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((user) => (
              <tr key={user.userId} className="border-b border-pro-border">
                <td className="py-2 pr-3 font-semibold">
                  {user.displayName || t({ en: "No name yet", bn: "নাম দেওয়া হয়নি" })}
                  {user.providerStatus === "pending" && (
                    <span className="ml-2 rounded-pill border border-pro-border px-2 py-0.5 text-xs font-semibold">
                      {t({ en: "Approval waiting", bn: "অনুমোদন বাকি" })}
                    </span>
                  )}
                </td>
                <td className="py-2 pr-3" lang="en">{user.email ?? "—"}</td>
                <td className="py-2 pr-3">
                  {roleOf(user).map((role) => t(ROLE_LABELS[role] ?? ROLE_LABELS.member)).join(" · ")}
                </td>
                <td className="py-2 pr-3">{date(user.createdAt)}</td>
                <td className="py-2">{date(user.lastSignInAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="py-4 text-pro-muted">
            {t({ en: "No users match.", bn: "কোনো ব্যবহারকারী মেলেনি।" })}
          </p>
        )}
      </div>
    </div>
  );
}
