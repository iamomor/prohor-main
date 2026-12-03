import { CalendarDays, FileCheck2, HeartHandshake, MapPin, MessageCircle, ShieldCheck, SlidersHorizontal, Sun, type LucideIcon } from "lucide-react";
import { capabilityGroups, copy, type Capability, type Copy } from "../home-content";
import type { ModuleName } from "../product/content";

export type { ModuleName };

export type ModuleEntry = {
  name: ModuleName;
  bn: string;
  icon: LucideIcon;
  /** The module's existing entry route. Private routes keep their own sign-in check. */
  href: string;
  cta: Copy;
};

/** The eight modules, in the homepage grid's order. */
export const moduleCatalog: readonly ModuleEntry[] = [
  { name: "Adapt", bn: "অ্যাডাপ্ট", icon: SlidersHorizontal, href: "/accessibility", cta: copy("Open Adapt", "অ্যাডাপ্ট খুলুন") },
  { name: "Barta", bn: "বার্তা", icon: MessageCircle, href: "/ask", cta: copy("Open Barta", "বার্তা খুলুন") },
  { name: "Shonket", bn: "সংকেত", icon: ShieldCheck, href: "/safety", cta: copy("Open Shonket", "সংকেত খুলুন") },
  { name: "Jibonrekha", bn: "জীবনরেখা", icon: CalendarDays, href: "/app/jibonrekha", cta: copy("Open Jibonrekha", "জীবনরেখা খুলুন") },
  { name: "Bujhi", bn: "বুঝি", icon: FileCheck2, href: "/app/bujhi", cta: copy("Open Bujhi", "বুঝি খুলুন") },
  { name: "Shusthota", bn: "সুস্থতা", icon: Sun, href: "/app/shusthota", cta: copy("Open Shusthota", "সুস্থতা খুলুন") },
  { name: "Poth", bn: "পথ", icon: MapPin, href: "/poth", cta: copy("Open Poth", "পথ খুলুন") },
  { name: "Bondhon", bn: "বন্ধন", icon: HeartHandshake, href: "/bondhon", cta: copy("Open Bondhon", "বন্ধন খুলুন") },
];

export const moduleEntry = (name: ModuleName) => moduleCatalog.find(entry => entry.name === name) ?? moduleCatalog[0];

export const moduleSlug = (name: ModuleName) => name.toLowerCase();

/** Resolve a homepage hash that used to point at a module preview section. */
export function moduleFromHash(hash: string): ModuleName | null {
  const value = hash.replace(/^#/, "").toLowerCase();
  if (value === "your-way" || value === "accessibility") return "Adapt";
  const match = moduleCatalog.find(entry => `module-${moduleSlug(entry.name)}` === value);
  return match?.name ?? null;
}

/**
 * The roadmap entries for a module, read from the same data as "What’s taking shape".
 * A shared group such as "Shonket + Bondhon" is listed under its first module,
 * exactly as the roadmap's own module tabs do.
 */
export function moduleCapabilities(name: ModuleName): Capability[] {
  return capabilityGroups
    .filter(group => group.name.split(" + ")[0] === name)
    .flatMap(group => group.features)
    .sort((a, b) => a.id - b.id);
}
