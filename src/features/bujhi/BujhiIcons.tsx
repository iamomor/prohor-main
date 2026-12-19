"use client";

import { forwardRef } from "react";
import type { LucideProps } from "lucide-react";
export type { LucideIcon } from "lucide-react";

const shapes = {
  "menu": "<path d=\"M4 6h16M4 12h16M4 18h16\"/>",
  "buoy": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6\"/>",
  "access": "<circle cx=\"12\" cy=\"4.5\" r=\"1.8\"/><path d=\"M5 8.5l7 1.5 7-1.5M12 10v4.5M9 21l3-6.5 3 6.5\"/>",
  "arrowl": "<path d=\"M19 12H5M11 6l-6 6 6 6\"/>",
  "arrowr": "<path d=\"M5 12h14M13 6l6 6-6 6\"/>",
  "chevr": "<path d=\"m9 6 6 6-6 6\"/>",
  "shield": "<path d=\"M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z\"/>",
  "wifix": "<path d=\"M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5a15 15 0 0 1 11.3 3.8M5 12.6a10 10 0 0 1 5.2-2.5M16.8 11a10 10 0 0 1 2.2 1.6M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18\"/>",
  "home": "<path d=\"M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z\"/>",
  "pen": "<path d=\"M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z\"/>",
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
  "alert": "<path d=\"M10.3 4 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01\"/>",
  "baby": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0M12 3c-1 1.2-1 2.5 0 3\"/>",
  "users": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14a6.5 6.5 0 0 1 3 6\"/>",
  "user": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/>",
  "info": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v5M12 8h.01\"/>",
  "activity": "<path d=\"M3 12h4l3-8 4 16 3-8h4\"/>",
  "chat": "<path d=\"M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z\"/>",
  "hand": "<path d=\"M18 11V6.5a1.5 1.5 0 0 0-3 0V11M15 10V4.5a1.5 1.5 0 0 0-3 0V10M12 10.5V5.5a1.5 1.5 0 0 0-3 0V14\"/><path d=\"M18 8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.5a7 7 0 0 1-5.6-2.8L4 15.3a1.6 1.6 0 0 1 2.4-2.1L9 15.5\"/>",
  "file": "<path d=\"M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z\"/><path d=\"M14 3v6h6M8 13h8M8 17h5\"/>",
  "heart": "<path d=\"M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z\"/>",
  "map": "<path d=\"M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z\"/><circle cx=\"12\" cy=\"9.5\" r=\"2.5\"/>",
  "lock": "<rect x=\"4.5\" y=\"10.5\" width=\"15\" height=\"10.5\" rx=\"2\"/><path d=\"M8 10.5V7a4 4 0 0 1 8 0v3.5\"/>",
  "img": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-5-5L5 21\"/>",
  "phone": "<path d=\"M21 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 1.1 4.2 2 2 0 0 1 3.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L7.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z\"/>",
  "plus": "<path d=\"M12 5v14M5 12h14\"/>",
  "mic": "<rect x=\"9\" y=\"2.5\" width=\"6\" height=\"12\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3.5\"/>",
  "calendar": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"16\" rx=\"2\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/>",
  "drop": "<path d=\"M12 2.7s6.5 7 6.5 11.8a6.5 6.5 0 0 1-13 0C5.5 9.7 12 2.7 12 2.7z\"/>",
  "check": "<path d=\"M20 6 9 17l-5-5\"/>",
  "eye": "<path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "eyeoff": "<path d=\"M9.9 4.2A9 9 0 0 1 12 4c6.4 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6A16 16 0 0 0 2 12s3.6 8 10 8a9.7 9.7 0 0 0 5.4-1.6M14.1 14.1a3 3 0 0 1-4.2-4.2M3 3l18 18\"/>",
  "inbox": "<path d=\"M22 12h-6l-2 3h-4l-2-3H2\"/><path d=\"M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z\"/>",
  "printer": "<path d=\"M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2\"/><rect x=\"6\" y=\"14\" width=\"12\" height=\"7\"/>",
  "car": "<path d=\"M5 17H3v-5l2-5h14l2 5v5h-2M5 12h14\"/><circle cx=\"7.5\" cy=\"17\" r=\"2\"/><circle cx=\"16.5\" cy=\"17\" r=\"2\"/>",
  "send": "<path d=\"M22 2 11 13M22 2l-7 20-4-9-9-4z\"/>",
  "vol": "<path d=\"M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14\"/>",
  "refresh": "<path d=\"M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12A9 9 0 0 1 18.5 5.8L21 8M21 3v5h-5M3 21v-5h5\"/>",
  "globe": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18\"/>",
  "x": "<path d=\"M18 6 6 18M6 6l12 12\"/>",
  "book": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5\"/>",
  "camera": "<path d=\"M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z\"/><circle cx=\"12\" cy=\"13.5\" r=\"3.5\"/>",
  "upload": "<path d=\"M12 15V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4\"/>",
  "flask": "<path d=\"M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9\"/>",
  "search": "<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m20 20-3.5-3.5\"/>",
  "lens": "<circle cx=\"10\" cy=\"10\" r=\"6.5\"/><path d=\"m20 20-5.4-5.4M7.5 10h5\"/>",
  "folder": "<path d=\"M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>",
  "list": "<path d=\"M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01\"/>",
  "download": "<path d=\"M12 4v11M7 10l5 5 5-5M4 20h16\"/>",
  "hl": "<path d=\"m14.5 4.5 5 5L10 19H5v-5zM12 7l5 5M3 21h8\"/>",
  "ruler": "<path d=\"M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2\"/>",
  "sparkle": "<path d=\"M12 3c.6 4.2 1.8 5.4 6 6-4.2.6-5.4 1.8-6 6-.6-4.2-1.8-5.4-6-6 4.2-.6 5.4-1.8 6-6zM19 15c.3 1.8.9 2.4 2.5 2.7-1.6.3-2.2.9-2.5 2.7-.3-1.8-.9-2.4-2.5-2.7 1.6-.3 2.2-.9 2.5-2.7z\"/>",
  "route": "<circle cx=\"6\" cy=\"19\" r=\"2.5\"/><circle cx=\"18\" cy=\"5\" r=\"2.5\"/><path d=\"M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5\"/>",
  "braille": "<circle cx=\"8\" cy=\"6\" r=\"1.3\"/><circle cx=\"16\" cy=\"6\" r=\"1.3\"/><circle cx=\"8\" cy=\"12\" r=\"1.3\"/><circle cx=\"16\" cy=\"12\" r=\"1.3\"/><circle cx=\"8\" cy=\"18\" r=\"1.3\"/>"
} as const;

