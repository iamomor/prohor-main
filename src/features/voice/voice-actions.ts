// Maps one parsed voice action to one allowlisted step. Pure, so it is tested in Node.
// The plan never dials, sends, saves, shares or changes consent. Diary drafts and setting changes
// stop at a preview she confirms. A Barta draft or Poth filters are reversible and never sent, so
// they run directly. Urgent help opens Shonket and names 999; only her own tap on the real
// tel:999 link can start a call.
import type { ModuleId, VoiceAction } from "./voice-commands";

export type VoiceRole = "mother" | "supporter" | "provider" | "public";
export type Words = { en: string; bn: string };
export type VoicePlan =
  | { kind: "navigate"; href: string; module: ModuleId; say: Words; handoff?: VoiceHandoff }
  | { kind: "urgent"; href: string; say: Words }
  | { kind: "confirm"; step: ConfirmStep; say: Words }
  /** Reversible and never sent: a Barta draft or Poth filters she can remove. Runs without a confirm tap. */
  | { kind: "handoff"; step: Extract<ConfirmStep, { type: "write" | "search_poth" }>; say: Words }
  | { kind: "local"; step: "stop" | "repeat" | "slower" | "back" | "read" | "help"; say: Words }
  | { kind: "clarify"; say: Words; options: ModuleId[] };

export type ConfirmStep =
  | { type: "text_size"; delta: 1 | -1 }
  | { type: "quiet_mode"; on: boolean }
  | { type: "write"; text: string; module: ModuleId }
  | { type: "search_poth"; text: string };

export type VoiceHandoff =
  /** `replace` only after she chose Replace; otherwise her existing draft is kept and the words are added. */
  | { type: "draft"; module: "barta" | "shusthota"; text: string; mode?: "replace"; /** Barta only: send it once it is in the box (Hey Prohor "ask Barta"). */ send?: true }
  | { type: "search_poth"; text: string }
  | { type: "focus_emergency" };

export const moduleNames: Record<ModuleId, Words> = {
  adapt: { en: "Adapt", bn: "অ্যাডাপ্ট" },
  barta: { en: "Barta", bn: "বার্তা" },
  shonket: { en: "Shonket", bn: "সংকেত" },
  jibonrekha: { en: "Jibonrekha", bn: "জীবনরেখা" },
  bujhi: { en: "Bujhi", bn: "বুঝি" },
  shusthota: { en: "Shusthota", bn: "সুস্থতা" },
  poth: { en: "Poth", bn: "পথ" },
  bondhon: { en: "Bondhon", bn: "বন্ধন" },
};

/** Signed-in mother: her own /app routes. Everyone else: public pages only. */
const motherRoutes: Record<ModuleId, string> = {
  adapt: "/app/accessibility", barta: "/app/ask", shonket: "/app/safety", jibonrekha: "/app/jibonrekha",
  bujhi: "/app/bujhi", shusthota: "/app/shusthota", poth: "/app/poth", bondhon: "/app/bondhon",
};
const publicRoutes: Record<ModuleId, string> = {
  adapt: "/accessibility", barta: "/ask", shonket: "/safety", jibonrekha: "/jibonrekha",
  bujhi: "/bujhi", shusthota: "/#module-shusthota", poth: "/poth", bondhon: "/bondhon",
};

export const ALLOWED_VOICE_ROUTES: readonly string[] = [...new Set([...Object.values(motherRoutes), ...Object.values(publicRoutes)])];

export function roleForPath(pathname: string): VoiceRole {
  if (pathname === "/app" || pathname.startsWith("/app/")) return "mother";
  if (pathname === "/supporter" || pathname.startsWith("/supporter/")) return "supporter";
  if (pathname === "/provider" || pathname.startsWith("/provider/")) return "provider";
  return "public";
}

export function routeFor(module: ModuleId, role: VoiceRole): string {
  return role === "mother" ? motherRoutes[module] : publicRoutes[module];
}

