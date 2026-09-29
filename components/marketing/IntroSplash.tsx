"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentType, SVGProps } from "react";
import { IconPhone, IconChat, IconCrm, IconGlobe } from "./icons";

/** sessionStorage-avain: esittely näytetään kerran per selainistunto. */
export const INTRO_SEEN_KEY = "vahti-intro-seen";
/** Kuinka kauan esittely on auki, ellei käyttäjä ohita sitä. */
const INTRO_DURATION_MS = 10_000;
/** Häivytyksen kesto (sama kuin .mkt-intro transition CSS:ssä). */
const FADE_MS = 450;

type Card = { title: string; desc: string };

const ICONS: ComponentType<SVGProps<SVGSVGElement>>[] = [IconPhone, IconChat, IconCrm, IconGlobe];
const CORNERS = ["tl", "tr", "bl", "br"] as const;

/**
 * Etusivun avausesittely: koko näytön peittävä kerros, keskellä Vahti AI -kortti ja
 * kulmissa neljä palvelukorttia. Sulkeutuu itsestään INTRO_DURATION_MS:n jälkeen,
 * Ohita-painikkeesta tai Escillä.
 *
 * Etusivun sisältö on renderöity palvelimella normaalisti (SEO) — tämä kerros vain
 * peittää sen hetkeksi. Palvelimella ei renderöidä mitään: näkyvyys riippuu
 * sessionStoragesta, jota palvelin ei näe, joten päätös tehdään vasta selaimessa.
 * Ei näytetä lainkaan, jos käyttäjä on jo nähnyt sen tässä istunnossa tai on
 * valinnut prefers-reduced-motion: reduce.
 */
export function IntroSplash({
  tagline,
  cards,
  skipLabel,
  skipAriaLabel,
}: {
  tagline: string;
  cards: Card[];
  skipLabel: string;
  skipAriaLabel: string;
}) {
  const [phase, setPhase] = useState<"hidden" | "open" | "closing">("hidden");
  const [entered, setEntered] = useState(false); // käynnistää porrastetut sisääntulot
  const skipRef = useRef<HTMLButtonElement>(null);

  // Näytetäänkö? Vain selaimessa, ensimmäisen renderöinnin jälkeen (ei hydraatioeroa).
  // Taustavälilehdessä (esim. Ctrl+klikkaus) odotetaan, kunnes välilehti tulee näkyviin —
  // muuten 10 s kuluisi piilossa ja esittely merkittäisiin nähdyksi näkymättä.
  useEffect(() => {
    const decide = () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      try {
        if (sessionStorage.getItem(INTRO_SEEN_KEY)) return;
        // Kirjataan heti avattaessa: uudelleenlataus kesken esittelyn ei toista sitä.
        sessionStorage.setItem(INTRO_SEEN_KEY, "1");
      } catch {
        return; // tallennus estetty (esim. yksityinen tila) → ei esittelyä joka latauksella
      }
      setPhase("open");
    };
    if (document.visibilityState === "visible") {
      decide();
      return;
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", onVisible);
      decide();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const close = useCallback(() => {
    setPhase((p) => (p === "open" ? "closing" : p));
  }, []);

  // Auki ollessa: sisääntuloanimaatio, ajastin, Esc, vierityksen esto ja fokus.
  useEffect(() => {
    if (phase !== "open") return;
    const raf = requestAnimationFrame(() => setEntered(true));
    const timer = setTimeout(close, INTRO_DURATION_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    skipRef.current?.focus({ preventScroll: true });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      root.style.overflow = prevOverflow;
    };
  }, [phase, close]);

  // Häivytyksen jälkeen poistetaan kerros DOMista.
  useEffect(() => {
    if (phase !== "closing") return;
    const t = setTimeout(() => setPhase("hidden"), FADE_MS);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === "hidden") return null;

  return (
    <div
      className={`mkt-intro ${entered ? "is-in" : ""} ${phase === "closing" ? "is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mkt-intro-title"
      aria-describedby="mkt-intro-tagline"
    >
      <div className="mkt-intro__grid">
        <div className="mkt-intro__center mkt-intro__item">
          <span className="mkt-brand__dot" aria-hidden />
          <h2 id="mkt-intro-title">Vahti&nbsp;AI</h2>
          <p id="mkt-intro-tagline">{tagline}</p>
        </div>

        {cards.slice(0, 4).map((c, i) => {
          const Icon = ICONS[i];
          return (
            <div
              key={c.title}
              className={`mkt-intro__card mkt-intro__card--${CORNERS[i]} mkt-intro__item`}
              style={{ transitionDelay: `${300 + i * 110}ms` }}
            >
              <div className="mkt-card__icon" aria-hidden>
                <Icon />
              </div>
              <h3>{c.title}</h3>
              <p>{c.desc}</p>
            </div>
          );
        })}
      </div>

      <button
        ref={skipRef}
        type="button"
        className="mkt-intro__skip"
        onClick={close}
        aria-label={skipAriaLabel}
      >
        {skipLabel}
      </button>
      <span
        className="mkt-intro__progress"
        style={{ animationDuration: `${INTRO_DURATION_MS}ms` }}
        aria-hidden
      />
    </div>
  );
}
