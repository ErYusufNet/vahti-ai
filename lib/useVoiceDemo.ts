"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceTurn = { role: "user" | "assistant"; content: string };
export type VoiceLang = "auto" | "fi" | "en";
export type VoiceStatus = "idle" | "recording" | "processing" | "error";

/**
 * Kuinka pitkän hiljaisuuden jälkeen puheenvuoro katsotaan päättyneeksi ja
 * lähetetään Claudelle. Jokainen uusi tunnistustulos nollaa ajastimen
 * (debounce), joten lyhyet tauot lauseen keskellä eivät katkaise kysymystä.
 * Säädettävissä: NEXT_PUBLIC_VOICE_SILENCE_MS (jos 1000 katkaisee liian aikaisin → 1200–1500).
 */
export const SILENCE_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_VOICE_SILENCE_MS) || 1000;
/** Turvaraja yhdelle puheenvuorolle — lähetetään viimeistään tämän jälkeen. */
const MAX_LISTEN_MS = 60_000;
/** Claudelle lähetettävän historian enimmäispituus (viestiä) — väärinkäytön esto. */
const MAX_HISTORY = 20;

// Web Speech API:n tunnistusrajapinta ei ole kaikissa TS:n dom-tyypeissä
// (ja Chrome/Safari tarjoaa sen webkit-etuliitteellä) — minimaaliset tyypit.
type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
type RecognitionErrorEvent = { error: string };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => Recognition;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const BCP47: Record<"fi" | "en", string> = { fi: "fi-FI", en: "en-US" };

// Virheet, joiden jälkeen tunnistusta ei kannata käynnistää uudelleen.
const FATAL_ERRORS: Record<string, string> = {
  "not-allowed": "permission-denied",
  "service-not-allowed": "permission-denied",
  "audio-capture": "permission-denied",
  "language-not-supported": "unsupported",
  network: "processing-error",
};

const joinText = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(" ");

