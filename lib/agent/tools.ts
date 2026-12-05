import type Anthropic from "@anthropic-ai/sdk";
import { createCalendarEvent } from "@/lib/integrations/google-calendar";
import { withDb, isDbAvailable } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { clinic as MOCK_CLINIC } from "@/lib/mock/data";
import { sendAppointmentEmail } from "@/lib/notify/email";
import { sendAppointmentSms, sendPatientAppointmentSms } from "@/lib/notify/sms";
import { env } from "@/lib/env";
import { formatFiDate } from "@/lib/format";
import { bookAppointment, checkAvailability } from "@/lib/schedule/availability";
import { addDays, helsinkiToUtc, toHelsinki, todayInHelsinki } from "@/lib/schedule/time";
import { allMockBookings, cancelMockBooking } from "@/lib/schedule/mock-store";
import { cancelAndFillFromWaitlist } from "@/lib/waitlist";
import { phoneKey, samePhone } from "@/lib/phone";
import { currentKlinikId } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";
import { notifyStaff, type EscalationReason } from "@/lib/escalation";

/**
 * Görev 2 + 6 — agentin työkalut (Claude tool use).
 *
 *  - check_availability: vapaat/varatut ajat annetulle päivälle
 *    (tietokanta tai demo-varauskirja, lib/schedule/availability.ts).
 *  - create_appointment: tallentaa varauksen VAIN jos aika on yhä vapaa
 *    (bookAppointment tarkistaa uudelleen), vie sen Google Calendariin
 *    (jos avaimet) ja lähettää ilmoitukset.
 *
 * Randevu bildirim sistemi (GÖREV A/D) — tämä on AINOA paikka, jossa
 * ajanvaraus syntyy riippumatta kanavasta (ääni, WhatsApp, web-chat,
 * dashboardin testichat kutsuvat kaikki lib/agent/claude.ts:n runAgent()-
 * funktiota, joka ajaa nämä työkalut). Ilmoitukset lähetetään täältä.
 */
