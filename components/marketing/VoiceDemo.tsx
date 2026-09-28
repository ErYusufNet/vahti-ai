"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useVoiceDemo, SILENCE_TIMEOUT_MS, type VoiceLang } from "@/lib/useVoiceDemo";
import { IconMic } from "./icons";

const ERROR_KEY: Record<string, string> = {
  unsupported: "errUnsupported",
  "permission-denied": "errPermissionDenied",
  empty: "errEmpty",
  "processing-error": "errProcessing",
};

/**
 * Julkinen sesli demo. EI Twilioa eikä Sonioxia: selaimen oma Web Speech API
 * (SpeechRecognition → /api/chat/stream → SpeechSynthesis), ks. lib/useVoiceDemo.ts.
 * Käytetään /demo-sivun "Puhu ääneen" -välilehdessä sekä etusivulla,
 * /for-clinics:ssa ja toimialasivuilla omana osiona.
 */
export function VoiceDemo() {
  const t = useTranslations("Demo");
  const {
    supported,
    status,
    level,
    turns,
    interim,
    pendingReply,
    toolNote,
    canReplay,
    replay,
    reset,
    errorMessage,
    language,
    setLanguage,
    start,
    stop,
    dismissError,
  } = useVoiceDemo();

  const checking = supported === null;
  const unsupported = supported === false;
  const recording = status === "recording";
  const processing = status === "processing";

  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [turns.length, interim, processing, pendingReply, toolNote]);

  const bars = Array.from({ length: 5 }, (_, i) => {
    const h = recording ? 6 + level * (14 + i * 6) : 6;
    return h;
  });

  return (
    <div className="mkt-voicedemo">
      <div className="mkt-voicedemo__controls">
        <div className="mkt-voicedemo__langs" role="group" aria-label={t("languageLabel")}>
          {(["auto", "fi", "en"] as VoiceLang[]).map((l) => (
            <button
              key={l}
              type="button"
              className={`mkt-voicedemo__lang ${language === l ? "is-active" : ""}`}
              onClick={() => setLanguage(l)}
              disabled={recording || processing || unsupported}
            >
              {l === "auto" ? t("languageAuto") : l.toUpperCase()}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`mkt-voicedemo__mic ${recording ? "is-recording" : ""}`}
          onClick={recording ? stop : start}
          disabled={checking || processing || unsupported}
          aria-pressed={recording}
        >
          <IconMic />
        </button>

        <div className="mkt-voicedemo__bars" aria-hidden>
          {bars.map((h, i) => (
            <span key={i} style={{ height: `${h}px` }} />
          ))}
        </div>

        <p className="mkt-voicedemo__status">
          {unsupported
            ? t("errUnsupported")
            : checking
              ? t("micChecking")
              : recording
                ? t("micListening", { seconds: SILENCE_TIMEOUT_MS / 1000 })
                : processing
                  ? t("micProcessing")
                  : turns.length > 0
                    ? t("micContinueHint")
                    : t("micIdleHint")}
        </p>
      </div>

      {status === "error" && errorMessage && (
        <div className="mkt-voicedemo__error">
          <span>{t(ERROR_KEY[errorMessage] ?? "errProcessing")}</span>
          <button type="button" onClick={dismissError}>
            {t("dismiss")}
          </button>
        </div>
      )}

      {(turns.length > 0 || interim) && (
        <div className="mkt-voicedemo__log" ref={logRef}>
          {turns.map((m, i) => (
            <div key={i}>
              <div className="mkt-voicedemo__caption-label">
                {m.role === "user" ? t("youSaid") : t("aiReplied")}
              </div>
              <div className={`mkt-bubble mkt-bubble--${m.role === "user" ? "patient" : "ai"}`}>
                {m.content}
              </div>
            </div>
          ))}
          {interim && (
            <div>
              <div className="mkt-voicedemo__caption-label">{t("youAreSaying")}</div>
              <div className="mkt-bubble mkt-bubble--patient is-interim">{interim}</div>
            </div>
          )}
          {processing && pendingReply && (
            <div>
              <div className="mkt-voicedemo__caption-label">{t("aiReplied")}</div>
              <div className="mkt-bubble mkt-bubble--ai">{pendingReply}</div>
            </div>
          )}
          {processing && (toolNote || !pendingReply) && (
            <div className="mkt-bubble mkt-bubble--ai is-interim">{toolNote ?? t("micProcessing")}</div>
          )}
        </div>
      )}

      {turns.length > 0 && (
        <div className="mkt-voicedemo__actions">
          {canReplay && (
            <button type="button" onClick={replay} disabled={recording || processing}>
              {t("replay")}
            </button>
          )}
          <button type="button" onClick={reset} disabled={recording || processing}>
            {t("newConversation")}
          </button>
        </div>
      )}

      <p className="mkt-voicedemo__privacy">{t("privacyNote")}</p>
      <p className="mkt-voicedemo__engine-note">{t("engineNote")}</p>
    </div>
  );
}
