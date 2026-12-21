const symbolByOptionId: Record<string, string> = {
  pain: "barta-icon-pain",
  fever: "barta-icon-fever",
  bleed: "barta-icon-bleeding",
  nausea: "barta-icon-nausea",
  dizzy: "barta-icon-dizziness",
  weakness: "barta-icon-weakness",
  belly: "barta-icon-abdomen",
  head: "barta-icon-head",
  back: "barta-icon-back",
  feet: "barta-icon-legs",
  chest: "barta-icon-chest",
  pelvis: "barta-icon-pelvis",
  anxious: "barta-icon-anxious",
  uncomfortable: "barta-icon-uncomfortable",
  urgent: "barta-icon-urgent",
  help: "barta-icon-help",
  doctor: "barta-icon-doctor",
  water: "barta-icon-water",
  rest: "barta-icon-rest",
  question: "barta-icon-question",
  call_family: "barta-icon-call_family",
  please_wait: "barta-icon-wait",
  say_again: "barta-icon-repeat",
  speak_slowly: "barta-icon-slow",
  write_it: "barta-icon-write",
  show_me: "barta-icon-show",
  explain: "barta-icon-explain",
  not_understand: "barta-icon-dont_understand",
  understand: "barta-icon-understand",
  pause_talk: "barta-icon-stop",
  my_way: "barta-icon-type",
  privacy: "barta-icon-private",
  interpreter: "barta-icon-sign_interpreter",
};

export function BartaBoardIcon({ itemId }: { itemId: string }) {
  const symbolId = symbolByOptionId[itemId];
  if (!symbolId) return null;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 32 32"
      width="22"
      height="22"
    >
      <use href={`#${symbolId}`} />
    </svg>
  );
}