export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: "check_availability",
    description:
      "Tarkistaa klinikan ajanvarauskalenterista vapaat ja varatut ajat annetulle päivälle. " +
      "Kutsu AINA ennen kuin vahvistat, ehdotat tai varaat minkään ajan. Palauttaa aukioloajat, " +
      "vapaat aloitusajat (15 min välein), varatut jaksot ja — jos `time` annetaan — onko juuri se " +
      "aika vapaa sekä lähimmät vapaat vaihtoehdot ennen ja jälkeen. Jos päivä on täynnä tai suljettu, " +
      "palauttaa myös seuraavan päivän, jolla on vapaata.",
    input_schema: {
      type: "object",
      properties: {
        date: {
          type: "string",
          description: "Päivämäärä muodossa YYYY-MM-DD (Helsingin aikaa). Laske 'huomenna', 'ensi tiistaina' jne. järjestelmäkehotteen päivämäärästä.",
        },
        time: {
          type: "string",
          description: "Potilaan kysymä tarkka kellonaika HH:mm (24 h), jos hän kysyi tiettyä aikaa.",
        },
        time_range: {
          type: "string",
          description: "Valinnainen aikaväli muodossa HH:mm-HH:mm, esim. '12:00-18:00' kun potilas haluaa iltapäivän.",
        },
        duration_minutes: {
          type: "number",
          description: "Käynnin kesto minuutteina, jos tiedossa (oletus 30).",
        },
      },
      required: ["date"],
    },
  },
  {
    name: "create_appointment",
    description:
      "Luo ajanvarauksen klinikan kalenteriin. Käytä VAIN kun check_availability on juuri näyttänyt " +
      "ajan vapaaksi JA potilas on vahvistanut ajan sekä antanut nimensä ja puhelinnumeronsa. " +
      "Työkalu tarkistaa vapauden vielä kerran: jos `ok` on false, aika ei ole vapaa — kerro se " +
      "potilaalle ja tarjoa `nearest_alternatives`-ajat.",
    input_schema: {
      type: "object",
      properties: {
        patientName: { type: "string", description: "Potilaan koko nimi" },
        phone: { type: "string", description: "Potilaan puhelinnumero" },
        date: { type: "string", description: "Päivämäärä YYYY-MM-DD" },
        time: { type: "string", description: "Alkamisaika HH:mm (24 h)" },
        serviceType: { type: "string", description: "Varattava hoito, esim. 'Implanttiarvio' tai 'Perustarkastus'" },
        duration_minutes: { type: "number", description: "Käynnin kesto minuutteina (oletus 30)" },
      },
      required: ["patientName", "phone", "date", "time", "serviceType"],
    },
  },
  {
    name: "cancel_appointment",
    description:
      "Peruu potilaan tulevan ajanvarauksen. TOIMII VAIN puhelu- ja WhatsApp-kanavalla, joissa potilaan " +
      "numero on operaattorin/Metan vahvistama — työkalu käyttää AINA sitä numeroa, ei keskustelussa " +
      "mainittua. Verkkosivun chatissa työkalu palauttaa `error: \"channel-unverified\"` eikä peru mitään: " +
      "ohjaa potilas silloin ajanvarauksen vahvistustekstiviestin peruutuslinkkiin (tai soittamaan klinikalle). " +
      "KAKSI VAIHETTA: kutsu ensin ILMAN `confirm`-kenttää → työkalu EI peru mitään vaan palauttaa " +
      "`needs_confirmation: true` ja ajan tiedot: lue aika potilaalle ja kysy, perutaanko se. Kutsu " +
      "uudelleen `confirm: true` ja sama `appointment_id` VASTA kun potilas on uudessa viestissään vastannut " +
      "myöntävästi — älä koskaan samassa vuorossa. " +
      "Tulos: `ok: true` = aika peruttu (kerro potilaalle peruttu aika). `ok: false` ja `needs_choice: true` " +
      "= samalla numerolla on useita tulevia aikoja: MITÄÄN EI peruttu — lue `matches`-lista potilaalle, " +
      "kysy mikä peruutetaan ja kutsu uudelleen `appointment_id`:llä (tai `date`:lla). Muu `ok: false` = " +
      "aikaa ei löytynyt tai kanava ei ole vahvistettu: kerro `viesti`/`error`-kentän mukaisesti.",
    input_schema: {
      type: "object",
      properties: {
        phone: {
          type: "string",
          description: "Valinnainen, EI käytetä etsintään: vahvistetuilla kanavilla käytetään aina soittajan/lähettäjän numeroa",
        },
        date: { type: "string", description: "Valinnainen: peruttavan ajan päivä YYYY-MM-DD, jos potilaalla on useita aikoja" },
        appointment_id: {
          type: "string",
          description: "Valinnainen: id `matches`-listasta tai edellisestä vahvistuspyynnöstä",
        },
        confirm: {
          type: "boolean",
          description: "true VAIN kun potilas on juuri vahvistanut juuri tämän ajan perumisen",
        },
      },
      required: [],
    },
  },
  {
    name: "notify_staff",
    description:
      "Ilmoittaa klinikan henkilökunnalle heti (yhteydenottopyyntö dashboardiin). Kutsu AINA kun: " +
      "(1) potilas pyytää ihmistä / henkilökuntaa / ei halua puhua tekoälyn kanssa → reason \"human_request\"; " +
      "(2) potilas kuvaa hätätilannetta (esim. hengitysvaikeus, runsas tai jatkuva verenvuoto, kova " +
      "turvotus, joka leviää kaulalle/silmiin, tajunnan häiriö, rintakipu) → reason \"emergency\" — kerro " +
      "potilaalle SAMASSA vastauksessa, että hänen tulee soittaa heti 112; " +
      "(3) potilas kertoo hoidon jälkeisestä oireesta (kipu, turvotus, verenvuoto, kuume) → reason \"complication\". " +
      "Älä anna diagnoosia äläkä arvioi oireen vakavuutta.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", enum: ["human_request", "emergency", "complication"] },
        summary: { type: "string", description: "Lyhyt kuvaus potilaan sanoista henkilökunnalle" },
        patientName: { type: "string", description: "Potilaan nimi, jos tiedossa" },
        phone: { type: "string", description: "Potilaan puhelinnumero, jos tiedossa" },
      },
      required: ["reason", "summary"],
    },
  },
];

type CheckInput = { date: string; time?: string; time_range?: string; duration_minutes?: number };
type CreateInput = {
  patientName: string;
  phone: string;
  date: string;
  time: string;
  serviceType: string;
  duration_minutes?: number;
};

