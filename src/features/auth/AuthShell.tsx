"use client";
import { AccessPreferencesControl } from "@/components/accessibility/AccessPreferencesControl";
import { ProhorSymbol } from "@/components/marketing/HomeBrand";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import { ThemeBrandLockup } from "@/components/ui/ThemeBrandLockup";
import {
  applyPreferences,
  readLocalPreferences,
} from "@/lib/access-preferences";
import "@/styles/app-module.css";
/* Jibonrekha prototype CSS loads with AccountRecords on that route only;
   importing it here shipped ~72 KB of CSS on every signed-in page. */
import {
  Accessibility,
  Activity,
  CalendarDays,
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  FolderOpen,
  HandHeart,
  House,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Settings,
  ShieldCheck,
  Sprout,
  UserCheck,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import "./auth.css";
import { SignOutButton } from "./SignOutButton";
import { SendFeedbackButton } from "@/features/feedback/SendFeedbackButton";
import { shellNavForStage, shellRoleLabel, type ShellNavItem, type ShellRole } from "./shell-nav";
import { motherhoodStageBadgeText, useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
import * as PrototypeIcons from "@/features/jibonrekha/studio/PrototypeIcons";

const NAV_ICONS: Record<string, LucideIcon> = {
  Accessibility, Activity, FolderOpen, HandHeart, House, Inbox,
  LayoutDashboard, MapPin, MessageCircle, Settings, ShieldCheck, Sprout,
  UserCheck, UserRound, Users,
};

/** Pending dot inside a sidebar link: a click on a slow page must visibly
 * register at once, or it reads as a dead first click needing a second. */
function NavPending({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <>
      <span aria-hidden="true" className="ml-auto size-2 shrink-0 animate-pulse rounded-full bg-pro-primary motion-reduce:animate-none" />
      <span className="sr-only">{label}</span>
    </>
  );
}

const isCurrent = (pathname: string | null, href: string, exact = false) =>
  exact
    ? pathname === href
    : pathname === href || Boolean(pathname?.startsWith(`${href}/`));

// Shusthota nav points straight at /app/shusthota (no redirect hop); the old
// /app/wellbeing compatibility path aliases onto it so highlight, header
// title and module breadcrumb still recognise it mid-redirect.
const normalizePathname = (pathname: string | null) =>
  pathname && (pathname === "/app/wellbeing" || pathname.startsWith("/app/wellbeing/"))
    ? `/app/shusthota${pathname.slice("/app/wellbeing".length)}`
    : pathname;

// Mother twins under /account highlight their mother-nav entry.
const NAV_ALIASES: Record<string, string> = {
  "/account/barta": "/app/ask",
  "/account/poth": "/app/poth",
  "/account/safety": "/app/safety",
};
const aliasCurrent = (pathname: string | null, href: string) =>
  Boolean(pathname && Object.entries(NAV_ALIASES).some(([from, to]) =>
    to === href && (pathname === from || pathname.startsWith(`${from}/`))));

export function AuthShell({
  children,
  entry = false,
  nav,
  userName,
  userEmail,
  roleLabel,
  multiRole = false,
  previewPath,
}: {
  children: React.ReactNode;
  entry?: boolean;
  nav?: ShellRole;
  userName?: string | null;
  /** Shown under the name in the bottom user card; role label is the fallback. */
  userEmail?: string | null;
  /** Doctor vs স্বাস্থ্যকর্মী label for provider accounts; other roles get their shell label. */
  roleLabel?: { en: string; bn: string } | null;
  /** Account holds more than one approved role: hint where roles live. */
  multiRole?: boolean;
  previewPath?: "/app/jibonrekha" | "/app/bujhi" | "/app/bujhi/kit" | "/app/bujhi/library";
}) {
  const { language, setLanguage, t } = useLanguage();
  const routePath = usePathname();
  const pathname = normalizePathname(
    process.env.NODE_ENV === "development" ? previewPath ?? routePath : routePath,
  );
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [urgentTrigger, setUrgentTrigger] = useState<HTMLAnchorElement | null>(null);
  // Mother-only stage derivation for the sidebar badge + nav label. Other
  // roles (and the signed-out/entry shell) never fetch records and render
  // exactly as before; a failed fetch also leaves the shell unchanged.
  const motherhood = useMotherhoodStage(nav === "mother");
  const motherhoodStage = motherhood?.stage ?? null;

  useEffect(() => {
    applyPreferences(readLocalPreferences());
  }, []);

  // Every dashboard place starts from the very top. The shell layout persists
  // across client-side navigations, so the window keeps the previous page's
  // scroll position; reset it on pathname change. Hash deep links (e.g.
  // /app/accessibility#context-wallet) keep their anchor target, and
  // query-only tab changes (same pathname) never scroll.
  useLayoutEffect(() => {
    if (window.location.hash) {
      // Deep link: the target may render after async data, so retry a few
      // times; scroll-margin (auth.css) keeps it clear of the sticky header
      // and the floating Talk button/bottom nav.
      const id = decodeURIComponent(window.location.hash.slice(1));
      let tries = 0;
      const timer = window.setInterval(() => {
        const target = document.getElementById(id);
        if (target) { target.scrollIntoView({ block: "start" }); window.clearInterval(timer); }
        else if (++tries >= 20) window.clearInterval(timer);
      }, 150);
      return () => window.clearInterval(timer);
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    document.getElementById("auth-main")?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [routePath]);

  // Following a drawer link closes the drawer when the route actually
  // changes. Closing in the link's onClick unmounts the clicked link during
  // the click, which can swallow the navigation (the two-click fault).
  const [menuRoute, setMenuRoute] = useState(routePath);
  if (menuRoute !== routePath) {
    setMenuRoute(routePath);
    setMenuOpen(false);
  }

  // Drawer is a modal dialog: focus lands on Close first, background is
  // inert, body scroll locks, and growing to desktop closes it (the desktop
  // sidebar takes over; the menu button no longer exists to refocus).
  const drawerWasOpen = useRef(false);
  const drawerRoute = useRef(routePath);
  const routePathRef = useRef(routePath);
  useEffect(() => { routePathRef.current = routePath; }, [routePath]);
  useEffect(() => {
    if (!menuOpen) return;
    drawerWasOpen.current = true;
    drawerRoute.current = routePathRef.current;
    drawer.current?.querySelector<HTMLElement>("[data-drawer-close]")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => {
      if (!desktop.matches) return;
      drawerWasOpen.current = false;
      setMenuOpen(false);
      document.getElementById("auth-main")?.focus();
    };
    desktop.addEventListener("change", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      desktop.removeEventListener("change", onResize);
    };
  }, [menuOpen]);
  // Sidebar overflow must not hide the active destination (mother nav is
  // long): keep the current item visible inside the scrolling nav.
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("[data-shell-nav] [aria-current='page']")
      .forEach((item) => item.scrollIntoView({ block: "nearest" }));
  }, [routePath, menuOpen]);
  // Navigating from the drawer: focus the new page's heading/main, not the
  // (now unmounted) drawer link or the menu button behind the new page.
  useEffect(() => {
    if (!drawerWasOpen.current || menuOpen) return;
    drawerWasOpen.current = false;
    // Same-page close (X / Escape / current link) returns focus to the menu
    // button via closeMenu; only a real navigation moves focus to the page.
    if (drawerRoute.current === routePath) return;
    const main = document.getElementById("auth-main");
    const heading = main?.querySelector<HTMLElement>("h1");
    if (heading) heading.tabIndex = -1;
    (heading ?? main)?.focus();
  }, [routePath, menuOpen]);
  const closeMenuRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenuRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-menu-button]")?.focus());
  }, []);
  useEffect(() => { closeMenuRef.current = closeMenu; }, [closeMenu]);
  const closeIfCurrentPage = useCallback((href: string) => {
    if (href === window.location.pathname) closeMenu();
  }, [closeMenu]);
  // Document title follows the UI language (no EN title in BN UI, never empty).
  useEffect(() => {
    if (!nav || !pathname) return;
    const roleNav = shellNavForStage(nav, motherhoodStage, nav === "mother" && motherhoodStage === null);
    const roleItems = roleNav.sections.flatMap((section) => section.items);
    const items = [
      ...roleItems.filter((item) => !item.exact),
      { href: roleNav.accountHref, en: "Account", bn: "অ্যাকাউন্ট" },
      { href: "/account/barta", en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা" },
      { href: "/account/poth/review", en: "Access evidence review", bn: "প্রবেশ-তথ্য যাচাই" },
      { href: "/app/poth/review", en: "Access evidence review", bn: "প্রবেশ-তথ্য যাচাই" },
    ];
    const homeItem = roleItems.find((item) => item.href === roleNav.home);
    const current = pathname === roleNav.home
      ? (nav === "mother" ? { en: "Home", bn: "প্রথম পাতা" } : homeItem ?? { en: "Home", bn: "প্রথম পাতা" })
      : items.filter((item) => pathname.startsWith(item.href))
          .sort((a, b) => b.href.length - a.href.length)[0] ?? { en: "Home", bn: "প্রথম পাতা" };
    document.title = `${t(current)} | ${language === "bn" ? "প্রহর" : "PROHOR"}`;
  }, [nav, pathname, language, t, motherhoodStage]);
  function trapFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      closeMenu();
      return;
    }
    if (event.key !== "Tab" || !drawer.current) return;
    const focusable = drawer.current.querySelectorAll<HTMLElement>(
      "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])",
    );
    const first = focusable[0],
      last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  // One identical accessibility entry + panel on every module, Jibonrekha included.
  const accessPanel = () => <AccessPreferencesControl />;

  const languageToggle = (
    <div
      className="auth-lang-group"
      role="group"
      aria-label={t({ en: "Language", bn: "ভাষা" })}
    >
      <button
        type="button"
        className="auth-lang-btn"
        lang="bn"
        aria-label="বাংলা"
        aria-pressed={language === "bn"}
        onClick={() => setLanguage("bn")}
      >
        বাংলা
      </button>
      <span className="auth-lang-sep" aria-hidden="true">
        |
      </span>
      <button
        type="button"
        className="auth-lang-btn"
        lang="en"
        aria-label="EN (English)"
        aria-pressed={language === "en"}
        onClick={() => setLanguage("en")}
      >
        EN
      </button>
    </div>
  );

  const brand = (href: string, useThemeLogo = false, onNavigate?: (href: string) => void) => (
    <Link
      href={href}
      onClick={onNavigate ? () => onNavigate(href) : undefined}
      aria-label={
        useThemeLogo
          ? t({ en: "PROHOR — Home", bn: "প্রহর — প্রথম পাতা" })
          : undefined
      }
      className={`auth-brand${useThemeLogo ? " auth-brand-lockup-link" : ""}`}
    >
      {useThemeLogo ? (
        <ThemeBrandLockup />
      ) : (
        <>
          <ProhorSymbol />
          <span lang="en">PROHOR</span>
          <span className="auth-brand-divider" aria-hidden="true">
            |
          </span>
          <span className="auth-brand-bn" lang="bn">
            প্রহর
          </span>
          <span className="sr-only">{t({ en: "Home", bn: "প্রথম পাতা" })}</span>
        </>
      )}
    </Link>
  );

  if (entry) {
    return (
      <div className="auth-entry" lang={language}>
        <a href="#auth-main" className="auth-skip">
          {t({ en: "Skip to form", bn: "ফর্মে যান" })}
        </a>
        <header className="auth-header">
          <div className="auth-header-inner">
            {brand("/", true)}
            <div className="auth-header-actions">
              <Link href="/safety" className="inline-flex min-h-14 min-w-14 items-center gap-1.5 rounded-control border-2 border-pro-danger px-3 font-semibold text-pro-danger focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
                <LifeBuoy size={17} aria-hidden="true" />
                <span>{t({ en: "Urgent help", bn: "জরুরি সাহায্য" })}</span>
              </Link>
              {languageToggle}
              {accessPanel()}
              <Link href="/" className="auth-home-btn">
                <span>{t({ en: "Home", bn: "প্রথম পাতা" })}</span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </header>
        <main id="auth-main" tabIndex={-1} className="auth-main">
          {children}
        </main>
      </div>
    );
  }

  if (nav) {
    const roleNav = shellNavForStage(nav, motherhoodStage, nav === "mother" && motherhood === null);
    const roleItems = roleNav.sections.flatMap((section) => section.items);
    const mother = nav === "mother";
    // Stage badge for the sidebar identity card (mother only; null while
    // loading, on fetch failure, with no covering record, or suppressed).
    const stageBadge = mother ? motherhoodStageBadgeText(motherhood, language) : null;
    const jibonrekha = pathname === "/app/jibonrekha";
    const adaptPage = pathname === "/app/accessibility" || pathname === "/app/adapt";
    const eyebrow =
      "px-3 text-xs font-semibold text-pro-muted [&:lang(en)]:uppercase [&:lang(en)]:tracking-[0.14em]";
    const navLink = (item: ShellNavItem, onNavigate?: (href: string) => void) => {
      const current = isCurrent(pathname, item.href, item.exact) || aliasCurrent(pathname, item.href);
      const prototypeIcons = { "/app": PrototypeIcons.House, "/app/jibonrekha": PrototypeIcons.Activity, "/app/ask": PrototypeIcons.MessageCircle, "/app/care": PrototypeIcons.HandHeart, "/app/bondhon": PrototypeIcons.HandHeart, "/app/bujhi": PrototypeIcons.FolderOpen, "/app/shusthota": PrototypeIcons.Sprout, "/app/poth": PrototypeIcons.MapPin, "/app/safety": PrototypeIcons.ShieldCheck, "/app/accessibility": PrototypeIcons.Accessibility };
      const Icon = jibonrekha ? prototypeIcons[item.href as keyof typeof prototypeIcons] ?? NAV_ICONS[item.icon] ?? House : NAV_ICONS[item.icon] ?? House;
      return (
        <Link
          href={item.href}
          prefetch
          aria-current={current ? "page" : undefined}
          onClick={onNavigate ? () => onNavigate(item.href) : undefined}
          className={`${jibonrekha ? "jr-shell-nav-link" : ""} flex w-full min-h-11 items-center gap-3 rounded-field px-3 text-[0.95rem] transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus motion-reduce:transition-none ${
            current
              ? "bg-pro-surface font-semibold text-pro-primary"
              : "font-medium text-pro-text hover:bg-pro-surface/60"
          }`}
        >
          <Icon
            size={18}
            strokeWidth={1.75}
            aria-hidden="true"
            className={current ? "text-pro-primary" : "text-pro-muted"}
          />
          <span className="grid min-w-0 leading-snug">
            <span className="[overflow-wrap:break-word]">{t(item)}</span>
            {item.module && !item.hideModuleLabel && (
              <span
                lang="en"
                className="shell-nav-module text-[0.8rem] font-semibold text-pro-muted"
              >
                · {item.module}
              </span>
            )}
          </span>
          <NavPending label={t({ en: "Loading…", bn: "আনা হচ্ছে…" })} />
        </Link>
      );
    };
    // Nav scrolls; the footer is one pinned bottom card — avatar/name/email
    // + sign-out row, a divider, then the Send feedback row inside the same
    // card — identical for every role and module. The old top account card
    // and privacy/share panel are gone: account lives in this card, sharing
    // stays in Bondhon where it belongs.
    const sidebar = (onNavigate?: (href: string) => void) => (
      <>
      <nav
        data-shell-nav
        aria-label={t({ en: "PROHOR sections", bn: "প্রহরের অংশসমূহ" })}
        className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto"
      >
        {roleNav.sections.map((section) => (
          <div key={section.en} className="grid gap-2">
            <h2 className={eyebrow}>{t(section)}</h2>
            <ul className="grid gap-0.5">
              {section.items.map((item) => (
                <li key={item.href} className="w-full">{navLink(item, onNavigate)}</li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0">
        <div className="side-user-card">
          <div className="side-user-card-row">
            <Link
              href={roleNav.accountHref}
              onClick={onNavigate ? () => onNavigate(roleNav.accountHref) : undefined}
              aria-current={isCurrent(pathname, roleNav.accountHref, roleNav.accountHref === "/account") ? "page" : undefined}
              className="side-user-card-main"
            >
              <span className="side-user-card-avatar" aria-hidden="true">
                <UserRound size={16} strokeWidth={1.75} />
              </span>
              <span className="side-user-card-text">
                <span className="side-user-card-name" title={userName?.trim() || undefined}>{userName?.trim() || t({ en: "My account", bn: "আমার অ্যাকাউন্ট" })}</span>
                <span className="side-user-card-sub" title={userEmail?.trim() || undefined}>{userEmail?.trim() || t(roleLabel ?? shellRoleLabel(nav))}</span>
                {stageBadge && (
                  // Same chip class string as this file's module pill below;
                  // mt-1/w-fit only place it under the name in the card grid.
                  <span title={stageBadge} className="mt-1 block max-w-full break-words rounded-field border border-pro-border bg-pro-surface px-2 py-1 text-xs font-semibold leading-snug text-pro-primary">{stageBadge}</span>
                )}
                <span className="side-user-card-sub side-user-card-role">
                  {userEmail?.trim() ? `${t(roleLabel ?? shellRoleLabel(nav))} · ` : ""}
                  {nav === "admin"
                    ? t({ en: "Admin panel", bn: "অ্যাডমিন প্যানেল" })
                    : t({ en: "My account & roles", bn: "আমার অ্যাকাউন্ট ও পরিচয়" })}
                  {multiRole ? ` · ${t({ en: "More roles in Account", bn: "অ্যাকাউন্টে আরও পরিচয় আছে" })}` : ""}
                </span>
              </span>
            </Link>
            <SignOutButton variant="icon" className="side-user-card-signout" />
          </div>
          {nav !== "admin" && <SendFeedbackButton />}
        </div>
      </div>
      </>
    );

    const titleItems = [
      ...roleItems.filter((item) => !item.exact),
      { href: roleNav.accountHref, en: "Account", bn: "অ্যাকাউন্ট" },
      // Orphan-but-intentional routes get real header titles (longest match
      // wins, so review beats poth and barta beats account).
      { href: "/account/barta", en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা" },
      { href: "/account/poth", en: "Find care", bn: "সেবা খুঁজুন" },
      { href: "/account/poth/review", en: "Access evidence review", bn: "প্রবেশ-তথ্য যাচাই" },
      { href: "/app/poth/review", en: "Access evidence review", bn: "প্রবেশ-তথ্য যাচাই" },
      ...(mother ? [{ href: "/app/adapt", en: "Accessibility", bn: "অ্যাক্সেসিবিলিটি" }] : []),
    ];
    const homeItem = roleItems.find((item) => item.href === roleNav.home);
    const current =
      pathname === roleNav.home
        ? (mother ? { en: "Home", bn: "প্রথম পাতা" } : homeItem ?? { en: "Home", bn: "প্রথম পাতা" })
        : (titleItems
            .filter((item) => pathname?.startsWith(item.href))
            .sort((a, b) => b.href.length - a.href.length)[0] ?? {
            en: "Home",
            bn: "প্রথম পাতা",
          });
    const initial = userName?.trim() ? [...userName.trim()][0].toUpperCase() : undefined;
    // Every module page gets the same frame: back to Home + which PROHOR module you are in.
    const accountModule: ShellNavItem | undefined =
      pathname?.startsWith("/account/safety")
        ? { href: "/account/safety", en: "Warning signs", bn: "সতর্কতার লক্ষণ", icon: "ShieldCheck", module: "Shonket" }
        : pathname?.startsWith("/account/poth")
          ? { href: "/account/poth", en: "Find care", bn: "সেবা খুঁজুন", icon: "MapPin", module: "Poth" }
          : pathname?.startsWith("/account/barta")
            ? { href: "/account/barta", en: "Ask PROHOR", bn: "প্রহরকে জিজ্ঞাসা", icon: "MessageCircle", module: "Barta" }
            : undefined;
    const moduleItem = accountModule ?? (!mother || pathname === "/app"
        ? undefined
        : roleItems.find(
            (item) =>
              item.module &&
              (isCurrent(pathname, item.href) ||
                (item.module === "Adapt" &&
                  pathname?.startsWith("/app/adapt"))),
          ));

    const subPage = Boolean(
      moduleItem && pathname?.startsWith(`${moduleItem.href}/`),
    );

    return (
      <div lang={language} className="flex min-h-dvh bg-pro-bg text-pro-text">
        <a
          href="#auth-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-pro-elevated focus:p-3 focus:text-pro-primary focus:shadow-pro-3"
        >
          {t({ en: "Skip to content", bn: "মূল বিষয়বস্তুতে যান" })}
        </a>

        <div inert={menuOpen} aria-hidden={menuOpen || undefined} className={`hidden w-72 shrink-0 border-r border-pro-border bg-pro-surface/40 lg:block ${jibonrekha ? "jr-shell-sidebar" : ""}`}>
          <aside className={`auth-sidebar flex min-w-0 flex-col ${jibonrekha ? "sticky! top-0! h-dvh! gap-4 overflow-hidden! px-3 py-[18px]" : "sticky top-0 h-dvh gap-8 overflow-hidden px-5 py-6"}`}>
            <div className="auth-sidebar-brand min-w-0 px-2">{brand(roleNav.home, true)}</div>
            {sidebar()}
          </aside>
        </div>

        {menuOpen && (
          <div className="fixed inset-0 z-[60] flex lg:hidden">
            <div
              className="fixed inset-0 bg-pro-text/40"
              onClick={closeMenu}
              aria-hidden="true"
            />
            <div
              ref={drawer}
              id="auth-menu-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={t({ en: "Menu", bn: "মেনু" })}
              onKeyDown={trapFocus}
              className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto bg-pro-bg px-4 py-4 shadow-pro-3"
            >
              <div className="auth-mobile-brand flex items-center justify-between gap-2">
                {brand(roleNav.home, true, closeIfCurrentPage)}
                <button
                  type="button"
                  data-drawer-close
                  onClick={closeMenu}
                  className="grid size-11 place-items-center rounded-control text-pro-muted hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-pro-focus"
                  aria-label={t({ en: "Close menu", bn: "মেনু বন্ধ করুন" })}
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
              {/* Route change closes the drawer (effect above); a same-page link closes it here. Focus return is for the X / Escape paths. */}
              {sidebar(closeIfCurrentPage)}
            </div>
          </div>
        )}

        <div inert={menuOpen} aria-hidden={menuOpen || undefined} className="flex min-h-dvh min-w-0 flex-1 flex-col">
          <header className={`pro-shell-header z-50 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-pro-border px-4 py-2 sm:px-6 ${pathname === "/app/ask" ? "relative bg-pro-bg lg:px-10" : jibonrekha ? "jr-shell-top bg-pro-bg/95 backdrop-blur-sm" : "relative bg-pro-bg/95 backdrop-blur-sm sm:sticky sm:top-0 lg:px-10"}`}>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                ref={menuButton}
                data-menu-button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-expanded={menuOpen}
                aria-controls="auth-menu-drawer"
                aria-label={t({ en: "Open menu", bn: "মেনু খুলুন" })}
                className="grid size-11 shrink-0 place-items-center rounded-control border border-pro-border text-pro-text hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-pro-focus lg:hidden"
              >
                <Menu size={20} aria-hidden="true" />
              </button>
              <div className="grid min-w-0 leading-tight">

                <span className="hidden text-xs text-pro-muted sm:block">
                  <span lang="en">PROHOR</span> / {t(current)}
                </span>
                <span className="font-semibold leading-snug text-pro-text [overflow-wrap:break-word]">
                  {t(current)}
                </span>

              </div>
            </div>
            <div className={`flex min-w-0 max-w-full flex-wrap items-center ${jibonrekha ? "jr-shell-pills gap-2" : "gap-1.5 sm:gap-2.5"}`}>
              {mother && (pathname === "/app/poth" || pathname?.startsWith("/app/care")) ? <Link href="/app/safety" aria-haspopup="dialog"
                className="inline-flex min-h-14 min-w-14 items-center gap-1.5 rounded-pill border border-pro-danger px-3 text-sm font-semibold text-pro-danger hover:bg-pro-danger-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
                onClick={event => {
                  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                  const handled = !window.dispatchEvent(new CustomEvent(pathname === "/app/poth" ? "prohor:poth-emergency" : "prohor:care-emergency", { detail: event.currentTarget, cancelable: true }));
                  if (handled) event.preventDefault();
                }}>
                <LifeBuoy size={16} aria-hidden="true" />
                {t({ en: "Emergency", bn: "জরুরি" })}
              </Link> : <Link
                href={roleNav.urgentHref}
                aria-haspopup={jibonrekha ? "dialog" : undefined}
                onClick={jibonrekha ? event => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  setUrgentTrigger(event.currentTarget);
                } : undefined}
                data-urgent="true" className="inline-flex min-h-14 min-w-14 items-center gap-1.5 rounded-pill border border-pro-danger/60 px-2.5 text-[0.8125rem] font-semibold text-pro-danger hover:bg-pro-danger-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus sm:px-3 sm:text-sm"
              >
                <LifeBuoy size={16} aria-hidden="true" />
                <span>{t({ en: "Urgent help", bn: "জরুরি সাহায্য" })}</span>
              </Link>}
              {languageToggle}
              {accessPanel()}
              <Link
                href={roleNav.accountHref}
                aria-current={isCurrent(pathname, roleNav.accountHref, roleNav.accountHref === "/account") ? "page" : undefined}
                className="account-chip lg:!hidden"
              >
                <span className="account-chip-avatar" aria-hidden="true">{initial || "•"}</span>
                <span className="account-chip-name" title={userName?.trim() || undefined}>{userName?.trim() || t({ en: "Account", bn: "অ্যাকাউন্ট" })}</span>
                <span className="sr-only">{roleLabel ? ` · ${t(roleLabel)}` : ""} · {t({ en: "Account and roles", bn: "অ্যাকাউন্ট ও পরিচয়" })}</span>
                <ChevronRight size={16} aria-hidden="true" className="account-chip-arrow" />
              </Link>
            </div>
          </header>

          <main
            id="auth-main"
            tabIndex={-1}
            className={`app-module mx-auto w-full max-w-[1200px] flex-1 px-4 sm:px-6 lg:px-10 ${jibonrekha ? "pb-28 pt-4 lg:pb-12 lg:pt-4 jr-shell-main" : "pb-28 pt-6 lg:pb-12 lg:pt-8"}`}
          >
            {moduleItem && !jibonrekha && (
              <div className={`${adaptPage ? "mb-1" : "mb-5"} flex flex-wrap items-center justify-between gap-3`}>
                {/* One back path: on a sub-page (e.g. /app/bujhi/kit) it goes up to the module, not Home. */}
                <Link
                  href={subPage ? moduleItem.href : roleNav.home}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-field pr-2 text-sm font-semibold text-pro-primary hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  {subPage ? t(moduleItem) : t({ en: "Home", bn: "হোম" })}
                </Link>
                {!adaptPage && moduleItem.module !== "Jibonrekha" && moduleItem.module !== "Bondhon" && moduleItem.module !== "Bujhi" && moduleItem.module !== "Poth" && moduleItem.module !== "Shusthota" && moduleItem.module !== "Barta" && (<span className="inline-flex max-w-full flex-wrap items-center gap-x-2 rounded-pill border border-pro-border bg-pro-surface px-3 py-1 text-sm font-semibold text-pro-primary">
                  {(() => { const ModuleIcon = NAV_ICONS[moduleItem.icon] ?? House; return <ModuleIcon size={15} aria-hidden="true" />; })()}
                  <span lang="en">{moduleItem.module}</span>
                  <span className="min-w-0 font-normal text-pro-muted [overflow-wrap:anywhere]">
                    · {t(moduleItem)}
                  </span>
                </span>)}
              </div>
            )}
            {children}
          </main>

          {jibonrekha && urgentTrigger && <AppDialog bare open labelledBy="jr-urgent-title" returnFocusTo={urgentTrigger}
            onClose={() => setUrgentTrigger(null)} className="jr-write-dialog">
            <header className="flex items-center justify-between gap-3">
              <h2 id="jr-urgent-title" className="text-xl font-semibold">{t({ en: "Urgent help", bn: "জরুরি সাহায্য" })}</h2>
              <button type="button" className="grid size-11 place-items-center rounded-control border border-pro-border" onClick={() => setUrgentTrigger(null)}
                aria-label={t({ en: "Close", bn: "বন্ধ করুন" })}><X size={20} aria-hidden="true" /></button>
            </header>
            <div className="grid gap-2">
              {([
                ["tel:999", Phone, { en: "999 · National emergency service", bn: "৯৯৯ · জাতীয় জরুরি সেবা" }, { en: "Opens your phone dialer", bn: "ফোনের ডায়ালার খুলবে" }],
                ["tel:16263", Phone, { en: "16263 · Health advice line", bn: "১৬২৬৩ · স্বাস্থ্য বাতায়ন" }, { en: "Opens your phone dialer", bn: "ফোনের ডায়ালার খুলবে" }],
                ["/app/safety/information", ShieldCheck, { en: "Read or listen to warning signs", bn: "বিপদচিহ্ন দেখুন ও শুনুন" }, { en: "Shonket", bn: "সংকেত" }],
                ["/app/care/new", MessageCircle, { en: "Write a help request", bn: "সাহায্যের বার্তা লিখুন" }, { en: "Review before sending", bn: "পাঠানোর আগে দেখে নিন" }],
                ["/app/safety/first-24-hours", CalendarDays, { en: "The first 24 hours", bn: "প্রথম ২৪ ঘণ্টা" }, { en: "After birth", bn: "জন্মের পরের দিনের পরিকল্পনা" }],
              ] as const).map(([href, Icon, title, hint]) => {
                const content = <><span className={`jr-row-icon ${href === "tel:999" ? "bg-pro-danger-soft text-pro-danger" : ""}`}><Icon size={20} aria-hidden="true" /></span>
                  <span><b>{t(title)}</b><small>{t(hint)}</small></span><ChevronRight size={17} aria-hidden="true" /></>;
                return href.startsWith("tel:") ? <a key={href} href={href} className="jr-action-row">{content}</a>
                  : <Link key={href} href={href} className="jr-action-row" onClick={() => setUrgentTrigger(null)}>{content}</Link>;
              })}
            </div>
          </AppDialog>}

          <nav
            aria-label={t({ en: "Quick navigation", bn: "দ্রুত নেভিগেশন" })}
            className="voice-bottom-bar fixed inset-x-0 bottom-0 z-40 border-t border-pro-border bg-pro-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden"
          >
            <ul className="mx-auto grid max-w-lg gap-1 px-2 py-1.5" style={{ gridTemplateColumns: `repeat(${roleNav.mobile.length}, minmax(0, 1fr))` }}>
              {roleNav.mobile.map((item) => {
                const active = isCurrent(pathname, item.href, item.exact);
                const Icon = NAV_ICONS[item.icon] ?? House;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      prefetch
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-field px-0.5 text-xs font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${active ? "bg-pro-surface text-pro-primary" : "text-pro-muted hover:text-pro-text"}`}
                    >
                      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                      <span className="min-w-0 max-w-full px-0.5 py-0.5 text-center leading-[1.35] [overflow-wrap:break-word]">{t(item)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
    );
  }

  // Signed-out / denied shell only: every signed-in role passes nav and gets the sidebar above.
  return (
    <div lang={language} className="min-h-dvh bg-pro-bg text-pro-text">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-pro-bg focus:p-3"
      >
        {t({ en: "Skip to content", bn: "মূল বিষয়বস্তুতে যান" })}
      </a>
      <header className="auth-header auth-header-workspace">
        <div className="auth-header-inner">
          {brand("/")}
          <div className="auth-header-actions">
            <Link
              href="/safety"
              className="inline-flex min-h-14 min-w-14 items-center gap-1.5 rounded-control border-2 border-pro-danger px-3 font-semibold text-pro-danger focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
            >
              <LifeBuoy size={17} aria-hidden="true" />
              {t({ en: "Urgent help", bn: "জরুরি সাহায্য" })}
            </Link>
            {languageToggle}
            {accessPanel()}
          </div>
        </div>
      </header>
      <main
        id="auth-main"
        tabIndex={-1}
        className="pro-shell-wide max-w-7xl space-y-8 py-8"
      >
        {children}
      </main>
    </div>
  );
}
