/**
 * Plain-language presentation of account-sync state.
 * The sync controller keeps its English status strings; this maps the
 * known ones to everyday Bangla for mothers. Unknown strings pass through.
 */
const BN_MESSAGES: Record<string, string> = {
  "Settings work on this device. Account settings have not been loaded.":
    "পছন্দগুলো এই ডিভাইসে কাজ করছে। অ্যাকাউন্টের পছন্দ এখনো আনা হয়নি।",
  "Changes are applied on this device. Review and save them to your account.":
    "এই ডিভাইসে বদলে গেছে — অ্যাকাউন্টে রাখতে চাইলে সেভ করুন।",
  "Device and account choices match.":
    "এই ডিভাইস আর অ্যাকাউন্টের পছন্দ একই আছে।",
  "Loading account settings…": "অ্যাকাউন্টের পছন্দ আনা হচ্ছে…",
  "Signed out. Settings are applied on this device only.":
    "সাইন ইন করা নেই। পছন্দগুলো শুধু এই ডিভাইসে থাকবে।",
  "Account settings could not be loaded. Device settings remain available. Retry; no save was confirmed.":
    "অ্যাকাউন্টের পছন্দ আনা যায়নি। এই ডিভাইসের পছন্দ ঠিক আছে। আবার চেষ্টা করুন; কিছু সেভ হয়নি।",
  "Device and account choices match. Nothing needed saving.":
    "এই ডিভাইস আর অ্যাকাউন্টের পছন্দ একই আছে। সেভ করার দরকার হয়নি।",
  "Saving reviewed choices to your account…":
    "আপনার পছন্দ অ্যাকাউন্টে রাখা হচ্ছে…",
  "Your save was not confirmed. Device choices are preserved. Reload account settings before retrying.":
    "সেভ হয়েছে কিনা নিশ্চিত হওয়া যায়নি। এই ডিভাইসের পছন্দ ঠিক আছে। আবার চেষ্টার আগে অ্যাকাউন্টের পছন্দ আবার আনুন।",
  "Account choices applied. Device-only preferences were preserved.":
    "অ্যাকাউন্টের পছন্দ এই ডিভাইসে নেওয়া হয়েছে। শুধু এই ডিভাইসের পছন্দগুলো আগের মতোই আছে।",
  "Account settings loaded. Review differences before saving or using account choices.":
    "অ্যাকাউন্টের পছন্দ আনা হয়েছে। সেভ করার আগে পার্থক্যগুলো দেখে নিন।",
  "The submitted choices were saved to your account. Any newer device edits still need review.":
    "আপনার পছন্দ অ্যাকাউন্টে রাখা হয়েছে। এরপর এই ডিভাইসে কিছু বদলে থাকলে আবার দেখে সেভ করতে হবে।",
  "Account settings changed elsewhere. Your device choices are preserved. Review the latest differences before saving again.":
    "অন্য জায়গা থেকে অ্যাকাউন্টের পছন্দ বদলে গেছে। এই ডিভাইসের পছন্দ ঠিক আছে। আবার সেভ করার আগে পার্থক্য দেখুন।",
  "Account saving is on again. Review differences before saving.":
    "অ্যাকাউন্টে রাখা আবার চালু হয়েছে। সেভ করার আগে পার্থক্য দেখুন।",
  "Account sync is off on this device. Saved account settings remain. A previously submitted request may still have reached the server; reload to verify.":
    "এই ডিভাইসে অ্যাকাউন্টে রাখা বন্ধ আছে। অ্যাকাউন্টে আগের পছন্দ রয়ে গেছে। নিশ্চিত হতে আবার এনে দেখুন।",
};

export function syncMessage(message: string, language: "bn" | "en"): string {
  if (language === "en") return message;
  return BN_MESSAGES[message] ?? message;
}

/** Human-readable date, never a raw ISO timestamp. */
export function humanDate(iso: string, language: "bn" | "en"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