type CancelInput = { phone?: string; date?: string; appointment_id?: string; confirm?: boolean };

/**
 * Keskustelun tiedot, joita työkalut tarvitsevat. Välitetään runAgent → runTool.
 *  - language: potilaan kieli (tekstiviestit, peruutuslinkin kieli)
 *  - verifiedPhone: kanavan VAHVISTAMA potilaan numero — Twilion soittajan numero tai
 *    WhatsAppin lähettäjä. Verkkochatissa ja selaimen äänidemossa aina tyhjä: siellä
 *    numero on vain potilaan sanoma, eikä sen perusteella saa perua aikoja.
 */
export type ToolContext = { language?: "fi" | "en"; verifiedPhone?: string | null };

export async function runTool(name: string, input: unknown, ctx: ToolContext = {}): Promise<unknown> {
  switch (name) {
    case "check_availability": {
      const i = (input ?? {}) as CheckInput;
      return checkAvailability({
        date: i.date,
        time: i.time,
        timeRange: i.time_range,
        durationMin: i.duration_minutes,
      });
    }
    case "create_appointment":
      return createAppointment((input ?? {}) as CreateInput, ctx);
    case "cancel_appointment":
      return cancelAppointmentTool((input ?? {}) as CancelInput, ctx);
    case "notify_staff": {
      const i = (input ?? {}) as { reason?: string; summary?: string; patientName?: string; phone?: string };
      const allowed: EscalationReason[] = ["human_request", "emergency", "complication"];
      const reason = allowed.includes(i.reason as EscalationReason) ? (i.reason as EscalationReason) : "human_request";
      const r = await notifyStaff({
        reason,
        summary: i.summary ?? "",
        name: i.patientName,
        // Vahvistettu numero ensisijaisesti, jotta henkilökunta tavoittaa oikean ihmisen.
        phone: ctx.verifiedPhone || i.phone,
      });
      return { ok: r.ok, notified: true };
    }
    default:
      return { ok: false, error: `Tuntematon työkalu: ${name}` };
  }
}

async function createAppointment(input: CreateInput, ctx: ToolContext = {}) {
  // 1) Varaus kalenteriin — vain jos aika on yhä vapaa.
  const booking = await bookAppointment({
    patientName: input.patientName,
    phone: input.phone,
    date: input.date,
    time: input.time,
    serviceType: input.serviceType,
    durationMin: input.duration_minutes,
  });
  if (!booking.ok) return booking;
  if (booking.backend === "db") {
    await writeAudit({
      action: "appointment.create",
      entity: "appointment",
      entityId: booking.appointmentId,
      klinikId: await currentKlinikId(),
      detail: { date: booking.date, time: booking.time, palvelu: booking.serviceType, lahde: "agent" },
    });
  }

  // 2) Oikea (tai demo) Google Calendar -tapahtuma.
  const event = await createCalendarEvent({
    summary: `${booking.serviceType} — ${booking.patientName}`,
    description: `Puhelin: ${input.phone}`,
    startIso: helsinkiToUtc(booking.date, booking.time).toISOString(),
    durationMin: booking.durationMin,
  });
  if (booking.backend === "db" && event.mode === "google") {
    await withDb(
      (db) => db.appointment.update({ where: { id: booking.appointmentId }, data: { calendarEventId: event.id } }),
      undefined,
      "calendarEventId",
    );
  }

  // 3) Randevu bildirim sistemi — sähköposti (aina yritetään) + SMS (jos Twilio kytketty).
  const notifyTargets = await withDb(
    async (db) => {
      const id = await currentKlinikId();
      const klinik = id ? await db.klinik.findUnique({ where: { id } }) : null;
      return klinik
        ? { email: klinik.notificationEmail || klinik.email, phone: klinik.notificationPhone, nimi: klinik.ad }
        : null;
    },
    null,
    "notifyTargets",
  ) ?? { email: MOCK_CLINIC.email as string | null, phone: null as string | null, nimi: MOCK_CLINIC.ad };

  const paivaFmt = formatFiDate(booking.date);
  if (notifyTargets.email) {
    await sendAppointmentEmail({
      to: notifyTargets.email,
      potilaanNimi: booking.patientName,
      palvelu: booking.serviceType,
      paiva: paivaFmt,
      kellonaika: booking.time,
      yhteystieto: input.phone,
    });
  }
  if (notifyTargets.phone) {
    await sendAppointmentSms({
      to: notifyTargets.phone,
      potilaanNimi: booking.patientName,
      paiva: paivaFmt,
      kellonaika: booking.time,
    });
  }

  // 4) Vahvistus POTILAALLE (klinikan ilmoitusten lisäksi): yhteenveto + peruutuslinkki.
  //    Vain oikealle (DB-)varaukselle — demovarauksen id:tä linkki ei löytäisi.
  let potilasSms: { sent: boolean; error?: string } = { sent: false };
  if (booking.backend === "db") {
    const locale = ctx.language === "en" ? "en" : "fi";
    potilasSms = await sendPatientAppointmentSms({
      to: input.phone,
      klinikNimi: notifyTargets.nimi,
      palvelu: booking.serviceType,
      paiva: paivaFmt,
      kellonaika: booking.time,
      cancelUrl: `${env.appBaseUrl()}/${locale}/randevu/peru/${booking.appointmentId}`,
      language: locale,
    });
  }

  console.log("[tool:create_appointment]", { ...booking, event: event.mode, potilasSms: potilasSms.sent });

  return {
    ok: true,
    appointmentId: booking.appointmentId,
    status: booking.status,
    date: booking.date,
    time: booking.time,
    durationMin: booking.durationMin,
    serviceType: booking.serviceType,
    patientName: booking.patientName,
    kalenteri: event.mode, // "google" = viety oikeaan kalenteriin, "mock" = demo
    vahvistusSms: potilasSms.sent, // true = potilaalle lähti vahvistus + peruutuslinkki
    viesti: `Ajanvaraus vahvistettu: ${booking.serviceType} ${booking.date} klo ${booking.time}.`,
  };
}