/** Clauden vastaus voi sisältää markdownia ja emojeja — ei lueta niitä ääneen. */
const speakable = (text: string) =>
  text
    .replace(/[\p{Extended_Pictographic}️‍]/gu, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .trim();

/**
 * Lauseen raja striimatussa tekstissä: välimerkki + väli + iso alkukirjain
 * (tai rivinvaihto). Iso alkukirjain vaaditaan, jotta "29.9. klo 14" tai
 * "1.800 €" ei katkea kesken.
 */
const SENTENCE_END = /[.!?…]+["')\]]*\s+(?=[\p{Lu}"'(*•-])|\n+/gu;

/** Irrottaa puskurista valmiit lauseet; keskeneräinen loppu jää puskuriin. */
function takeSentences(buffer: string): [string[], string] {
  const sentences: string[] = [];
  let last = 0;
  for (const m of buffer.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    const s = buffer.slice(last, end).trim();
    if (s) sentences.push(s);
    last = end;
  }
  return [sentences, buffer.slice(last)];
}

/** Lyhyt välipalaute, kun agentti kutsuu työkalua eikä ole vielä sanonut mitään. */
const TOOL_NOTE: Record<string, Record<"fi" | "en", string>> = {
  check_availability: { fi: "Tarkistan kalenterin…", en: "Let me check the calendar…" },
  create_appointment: { fi: "Teen varauksen…", en: "Booking that now…" },
};
const TOOL_NOTE_DEFAULT = { fi: "Hetkinen, tarkistan…", en: "One moment, checking…" };

type StreamEvent =
  | { type: "start"; language: "fi" | "en" }
  | { type: "text"; delta: string }
  | { type: "tool"; name: string }
  | { type: "done"; reply: string; language: "fi" | "en" }
  | { type: "error" };

/**
 * Julkisen sesli demon logiikka — KOKONAAN selaimen omalla, maksuttomalla
 * Web Speech API:lla (EI Soniox-kutsuja):
 *   mikrofoni → SpeechRecognition (fi-FI) → [SILENCE_TIMEOUT_MS hiljaisuutta]
 *   → POST /api/chat/stream koko keskusteluhistorialla (Claude / mock, NDJSON-virta)
 *   → vastaus näytetään sitä mukaa kuin se tulee, ja SpeechSynthesis lukee
 *     jokaisen valmiin lauseen heti (jonossa) odottamatta koko vastausta.
 *
 * Keskusteluhistoria säilyy, kunnes käyttäjä painaa "Uusi keskustelu"
 * (reset) tai lataa sivun uudelleen.
 *
 * Soniox (lib/voice/soniox-*.ts, /api/voice-demo) jää ennalleen ja on edelleen
 * klinikoiden oikean puhelinvirran (Twilio + Soniox) käytössä.
 *
 * KVKK/GDPR: Vahti AI:n backend ei vastaanota ääntä lainkaan — vain selaimen
 * tuottama tekstilitterointi lähetetään /api/chat:iin.
 */
export function useVoiceDemo() {
  // null = ei vielä tarkistettu (SSR / ennen mountia)
  const [supported, setSupported] = useState<boolean | null>(null);
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [level, setLevel] = useState(0); // 0..1 — ääniaalto-indikaattori
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [interim, setInterim] = useState("");
  const [lastReply, setLastReply] = useState<{ text: string; language: "fi" | "en" } | null>(null);
  const [pendingReply, setPendingReply] = useState(""); // striimautuva vastaus ennen "done"-tapahtumaa
  const [toolNote, setToolNote] = useState<string | null>(null); // "Tarkistan kalenterin…"
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [language, setLanguage] = useState<VoiceLang>("auto");

  // turnsRef = aina tuorein historia (send() ei saa käyttää vanhentunutta sulkeumaa).
  const turnsRef = useRef<VoiceTurn[]>([]);
  const recognitionRef = useRef<Recognition | null>(null);
  const committedTextRef = useRef(""); // aiempien (selaimen itse päättämien) tunnistusistuntojen teksti
  const sessionTextRef = useRef(""); // nykyisen istunnon teksti (final + interim)
  const finalizingRef = useRef(false); // true = puheenvuoro päätetty, onend lähettää tekstin
  const errorRef = useRef<string | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const levelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const updateTurns = (next: VoiceTurn[]) => {
    turnsRef.current = next;
    setTurns(next);
  };

  useEffect(() => {
    const ok = !!getRecognitionCtor() && window.isSecureContext;
    // Tarkistus vasta mountin jälkeen, jotta SSR-HTML ja ensimmäinen renderöinti täsmäävät.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(ok);

    if (!("speechSynthesis" in window)) return;
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    loadVoices(); // Chrome palauttaa listan asynkronisesti → voiceschanged
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
  }, []);

  const cancelSpeech = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  /** Lisää tekstin puhejonoon (speechSynthesis jonottaa lausumat itse järjestyksessä). */
  const enqueueSpeech = useCallback((text: string, lang: "fi" | "en") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const spoken = speakable(text);
    if (!spoken) return;
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = BCP47[lang];
    // Kielen mukainen ääni, jos sellainen on asennettu — muuten selaimen oletusääni.
    const voices = voicesRef.current.length ? voicesRef.current : synth.getVoices();
    const voice =
      voices.find((v) => v.lang.replace("_", "-").toLowerCase() === BCP47[lang].toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(lang));
    if (voice) utter.voice = voice;
    synth.speak(utter);
  }, []);

  /** Koko tekstin toisto alusta (Toista-painike). */
  const speak = useCallback(
    (text: string, lang: "fi" | "en") => {
      cancelSpeech();
      enqueueSpeech(text, lang);
    },
    [enqueueSpeech],
  );

  const send = useCallback(
    async (text: string) => {
      setStatus("processing");
      setPendingReply("");
      setToolNote(null);
      cancelSpeech();
      const previous = turnsRef.current;
      const withUser: VoiceTurn[] = [...previous, { role: "user", content: text }];
      updateTurns(withUser);

      let lang: "fi" | "en" = "fi";
      let streamed = ""; // koko tähän asti tullut teksti (näytölle)
      let buffer = ""; // vielä lukematon, keskeneräinen lause
      let roundHadText = false; // onko agentti sanonut jotain tämän työkalukierroksen aikana
      const speakReady = (flush = false) => {
        const [sentences, rest] = takeSentences(buffer);
        buffer = rest;
        if (flush && rest.trim()) {
          sentences.push(rest.trim());
          buffer = "";
        }
        for (const s of sentences) enqueueSpeech(s, lang);
      };

      try {
        // Koko keskusteluhistoria mukaan, jotta Claude muistaa aiemmat kysymykset.
        // Historia vuorottelee user/assistant, joten parillinen leikkaus alkaa aina user-viestillä.
        const history = withUser.slice(-(MAX_HISTORY + 1));
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages: history }),
        });
        if (!res.ok || !res.body) throw new Error("agent");

        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let line = "";
        let reply: string | null = null;
        const handle = (ev: StreamEvent) => {
          switch (ev.type) {
            case "start":
              lang = ev.language === "en" ? "en" : "fi";
              break;
            case "text":
              streamed += ev.delta;
              buffer += ev.delta;
              roundHadText = true;
              setToolNote(null);
              setPendingReply(streamed.trim());
              speakReady();
              break;
            case "tool": {
              speakReady(true); // luetaan työkalua edeltävä lause loppuun heti
              if (!roundHadText) {
                const note = (TOOL_NOTE[ev.name] ?? TOOL_NOTE_DEFAULT)[lang];
                setToolNote(note);
                enqueueSpeech(note, lang);
              }
              roundHadText = false;
              break;
            }
            case "done":
              reply = ev.reply || streamed.trim();
              lang = ev.language === "en" ? "en" : lang;
              break;
            case "error":
              throw new Error("agent");
          }
        };

        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          line += value;
          let nl: number;
          while ((nl = line.indexOf("\n")) >= 0) {
            const raw = line.slice(0, nl).trim();
            line = line.slice(nl + 1);
            if (raw) handle(JSON.parse(raw) as StreamEvent);
          }
        }
        speakReady(true);
        if (!reply) throw new Error("agent");

        updateTurns([...withUser, { role: "assistant", content: reply }]);
        setLastReply({ text: reply, language: lang });
        setStatus("idle");
      } catch {
        // Virta katkesi kesken: jos tekstiä ehti tulla, säilytetään se vastauksena.
        const partial = streamed.trim();
        if (partial) {
          speakReady(true);
          updateTurns([...withUser, { role: "assistant", content: partial }]);
          setLastReply({ text: partial, language: lang });
          setStatus("idle");
        } else {
          // Palautetaan historia ennalleen, jotta user/assistant-vuorottelu säilyy.
          cancelSpeech();
          updateTurns(previous);
          setErrorMessage("processing-error");
          setStatus("error");
        }
      } finally {
        setPendingReply("");
        setToolNote(null);
      }
    },
    [enqueueSpeech],
  );

  const clearTimers = () => {
    for (const ref of [silenceTimerRef, maxTimerRef, levelTimerRef]) {
      if (ref.current) clearTimeout(ref.current);
      ref.current = null;
    }
  };

  // Ei AnalyserNodea (se vaatisi erillisen getUserMedia-virran) — pieni
  // "sykäys" aina kun tunnistin tuottaa tulosta riittää visuaaliseksi palautteeksi.
  const pulse = () => {
    setLevel(0.45 + Math.random() * 0.55);
    if (levelTimerRef.current) clearTimeout(levelTimerRef.current);
    levelTimerRef.current = setTimeout(() => setLevel(0.15), 250);
  };

  /** Päättää puheenvuoron: pysäyttää tunnistuksen, onend lähettää tekstin. */
  const finalize = useCallback(() => {
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    const rec = recognitionRef.current;
    if (rec) rec.stop();
  }, []);

  /** Debounce: jokainen uusi tulos nollaa hiljaisuusajastimen. */
  const armSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = setTimeout(finalize, SILENCE_TIMEOUT_MS);
  }, [finalize]);

  const start = useCallback(() => {
    setErrorMessage(null);
    setInterim("");
    cancelSpeech(); // katkaistaan mahdollinen edellinen vastaus, ettei mikrofoni kuule sitä

    const Ctor = getRecognitionCtor();
    if (!supported || !Ctor) {
      setStatus("error");
      setErrorMessage("unsupported");
      return;
    }

    committedTextRef.current = "";
    sessionTextRef.current = "";
    finalizingRef.current = false;
    errorRef.current = null;

    const lang = BCP47[language === "en" ? "en" : "fi"]; // "auto" → fi-FI

    const launch = (): boolean => {
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = true;
      // continuous: selain ei päätä puheenvuoroa ensimmäiseen taukoon —
      // päättämisestä huolehtii oma SILENCE_TIMEOUT_MS-ajastimemme.
      rec.continuous = true;
      rec.maxAlternatives = 1;
      sessionTextRef.current = "";

      rec.onspeechstart = () => {
        pulse();
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current); // puhe jatkuu
      };
      rec.onresult = (e) => {
        let text = "";
        for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
        sessionTextRef.current = text.trim();
        setInterim(joinText(committedTextRef.current, sessionTextRef.current));
        pulse();
        armSilenceTimer();
      };
      rec.onerror = (e) => {
        if (e.error === "aborted" || e.error === "no-speech") return;
        errorRef.current = FATAL_ERRORS[e.error] ?? "processing-error";
      };
      rec.onend = () => {
        const collected = joinText(committedTextRef.current, sessionTextRef.current);

        // Selain päätti istunnon itse (esim. Chromen sisäinen aikaraja) ennen kuin
        // hiljaisuusraja täyttyi → jatketaan kuuntelua menettämättä tekstiä.
        // (Jos mitään ei ole vielä sanottu, näytetään "en kuullut mitään".)
        if (!finalizingRef.current && !errorRef.current && collected) {
          committedTextRef.current = collected;
          if (launch()) return;
        }

        clearTimers();
        setLevel(0);
        setInterim("");
        recognitionRef.current = null;
        finalizingRef.current = false;

        if (collected) {
          void send(collected);
        } else {
          setStatus("error");
          setErrorMessage(errorRef.current ?? "empty");
        }
      };

      try {
        rec.start();
      } catch {
        return false;
      }
      recognitionRef.current = rec;
      return true;
    };

    if (!launch()) {
      setStatus("error");
      setErrorMessage("processing-error");
      return;
    }
    setStatus("recording");
    maxTimerRef.current = setTimeout(finalize, MAX_LISTEN_MS);
  }, [supported, language, send, finalize, armSilenceTimer]);

  // Puhdistus, jos komponentti puretaan kesken kuuntelun / puheen.
  useEffect(() => {
    return () => {
      clearTimers();
      const rec = recognitionRef.current;
      if (rec) {
        rec.onend = null;
        rec.abort();
      }
      cancelSpeech();
    };
  }, []);

  /** "Uusi keskustelu" — ainoa tapa (sivun uudelleenlatauksen lisäksi) nollata historia. */
  const reset = useCallback(() => {
    cancelSpeech();
    updateTurns([]);
    setLastReply(null);
    setErrorMessage(null);
    setStatus("idle");
  }, []);

  const replay = useCallback(() => {
    if (lastReply) speak(lastReply.text, lastReply.language);
  }, [lastReply, speak]);

  const dismissError = useCallback(() => {
    setStatus("idle");
    setErrorMessage(null);
  }, []);

  return {
    supported,
    status,
    level,
    turns,
    interim,
    pendingReply,
    toolNote,
    canReplay: !!lastReply,
    replay,
    reset,
    errorMessage,
    language,
    setLanguage,
    start,
    stop: finalize, // mikrofonin painallus kesken kuuntelun = "lähetä heti"
    dismissError,
  };
}
