/** Localized labels for the My pregnancy header and its trimester/lifeline bar.
 * Digits follow the language: Latin in English, Bengali in Bangla. Bangla wording
 * is unchanged from the original header. */
export type HeaderLanguage = "en" | "bn";

export const headerNumber = (language: HeaderLanguage, value: number) =>
  new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en").format(value);

export function trimesterName(language: HeaderLanguage, weeks: number): string {
  if (language === "bn") return weeks < 14 ? "প্রথম ত্রৈমাসিক" : weeks < 28 ? "দ্বিতীয় ত্রৈমাসিক" : "তৃতীয় ত্রৈমাসিক";
  return weeks < 14 ? "First trimester" : weeks < 28 ? "Second trimester" : "Third trimester";
}

/** Heading parts, e.g. { weeks: "27 weeks", days: "5 days" } / { weeks: "২৭ সপ্তাহ", days: "৫ দিন" }. */
export function weeksDaysHeading(language: HeaderLanguage, weeks: number, days: number) {
  if (language === "bn") return { weeks: `${headerNumber(language, weeks)} সপ্তাহ`, days: `${headerNumber(language, days)} দিন` };
  return {
    weeks: `${headerNumber(language, weeks)} ${weeks === 1 ? "week" : "weeks"}`,
    days: `${headerNumber(language, days)} ${days === 1 ? "day" : "days"}`,
  };
}

/** Due line split around the bold part: "baby arrives in about " + "86 days". */
export function babyArrivesLine(language: HeaderLanguage, daysToDue: number) {
  if (language === "bn") return { before: "শিশু আসতে আনুমানিক ", bold: `${headerNumber(language, daysToDue)} দিন` };
  return { before: "baby arrives in about ", bold: `${headerNumber(language, daysToDue)} ${daysToDue === 1 ? "day" : "days"}` };
}

export const listenLabel = (language: HeaderLanguage) => (language === "bn" ? "শুনুন" : "Listen");

/** Read-aloud text for the header summary, in the language on screen. */
export function headerListenText(language: HeaderLanguage, weeksLabel: string, weeks: number, daysToDue: number): string {
  const arrives = babyArrivesLine(language, daysToDue);
  return language === "bn"
    ? `${weeksLabel}। ${trimesterName(language, weeks)}। ${arrives.before}${arrives.bold}।`
    : `${weeksLabel}. ${trimesterName(language, weeks)}. Baby arrives in about ${arrives.bold}.`;
}

/** Trimester labels under the pregnancy bar; the current one gets the "now" suffix. */
export function trimesterBarLabels(language: HeaderLanguage): string[] {
  return language === "bn"
    ? ["১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক"]
    : ["1st trimester", "2nd trimester", "3rd trimester"];
}
export const nowSuffix = (language: HeaderLanguage) => (language === "bn" ? " · এখন" : " · now");

/** Lifeline bar segment labels for the pre / after-birth stages. */
export function lifelineSegmentLabels(language: HeaderLanguage): string[] {
  return language === "bn"
    ? ["আগে", "১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক · জন্ম"]
    : ["Before", "1st trimester", "2nd trimester", "3rd trimester · birth"];
}
