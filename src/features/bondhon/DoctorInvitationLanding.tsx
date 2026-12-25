"use client";

import { useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { useLanguage } from "@/i18n/use-language";
import { useBondhonPageGuard } from "./use-bondhon-page-guard";
import { words } from "./bondhon-copy";
import { invitationFetch, invitationToken } from "./doctor-invitation";

const storageKey = "prohor:doctor-invite";
const authNext = "?next=%2Fdoctor-invite";
const applyPath = "/account?doctorInvite=1";
const applyAuthNext = `?next=${encodeURIComponent(applyPath)}`;

export function DoctorInviteReturn() {
  const { t } = useLanguage();
  return <AppButton href="/doctor-invite" variant="secondary">{t(words("Return to doctor invitation", "চিকিৎসকের আমন্ত্রণে ফিরুন"))}</AppButton>;
}

export function DoctorInvitationLanding({ account, unavailable }: { account: { id: string; name: string } | null; unavailable: boolean }) {
  const { t } = useLanguage();
  const privateRoot = useBondhonPageGuard();
  const token = useRef("");
  const lock = useRef(false);
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState<"pending" | "verified">();
  const [error, setError] = useState("");

  useEffect(() => {
    function readLink() {
      const fragment = location.hash.slice(1);
      try {
        if (fragment) {
          if (invitationToken.safeParse(fragment).success) sessionStorage.setItem(storageKey, fragment);
          else sessionStorage.removeItem(storageKey);
        }
        const candidate = fragment || sessionStorage.getItem(storageKey);
        token.current = invitationToken.safeParse(candidate).success ? candidate! : "";
      } catch {
        token.current = invitationToken.safeParse(fragment).success ? fragment : "";
        setStorageFailed(true);
      }
      if (fragment) history.replaceState(history.state, "", location.pathname);
      if (fragment) { setAccepted(undefined); setError(""); }
      setHasToken(Boolean(token.current));
      setReady(true);
    }
    const frame = requestAnimationFrame(readLink);
    window.addEventListener("hashchange", readLink);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", readLink); };
  }, []);

  async function accept() {
    if (!account || !token.current || lock.current) return;
    const submitted = token.current;
    lock.current = true; setBusy(true); setError("");
    try {
      const { status, data } = await invitationFetch(account.id, { action: "accept", token: submitted });
      if (token.current !== submitted) return;
      if (status === 200 && data.accepted === true && (data.verification === "pending" || data.verification === "verified")) {
        token.current = "";
        try { sessionStorage.removeItem(storageKey); } catch { /* Already removed from the URL. */ }
        setHasToken(false); setAccepted(data.verification);
      } else setError(data.code || "unavailable");
    } catch { if (token.current === submitted) setError("unavailable"); }
    finally { lock.current = false; setBusy(false); }
  }

  const errorText = error === "doctor_required"
    ? t(words("This account cannot accept as a doctor yet. Check your doctor application in Account, or reopen the link after signing in to your doctor account.", "এই অ্যাকাউন্ট থেকে এখনো চিকিৎসক হিসেবে আমন্ত্রণ গ্রহণ করা যায় না। অ্যাকাউন্টে চিকিৎসকের আবেদন দেখুন, অথবা চিকিৎসকের অ্যাকাউন্টে সাইন ইন করে লিংকটি আবার খুলুন।"))
    : error === "invitation_unavailable"
      ? t(words("This invitation is unavailable. It may have expired, been revoked, or already been claimed. Ask the person who invited you for a new link.", "এই আমন্ত্রণটি ব্যবহার করা যাচ্ছে না। মেয়াদ শেষ হতে পারে, বাতিল হতে পারে বা কেউ আগেই গ্রহণ করেছেন। যিনি আমন্ত্রণ পাঠিয়েছেন, তাঁর কাছে নতুন লিংক চান।"))
      : error === "rate_limited"
        ? t(words("Too many attempts. Wait a moment and try again.", "অনেকবার চেষ্টা করা হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।"))
        : error === "account_changed" || error === "session_required"
          ? t(words("Your session changed. Reload this page and check the signed-in account.", "আপনার সেশন বদলেছে। পেজটি আবার লোড করে সাইন-ইন করা অ্যাকাউন্ট দেখে নিন।"))
          : t(words("We couldn’t confirm acceptance. Check your connection and try again.", "আমন্ত্রণ গ্রহণ নিশ্চিত করা যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।"));

  return <div ref={privateRoot}>
    <AppCard className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t(words("An invitation to join PROHOR as a doctor", "প্রহরে চিকিৎসক হিসেবে যোগ দেওয়ার আমন্ত্রণ"))}</h1>
      <p>{t(words("PROHOR helps families organize maternal care. Someone who already knows you sent this invitation so you can continue care through consent-based communication.", "প্রহর পরিবারকে মাতৃসেবা গুছিয়ে নিতে সাহায্য করে। আপনার পরিচিত একজন এই আমন্ত্রণ পাঠিয়েছেন, যাতে সম্মতিভিত্তিক যোগাযোগে সেবা চালিয়ে যেতে পারেন।"))}</p>
      <p>{t(words("Joining is voluntary. Doctor Free is available. Provider tools require verification and the mother’s consent. Accepting this invitation shares no patient records.", "যোগ দেওয়া ঐচ্ছিক। ডক্টর ফ্রি ব্যবহার করা যায়। সেবাদাতার টুল ব্যবহার করতে যাচাই ও মায়ের সম্মতি প্রয়োজন। আমন্ত্রণ গ্রহণ করলে রোগীর কোনো রেকর্ড শেয়ার হয় না।"))}</p>
      {unavailable ? <p role="alert">{t(words("Sign-in could not be verified. Reload this page to try again.", "সাইন-ইন নিশ্চিত করা যায়নি। আবার চেষ্টা করতে পেজটি লোড করুন।"))}</p>
        : !ready ? <p role="status">{t(words("Opening invitation…", "আমন্ত্রণ খোলা হচ্ছে…"))}</p>
        : accepted ? <div role="status" className="grid gap-2">
          <p className="font-semibold">{t(words("Invitation accepted", "আমন্ত্রণ গ্রহণ করা হয়েছে"))}</p>
          <p>{accepted === "pending"
            ? t(words("Your doctor verification is still pending. You can check its status in Account.", "চিকিৎসকের যাচাই এখনো বাকি। অ্যাকাউন্টে এর অবস্থা দেখতে পারেন।"))
            : t(words("The mother can now review your account and choose whether to send a request.", "মা এখন আপনার অ্যাকাউন্ট দেখে অনুরোধ পাঠাবেন কি না ঠিক করতে পারবেন।"))}</p>
        </div> : !hasToken ? <div className="grid justify-items-start gap-3">
          <p>{t(words(
            "A mother who knows you may have shared this generic link herself. It carries no health data and shares no records. You can apply to join PROHOR as a doctor from here.",
            "আপনার পরিচিত কোনো মা নিজে এই সাধারণ লিংকটি পাঠিয়ে থাকতে পারেন। এতে স্বাস্থ্যের কোনো তথ্য নেই, কোনো রেকর্ডও শেয়ার হয় না। এখান থেকে চিকিৎসক হিসেবে প্রহরে যোগ দিতে আবেদন করতে পারবেন।",
          ))}</p>
          <ol className="grid list-decimal gap-1 ps-5">
            <li>{t(words("Apply with your credentials. The PROHOR team reviews the application; while it is pending you cannot see any mother’s records.", "আপনার যোগ্যতার তথ্য দিয়ে আবেদন করুন। প্রহর দল আবেদনটি যাচাই করবে; যাচাই বাকি থাকলে কোনো মায়ের রেকর্ড দেখতে পাবেন না।"))}</li>
            <li>{t(words("Team approval is not by itself proof of clinical credentials, and paying never grants approval, priority or ranking.", "দলের অনুমোদন মানেই চিকিৎসকের যোগ্যতার প্রমাণ নয়, আর টাকা দিলে অনুমোদন, অগ্রাধিকার বা র‍্যাংকিং পাওয়া যায় না।"))}</li>
            <li>{t(words("After approval, a mother must separately choose you and consent before you can see anything she shares. Requests and responses are never guaranteed.", "অনুমোদনের পর মাকে আলাদাভাবে আপনাকে বেছে নিয়ে সম্মতি দিতে হবে, তবেই তিনি যা শেয়ার করবেন তা দেখতে পাবেন। অনুরোধ বা উত্তরের কোনো নিশ্চয়তা নেই।"))}</li>
          </ol>
          {account ? <>
            <p className="break-words">{t(words("Signed in as", "যে অ্যাকাউন্টে সাইন ইন করেছেন"))} <strong>{account.name}</strong></p>
            <AppButton href={applyPath}>{t(words("Apply as a doctor", "চিকিৎসক হিসেবে আবেদন করুন"))}</AppButton>
          </> : <div className="flex flex-wrap gap-2">
            <AppButton href={`/sign-in${applyAuthNext}`}>{t(words("Sign in to apply", "আবেদন করতে সাইন ইন করুন"))}</AppButton>
            <AppButton variant="secondary" href={`/sign-up${applyAuthNext}`}>{t(words("Register as a doctor", "চিকিৎসক হিসেবে নিবন্ধন করুন"))}</AppButton>
          </div>}
          <p>{t(words(
            "If you received a personal invitation link instead, open that full link to accept that invitation.",
            "এর বদলে ব্যক্তিগত আমন্ত্রণের লিংক পেয়ে থাকলে, সেই আমন্ত্রণ গ্রহণ করতে সম্পূর্ণ লিংকটি খুলুন।",
          ))}</p>
        </div>
        : account ? <div className="grid justify-items-start gap-3">
          <p className="break-words">{t(words("Signed in as", "যে অ্যাকাউন্টে সাইন ইন করেছেন"))} <strong>{account.name}</strong></p>
          <AppButton disabled={busy || error === "account_changed" || error === "session_required"} onClick={() => void accept()}>
            {busy ? t(words("Accepting…", "গ্রহণ করা হচ্ছে…")) : t(words("Accept invitation", "আমন্ত্রণ গ্রহণ করুন"))}
          </AppButton>
        </div> : <div className="grid gap-3">
          <p>{t(words("Sign in to your doctor account, or choose the doctor role when registering. If email confirmation opens another tab, reopen the original invitation link after signing in.", "চিকিৎসকের অ্যাকাউন্টে সাইন ইন করুন, অথবা নিবন্ধনের সময় চিকিৎসকের ভূমিকা বেছে নিন। ইমেইল নিশ্চিতকরণ অন্য ট্যাবে খুললে সাইন ইন করার পর মূল আমন্ত্রণের লিংকটি আবার খুলুন।"))}</p>
          <div className="flex flex-wrap gap-2">
            <AppButton href={`/sign-in${authNext}`}>{t(words("Sign in", "সাইন ইন করুন"))}</AppButton>
            <AppButton variant="secondary" href={`/sign-up${authNext}`}>{t(words("Register as a doctor", "চিকিৎসক হিসেবে নিবন্ধন করুন"))}</AppButton>
          </div>
        </div>}
      {error && <p role="alert">{errorText}</p>}
      {storageFailed && !accepted && hasToken && <p role="status">{t(words("If you leave this page, reopen the original invitation link to return.", "এই পেজ ছেড়ে গেলে ফিরতে মূল আমন্ত্রণের লিংকটি আবার খুলুন।"))}</p>}
      {account && (hasToken || accepted) && <AppButton className="justify-self-start" variant="secondary" href="/account?doctorInvite=1">{t(words("Doctor onboarding and account", "চিকিৎসকের নিবন্ধন ও অ্যাকাউন্ট"))}</AppButton>}
    </AppCard>
  </div>;
}
