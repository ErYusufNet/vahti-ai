/**
 * Görev 2 — potilaan vastaukset avustajien viesteihin (WhatsApp-webhook):
 *  - esivalmistelu: "Oletko valmis?" → KYLLÄ kirjataan, EI → ilmoitus henkilökunnalle
 *  - jalkihoito:   kipu / turvotus / verenvuoto / kuume → VÄLITÖN ilmoitus
 *                  henkilökunnalle (callbacks). Ei diagnoosia, ei rauhoittelua; hädässä 112.
 *  - arvostelut:   kielteinen vastaus → ilmoitus henkilökunnalle. Arvostelulinkki
 *                  lähetetään silti kaikille (ei review gatingia).
 * Palauttaa null, jos viesti ei liity avoimeen avustajakysymykseen → agentti vastaa.
 * Ilman tietokantaa aina null.
 */
import { withDb } from "@/lib/db";
import { phoneKey } from "@/lib/phone";
import { notifyStaff } from "@/lib/escalation";
import { emergencyReply, isEmergencyText } from "@/lib/agent/safety";

const HOUR = 3600_000;

// Sanaraja Unicode-kirjaimilla (\b ei toimi ä/ö-loppuisilla sanoilla, esim. "kyllä").
// "no niin" on suomen täytesana, ei kieltävä vastaus.
const YES = /^(kyllä|kylla|joo|juu|jep|yes|yep|valmis|olen valmis|ok|okei)(?!\p{L})/iu;
const NO = /^(ei|en|no(?! niin)|nope|en ole|ei vielä|en vielä)(?!\p{L})/iu;
const SYMPTOM =
  /(kipu|kipe|särk|sark|turvo|turpo|veren|vuota|vuoto|kuume|lämpö|märk|mark|tulehd|pain|ache|swell|bleed|fever|temperature|pus|infect)/i;
const NEGATIVE =
  /(huono|huonosti|tyytymät|pettyn|ei hyvä|ei hyvin|ei kovin|kamala|kurja|harmi|valitettava|epäystävä|odotin kauan|bad|poor|disappoint|unhappy|terrible|awful|not good|rude)/i;
const POSITIVE = /(hyvä|hyvin|tyytyväinen|kiitos|loistava|erinomai|mahtava|kiva|good|great|excellent|happy|thanks|thank you|perfect)/i;

export type WorkflowReply = { reply: string; handled: "valmius" | "jalkihoito" | "arvostelut" };

export async function handleWorkflowReply(opts: {
  contact: string;
  text: string;
  language: "fi" | "en";
  name?: string;
}): Promise<WorkflowReply | null> {
  const key = phoneKey(opts.contact);
  if (key.length < 6) return null;
  const text = opts.text.trim();
  const en = opts.language === "en";

  return withDb<WorkflowReply | null>(
    async (db) => {
      const now = Date.now();
      const candidates = await db.appointment.findMany({
        where: {
          OR: [
            { valmiusKysyttyAt: { gte: new Date(now - 36 * HOUR) }, valmiusVastaus: null },
            { jalkihoitoViimeksiAt: { gte: new Date(now - 72 * HOUR) } },
            { arvosteluKysyttyAt: { gte: new Date(now - 7 * 24 * HOUR) }, arvosteluVastaus: null },
          ],
        },
        include: { lead: { select: { puhelin: true } }, klinik: { select: { googleReviewUrl: true } } },
        orderBy: { alkaa: "desc" },
        take: 200,
      });
      const mine = candidates.filter((a) =>
        [a.puhelin, a.yhteystieto, a.lead?.puhelin].some((p) => phoneKey(p) === key),
      );
      if (mine.length === 0) return null;

      // 1) Valmiuskysymys (esivalmistelu, edellinen päivä).
      const ready = mine.find((a) => a.valmiusKysyttyAt && a.valmiusKysyttyAt.getTime() >= now - 36 * HOUR && !a.valmiusVastaus);
      if (ready && (YES.test(text) || NO.test(text))) {
        const ok = YES.test(text);
        await db.appointment.update({ where: { id: ready.id }, data: { valmiusVastaus: ok ? "valmis" : "ei_valmis" } });
        if (!ok) {
          await notifyStaff({
            reason: "not_ready",
            summary: `${ready.potilaanNimi} (${ready.palvelu}, ${ready.alkaa.toISOString()}): "${text}"`,
            name: ready.potilaanNimi,
            phone: opts.contact,
            klinikId: ready.klinikId,
            source: "workflow",
          });
        }
        return {
          handled: "valmius",
          reply: ok
            ? en
              ? "Thank you! See you tomorrow."
              : "Kiitos! Nähdään huomenna."
            : en
              ? "Thank you for letting us know. Our staff will contact you about your appointment."
              : "Kiitos tiedosta. Henkilökuntamme ottaa sinuun yhteyttä aikasi tiimoilta.",
        };
      }

      // 2) Jälkihoito: oireet → välitön ilmoitus. Ei arviota oireen vakavuudesta.
      const after = mine.find((a) => a.jalkihoitoViimeksiAt && a.jalkihoitoViimeksiAt.getTime() >= now - 72 * HOUR);
      if (after && (SYMPTOM.test(text) || isEmergencyText(text))) {
        const emergency = isEmergencyText(text);
        await notifyStaff({
          reason: emergency ? "emergency" : "complication",
          summary: `${after.potilaanNimi} (${after.palvelu}, jälkihoito): "${text}"`,
          name: after.potilaanNimi,
          phone: opts.contact,
          klinikId: after.klinikId,
          source: "workflow",
        });
        return {
          handled: "jalkihoito",
          reply: emergency
            ? emergencyReply(opts.language)
            : en
              ? "Thank you. I have passed your message to our staff right away and they will contact you as soon as possible. If your condition is urgent or gets worse quickly, call 112."
              : "Kiitos. Välitin viestisi heti henkilökunnallemme, ja he ottavat sinuun yhteyttä mahdollisimman pian. Jos tilanne on kiireellinen tai pahenee nopeasti, soita 112.",
        };
      }

      // 3) Arvostelut: vastaus tyytyväisyyskysymykseen. Linkki aina mukaan.
      const review = mine.find((a) => a.arvosteluKysyttyAt && !a.arvosteluVastaus);
      if (review) {
        const negative = NEGATIVE.test(text);
        const verdict = negative ? "kielteinen" : POSITIVE.test(text) ? "myonteinen" : "muu";
        await db.appointment.update({ where: { id: review.id }, data: { arvosteluVastaus: verdict } });
        if (negative) {
          await notifyStaff({
            reason: "negative_feedback",
            summary: `${review.potilaanNimi} (${review.palvelu}): "${text}"`,
            name: review.potilaanNimi,
            phone: opts.contact,
            klinikId: review.klinikId,
            source: "workflow",
          });
        }
        const link = review.klinik.googleReviewUrl ? ` ${review.klinik.googleReviewUrl}` : "";
        return {
          handled: "arvostelut",
          reply: negative
            ? en
              ? `Thank you for your honest feedback — we have passed it to our staff, who may contact you. If you wish, you can also leave a public review:${link}`
              : `Kiitos rehellisestä palautteestasi — välitimme sen henkilökunnalle, joka voi olla sinuun yhteydessä. Halutessasi voit myös jättää julkisen arvion:${link}`
            : en
              ? `Thank you for your reply! If you wish, you can leave a review here:${link}`
              : `Kiitos vastauksestasi! Halutessasi voit jättää arvion täällä:${link}`,
        };
      }
      return null;
    },
    null,
    "handleWorkflowReply",
  );
}