/** Vahvistamaton kanava (verkkochat, selaimen äänidemo): ei peruta mitään. */
const CHANNEL_UNVERIFIED = {
  ok: false,
  error: "channel-unverified",
  viesti:
    "Tässä kanavassa potilaan henkilöllisyyttä ei voi varmistaa, joten aikaa EI peruttu. Ohjaa potilas " +
    "käyttämään ajanvarauksen vahvistustekstiviestissä olevaa peruutuslinkkiä; jos viestiä ei tullut, " +
    "pyydä häntä soittamaan klinikalle.",
} as const;

/** Vaihe 1 / 2: löydetty yksi aika, mutta sitä ei peruta ennen potilaan vahvistusta. */
function needsConfirmation(a: { id: string; date: string; time: string; serviceType: string }) {
  return {
    ok: false,
    needs_confirmation: true,
    appointment: a,
    viesti:
      `Aikaa EI ole vielä peruttu. Kerro potilaalle aika (${a.serviceType} ${a.date} klo ${a.time}) ja kysy, ` +
      `perutaanko se. Kun potilas vastaa kyllä, kutsu cancel_appointment uudelleen: appointment_id "${a.id}", confirm: true.`,
  };
}

const NOT_FOUND =
  "Tällä puhelinnumerolla ei löytynyt tulevaa ajanvarausta. Tarkista potilaalta numero, jolla aika " +
  "varattiin, tai ohjaa hänet soittamaan klinikalle.";

/**
 * cancel_appointment: etsii klinikan tulevat aktiiviset ajat potilaan numerolla ja peruu
 * VAIN yksiselitteisen osuman (cancelAndFillFromWaitlist → vapautunut aika täytetään
 * jonosta). Klinikka ratkaistaan samoin kuin create_appointmentissa (currentKlinikId).
 *
 * Tietosuoja: tulos ei sisällä varaajan eikä jonosta aikaan siirtyneen potilaan nimeä —
 * pelkän numeron tietäjälle ei paljasteta henkilötietoja.
 */
