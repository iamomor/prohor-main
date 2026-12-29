"use client";
import { useLanguage } from "@/i18n/use-language";
import { safeAuthReturnPath } from "@/lib/routes";
import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { AuthStory } from "./AuthStory";

/** Forgot-password and reset-password forms, in the same auth panel as
 * sign-in. The recovery link is mailed by Supabase Auth through
 * /auth/password-reset and returns via /auth/callback to /reset-password;
 * neither form ever reveals whether an email address has an account. */

function PanelTop() {
  const { t } = useLanguage();
  return (
    <div className="auth-panel-top">
      <Link href="/sign-in" className="auth-panel-back">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>{t({ en: "Back to sign in", bn: "সাইন ইনে ফিরুন" })}</span>
      </Link>
      <span className="auth-safe-badge">
        <ShieldCheck size={14} aria-hidden="true" />
        <span>{t({ en: "Secure & Confidential", bn: "নিরাপদ ও গোপনীয়" })}</span>
      </span>
    </div>
  );
}

export function ForgotPassword({ next = "/app", notice = "" }: { next?: string; notice?: string }) {
  const { t, language } = useLanguage();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState(notice);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const safeNext = safeAuthReturnPath(next);

  const messages: Record<string, { en: string; bn: string }> = {
    "check-email": {
      en: "If this address has a PROHOR account, a password reset link is on its way. Open it in this same browser, and check spam/promotions if it does not arrive in a few minutes.",
      bn: "এই ঠিকানায় প্রহর অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক পাঠানো হয়েছে। লিংকটি এই ব্রাউজারেই খুলুন; কয়েক মিনিটে না এলে spam/promotions ফোল্ডার দেখুন।",
    },
    "link-expired": {
      en: "That reset link is invalid or expired. Request a new one below.",
      bn: "পাসওয়ার্ড বদলানোর লিংকটি ভুল বা মেয়াদ শেষ। নিচে নতুন লিংক চান।",
    },
    "email-rate-limited": {
      en: "Email sending is temporarily limited. Wait a while before requesting another link.",
      bn: "ইমেইল পাঠানো সাময়িকভাবে সীমিত। কিছুক্ষণ অপেক্ষা করে আবার লিংক চান।",
    },
    "invalid-input": {
      en: "Enter a valid email address.",
      bn: "সঠিক ইমেইল ঠিকানা দিন।",
    },
    unavailable: {
      en: "Password reset is unavailable right now. Check your connection and try again.",
      bn: "এখন পাসওয়ার্ড বদলানোর সেবা পাওয়া যাচ্ছে না। সংযোগ দেখে আবার চেষ্টা করুন।",
    },
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage("");
    setInvalid(false);
    setBusy(true);
    try {
      const response = await fetch("/auth/password-reset", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next: safeNext }),
      });
      const data = await response.json().catch(() => ({}));
      setMessage(typeof data.code === "string" ? data.code : "unavailable");
      setInvalid(!response.ok);
    } catch {
      setMessage("unavailable");
      setInvalid(true);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => status.current?.focus());
    }
  }

  return (
    <div className="auth-layout">
      <AuthStory signup={false} />
      <section
        className="auth-panel"
        aria-label={t({ en: "Forgot your password", bn: "পাসওয়ার্ড ভুলে গেছেন" })}
      >
        <PanelTop />
        <form onSubmit={onSubmit} aria-busy={busy} lang={language}>
          <div className="auth-form-heading">
            <h1>{t({ en: "Forgot your password?", bn: "পাসওয়ার্ড ভুলে গেছেন?" })}</h1>
            <p className="auth-form-subtitle">
              {t({
                en: "Enter the email you signed up with and we will mail you a link to set a new password.",
                bn: "যে ইমেইল দিয়ে অ্যাকাউন্ট খুলেছিলেন সেটি দিন; নতুন পাসওয়ার্ড দেওয়ার লিংক ইমেইলে পাঠানো হবে।",
              })}
            </p>
          </div>
          <div className="auth-field">
            <label htmlFor="reset-email" className="auth-field-label">
              {t({ en: "Email address", bn: "ইমেইল ঠিকানা" })}
            </label>
            <input
              className="auth-input"
              id="reset-email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              aria-describedby="auth-status"
              aria-invalid={invalid || undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <p
            id="auth-status"
            className="auth-status"
            ref={status}
            tabIndex={-1}
            role={invalid ? "alert" : "status"}
            data-invalid={invalid}
          >
            {message ? t(messages[message] ?? messages.unavailable) : ""}
          </p>
          <div className="auth-form-actions">
            <button type="submit" disabled={busy} className="auth-btn-primary">
              <span>
                {busy
                  ? t({ en: "Please wait…", bn: "অপেক্ষা করুন…" })
                  : t({ en: "Email me a reset link", bn: "রিসেট লিংক পাঠান" })}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="auth-account-prompt">
            {t({ en: "Remembered it? ", bn: "মনে পড়েছে? " })}
            <Link href={`/sign-in?next=${encodeURIComponent(safeNext)}`} className="auth-link">
              {t({ en: "Sign in", bn: "সাইন ইন করুন" })}
            </Link>
          </p>
        </form>
      </section>
    </div>
  );
}