/** Which modules accept a spoken draft. Diary drafts stay on her device and never reach a model. */
const draftModules = new Set<ModuleId>(["barta", "shusthota"]);

export function planVoiceAction(action: VoiceAction, ctx: { pathname: string }): VoicePlan {
  const role = roleForPath(ctx.pathname);
  switch (action.type) {
    case "urgent":
      return {
        kind: "urgent",
        href: routeFor("shonket", role),
        say: {
          en: "Bangladesh's emergency number is 999. The Call 999 button is ready: tap it yourself to phone.",
          bn: "বাংলাদেশের জরুরি নম্বর ৯৯৯। ৯৯৯-এ কল করার বোতাম প্রস্তুত, ফোন করতে নিজে চাপুন।",
        },
      };
    case "open": {
      const name = moduleNames[action.module];
      if (action.module === "shusthota" && role !== "mother") {
        return { kind: "navigate", href: publicRoutes.shusthota, module: "shusthota", say: { en: "Shusthota is private. Here is its preview; sign in to use your own diary.", bn: "সুস্থতা ব্যক্তিগত। এখানে নমুনা দেখুন; নিজের ডায়েরির জন্য সাইন ইন করুন।" } };
      }
      return { kind: "navigate", href: routeFor(action.module, role), module: action.module, say: { en: `${name.en} is open.`, bn: `${name.bn} খুলেছি।` } };
    }
    case "write": {
      if (action.module === "shusthota" && role !== "mother") {
        // Private diary words are not carried through sign-in; nothing is kept.
        return { kind: "clarify", options: ["shusthota", "barta"], say: { en: "Your diary is private. Sign in first, then say it again. I did not keep your words.", bn: "ডায়েরি ব্যক্তিগত। আগে সাইন ইন করে আবার বলুন। আপনার কথা রাখা হয়নি।" } };
      }
      const target = action.module && draftModules.has(action.module) ? action.module : "barta";
      const name = moduleNames[target];
      if (target === "barta") return { kind: "handoff", step: { type: "write", text: action.text, module: "barta" }, say: { en: "Draft ready in Barta. Check it and send it yourself.", bn: "বার্তায় খসড়া তৈরি হয়েছে। দেখে নিজে পাঠান।" } };
      // The private diary keeps its review step.
      return { kind: "confirm", step: { type: "write", text: action.text, module: target }, say: { en: `Put these words in ${name.en} as a draft? Nothing is sent.`, bn: `এই কথাগুলো ${name.bn}-এ খসড়া হিসেবে রাখব? কিছু পাঠানো হবে না।` } };
    }
    case "search_poth":
      return { kind: "handoff", step: { type: "search_poth", text: action.text }, say: { en: "Showing filters you can remove.", bn: "সরানো যায় এমন ফিল্টার দেখানো হচ্ছে।" } };
    case "text_size":
      return { kind: "confirm", step: { type: "text_size", delta: action.delta }, say: action.delta > 0 ? { en: "Make the text larger? Check the preview, then confirm.", bn: "লেখা বড় করব? দেখে নিশ্চিত করুন।" } : { en: "Make the text smaller? Check the preview, then confirm.", bn: "লেখা ছোট করব? দেখে নিশ্চিত করুন।" } };
    case "quiet_mode":
      return { kind: "confirm", step: { type: "quiet_mode", on: action.on }, say: action.on ? { en: "Turn on quiet mode? PROHOR will not speak unless you press Listen.", bn: "শান্ত মোড চালু করব? আপনি শুনুন না চাপলে প্রহর কথা বলবে না।" } : { en: "Turn off quiet mode?", bn: "শান্ত মোড বন্ধ করব?" } };
    case "calm": return { kind: "navigate", href: "/safety/calm", module: "shusthota", say: { en: "Here is a quiet moment, and someone to talk to.", bn: "একটু থামুন। পাশে কথা বলার মানুষও আছে।" } };
    case "family_plan": return { kind: "navigate", href: "/bondhon#bondhon-roles", module: "bondhon", say: { en: "Choose a job for them. You confirm every share yourself.", bn: "তাঁর দায়িত্ব বেছে নিন। প্রতিটি শেয়ার আপনি নিজে নিশ্চিত করবেন।" } };
    case "stop": return { kind: "local", step: "stop", say: { en: "Stopped.", bn: "থামানো হয়েছে।" } };
    case "repeat": return { kind: "local", step: "repeat", say: { en: "Repeating.", bn: "আবার বলছি।" } };
    case "slower": return { kind: "local", step: "slower", say: { en: "Repeating more slowly.", bn: "আস্তে আবার বলছি।" } };
    case "back": return { kind: "local", step: "back", say: { en: "Going back.", bn: "আগের পাতায় যাচ্ছি।" } };
    case "read_aloud": return { kind: "local", step: "read", say: { en: "Reading this page.", bn: "এই পাতা পড়ে শোনাচ্ছি।" } };
    case "help": return { kind: "local", step: "help", say: { en: "Here is what you can say on this page.", bn: "এই পাতায় যা বলতে পারেন।" } };
    case "unknown":
    default:
      return { kind: "clarify", options: ["barta", "poth", "shonket"], say: { en: "I did not understand. Choose one, or type what you need.", bn: "বুঝতে পারিনি। একটি বাছুন, অথবা লিখে দিন।" } };
  }
}

