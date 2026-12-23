// Time-of-day greeting in Asia/Dhaka. Boundaries: 04:00–11:59 morning,
// 12:00–16:59 afternoon, 17:00–20:59 evening, otherwise night — so a
// mother opening the page after midnight is never greeted "সুপ্রভাত".
export type Greeting = { en: string; bn: string };

export function greetingForHour(hour: number): Greeting {
  if (hour >= 4 && hour < 12) return { en: "Good morning", bn: "সুপ্রভাত" };
  if (hour >= 12 && hour < 17) return { en: "Good afternoon", bn: "শুভ অপরাহ্ন" };
  if (hour >= 17 && hour < 21) return { en: "Good evening", bn: "শুভ সন্ধ্যা" };
  return { en: "Good night", bn: "শুভ রাত্রি" };
}

export function greetingAt(now: number): Greeting {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(now),
  );
  // en-GB can render midnight as "24" in some environments.
  return greetingForHour(Number.isFinite(hour) ? hour % 24 : 12);
}
