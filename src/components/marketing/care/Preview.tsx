"use client";

import { type ReactNode } from "react";
import { SampleTag } from "../product/ScreenFrame";

/**
 * A sample product screen. By default it is one static picture: assistive tech
 * reads the description and nothing inside can be operated. `liveLinks` keeps the
 * content readable and its links (such as sources) usable; it must contain no
 * control that sends, saves or calls.
 */
export function Preview({
  children,
  description,
  liveLinks = false,
}: {
  children: ReactNode;
  description: string;
  liveLinks?: boolean;
}) {
  if (liveLinks) {
    return (
      <div className="care-screen" role="group" aria-label={`Sample data. ${description}`}>
        <div className="care-screen-tag">
          <SampleTag />
        </div>
        <div className="care-static-screen">{children}</div>
      </div>
    );
  }
  return (
    <div
      className="care-screen"
      role="img"
      aria-label={`Sample data. ${description}`}
    >
      <div className="care-screen-tag">
        <SampleTag />
      </div>
      <div className="care-static-screen" aria-hidden="true" inert>
        {children}
      </div>
    </div>
  );
}
