"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  VOICE_OPEN_EVENT, VOICE_SAY_EVENT, VOICE_START_EVENT, VOICE_WARM_EVENT,
} from "./voice-handoff";

/** The voice agent is the heaviest client module in the app (~120 KB of
 * source plus its CSS). It used to ship and hydrate on every page
 * before the page was usable. Now the page renders first; the agent
 * loads at browser idle, or immediately when a voice event fires
 * (skip-link focus/click, "talk" buttons). A start/open/say event that
 * arrives before the agent mounts is replayed once it is ready, so no
 * press is lost. UI and behaviour are unchanged. */
const ProhorVoice = dynamic(
  () => import("./ProhorVoice").then((module) => module.ProhorVoice),
  { ssr: false },
);

const VOICE_EVENTS = [VOICE_START_EVENT, VOICE_WARM_EVENT, VOICE_OPEN_EVENT, VOICE_SAY_EVENT];

export function LazyProhorVoice() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready) return;
    const queued: { type: string; detail: unknown }[] = [];
    const onEvent = (event: Event) => {
      queued.push({ type: event.type, detail: (event as CustomEvent).detail });
      setReady(true);
    };
    for (const type of VOICE_EVENTS) window.addEventListener(type, onEvent);

    let idleId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(() => setReady(true), { timeout: 2500 });
    } else {
      timer = setTimeout(() => setReady(true), 1200);
    }

    return () => {
      for (const type of VOICE_EVENTS) window.removeEventListener(type, onEvent);
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timer !== undefined) clearTimeout(timer);
      // Replay anything pressed before the agent mounted, after it has
      // had a tick to attach its own listeners.
      if (queued.length) {
        setTimeout(() => {
          for (const item of queued) {
            window.dispatchEvent(new CustomEvent(item.type, { detail: item.detail }));
          }
        }, 350);
      }
    };
  }, [ready]);

  return ready ? <ProhorVoice /> : null;
}
