import type { SVGProps } from "react";

// Authored SVG artwork from the supplied Jibonrekha HTML.
const artwork = {
  back: <path d="m15 6-6 6 6 6" />,
  chev: <path d="m9 6 6 6-6 6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></>,
  print: <path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></>,
  rotL: <><path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/></>,
  rotR: <><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/></>,
  zin: <><circle cx="11" cy="11" r="7"/><path d="M11 8v6M8 11h6M20 20l-4-4"/></>,
  zout: <><circle cx="11" cy="11" r="7"/><path d="M8 11h6M20 20l-4-4"/></>,
  hand: <><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7 6 6 0 0 1-5-3l-2.5-4.5a1.5 1.5 0 0 1 2.6-1.5L8 14"/></>,
  full: <><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></>,
  plus: <path d="M12 5v14M5 12h14" />,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/></>,
  doc: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h6M9 16h6"/></>,
  people: <><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6"/></>,
  msg: <><path d="M20 12a8 8 0 0 1-11.7 7.1L4 20l1-4.1A8 8 0 1 1 20 12z"/></>,
  hand2: <><path d="M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16M7 20l1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.8-2.8L14.4 13M2 15l6 6"/><path d="M19.5 8.5c.7-.7 1.5-1.6 1.5-2.7A2.2 2.2 0 0 0 18.8 3.6c-.8 0-1.4.3-1.8.8-.4-.5-1-.8-1.8-.8A2.2 2.2 0 0 0 13 5.8c0 1.2.8 2 1.5 2.7L17 11z"/></>,
  folder: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></>,
  sprout: <><path d="M7 20h10M12 20v-9M12 11c0-3-2-5-6-5 0 3 2 5 6 5zM12 11c0-4 2-6 6-6 0 4-2 6-6 6z"/></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></>,
  access: <><circle cx="12" cy="4.5" r="1.8"/><path d="M5 8.5l7 1.5 7-1.5M12 10v4l-3 6M12 14l3 6"/></>,
  watch: <><rect x="7" y="6" width="10" height="12" rx="3"/><path d="m9 6 1-3h4l1 3M9 18l1 3h4l1-3M12 9.5V12l1.5 1"/></>,
  flame: <><path d="M12 21a6 6 0 0 0 6-6c0-4-4-6-4-11-3 2-4 5-4 7-1-1-2-2-2-3-1 2-2 4-2 7a6 6 0 0 0 6 6z"/></>,
  home: <><path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></>,
  baby: <><circle cx="12" cy="12" r="9"/><path d="M9 11h.01M15 11h.01M9.5 15c.7.6 1.5.9 2.5.9s1.8-.3 2.5-.9M12 3c-1.2 1.4-.6 3 1.2 3"/></>,
  pulse: <><path d="M3 12h4l2-5 4 10 2-5h6"/></>,
  bag: <><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/></>,
  moon: <><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></>,
  walk: <><circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2-6-2-3 1-4 3 3 3 1M8 12l2-4M14 15l2 6"/></>,
  heart: <><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></>,
  scale: <><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 10a4.5 4.5 0 0 1 7 0M12 10l1.6-2"/></>,
  gauge: <><path d="M4 16a8 8 0 1 1 16 0M12 16l4-4.5M7 20h10"/></>,
  smile: <><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1 2.2 1.5 3.5 1.5s2.5-.5 3.5-1.5M9 10h.01M15 10h.01"/></>,
  mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></>,
  bottle: <><path d="M10 2h4v3h-4zM9 5h6l1 4v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V9zM8 12h8"/></>,
  note: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/></>,
  steth: <><path d="M6 3v6a4 4 0 0 0 8 0V3M10 13v3a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="12" r="2"/></>,
  pill: <><rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-35 12 12)"/><path d="m9.5 8.4 5 6.6"/></>,
  thermo: <><path d="M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0z"/><path d="M12 9v7"/></>,
};
type IconProps = SVGProps<SVGSVGElement> & { size?: number | string };
function icon(name: keyof typeof artwork) {
  return function PrototypeIcon({ size = 24, ...props }: IconProps) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" {...props}>{artwork[name]}</svg>;
  };
}
export const House = icon("home");
export const Baby = icon("baby");
export const Activity = icon("pulse");
export const ShoppingBag = icon("bag");
export const Moon = icon("moon");
export const Footprints = icon("walk");
export const Heart = icon("heart");
export const Scale = icon("scale");
export const Gauge = icon("gauge");
export const Smile = icon("smile");
export const Mic = icon("mic");
export const Milk = icon("bottle");
export const Note = icon("note");
export const Stethoscope = icon("steth");
export const Pill = icon("pill");
export const Thermometer = icon("thermo");

export const ShieldCheck = icon("shield");
export const FileText = icon("doc");
export const Users = icon("people");
export const MessageCircle = icon("msg");
export const HandHeart = icon("hand2");
export const FolderOpen = icon("folder");
export const Sprout = icon("sprout");
export const MapPin = icon("pin");
export const Accessibility = icon("access");
export const Watch = icon("watch");
export const Flame = icon("flame");

export const Plus = icon("plus");

export const Search = icon("search");
export const Edit = icon("edit");
export const RotateCcw = icon("rotL");
export const RotateCw = icon("rotR");
export const ZoomIn = icon("zin");
export const ZoomOut = icon("zout");
export const Hand = icon("hand");
export const Maximize2 = icon("full");
export const ArrowLeft = icon("back");
export const ChevronRight = icon("chev");
export const Check = icon("check");
export const X = icon("x");
export const LockKeyhole = icon("lock");
export const Printer = icon("print");
