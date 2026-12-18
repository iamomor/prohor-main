import { claimAudioSession, releaseAudioSession } from "@/lib/audio-session";
import { Pause, Play, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fetchBartaAudio } from "./barta-audio-file";
import { educationCopy, type Language } from "./barta-education-copy";
import styles from "./barta-education.module.css";

export function BartaAudioFile({
  text,
  language,
  ticket,
  clipUrl,
  guideLabel,
  disabled,
  browserReading,
  browserFailed,
  onBrowserRead,
}: {
  text: string;
  language: Language;
  ticket?: string;
  clipUrl?: string;
  guideLabel?: string;
  disabled: boolean;
  browserReading: boolean;
  browserFailed?: boolean;
  onBrowserRead: () => void;
}) {
  const copy = educationCopy[language];
  const [audioUrl, setAudioUrl] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | undefined>(undefined);
  const player = useRef<HTMLAudioElement>(null);
  const firstPlay = useRef<string | undefined>(undefined);
  const owner = useRef(Symbol("barta-media"));
  const ready = Boolean(audioUrl && !failed);

  useEffect(
    () => () => {
      request.current?.abort();
      releaseAudioSession(owner.current);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  async function load() {
    if (request.current || (!clipUrl && !ticket && !guideLabel)) return;
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setAudioUrl(undefined);
    setPlaying(false);
    setLoading(true);
    const timer = window.setTimeout(() => controller.abort(), 25_000);
    try {
      const content = await fetchBartaAudio(
        { text, language, ticket, clipUrl, help: Boolean(guideLabel) },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(content);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = url;
      setAudioUrl(url);
    } catch {
      setFailed(true);
    } finally {
      window.clearTimeout(timer);
      request.current = null;
      setLoading(false);
    }
  }

  function activate() {
    if (disabled || loading) return;
    if (browserReading) {
      onBrowserRead();
      return;
    }
    const media = player.current;
    if (
      guideLabel &&
      !ready &&
      !failed &&
      !browserFailed &&
      window.speechSynthesis
        ?.getVoices()
        .some(
          (voice) => voice.lang.toLowerCase().split(/[-_]/u)[0] === language,
        )
    ) {
      onBrowserRead();
      return;
    }
    if (!ready || !media) {
      void load();
      return;
    }
    if (media.paused) void media.play().catch(() => {});
    else media.pause();
  }

  const label = browserReading
    ? copy.stopReading
    : loading
      ? copy.preparingAudio
      : failed
        ? copy.retryAudio
        : ready
          ? playing
            ? copy.pauseAudio
            : copy.playAudio
          : (guideLabel ?? copy.readAloud);
  const guideCaption = language === "bn" ? "শুনে নিন" : "Listen";
  const idleGuide = guideLabel && label === guideLabel;

  return (
    <div className={styles.audioFile} lang={language}>
      <button
        type="button"
        className={styles.read}
        disabled={disabled}
        aria-disabled={loading || undefined}
        aria-label={idleGuide ? `${guideCaption} · ${guideLabel}` : undefined}
        onClick={activate}
      >
        {ready ? (
          playing ? (
            <Pause size={16} aria-hidden="true" />
          ) : (
            <Play size={16} aria-hidden="true" />
          )
        ) : (
          <Volume2 size={16} aria-hidden="true" />
        )}{" "}
        {idleGuide ? guideCaption : label}
      </button>
      {ready && (
        <>
          <p role="status">{playing ? copy.audioPlaying : copy.audioReady}</p>
          <audio
            ref={player}
            controls
            preload="auto"
            data-barta-audio
            src={audioUrl}
            aria-label={guideLabel ?? copy.readAloud}
            onCanPlay={(event) => {
              if (!audioUrl || firstPlay.current === audioUrl) return;
              firstPlay.current = audioUrl;
              void event.currentTarget.play().catch(() => {});
            }}
            onPlay={(event) => {
              const current = event.currentTarget;
              claimAudioSession({
                id: owner.current,
                stop: () => current.pause(),
              });
              document
                .querySelectorAll<HTMLAudioElement>("audio[data-barta-audio]")
                .forEach((audio) => {
                  if (audio !== current && !audio.paused) audio.pause();
                });
            }}
            onPlaying={() => setPlaying(true)}
            onPause={() => {
              releaseAudioSession(owner.current);
              setPlaying(false);
            }}
            onEnded={() => {
              releaseAudioSession(owner.current);
              setPlaying(false);
            }}
            onError={() => {
              releaseAudioSession(owner.current);
              setFailed(true);
            }}
          />
        </>
      )}
      {guideLabel && (
        <details>
          <summary
            className="cursor-pointer font-semibold text-pro-primary"
            aria-label={language === "bn" ? "নির্দেশনার লেখা পড়ুন" : "Read the guide transcript"}
          >
            {language === "bn" ? "লেখা" : "Transcript"}
          </summary>
          <p className="mt-2 whitespace-pre-line">{text}</p>
        </details>
      )}
      {failed && (
        <>
          <p role="status">{copy.generatedAudioFailed}</p>
          <button
            type="button"
            className={styles.read}
            disabled={disabled}
            onClick={onBrowserRead}
          >
            {browserReading ? copy.stopReading : copy.useBrowserVoice}
          </button>
        </>
      )}
    </div>
  );
}