function icon(name: keyof typeof shapes) {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function BujhiIcon({ size = 20, strokeWidth = 1.9, ...props }, ref) {
    return <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} dangerouslySetInnerHTML={{ __html: shapes[name] }} />;
  });
  Icon.displayName = "Bujhi" + name;
  return Icon;
}

export const Camera = icon("camera");
export const Check = icon("check");
export const ArrowLeft = icon("arrowl");
export const ArrowRight = icon("arrowr");
export const ChevronRight = icon("chevr");
export const FileText = icon("file");
export const FolderOpen = icon("folder");
export const BookOpen = icon("book");
export const Clock = icon("clock");
export const EyeOff = icon("eyeoff");
export const FlaskConical = icon("flask");
export const LockKeyhole = icon("lock");
export const Pencil = icon("pen");
export const Route = icon("route");
export const Search = icon("search");
export const TriangleAlert = icon("alert");
export const Info = icon("info");
export const RotateCcw = icon("refresh");
export const Phone = icon("phone");
export const HandHeart = icon("hand");
export const LifeBuoy = icon("buoy");
export const ShieldCheck = icon("shield");
export const X = icon("x");
export const Accessibility = icon("access");
export const Activity = icon("activity");
export const House = icon("home");
export const MessageCircle = icon("chat");
export const Users = icon("users");
export const Heart = icon("heart");
export const MapPin = icon("map");
export const Upload = icon("upload");
