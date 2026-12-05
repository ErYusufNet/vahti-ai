import { isMarketingWorkflow, optOutFooter } from "@/lib/compliance";

/**
 * Görev 8 — työnkulkujen määrittelyt.
 * `cron` = node-cronin aikataulu (ajetaan instrumentation.ts:n kautta).
 */
export type WorkflowDef = {
  id: string;
  nimi: string;
  kuvaus: string;
  liipaisin: string;
  cron: string;
  /** Oletuksena aktiivinen? (Näytöllä voi silti ajaa "Aja"-napista.) */
  aktiivinen: boolean;
};

export const WORKFLOW_DEFS: WorkflowDef[] = [
  {
    // GÖREV A — "Pikavastaus"-avustaja (speed-to-lead). Toistaiseksi vain
    // simulaatio: kirjaa lokiin "soitettu 60 s sisällä" ilman Twilio-kutsua.
    id: "ensikontaktisoitto",
    nimi: "Ensikontaktisoitto",
    kuvaus: "Soittaa uudelle liidille automaattisesti 60 sekunnin sisällä yhteydenotosta.",
    liipaisin: "Uusi liidi luotu",
    cron: "* * * * *", // minuutin välein
    aktiivinen: false, // luonnos — ajetaan käsin "Aja"-napista
  },
  {
    id: "kuuma-seuranta",
    nimi: "Kuuma seuranta",
    kuvaus:
      "Lähettää seurantaviestin liidille, joka on vaiheessa 'kuuma' tai 'arviointi' eikä häneen ole oltu yhteydessä 4 tuntiin.",
    liipaisin: "Ei kontaktia 4 h + vaihe kuuma/arviointi",
    cron: "*/15 * * * *", // 15 min välein
    aktiivinen: true,
  },
  {
    id: "ajanvaraus-muistutus",
    nimi: "Ajanvarausmuistutus",
    kuvaus: "Muistuttaa varatusta ajasta, kun käyntiin on alle 24 tuntia.",
    liipaisin: "Aika alkaa < 24 h",
    cron: "0 * * * *", // tunnin välein
    aktiivinen: true,
  },
  {
    id: "reaktivointi",
    nimi: "Reaktivointi",
    kuvaus:
      "Ottaa yhteyttä liideihin, joihin ei ole oltu yhteydessä yli 60 päivään eivätkä he ole varanneet aikaa. Vain markkinointiluvan antaneille.",
    liipaisin: "60 pv ilman kontaktia",
    cron: "0 9 * * *", // päivittäin klo 9
    aktiivinen: false, // luonnos
  },
  {
    // Esivalmistelu-avustaja: valmisteluohje 7 pv, 2 pv ja 1 pv ennen sekä käyntipäivän
    // aamuna. Ohje = klinikan HYVÄKSYMÄ HoitoOhje ajanvarauksen palvelun mukaan.
    // Edellisenä päivänä kysytään valmiutta; "ei valmis" → ilmoitus henkilökunnalle.
    id: "esivalmistelu",
    nimi: "Esivalmistelu",
    kuvaus:
      "Lähettää klinikan hyväksymän valmisteluohjeen 7, 2 ja 1 päivää ennen käyntiä sekä käyntipäivän aamuna ja kysyy edellisenä päivänä, onko potilas valmis.",
    liipaisin: "Käyntiin 7 / 2 / 1 pv tai käyntipäivän aamu",
    cron: "0 7-20 * * *", // tunnin välein klo 7–20
    aktiivinen: true,
  },
  {
    // Jälkihoito-avustaja: viesti hoitoa seuraavana päivänä, kriittisinä toipumispäivinä
    // ja ennen kontrollikäyntiä. Komplikaatio-oire vastauksessa → välitön ilmoitus.
    id: "jalkihoito",
    nimi: "Jälkihoito",
    kuvaus:
      "Lähettää klinikan hyväksymän jälkihoito-ohjeen hoitoa seuraavana päivänä, kriittisinä toipumispäivinä ja ennen kontrollikäyntiä. Oireista kertova vastaus ohjataan heti henkilökunnalle.",
    liipaisin: "Hoidosta 1 pv / kriittinen päivä / kontrolli huomenna",
    cron: "0 10 * * *", // päivittäin klo 10
    aktiivinen: true,
  },
  {
    // Arvostelut-avustaja: tyytyväisyyskysymys + SAMA Google-arvostelulinkki kaikille
    // (ei review gatingia, ei lahjoja/alennuksia). Kielteinen vastaus → ilmoitus.
    id: "arvostelut",
    nimi: "Arvostelut",
    kuvaus:
      "Kysyy käynnin jälkeen (samana tai seuraavana päivänä) tyytyväisyyttä ja lähettää kaikille saman Google-arvostelulinkin. Kielteinen vastaus välitetään henkilökunnalle.",
    liipaisin: "Käynti päättynyt (sama / seuraava päivä)",
    cron: "0 9-20 * * *", // tunnin välein klo 9–20
    aktiivinen: true,
  },
  {
    // Kontrollikutsu (recall): viimeisestä käynnistä yli N kk, ei tulevaa aikaa.
    id: "kontrollikutsu",
    nimi: "Kontrollikutsu",
    kuvaus:
      "Kutsuu kontrollikäynnille potilaat, joiden viimeisestä käynnistä on yli N kuukautta (Asetukset). Vain markkinointiluvan antaneille.",
    liipaisin: "Viimeisestä käynnistä > N kk",
    cron: "0 9 * * 1", // maanantaisin klo 9
    aktiivinen: false, // luonnos — kampanja, käynnistetään harkiten
  },
];