async function cancelAppointmentTool(input: CancelInput, ctx: ToolContext) {
  // Vain kanavan vahvistama numero kelpaa. input.phone jätetään tarkoituksella
  // huomiotta: sen voi sanoa kuka tahansa (tai malli voi keksiä sen).
  const verified = ctx.verifiedPhone && phoneKey(ctx.verifiedPhone).length >= 6 ? ctx.verifiedPhone : null;
  if (!verified) return CHANNEL_UNVERIFIED;
  const phone = verified;

  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, error: "Päivämäärän muoto on YYYY-MM-DD." };
  }
  if (!(await isDbAvailable())) return cancelMockAppointment(input, phone);

  const klinikId = await currentKlinikId();
  if (!klinikId) return { ok: false, error: NOT_FOUND };

  const now = new Date();
  const from = input.date ? helsinkiToUtc(input.date, "00:00") : now;
  const to = input.date ? helsinkiToUtc(addDays(input.date, 1), "00:00") : undefined;
  const candidates = await prisma.appointment.findMany({
    where: {
      klinikId,
      tila: { in: ["varattu", "jonosta"] },
      alkaa: { gte: from < now ? now : from, ...(to ? { lt: to } : {}) },
      ...(input.appointment_id ? { id: input.appointment_id } : {}),
    },
    orderBy: { alkaa: "asc" },
    take: 1000,
  });
  // Numero voi olla tallennettu eri muodossa; jonosta täytetyillä ajoilla vain yhteystieto.
  const matches = candidates.filter((a) => samePhone(phone, a.puhelin) || samePhone(phone, a.yhteystieto));

  if (matches.length === 0) return { ok: false, error: NOT_FOUND };

  const summary = (a: (typeof matches)[number]) => {
    const h = toHelsinki(a.alkaa);
    return { id: a.id, date: h.date, time: h.time, serviceType: a.palvelu };
  };
  if (matches.length > 1) {
    return {
      ok: false,
      needs_choice: true,
      matches: matches.map(summary),
      viesti: "Samalla numerolla on useita tulevia aikoja — mitään ei peruttu. Kysy potilaalta, minkä ajan hän haluaa perua.",
    };
  }

  const appt = matches[0];
  if (input.confirm !== true) {
    // Vaihe 1: ei peruta vielä — potilaan on vahvistettava juuri tämä aika.
    return needsConfirmation(summary(appt));
  }
  const result = await cancelAndFillFromWaitlist(appt.id, klinikId);
  if (!result) return { ok: false, error: NOT_FOUND }; // ehdittiin juuri perua / muuttui välissä

  const cancelled = summary(appt);
  await writeAudit({
    action: "appointment.cancel",
    entity: "appointment",
    entityId: appt.id,
    klinikId,
    detail: { date: cancelled.date, time: cancelled.time, palvelu: appt.palvelu, lahde: "agent", waitlistFilled: !!result.filled },
  });
  console.log("[tool:cancel_appointment]", { id: appt.id, waitlistFilled: !!result.filled });

  return {
    ok: true,
    cancelled: { date: cancelled.date, time: cancelled.time, serviceType: cancelled.serviceType },
    waitlistFilled: !!result.filled, // vapautunut aika annettiin jonossa olevalle (ei nimeä)
    viesti: `Aika peruttu: ${cancelled.serviceType} ${cancelled.date} klo ${cancelled.time}.`,
  };
}

/** Demotila (ei tietokantaa): sama logiikka muistissa olevaan demovarauskirjaan, ei jonotäyttöä. */
function cancelMockAppointment(input: CancelInput, phone: string) {
  const today = todayInHelsinki();
  const matches = allMockBookings().filter(
    (b) =>
      (b.tila === "varattu" || b.tila === "jonosta") &&
      b.date >= today &&
      (!input.date || b.date === input.date) &&
      (!input.appointment_id || b.id === input.appointment_id) &&
      samePhone(phone, b.puhelin),
  );
  if (matches.length === 0) return { ok: false, demo: true, error: NOT_FOUND };
  if (matches.length > 1) {
    return {
      ok: false,
      demo: true,
      needs_choice: true,
      matches: matches.map((b) => ({ id: b.id, date: b.date, time: b.start, serviceType: b.palvelu })),
      viesti: "Samalla numerolla on useita tulevia aikoja — mitään ei peruttu. Kysy potilaalta, minkä ajan hän haluaa perua.",
    };
  }
  const b = matches[0];
  if (input.confirm !== true) {
    return { ...needsConfirmation({ id: b.id, date: b.date, time: b.start, serviceType: b.palvelu }), demo: true };
  }
  cancelMockBooking(b.id);
  return {
    ok: true,
    demo: true,
    cancelled: { date: b.date, time: b.start, serviceType: b.palvelu },
    waitlistFilled: false,
    viesti: `Aika peruttu: ${b.palvelu} ${b.date} klo ${b.start}.`,
  };
}
