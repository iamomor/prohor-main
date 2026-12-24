import { educationTopics } from "../barta/education-topics";

/**
 * After-birth recovery topics. This file holds no clinical thresholds, scores or advice:
 * each topic only opens places that already exist —
 * the mother's own note, a reviewed Barta question, Shonket's WHO-sourced warning signs, or Shusthota.
 */
export type RecoveryTopicId = "recovery" | "pain" | "bleeding" | "feelings" | "sleep" | "feeding";

export type RecoveryTopic = {
  id: RecoveryTopicId;
  label: readonly [en: string, bn: string];
  /** Written at the start of her note so she can find it later; she can edit or remove it. */
  notePrefix: readonly [en: string, bn: string];
  /** Key of an existing reviewed Barta education question, or null. */
  barta: keyof typeof educationTopics | null;
  /** Slug of an existing Shonket information page, or null. */
  shonket: "postpartum" | "perinatal-mental-health" | null;
  shusthota: boolean;
};

export const recoveryTopics: readonly RecoveryTopic[] = [
  { id: "recovery", label: ["How my body is recovering", "শরীর কেমন সেরে উঠছে"], notePrefix: ["Recovery", "সেরে ওঠা"], barta: "postnatal", shonket: "postpartum", shusthota: false },
  { id: "pain", label: ["Pain", "ব্যথা"], notePrefix: ["Pain", "ব্যথা"], barta: "postnatalVisits", shonket: "postpartum", shusthota: false },
  { id: "bleeding", label: ["Bleeding", "রক্তপাত"], notePrefix: ["Bleeding", "রক্তপাত"], barta: "postnatalVisits", shonket: "postpartum", shusthota: false },
  { id: "feelings", label: ["How I am feeling", "মন কেমন আছে"], notePrefix: ["Feelings", "অনুভূতি"], barta: "everydayWellbeing", shonket: "perinatal-mental-health", shusthota: true },
  { id: "sleep", label: ["Sleep and rest", "ঘুম ও বিশ্রাম"], notePrefix: ["Sleep and rest", "ঘুম ও বিশ্রাম"], barta: "everydayWellbeing", shonket: null, shusthota: true },
  { id: "feeding", label: ["Feeding my baby", "শিশুকে খাওয়ানো"], notePrefix: ["Feeding", "খাওয়ানো"], barta: "breastfeeding", shonket: null, shusthota: false },
];

/** The note text a topic starts with, in her language. */
export function recoveryNoteStart(id: RecoveryTopicId, bn: boolean) {
  const topic = recoveryTopics.find(item => item.id === id);
  return topic ? `${topic.notePrefix[bn ? 1 : 0]}: ` : "";
}

/** Barta link for a topic's reviewed question; sends no record. */
export function bartaHref(topic: RecoveryTopic, bn: boolean) {
  if (!topic.barta) return null;
  const question = educationTopics[topic.barta];
  return `/app/ask?q=${encodeURIComponent(bn ? question.bn : question.en)}`;
}

/**
 * How many after-birth notes she wrote, by topic, in the last `days` days.
 * A topic with no note is "not written", never "fine": missing notes say nothing about recovery.
 */
export function recentRecoveryNotes(notes: readonly { note: string; occurred_at: string }[], now: number, days = 7) {
  const since = now - days * 86_400_000;
  const counts = new Map<RecoveryTopicId, number>();
  for (const item of notes) {
    const at = Date.parse(item.occurred_at);
    if (!(at >= since && at <= now)) continue;
    const firstLine = item.note.split("\n")[0].toLocaleLowerCase().replace(/[\s:：\-–—.,;]+/gu, " ").trim();
    for (const topic of recoveryTopics) {
      if (topic.notePrefix.some(prefix => firstLine.includes(prefix.toLocaleLowerCase().replace(/[\s:：\-–—.,;]+/gu, " ").trim()))) counts.set(topic.id, (counts.get(topic.id) ?? 0) + 1);
    }
  }
  return counts;
}