export function BartaIconSprite() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
    >
      <symbol
        id="barta-icon-pain"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 3 7 18h8l-1 11 12-16h-9z" />
      </symbol>
      <symbol
        id="barta-icon-fever"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M13 20V7a3 3 0 0 1 6 0v13a6 6 0 1 1-6 0z" />
        <path d="M16 11v12" />
        <circle cx="16" cy="24" r="2" />
      </symbol>
      <symbol
        id="barta-icon-bleeding"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M13 4c-2 4-7 9-7 15a7 7 0 0 0 14 0c0-6-5-11-7-15z" />
        <path d="M23 9c2 3 5 7 5 11a5 5 0 0 1-6 5" />
      </symbol>
      <symbol
        id="barta-icon-nausea"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M7 13q3-4 6 0t6 0 6 0M7 19q3-4 6 0t6 0 6 0" />
        <path d="M11 25q3-3 6 0t6 0" />
        <path d="M12 5l-2 3m9-4-2 3" />
      </symbol>
      <symbol
        id="barta-icon-dizziness"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="16" cy="18" r="8" />
        <path d="M4 9q11-8 24 0l-4 1M7 4l-3 5 5 1" />
        <path d="M13 18h.1m6 0h.1" />
      </symbol>
      <symbol
        id="barta-icon-weakness"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="17" cy="6" r="3" />
        <path d="M17 10l-4 8 7 4-3 7m-4-11-4 9m6-14-7 3" />
        <path d="M23 12l3 3" />
      </symbol>
      <symbol
        id="barta-icon-abdomen"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3v3L7 8q-3 2-3 6v8h4l1-10v15h14V13l1 9h4v-8q0-4-3-6l-5-2V3" />
        <path d="M11 11q5 3 10 0M10 21q6 3 12 0" />
        <path
          d="M11 15q5-3 10 0v5q-5 4-10 0z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <circle cx="16" cy="18" r="0.9" fill="currentColor" stroke="none" />
      </symbol>
      <symbol
        id="barta-icon-head"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11 28v-5q-6-4-6-11Q5 3 15 3q9 0 11 9l3 5h-5v6h-8v5" />
        <path
          d="M8 13q0-8 8-8t9 9q-7 0-12 4z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <path d="M17 15h.2" />
      </symbol>
      <symbol
        id="barta-icon-back"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3v3L7 8q-3 2-3 6v8h4l1-10v15h14V13l1 9h4v-8q0-4-3-6l-5-2V3" />
        <path d="M11 9l4 4m6-4-4 4M16 9v16" />
        <path
          d="M12 13l4 3 4-3-1 9-3 3-3-3z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <path d="M16 12v11" />
      </symbol>
      <symbol
        id="barta-icon-legs"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M8 3h16l-1 9-2 7 1 7 5 2v2h-9l-2-12 1-8-3 9-2 9H4v-3l5-3 1-10z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <path
          d="M8 3h16M16 6l1 4m-7 6 4 3m5-4 3 3"
        />
      </symbol>
      <symbol
        id="barta-icon-chest"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3v3L7 8q-3 2-3 6v8h4l1-10v15h14V13l1 9h4v-8q0-4-3-6l-5-2V3" />
        <path
          d="M10 10q3-3 6 1 3-4 6-1l-1 7q-3 3-5 0-3 3-5 0z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <path d="M16 11v6M10 19h12" />
      </symbol>
      <symbol
        id="barta-icon-pelvis"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 3l1 8-3 5 1 8 3 5h4l1-8 1 8h4l3-5 1-8-3-5 1-8" />
        <path
          d="M10 11q6 3 12 0l2 6-4 5-4 3-4-3-4-5z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <path d="M10 15l6 6 6-6" />
      </symbol>
      <symbol
        id="barta-icon-anxious"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="16" cy="16" r="12" />
        <path d="M10 12l3-2m6 0 3 2M11 17h.1m10 0h.1M12 24q4-5 8 0" />
      </symbol>
      <symbol
        id="barta-icon-uncomfortable"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="16" cy="16" r="12" />
        <path d="M10 13h.1m12 0h.1M10 22q3-4 6-2t6-1" />
      </symbol>
      <symbol
        id="barta-icon-urgent"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M14 5a2.3 2.3 0 0 1 4 0l11 20a2 2 0 0 1-2 3H5a2 2 0 0 1-2-3z" />
        <path d="M16 11v7m0 4v1" />
      </symbol>
      <symbol
        id="barta-icon-help"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 17l6 1 4-4h6q3 0 2 3l-6 4 7-3 4-4 2 2-5 8-10 4-10-5z" />
        <path d="M17 4v7m-3-3h6" />
      </symbol>
      <symbol
        id="barta-icon-doctor"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M7 5v8a7 7 0 0 0 14 0V5M5 5h4m10 0h4M14 20v3a5 5 0 0 0 10 0v-4" />
        <circle cx="25" cy="16" r="3" />
      </symbol>
      <symbol
        id="barta-icon-water"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M7 9h18l-3 19H10zM9 17q4-3 7 0t7 0" />
        <path d="M16 3v3" />
      </symbol>
      <symbol
        id="barta-icon-rest"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 10v17m24-13v13M4 22h24M5 17h22v5M13 12h11q4 0 4 5H13z" />
        <circle cx="9" cy="13" r="3" />
      </symbol>
      <symbol
        id="barta-icon-question"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 6h22v16H15l-6 5v-5H5zM12 12q0-4 4-4t4 4c0 3-4 3-4 6" />
        <path d="M16 20v.1" />
      </symbol>
      <symbol
        id="barta-icon-call_family"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 8l4-3 5 6-3 3q2 5 7 7l3-3 6 4-2 4q-2 3-6 1Q7 21 4 12q-1-3 1-4z" />
        <circle cx="22" cy="6" r="2" />
        <path d="M18 12q4-5 9 0" />
      </symbol>
      <symbol
        id="barta-icon-wait"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M8 4h16M8 28h16M10 4v5q0 4 6 7-6 3-6 7v5m12-24v5q0 4-6 7 6 3 6 7v5" />
        <path d="M12 23h8" />
      </symbol>
      <symbol
        id="barta-icon-repeat"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 12a11 11 0 0 1 19-4l3 4m0-7v7h-7M26 20a11 11 0 0 1-19 4l-3-4m0 7v-7h7" />
      </symbol>
      <symbol
        id="barta-icon-slow"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 12v8h4l6 5V7l-6 5zM20 13q3 3 0 6" />
        <path d="M25 9v5m0 4v5" />
      </symbol>
      <symbol
        id="barta-icon-write"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 5h15v7M6 5v23h20v-7M10 10h7m-7 5h5M15 22l2-6L26 7l4 4-9 9z" />
      </symbol>
      <symbol
        id="barta-icon-show"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 15q6-9 13-9t13 9q-6 9-13 9T3 15z" />
        <circle cx="16" cy="15" r="4" />
        <path d="M11 28h10" />
      </symbol>
      <symbol
        id="barta-icon-explain"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 6q7-2 12 2 5-4 12-2v18q-7-2-12 2-5-4-12-2zM16 8v18" />
        <path d="M8 12h4m-4 5h4m8-5h4m-4 5h4" />
      </symbol>
      <symbol
        id="barta-icon-dont_understand"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="10" r="6" />
        <path d="M4 27v-3q0-7 8-7 4 0 7 4" />
        <path d="M21 6q0-4 4-4t4 4c0 3-4 3-4 6" />
        <circle cx="25" cy="16" r="1" fill="currentColor" stroke="none" />
      </symbol>
      <symbol
        id="barta-icon-understand"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="10" r="6" />
        <path d="M4 27v-3q0-7 8-7 4 0 7 4" />
        <path d="M20 11l3 3 6-8" />
      </symbol>
      <symbol
        id="barta-icon-stop"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M9 17V8q0-3 2-3t2 3v6-9q0-3 2-3t2 3v9-8q0-3 2-3t2 3v9-5q0-3 2-3t2 3v10q0 9-9 10-6 0-9-5l-4-7q-2-4 1-5 2-1 5 4z"
          fill="currentColor"
          fillOpacity=".32"
        />
      </symbol>
      <symbol
        id="barta-icon-type"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 7h26v18H3z" />
        <path d="M7 12h1m4 0h1m4 0h1m4 0h2M7 16h1m4 0h1m4 0h1m4 0h2M10 21h12" />
      </symbol>
      <symbol
        id="barta-icon-private"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 5h19v13H12l-5 4v-4H3z" />
        <path
          d="M20 20v-3a4 4 0 0 1 8 0v3M18 20h12v10H18z"
          fill="currentColor"
          fillOpacity=".32"
        />
        <circle cx="24" cy="25" r="1.4" fill="currentColor" stroke="none" />
      </symbol>
      <symbol
        id="barta-icon-sign_interpreter"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 19l4-2 3-8q1-3 3-2 1 1 0 4l-1 5 4-6q2-2 3 0l-3 7-4 8-5 3z" />
        <path d="M29 14l-4 2-3 8q-1 3-3 2-1-1 0-4l1-5-4 6q-2 2-3 0l3-7 4-8 5-3z" />
      </symbol>
    </svg>
  );
}
