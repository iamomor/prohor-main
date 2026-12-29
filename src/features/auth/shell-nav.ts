/**
 * Role navigation for the signed-in app shell (AuthShell sidebar).
 *
 * Every signed-in role gets the same sidebar layout; only the destinations
 * differ. Mother-only modules (Jibonrekha, Barta, Shusthota, Bujhi, …) must
 * never appear for provider/supporter/member, and provider destinations must
 * never appear for mother/supporter. Doctor and স্বাস্থ্যকর্মী (CHW) are both
 * the `provider` workspace role (providerKinds doctor/chw), so they share
 * this nav. Pure data so unit tests can assert the role filtering.
 */
import type { MotherhoodStage } from "@/features/jibonrekha/motherhood-stage";

export type ShellRole = "mother" | "provider" | "supporter" | "member" | "admin";

export type ShellNavItem = {
  href: string;
  en: string;
  bn: string;
  /** Icon key resolved to a Lucide component in AuthShell. */
  icon: string;
  module?: string;
  /** Keep module for frame/title lookup but do not print it as a sidebar
   * sublabel (Care & support and Warning signs are both Shonket; printing
   * the tag twice read as a duplicated sidebar entry). */
  hideModuleLabel?: boolean;
  /** Home/overview entries highlight only on their exact path. */
  exact?: boolean;
};

export type ShellNavSection = { en: string; bn: string; items: ShellNavItem[] };

export type ShellNav = {
  home: string;
  accountHref: string;
  urgentHref: string;
  sections: ShellNavSection[];
  mobile: ShellNavItem[];
};

// Signed-in non-mother roles stay in their shell: /account/safety renders the
// same reviewed Shonket content under the account layout (role sidebar +
// logout + back). Public /safety is unchanged for signed-out visitors, and
// mothers keep /app/safety.
const warningSigns: ShellNavItem = {
  href: "/account/safety",
  en: "Warning signs",
  bn: "সতর্কতার লক্ষণ",
  icon: "ShieldCheck",
  module: "Shonket",
};
// Poth is intentionally for every signed-in role; non-mothers reach the same
// module under /account/poth (mother keeps /app/poth), so it belongs in
// their nav instead of being an orphan route.
const pothItem: ShellNavItem = {
  href: "/account/poth",
  en: "Find care",
  bn: "সেবা খুঁজুন",
  icon: "MapPin",
  module: "Poth",
};
const accountItem: ShellNavItem = {
  href: "/account",
  en: "Account",
  bn: "অ্যাকাউন্ট",
  icon: "UserRound",
  // Exact: /account/safety etc. must not also highlight Account.
  exact: true,
};

/**
 * Doctor vs স্বাস্থ্যকর্মী (CHW) label. Both share the `provider` workspace
 * role, so the kind is the only thing that tells them apart in the sidebar
 * and on the account page. Unknown kind (legacy provider row) keeps the
 * honest generic label rather than inventing a profession.
 */
export function providerKindLabel(
  kinds?: readonly ("doctor" | "chw")[] | null,
): { en: string; bn: string } {
  const doctor = kinds?.includes("doctor");
  const chw = kinds?.includes("chw");
  if (doctor && chw) return { en: "Doctor & health worker", bn: "ডাক্তার ও স্বাস্থ্যকর্মী" };
  if (doctor) return { en: "Doctor", bn: "ডাক্তার" };
  if (chw) return { en: "Community health worker", bn: "স্বাস্থ্যকর্মী" };
  return { en: "Care provider", bn: "সেবাদাতা" };
}

/** Sidebar role label for every role (provider kinds stay distinct). */
export function shellRoleLabel(
  role: ShellRole,
  kinds?: readonly ("doctor" | "chw")[] | null,
): { en: string; bn: string } {
  if (role === "provider") return providerKindLabel(kinds);
  if (role === "mother") return { en: "Mother", bn: "মা" };
  if (role === "supporter") return { en: "Supporter", bn: "সহায়ক" };
  if (role === "admin") return { en: "Admin", bn: "অ্যাডমিন" };
  return { en: "Member", bn: "সদস্য" };
}