/** Turn a confirmed step into the navigation + in-memory handoff. Settings changes are applied by the caller. */
export function confirmedNavigation(step: ConfirmStep, ctx: { pathname: string }): { href: string; handoff: VoiceHandoff } | null {
  const role = roleForPath(ctx.pathname);
  if (step.type === "write") {
    if (step.module === "shusthota" && role !== "mother") return null;
    return { href: routeFor(step.module, role), handoff: { type: "draft", module: step.module as "barta" | "shusthota", text: step.text } };
  }
  if (step.type === "search_poth") return { href: routeFor("poth", role), handoff: { type: "search_poth", text: step.text } };
  return null;
}

/** Per-page examples for "What can I say here?". */
export function commandsForPath(pathname: string): Words[] {
  const common: Words[] = [
    { en: "“Open Barta” · “Open Poth”", bn: "“বার্তা খোলো” · “পথ খোলো”" },
    { en: "“Emergency” opens help and names 999", bn: "“জরুরি” বললে সহায়তা খোলে, ৯৯৯ জানায়" },
    { en: "“Read aloud” · “Repeat” · “Slower” · “Stop”", bn: "“পড়ে শোনাও” · “আবার বলো” · “আস্তে বলো” · “থামো”" },
    { en: "“Bigger text” · “Go back”", bn: "“লেখা বড় করো” · “ফিরে যাও”" },
  ];
  const here: Words[] = [];
  if (/\/ask$/u.test(pathname)) here.push({ en: "“Write I feel tired on Barta”: a draft you send yourself", bn: "“বার্তায় লেখো আমি ক্লান্ত”: খসড়া, পাঠাবেন আপনি" });
  if (/poth|find-care/u.test(pathname)) here.push({ en: "“Find care in Gazipur”: filters you can remove", bn: "“গাজীপুরে হাসপাতাল খুঁজুন”: সরানো যায় এমন ফিল্টার" });
  if (/wellbeing|shusthota/u.test(pathname)) here.push({ en: "“Write in my diary …”: stays private, never sent to AI", bn: "“ডায়েরিতে লেখো …”: ব্যক্তিগত, এআই-তে যায় না" });
  if (/safety/u.test(pathname)) here.push({ en: "“Read aloud” reads the warning signs", bn: "“পড়ে শোনাও” বললে সতর্ক লক্ষণ পড়ে শোনায়" });
  return [...here, ...common];
}