export function ResetPassword({ after = "/app" }: { after?: string }) {
  const { t, language } = useLanguage();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const safeAfter = safeAuthReturnPath(after);

  const messages: Record<string, { en: string; bn: string }> = {
    "password-mismatch": {
      en: "The passwords do not match. Please check both fields.",
      bn: "পাসওয়ার্ড দুটি মেলেনি। দুটি ঘরই যাচাই করুন।",
    },
    "session-required": {
      en: "This reset link is invalid or expired. Request a new one from the forgot-password page.",
      bn: "পাসওয়ার্ড বদলানোর লিংকটি ভুল বা মেয়াদ শেষ। “পাসওয়ার্ড ভুলে গেছেন” পাতা থেকে নতুন লিংক চান।",
    },
    "same-password": {
      en: "The new password is the same as the old one. Choose a different password.",
      bn: "নতুন পাসওয়ার্ডটি আগেরটার মতোই। আলাদা পাসওয়ার্ড দিন।",
    },
    "weak-password": {
      en: "That password is too weak. Use at least 12 characters with a mix of letters and numbers.",
      bn: "পাসওয়ার্ডটি দুর্বল। অন্তত ১২টি অক্ষর, অক্ষর ও সংখ্যা মিশিয়ে দিন।",
    },
    "invalid-input": {
      en: "New passwords need 12–128 characters.",
      bn: "নতুন পাসওয়ার্ডে ১২–১২৮টি অক্ষর দরকার।",
    },
    unavailable: {
      en: "We could not change the password right now. Try again, or request a new reset link.",
      bn: "এখন পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন, অথবা নতুন রিসেট লিংক চান।",
    },
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (password !== confirmPassword) {
      setMessage("password-mismatch");
      setInvalid(true);
      requestAnimationFrame(() => status.current?.focus());
      return;
    }
    setMessage("");
    setInvalid(false);
    setBusy(true);
    try {
      const response = await fetch("/auth/update-password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, next: safeAfter }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.redirectTo === "string") {
        window.location.assign(safeAuthReturnPath(data.redirectTo));
        return;
      }
      setMessage(typeof data.code === "string" ? data.code : "unavailable");
      setInvalid(true);
    } catch {
      setMessage("unavailable");
      setInvalid(true);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => status.current?.focus());
    }
  }

  const passwordField = (
    id: string,
    label: { en: string; bn: string },
    value: string,
    onChange: (value: string) => void,
  ) => (
    <div className="auth-field">
      <label htmlFor={id} className="auth-field-label">
        {t(label)}
      </label>
      <div className="auth-password-control">
        <input
          className="auth-input"
          id={id}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          aria-describedby="password-hint auth-status"
          aria-invalid={invalid || undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          tabIndex={-1}
          className="auth-password-toggle"
          aria-label={showPassword
            ? t({ en: "Hide password", bn: "পাসওয়ার্ড আড়াল করুন" })
            : t({ en: "Show password", bn: "পাসওয়ার্ড দেখুন" })}
          aria-pressed={showPassword}
          onClick={() => setShowPassword(!showPassword)}
        >
          {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="auth-layout">
      <AuthStory signup={false} />
      <section
        className="auth-panel"
        aria-label={t({ en: "Set a new password", bn: "নতুন পাসওয়ার্ড দিন" })}
      >
        <PanelTop />
        <form onSubmit={onSubmit} aria-busy={busy} lang={language}>
          <div className="auth-form-heading">
            <h1>{t({ en: "Set a new password", bn: "নতুন পাসওয়ার্ড দিন" })}</h1>
            <p className="auth-form-subtitle">
              {t({
                en: "Choose a new password for your PROHOR account. You will stay signed in on this device.",
                bn: "প্রহর অ্যাকাউন্টের জন্য নতুন পাসওয়ার্ড বেছে নিন। এই ডিভাইসে সাইন ইন থাকবেন।",
              })}
            </p>
          </div>
          {passwordField("new-password", { en: "New password", bn: "নতুন পাসওয়ার্ড" }, password, setPassword)}
          <p id="password-hint" className="auth-field-hint">
            {t({
              en: "At least 12 characters. Password managers and pasting are welcome.",
              bn: "অন্তত ১২টি অক্ষর। পাসওয়ার্ড ম্যানেজার ও পেস্ট ব্যবহার করতে পারেন।",
            })}
          </p>
          {passwordField("confirm-new-password", { en: "Confirm new password", bn: "নতুন পাসওয়ার্ড নিশ্চিত করুন" }, confirmPassword, setConfirmPassword)}
          <p
            id="auth-status"
            className="auth-status"
            ref={status}
            tabIndex={-1}
            role={invalid ? "alert" : "status"}
            data-invalid={invalid}
          >
            {message ? t(messages[message] ?? messages.unavailable) : ""}
          </p>
          <div className="auth-form-actions">
            <button type="submit" disabled={busy} className="auth-btn-primary">
              <span>
                {busy
                  ? t({ en: "Please wait…", bn: "অপেক্ষা করুন…" })
                  : t({ en: "Save new password", bn: "নতুন পাসওয়ার্ড সংরক্ষণ করুন" })}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="auth-account-prompt">
            <Link href={`/forgot-password?next=${encodeURIComponent(safeAfter)}`} className="auth-link">
              {t({ en: "Request a new reset link", bn: "নতুন রিসেট লিংক চান" })}
            </Link>
          </p>
        </form>
      </section>
    </div>
  );
}