export function getWorkflowDef(id: string): WorkflowDef | undefined {
  return WORKFLOW_DEFS.find((w) => w.id === id);
}

export type MessageVars = {
  nimi?: string;
  aika?: string;
  palvelu?: string;
  /** Klinikan hyväksymä hoito-ohje (esivalmistelu / jälkihoito). */
  ohje?: string;
  /** Google-arvostelulinkki (arvostelut). */
  linkki?: string;
  /** Esivalmistelun vaihe: "d7" | "d2" | "d1" | "aamu". Jälkihoito: "p<n>" | "kontrolli". */
  vaihe?: string;
  /** Kontrollikutsu: kuukaudet viimeisestä käynnistä. */
  kk?: number;
};

/**
 * Viestipohjat (fi/en). Markkinointiviesteihin (lib/compliance.ts
 * MARKETING_WORKFLOWS) lisätään aina poistumisohje ("Vastaa STOP …").
 */
export function messageFor(workflowId: string, lang: "fi" | "en", vars: MessageVars): string {
  const body = messageBody(workflowId, lang, vars);
  return isMarketingWorkflow(workflowId) ? `${body}\n\n${optOutFooter(lang)}` : body;
}

function messageBody(workflowId: string, lang: "fi" | "en", vars: MessageVars): string {
  const fi = lang === "fi";
  const nimi = vars.nimi ?? (fi ? "hei" : "hi");
  const palvelu = vars.palvelu ?? (fi ? "hoitoon" : "treatment");
  const aika = vars.aika ?? "";

  if (workflowId === "kuuma-seuranta") {
    return fi
      ? `Hei ${nimi}! Halusimme vielä varmistaa, jäikö jotain kysyttävää hoidosta. Vastaamme mielellämme ja voimme myös varata sinulle sopivan ajan.`
      : `Hi ${nimi}! We wanted to check if you still have any questions about the treatment. We're happy to help and can also book you a suitable appointment.`;
  }
  if (workflowId === "ajanvaraus-muistutus") {
    return fi
      ? `Muistutus: sinulla on aika ${palvelu} ${aika}. Jos aika ei sovi, ilmoitathan viimeistään 24 h ennen.`
      : `Reminder: you have an appointment for ${palvelu} ${aika}. If it doesn't suit you, please let us know at least 24 h in advance.`;
  }
  if (workflowId === "esivalmistelu") {
    const ohje = vars.ohje ?? "";
    if (vars.vaihe === "aamu") {
      return fi
        ? `Hyvää huomenta ${nimi}! Tänään on aikasi (${palvelu}) ${aika}. Muistathan valmisteluohjeen:\n${ohje}`
        : `Good morning ${nimi}! Your appointment (${palvelu}) is today ${aika}. Please remember the preparation instructions:\n${ohje}`;
    }
    if (vars.vaihe === "d1") {
      return fi
        ? `Hei ${nimi}! Aikasi (${palvelu}) on huomenna ${aika}. Valmisteluohje:\n${ohje}\n\nOletko valmis huomiseen? Vastaa KYLLÄ tai EI.`
        : `Hi ${nimi}! Your appointment (${palvelu}) is tomorrow ${aika}. Preparation instructions:\n${ohje}\n\nAre you ready for tomorrow? Reply YES or NO.`;
    }
    return fi
      ? `Hei ${nimi}! Sinulla on aika (${palvelu}) ${aika}. Klinikan valmisteluohje:\n${ohje}`
      : `Hi ${nimi}! You have an appointment (${palvelu}) ${aika}. The clinic's preparation instructions:\n${ohje}`;
  }
  if (workflowId === "jalkihoito") {
    const ohje = vars.ohje ?? "";
    const intro =
      vars.vaihe === "kontrolli"
        ? fi
          ? `Hei ${nimi}! Kontrollikäyntisi on huomenna ${aika}.`
          : `Hi ${nimi}! Your follow-up visit is tomorrow ${aika}.`
        : fi
          ? `Hei ${nimi}! Seuraamme toipumistasi hoidon (${palvelu}) jälkeen.`
          : `Hi ${nimi}! We are following up on your recovery after your treatment (${palvelu}).`;
    // Ei diagnoosia, ei rauhoittelua — oireista henkilökunnalle, hädässä 112.
    const safety = fi
      ? "Jos sinulla on kipua, turvotusta, verenvuotoa tai kuumetta, vastaa tähän viestiin, niin henkilökuntamme ottaa sinuun yhteyttä. Hätätilanteessa soita 112."
      : "If you have pain, swelling, bleeding or a fever, reply to this message and our staff will contact you. In an emergency, call 112.";
    return `${intro}\n${ohje}\n\n${safety}`;
  }
  if (workflowId === "arvostelut") {
    const linkki = vars.linkki ?? "";
    return fi
      ? `Hei ${nimi}! Kiitos käynnistäsi. Miten käyntisi meillä sujui? Voit vastata tähän viestiin — luemme jokaisen vastauksen. Jos haluat, voit myös kertoa kokemuksestasi Googlessa: ${linkki}`
      : `Hi ${nimi}! Thank you for your visit. How was your visit with us? You can reply to this message — we read every reply. If you like, you can also share your experience on Google: ${linkki}`;
  }
  if (workflowId === "kontrollikutsu") {
    const kk = vars.kk ?? 12;
    return fi
      ? `Hei ${nimi}! Edellisestä käynnistäsi on kulunut yli ${kk} kuukautta. Olisiko aika varata kontrollikäynti? Vastaa tähän viestiin, niin etsimme sinulle sopivan ajan.`
      : `Hi ${nimi}! It has been more than ${kk} months since your last visit. Would you like to book a check-up? Reply to this message and we'll find a suitable time.`;
  }
  // reaktivointi
  return fi
    ? `Hei ${nimi}! Emme ole kuulleet sinusta hetkeen. Jos hammashoito on vielä ajankohtainen, autamme mielellämme löytämään sopivan ajan.`
    : `Hi ${nimi}! We haven't heard from you in a while. If you're still considering dental care, we'd be happy to help you find a suitable time.`;
}
