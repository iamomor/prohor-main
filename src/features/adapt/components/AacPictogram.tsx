"use client";
/** Hand-drawn line pictograms for the Adapt AAC board — ported exactly from
 * the approved Adapt prototype (no emoji tiles). Keyed by AAC item id. */
const PATHS: Record<string, React.ReactNode> = {
  pain: <><path d="M4 14l4-6 4 8 4-10 4 8"/></>,
  headache: <><circle cx="12" cy="10" r="6"/><path d="M13 3l-2 4h3l-2 4"/></>,
  dizzy: <><path d="M12 12m-2 0a2 2 0 1 1 4 0a4 4 0 1 1-8 0a6 6 0 1 1 12 0"/></>,
  fever: <><path d="M10 4a2 2 0 0 1 4 0v9a4.5 4.5 0 1 1-4 0z"/><circle cx="12" cy="17" r="1.6"/></>,
  nausea: <><path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/></>,
  bleed: <><path d="M12 3c3 4.5 6 8 6 11a6 6 0 1 1-12 0c0-3 3-6.5 6-11z"/></>,
  swelling: <><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>,
  weakness: <><rect x="3" y="8" width="15" height="8" rx="2"/><path d="M21 11v2M6 11v2"/></>,
  baby_movement: <><circle cx="12" cy="12" r="8"/><path d="M8 13c1.5-2 6.5-2 8 0M9 9h.01M15 9h.01"/></>,
  waters_broke: <><path d="M12 3c3 4.5 6 8 6 11a6 6 0 1 1-12 0c0-3 3-6.5 6-11z"/><path d="M4 21h16"/></>,
  fits_seizure: <><path d="M13 2L5 13h6l-1 9 8-11h-6z"/></>,
  cannot_breathe: <><path d="M3 8h9a3 3 0 1 0-3-3M2 12h13a3 3 0 1 1-3 3M3 16h6"/></>,
  belly: <><path d="M8 3c0 6-2 8-2 12a6 6 0 0 0 12 0c0-4-2-6-2-12"/><circle cx="12" cy="15" r="2.5"/></>,
  head: <><circle cx="12" cy="9" r="6"/><path d="M6 21c1-3 11-3 12 0"/></>,
  back: <><path d="M12 3v18M8 6h8M8 10h8M8 14h8M8 18h8"/></>,
  feet: <><path d="M7 3v9l-2 6a2 2 0 0 0 2 3h9"/><path d="M14 3v7l4 5"/></>,
  chest: <><path d="M12 4v16M12 7C8 5 5 7 5 11c0 5 3 7 7 7M12 7c4-2 7 0 7 4 0 5-3 7-7 7"/></>,
  pelvis: <><path d="M5 5c2 6 4 8 7 8s5-2 7-8M7 13l-1 8M17 13l1 8"/></>,
  help: <><path d="M7 11V6a1.8 1.8 0 0 1 3.6 0V5a1.8 1.8 0 0 1 3.6 0v1a1.8 1.8 0 0 1 3.6 0v6c0 6-3 9-7 9S5 17 4 13l-1-4c-.3-1.6 2-2.4 3-.8z"/></>,
  doctor: <><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></>,
  water: <><path d="M6 3h12l-1.5 18h-9z"/><path d="M7 10c2-1.5 3 1.5 5 0s3 1.5 5 0"/></>,
  rest: <><path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/></>,
  question: <><path d="M9 9a3 3 0 1 1 4.6 2.3c-1 .6-1.6 1.2-1.6 2.7"/><path d="M12 18h.01"/></>,
  call_family: <><path d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></>,
  anxious: <><path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/><path d="M6 12h4l2-3 2 5 2-2h2"/></>,
  uncomfortable: <><circle cx="12" cy="12" r="9"/><path d="M8 16c1.5-1.5 6.5-1.5 8 0M9 10h.01M15 10h.01"/></>,
  urgent: <><path d="M12 3L2 20h20z"/><path d="M12 10v5M12 18h.01"/></>,
  please_wait: <><path d="M8 3h8M8 21h8M9 3c0 5 6 5 6 9s-6 4-6 9M15 3c0 5-6 5-6 9s6 4 6 9"/></>,
  say_again: <><path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/></>,
  speak_slowly: <><path d="M4 18h13a5 5 0 0 0 0-10H9"/><circle cx="9" cy="18" r="0"/><path d="M7 21h.01M15 21h.01M17 8l3-3"/></>,
  write_it: <><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></>,
  show_me: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/></>,
  explain: <><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></>,
  not_understand: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.8 1.9c-.8.5-1.3 1-1.3 2.1M12 17h.01"/></>,
  understand: <><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></>,
  pause_talk: <><path d="M9 5v14M15 5v14"/></>,
  my_way: <><rect x="3" y="7" width="18" height="11" rx="2"/><path d="M7 11h.01M11 11h.01M15 11h.01M7 15h10"/></>,
  privacy: <><rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/></>,
  interpreter: <><path d="M7 11V6a1.6 1.6 0 0 1 3.2 0V5a1.6 1.6 0 0 1 3.2 0v1a1.6 1.6 0 0 1 3.2 0v6c0 5-2.5 8-6 8S5 16.5 4 13l-.8-3.4c-.3-1.4 1.8-2 2.7-.6z"/><path d="M17 3l4 4M21 3l-4 4"/></>,
};

export function AacPictogram({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[id] ?? <circle cx="12" cy="12" r="8" />}
    </svg>
  );
}
