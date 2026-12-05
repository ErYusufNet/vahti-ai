/**
 * Henkilökunnan devralma (human takeover): kun keskustelu on otettu hoitoon
 * ("Ota hoitoon" Saapuneet-näkymässä), tekoäly ei vastaa siinä keskustelussa
 * — ei /api/chatissa, WhatsAppissa eikä Twilio-puhelussa — ennen kuin se
 * palautetaan tekoälylle ("Palauta tekoälylle").
 *
 * Sama DB/mock-kaksoistila kuin muualla: ilman tietokantaa tila pidetään
 * muistissa ja Saapuneet näyttää mock-keskustelut.
 */
import { withDb, isDbAvailable } from "@/lib/db";
import { currentKlinikId } from "@/lib/authz";
import {
  conversations as MOCK_CONVERSATIONS,
  type Channel,
  type Conversation,
  type Lang,
  type Message,
} from "@/lib/mock/data";

const MEM_TAKEOVER = new Map<string, boolean>();

/** Onko annettu keskustelu henkilökunnan hoidossa? */
export async function isConversationTakenOver(conversationId: string): Promise<boolean> {
  if (MEM_TAKEOVER.has(conversationId)) return MEM_TAKEOVER.get(conversationId)!;
  return withDb(
    async (db) =>
      (await db.konusma.findUnique({ where: { id: conversationId }, select: { humanTakeover: true } }))
        ?.humanTakeover ?? false,
    false,
    "isConversationTakenOver",
  );
}

/**
 * Onko tämän yhteystiedon (puhelinnumero) viimeisin keskustelu kyseisessä
 * kanavassa henkilökunnan hoidossa? Sama haku kuin appendConversationTurn().
 */
export async function isContactTakenOver(contact: string, channel: string): Promise<boolean> {
  return withDb(
    async (db) => {
      const lead = await db.lead.findFirst({ where: { puhelin: contact }, select: { id: true } });
      if (!lead) return false;
      const conv = await db.konusma.findFirst({
        where: { leadId: lead.id, kanal: channel },
        orderBy: { createdAt: "desc" },
        select: { humanTakeover: true },
      });
      return conv?.humanTakeover ?? false;
    },
    false,
    "isContactTakenOver",
  );
}

/**
 * Asettaa keskustelun tilan. `klinikId` = kirjautuneen käyttäjän klinikka:
 * toisen klinikan keskustelua ei voi muuttaa (palautetaan ok: false).
 */
export async function setConversationTakeover(
  conversationId: string,
  on: boolean,
  klinikId: string | null,
): Promise<{ ok: boolean; backend: "db" | "mock" }> {
  // Demo-keskustelut (näytetään myös DB-tilassa, kun oikeita ei vielä ole) → muistiin.
  if (MOCK_CONVERSATIONS.some((c) => c.id === conversationId)) {
    MEM_TAKEOVER.set(conversationId, on);
    return { ok: true, backend: "mock" };
  }
  if (await isDbAvailable()) {
    const ok = await withDb(
      async (db) => {
        const conv = await db.konusma.findUnique({
          where: { id: conversationId },
          include: { lead: { select: { klinikId: true } } },
        });
        if (!conv || !klinikId || conv.lead.klinikId !== klinikId) return false;
        await db.konusma.update({
          where: { id: conversationId },
          data: { humanTakeover: on, takeoverAt: on ? new Date() : null },
        });
        return true;
      },
      false,
      "setConversationTakeover",
    );
    return { ok, backend: "db" };
  }
  return { ok: false, backend: "mock" };
}

export type InboxConversation = Conversation & { humanTakeover: boolean };

const CHANNELS: Channel[] = ["whatsapp", "voice", "webchat", "instagram"];
const toChannel = (k: string): Channel =>
  (CHANNELS as string[]).includes(k) ? (k as Channel) : "webchat"; // esim. "web_chat"

/** Saapuneet-näkymän keskustelut (DB tai mock) + devralma-tila. */
export async function listInboxConversations(): Promise<{
  conversations: InboxConversation[];
  backend: "db" | "mock";
}> {
  if (await isDbAvailable()) {
    const rows = await withDb<InboxConversation[] | null>(
      async (db) => {
        const klinikId = await currentKlinikId();
        if (!klinikId) return null;
        const list = await db.konusma.findMany({
          where: { lead: { klinikId }, anonymizedAt: null },
          include: { lead: true },
          orderBy: { updatedAt: "desc" },
          take: 100,
        });
        return list.map((c) => {
          const msgs = (Array.isArray(c.mesajlar) ? c.mesajlar : []) as unknown as Message[];
          const last = msgs[msgs.length - 1];
          return {
            id: c.id,
            leadId: c.leadId,
            isim: c.lead.isim ?? c.lead.puhelin ?? c.lead.email ?? "—",
            kanava: toChannel(c.kanal),
            dil: (["fi", "en", "sv"].includes(c.lead.dil) ? c.lead.dil : "fi") as Lang,
            esikatselu: last?.teksti ?? "",
            aikaleima: c.updatedAt.toISOString(),
            lukematon: false,
            viestit: msgs,
            humanTakeover: c.humanTakeover,
          };
        });
      },
      null,
      "listInboxConversations",
    );
    // Ei vielä yhtään oikeaa keskustelua → näytetään demo, jotta näkymä ei ole tyhjä.
    if (rows && rows.length > 0) return { conversations: rows, backend: "db" };
  }
  return {
    conversations: MOCK_CONVERSATIONS.map((c) => ({ ...c, humanTakeover: MEM_TAKEOVER.get(c.id) ?? false })),
    backend: "mock",
  };
}
