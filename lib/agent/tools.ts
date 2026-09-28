import type Anthropic from "@anthropic-ai/sdk";
import { createCalendarEvent } from "@/lib/integrations/google-calendar";
import { withDb } from "@/lib/db";
import { clinic as MOCK_CLINIC } from "@/lib/mock/data";
import { sendAppointmentEmail } from "@/lib/notify/email";
import { sendAppointmentSms } from "@/lib/notify/sms";
import { formatFiDate } from "@/lib/format";
import { bookAppointment, checkAvailability } from "@/lib/schedule/availability";
import { helsinkiToUtc } from "@/lib/schedule/time";
import { currentKlinikId } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";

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

export async function runTool(name: string, input: unknown): Promise<unknown> {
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
      return createAppointment((input ?? {}) as CreateInput);
    default:
      return { ok: false, error: `Tuntematon työkalu: ${name}` };
  }
}

async function createAppointment(input: CreateInput) {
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
        ? { email: klinik.notificationEmail || klinik.email, phone: klinik.notificationPhone }
        : null;
    },
    null,
    "notifyTargets",
  ) ?? { email: MOCK_CLINIC.email as string | null, phone: null as string | null };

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

  console.log("[tool:create_appointment]", { ...booking, event: event.mode });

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
    viesti: `Ajanvaraus vahvistettu: ${booking.serviceType} ${booking.date} klo ${booking.time}.`,
  };
}