export const SHELL_NAV: Record<ShellRole, ShellNav> = {
  mother: {
    home: "/app",
    accountHref: "/app/account",
    urgentHref: "/app/safety",
    sections: [
      {
        en: "Your care, your way",
        bn: "আপনার যত্ন, আপনার মতো",
        items: [
          { href: "/app", en: "Overview", bn: "সংক্ষিপ্ত বিবরণ", icon: "House", exact: true },
          { href: "/app/jibonrekha", en: "My pregnancy", bn: "আমার গর্ভাবস্থা", icon: "Activity", module: "Jibonrekha" },
          { href: "/app/ask", en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা", icon: "MessageCircle", module: "Barta" },
          { href: "/app/care", en: "Care & support", bn: "সেবা ও সহায়তা", icon: "HandHeart", module: "Shonket", hideModuleLabel: true },
        ],
      },
      {
        en: "Explore",
        bn: "আরও দেখুন",
        items: [
          { href: "/app/bondhon", en: "Sharing & supporters", bn: "শেয়ার ও সহায়ক", icon: "HandHeart", module: "Bondhon" },
          { href: "/app/bujhi", en: "Reports", bn: "রিপোর্ট", icon: "FolderOpen", module: "Bujhi" },
          { href: "/app/shusthota", en: "Wellbeing & diary", bn: "সুস্থতা ও ডায়েরি", icon: "Sprout", module: "Shusthota" },
          { href: "/app/poth", en: "Find care", bn: "সেবা খুঁজুন", icon: "MapPin", module: "Poth" },
          // Same reviewed content as public /safety; an expired session lands on sign-in, which links to /safety.
          { href: "/app/safety", en: "Warning signs", bn: "সতর্কতার লক্ষণ", icon: "ShieldCheck", module: "Shonket" },
          { href: "/app/accessibility", en: "Accessibility", bn: "অ্যাক্সেসিবিলিটি", icon: "Accessibility", module: "Adapt" },
        ],
      },
    ],
    mobile: [
      { href: "/app", en: "Home", bn: "হোম", icon: "House", exact: true },
      { href: "/app/jibonrekha", en: "Journey", bn: "সফর", icon: "Activity" },
      { href: "/app/ask", en: "Ask", bn: "জিজ্ঞাসা", icon: "MessageCircle" },
      { href: "/app/care", en: "Care", bn: "সেবা", icon: "HandHeart" },
      { href: "/app/safety", en: "Warning", bn: "সতর্কতা", icon: "ShieldCheck" },
    ],
  },
  // Doctor + স্বাস্থ্যকর্মী (CHW): care queue, Bondhon sharing, account.
  provider: {
    home: "/provider",
    accountHref: "/account",
    urgentHref: "/account/safety",
    sections: [
      {
        en: "Your work",
        bn: "আপনার কাজ",
        items: [
          { href: "/provider", en: "Care requests", bn: "সহায়তা অনুরোধ", icon: "HandHeart", exact: true },
          { href: "/provider/bondhon", en: "Bondhon requests & sharing", bn: "বন্ধনের অনুরোধ ও শেয়ার", icon: "Users", module: "Bondhon" },
        ],
      },
      { en: "More", bn: "আরও", items: [pothItem, accountItem, warningSigns] },
    ],
    mobile: [
      { href: "/provider", en: "Home", bn: "হোম", icon: "House", exact: true },
      { href: "/provider/bondhon", en: "Bondhon", bn: "বন্ধন", icon: "Users" },
      pothItem,
      { href: "/account/safety", en: "Warning", bn: "সতর্কতা", icon: "ShieldCheck" },
      { href: "/account", en: "Account", bn: "অ্যাকাউন্ট", icon: "UserRound", exact: true },
    ],
  },
  supporter: {
    home: "/supporter",
    accountHref: "/account",
    urgentHref: "/account/safety",
    sections: [
      {
        en: "Your support",
        bn: "আপনার সহায়তা",
        items: [
          { href: "/supporter", en: "Support tasks", bn: "সহায়তার কাজ", icon: "HandHeart", exact: true },
        ],
      },
      { en: "More", bn: "আরও", items: [pothItem, accountItem, warningSigns] },
    ],
    mobile: [
      { href: "/supporter", en: "Home", bn: "হোম", icon: "House", exact: true },
      pothItem,
      { href: "/account/safety", en: "Warning", bn: "সতর্কতা", icon: "ShieldCheck" },
      { href: "/account", en: "Account", bn: "অ্যাকাউন্ট", icon: "UserRound", exact: true },
    ],
  },
  member: {
    home: "/account",
    accountHref: "/account",
    urgentHref: "/account/safety",
    sections: [{ en: "Your account", bn: "আপনার অ্যাকাউন্ট", items: [accountItem, pothItem, warningSigns] }],
    mobile: [
      pothItem,
      { href: "/account/safety", en: "Warning", bn: "সতর্কতা", icon: "ShieldCheck" },
      { href: "/account", en: "Account", bn: "অ্যাকাউন্ট", icon: "UserRound", exact: true },
    ],
  },  // Platform admin: the admin panel is the whole workspace. No care
  // modules, no mother/provider/supporter destinations — an admin account
  // manages the platform (users, approvals, feedback, system) and never
  // enters a care workspace or sees a mother's health records.
  admin: {
    home: "/account/admin",
    accountHref: "/account/admin",
    urgentHref: "/safety",
    sections: [
      {
        en: "Admin panel",
        bn: "অ্যাডমিন প্যানেল",
        items: [
          { href: "/account/admin#overview", en: "Overview", bn: "সংক্ষিপ্ত বিবরণ", icon: "LayoutDashboard" },
          { href: "/account/admin#users", en: "Users", bn: "ব্যবহারকারী", icon: "Users" },
          { href: "/account/admin#approvals", en: "Doctor & CHW approvals", bn: "ডাক্তার ও স্বাস্থ্যকর্মী অনুমোদন", icon: "UserCheck" },
          { href: "/account/admin#business", en: "Business model", bn: "ব্যবসার মডেল", icon: "Settings" },
          { href: "/account/admin#feedback", en: "User feedback", bn: "ব্যবহারকারীর মতামত", icon: "Inbox" },
          { href: "/account/admin#system", en: "System status", bn: "সিস্টেমের অবস্থা", icon: "Settings" },
        ],
      },
    ],
    mobile: [
      { href: "/account/admin#overview", en: "Overview", bn: "বিবরণ", icon: "LayoutDashboard" },
      { href: "/account/admin#users", en: "Users", bn: "ব্যবহারকারী", icon: "Users" },
      { href: "/account/admin#feedback", en: "Feedback", bn: "মতামত", icon: "Inbox" },
      { href: "/account/admin#system", en: "System", bn: "সিস্টেম", icon: "Settings" },
    ],
  },
};

export function shellNavFor(role: ShellRole): ShellNav {
  return SHELL_NAV[role];
}

/**
 * Stage-aware mother nav: after a recorded birth (postpartum recovery /
 * early motherhood) the Jibonrekha entry reads "My journey / আমার যাত্রা"
 * instead of "My pregnancy / আমার গর্ভাবস্থা" — the destination holds her own
 * recovery record alongside the baby's, so it is not labelled as the baby's
 * alone (existing copy already says "Your journey after birth /
 * জন্মের পরের যাত্রা"). Same href, icon and order; label text only. The
 * mobile entry already reads "Journey / সফর" at every stage, so it is
 * unchanged. Every other role, and a mother with no derived stage (or a
 * suppressed one), gets the exact static nav above.
 */
export function shellNavForStage(
  role: ShellRole,
  stage: MotherhoodStage | null,
  stageLoading = false,
): ShellNav {
  const nav = SHELL_NAV[role];
  if (role !== "mother") return nav;
  // While her stage is still loading, use the neutral journey label so an
  // after-birth mother never sees a "My pregnancy" flash; the exact label
  // returns as soon as the derived stage is known (or known to be none).
  if (stage === null) {
    if (!stageLoading) return nav;
    return {
      ...nav,
      sections: nav.sections.map((section) => ({
        ...section,
        items: section.items.map((item) =>
          item.href === "/app/jibonrekha"
            ? { ...item, en: "My journey", bn: "আমার যাত্রা" }
            : item,
        ),
      })),
    };
  }
  const afterBirth =
    stage === "postpartum_recovery" || stage === "early_motherhood";
  const lead = EXPLORE_LEAD[stage];
  if (!afterBirth && !lead) return nav;
  return {
    ...nav,
    sections: nav.sections.map((section) => {
      const items = section.items.map((item) =>
        afterBirth && item.href === "/app/jibonrekha"
          ? { ...item, en: "My journey", bn: "আমার যাত্রা" }
          : item,
      );
      if (!lead || !items.some((item) => lead.includes(item.href))) {
        return { ...section, items };
      }
      const rank = (href: string) => {
        const index = lead.indexOf(href);
        return index === -1 ? lead.length : index;
      };
      // Stable sort: lead items first in lead order, the rest keep theirs.
      return {
        ...section,
        items: [...items].sort((a, b) => rank(a.href) - rank(b.href)),
      };
    }),
  };
}

/** Explore-section order that surfaces what the stage needs first:
 * birth preparation (S3) leads with Find care (Poth: birth place, transport,
 * bag) then Warning signs; postpartum recovery (S4) leads with Warning
 * signs (after-birth danger signs) then Find care. Reorder only — every
 * item keeps its exact label, href and icon, nothing is renamed (calling
 * Jibonrekha "Birth preparation" would hide her records behind a stage
 * name) and nothing is removed. Mobile order is unchanged (muscle memory
 * on the five fixed slots), as are all other stages and roles. */
const EXPLORE_LEAD: Partial<Record<MotherhoodStage, string[]>> = {
  birth_preparation: ["/app/poth", "/app/safety"],
  postpartum_recovery: ["/app/safety", "/app/poth"],
};

/** All sidebar destinations for a role (for titles / tests). */
export function shellNavItems(role: ShellRole): ShellNavItem[] {
  return SHELL_NAV[role].sections.flatMap((section) => section.items);
}
