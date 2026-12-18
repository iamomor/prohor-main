import { ICON_PATHS, type IconName } from "./icon-paths";

/** Prototype icon: stroke-drawn 24px glyph, sized by class (sm 16, default 20, lg 26, xl 30). */
export function Icon({ name, size }: { name: IconName; size?: "sm" | "lg" | "xl" }) {
  return <svg className={`i${size ? ` ${size}` : ""}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
    dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] }} />;
}
export type { IconName };
