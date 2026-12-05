import Anthropic from "@anthropic-ai/sdk";
import { anthropicKey, env } from "@/lib/env";
import { buildSystemPrompt } from "./knowledge";
import { AGENT_TOOLS, runTool, type ToolContext } from "./tools";
import type { AvailabilityResult } from "@/lib/schedule/availability";
import { addDays, isoWeekday, todayInHelsinki } from "@/lib/schedule/time";
import { notifyStaff } from "@/lib/escalation";
import {
  aiIntro,
  emergencyReply,
  humanHandoffReply,
  isEmergencyText,
  isHumanRequestText,
} from "./safety";

export type ChatMsg = { role: "user" | "assistant"; content: string };

export type AgentResult = {
  reply: string;
  language: "fi" | "en";
  toolCalls: { name: string; input: unknown; result: unknown }[];
  /** "live" = oikea Claude-kutsu, "mock" = ei API-avainta / kutsu epäonnistui. */
  mode: "live" | "mock";
  model: string | null;
  note?: string;
};

const MODEL = env.anthropicModel(); // oletus claude-sonnet-5 (spec Görev 2)

/** Kevyt fi/en-kielitunnistus (mock-tilaa ja raportointia varten). */
export function detectLanguage(text: string): "fi" | "en" {
  const t = text.toLowerCase();
  const fi = (
    t.match(
      /\b(hei|moi|kiitos|paljonko|haluaisin|onko|aika|ajan|hammas|voitteko|milloin|maksaa|varata|tarkastus)\b/g,
    ) || []
  ).length;
  const fiChars = (t.match(/[äö]/g) || []).length;
  const en = (
    t.match(
      /\b(hi|hello|thanks|thank you|how much|would like|is there|is it|appointment|tooth|teeth|can you|when|cost|price|book|tomorrow|today|free|available|what|times?)\b/g,
    ) || []
  ).length;
  return en > fi + fiChars ? "en" : "fi";
}

/** Ensimmäinen vuoro = ei vielä yhtään tekoälyn vastausta → esittäydytään tekoälyavustajaksi. */
function isFirstTurn(messages: ChatMsg[]): boolean {
  return !messages.some((m) => m.role === "assistant");
}

/** Työkalukierrosten yläraja (check_availability → create_appointment → mahdollinen uusintatarkistus). */
const MAX_TOOL_ROUNDS = 6;

/**
 * Aja agentti. Enintään MAX_TOOL_ROUNDS tool-kierrosta. Ilman toimivaa ANTHROPIC_API_KEY:tä
 * palautetaan sääntöpohjainen mock-vastaus, jotta järjestelmä toimii ilman avainta.
 *
 * `context` välitetään sellaisenaan työkaluille (runTool). `verifiedPhone` annetaan VAIN
 * kanavista, joissa numero on vahvistettu (Twilio-puhelu, WhatsApp) — ks. ToolContext.
 * Kieli tunnistetaan viestistä, ellei kutsuja anna sitä.
 */
export async function runAgent(messages: ChatMsg[], context: ToolContext = {}): Promise<AgentResult> {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const language = context.language ?? detectLanguage(lastUser?.content ?? "");
  const toolCtx: ToolContext = { ...context, language };

  if (!anthropicKey()) {
    return {
      ...(await mockAgentReply(lastUser?.content ?? "", language, isFirstTurn(messages), toolCtx)),
      note: "ANTHROPIC_API_KEY puuttuu tai on placeholder — mock-vastaus.",
    };
  }

  try {
    return await runLiveAgent(messages, toolCtx, lastUser?.content ?? "");
  } catch (err) {
    console.error("[agent] live-kutsu epäonnistui, siirrytään mock-tilaan:", err);
    return {
      ...(await mockAgentReply(lastUser?.content ?? "", language, isFirstTurn(messages), toolCtx)),
      note: `Claude-kutsu epäonnistui (${String(err).slice(0, 140)}) — mock-vastaus.`,
    };
  }
}

/** Striimauksen tapahtumat: tekstipalat heti kun Claude tuottaa niitä, työkalu heti kun sen kutsu alkaa. */
export type AgentStreamHandlers = {
  onStart?: (info: { language: "fi" | "en"; mode: "live" | "mock" }) => void;
  onText?: (delta: string) => void;
  onToolStart?: (name: string) => void;
};

/**
 * Sama agentti kuin runAgent(), mutta striimaten (sesli demo): teksti välitetään
 * onText-palana heti, jolloin selain voi alkaa lukea ensimmäistä lausetta ääneen
 * ennen kuin koko vastaus on valmis. `model` ohittaa ANTHROPIC_MODELin (esim. Haiku).
 *
 * Jos live-kutsu kaatuu ennen ensimmäistä tekstipalaa, siirrytään mock-vastaukseen
 * kuten runAgent(); jos kesken tekstin, virhe heitetään kutsujalle.
 */
export async function runAgentStream(
  messages: ChatMsg[],
  handlers: AgentStreamHandlers,
  model: string = MODEL,
  context: ToolContext = {},
): Promise<AgentResult> {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const language = context.language ?? detectLanguage(lastUser?.content ?? "");
  const toolCtx: ToolContext = { ...context, language };

  const mock = async (note: string) => {
    const result = await mockAgentReply(lastUser?.content ?? "", language, isFirstTurn(messages), toolCtx);
    handlers.onStart?.({ language, mode: "mock" });
    handlers.onText?.(result.reply);
    return { ...result, note };
  };

  if (!anthropicKey()) return mock("ANTHROPIC_API_KEY puuttuu tai on placeholder — mock-vastaus.");

  let emitted = false;
  handlers.onStart?.({ language, mode: "live" });
  try {
    return await runLiveAgent(messages, toolCtx, lastUser?.content ?? "", model, {
      ...handlers,
      onText: (d) => {
        emitted = true;
        handlers.onText?.(d);
      },
    });
  } catch (err) {
    if (emitted) throw err;
    console.error("[agent] live-striimaus epäonnistui, siirrytään mock-tilaan:", err);
    return mock(`Claude-kutsu epäonnistui (${String(err).slice(0, 140)}) — mock-vastaus.`);
  }
}

async function runLiveAgent(
  messages: ChatMsg[],
  toolCtx: ToolContext,
  lastUserText: string,
  model: string = MODEL,
  handlers: AgentStreamHandlers = {},
): Promise<AgentResult> {
  const client = new Anthropic({ apiKey: anthropicKey() });
  // Görev 7: system prompt sisältää vain kysymykseen osuvat tietopalat (RAG).
  const system = await buildSystemPrompt(lastUserText, { phoneVerified: !!toolCtx.verifiedPhone });
  const toolCalls: AgentResult["toolCalls"] = [];

  const apiMessages: Anthropic.MessageParam[] = messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  // Aina striimaten; ilman käsittelijöitä lopputulos on sama kuin messages.create().
  let textSoFar = false;
  const call = () => {
    const stream = client.messages.stream({
      model,
      max_tokens: 2048,
      system,
      tools: AGENT_TOOLS,
      messages: apiMessages,
    });
    stream.on("streamEvent", (ev) => {
      if (ev.type !== "content_block_start") return;
      if (ev.content_block.type === "tool_use") handlers.onToolStart?.(ev.content_block.name);
      // Eri tekstilohkot (esim. ennen ja jälkeen työkalun) erotetaan rivinvaihdolla kuten reply-kentässä.
      if (ev.content_block.type === "text" && textSoFar) handlers.onText?.("\n");
    });
    stream.on("text", (delta) => {
      textSoFar = true;
      handlers.onText?.(delta);
    });
    return stream.finalMessage();
  };

  let response = await call();

  let guard = 0;
  while (response.stop_reason === "tool_use" && guard < MAX_TOOL_ROUNDS) {
    guard++;
    apiMessages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === "tool_use") {
        const result = await runTool(block.name, block.input, toolCtx);
        toolCalls.push({ name: block.name, input: block.input, result });
        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: JSON.stringify(result),
        });
      }
    }

    apiMessages.push({ role: "user", content: toolResults });
    response = await call();
  }

  const reply = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  return { reply, language: toolCtx.language ?? "fi", toolCalls, mode: "live", model: response.model };
}

const FI_WEEKDAYS = ["maanantai", "tiistai", "keskiviikko", "torstai", "perjantai", "lauantai", "sunnuntai"];
const EN_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

/** Mock-agentin kevyt päivämäärätulkinta: huomenna/tänään/viikonpäivä/pp.kk. */
function parseDateHint(t: string, today: string): string | null {
  if (/\b(ylihuomenna|day after tomorrow)\b/.test(t)) return addDays(today, 2);
  if (/\b(huomenna|huomiselle|tomorrow)\b/.test(t)) return addDays(today, 1);
  if (/(tänään|\btoday\b)/.test(t)) return today;
  const dm = matchDate(t);
  if (dm) {
    const year = Number(today.slice(0, 4));
    const d = `${year}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    return d < today ? `${year + 1}${d.slice(4)}` : d;
  }
  for (let i = 0; i < 7; i++) {
    // "tiistaina", "tiistai", "tuesday"
    if (t.includes(FI_WEEKDAYS[i].slice(0, -1)) || t.includes(EN_WEEKDAYS[i])) {
      let d = addDays(today, 1);
      while (isoWeekday(d) !== i + 1) d = addDays(d, 1);
      return d;
    }
  }
  return null;
}

/** Suomalainen päivämäärä "29.9." (piste perässä, kuukausi 1–12). */
function matchDate(t: string): RegExpMatchArray | null {
  for (const m of t.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(?!\d)/g)) {
    if (+m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) return m;
  }
  return null;
}

/** "16:15", "16.15", "klo 16" → "16:15" / "16:00". Päivämäärä ("29.9.") ohitetaan ensin. */
function parseTimeHint(text: string): string | null {
  const date = matchDate(text);
  const t = date ? text.replace(date[0], " ") : text;
  const hm = t.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (hm) return `${hm[1].padStart(2, "0")}:${hm[2]}`;
  const h = t.match(/\b(?:klo|kello|at)\s*([01]?\d|2[0-3])\b/);
  return h ? `${h[1].padStart(2, "0")}:00` : null;
}

const fiDate = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;
const fiTime = (t: string) => t.replace(/^0/, "").replace(":", "."); // "08:00" → "8.00"

/** Ajanvarauskysymykseen vastaus oikean check_availability-työkalun tuloksesta. */
function availabilityReply(r: AvailabilityResult, language: "fi" | "en"): string {
  const en = language === "en";
  const day = en ? r.date : `${r.weekday ? `${r.weekday}na ` : ""}${fiDate(r.date)}`;
  const list = (xs: string[]) =>
    en ? xs.join(", ") : xs.map((x) => `klo ${fiTime(x)}`).join(", ").replace(/, ([^,]*)$/, " tai $1");

  if (!r.ok) return en ? `I couldn't check that date (${r.error}). Which day would suit you?` : `En voinut tarkistaa päivää (${r.error}). Mikä päivä sopisi sinulle?`;
  if (r.requested_time && r.requested_time_available) {
    return en
      ? `I checked the calendar: ${r.requested_time} on ${day} is free. May I have your name and phone number to book it?`
      : `Tarkistin kalenterin: ${day} klo ${fiTime(r.requested_time)} on vapaana. Kerrotko nimesi ja puhelinnumerosi, niin varaan ajan?`;
  }
  const alts = r.nearest_alternatives?.length ? r.nearest_alternatives : (r.free_slots ?? []).slice(0, 3);
  if (r.requested_time && alts.length) {
    return en
      ? `I checked the calendar: ${r.requested_time} on ${day} is already booked, but ${list(alts)} is free. Would one of those work?`
      : `Tarkistin kalenterin: ${day} klo ${fiTime(r.requested_time)} on valitettavasti varattu, mutta ${list(alts)} on vapaana. Sopisiko jompikumpi?`;
  }
  if (alts.length) {
    return en
      ? `Free times on ${day}: ${list(alts)}. Which suits you best?`
      : `Vapaita aikoja ${day}: ${list(alts)}. Mikä sopisi parhaiten?`;
  }
  const next = r.next_available;
  if (next) {
    const Day = `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
    return en
      ? `${r.open ? `${day} is fully booked` : `The clinic is closed on ${day}`}. The next free times are on ${next.date}: ${list(next.first_free_slots)}.`
      : `${r.open ? `${Day} on täynnä` : `${Day} klinikka on suljettu`}. Seuraavat vapaat ajat ovat ${next.weekday}na ${fiDate(next.date)}: ${list(next.first_free_slots)}.`;
  }
  return en ? "I couldn't find free times in the next two weeks — please call the clinic." : "Seuraavalle kahdelle viikolle ei löytynyt vapaita aikoja — soitathan klinikalle.";
}

/**
 * Ilman API-avainta: sääntöpohjainen vastaus. Ajanvarauskysymyksissä kutsuu
 * kuitenkin OIKEAA check_availability-työkalua (sama data kuin live-tilassa),
 * jotta vastaus perustuu kalenteriin eikä arvaukseen.
 */
async function mockAgentReply(
  userText: string,
  language: "fi" | "en",
  firstTurn = false,
  ctx: ToolContext = {},
): Promise<AgentResult> {
  const result = await mockAgentReplyBody(userText, language, ctx);
  return firstTurn ? { ...result, reply: `${aiIntro(language)} ${result.reply}` } : result;
}

async function mockAgentReplyBody(userText: string, language: "fi" | "en", ctx: ToolContext): Promise<AgentResult> {
  const t = userText.toLowerCase();

  // Turvasäännöt ennen kaikkea muuta: hätä → 112 + ilmoitus, ihmistä pyydetty → ilmoitus.
  const emergency = isEmergencyText(userText);
  if (emergency || isHumanRequestText(userText)) {
    const reason = emergency ? ("emergency" as const) : ("human_request" as const);
    const input = { reason, summary: userText };
    await notifyStaff({ reason, summary: userText, phone: ctx.verifiedPhone });
    return {
      reply: emergency ? emergencyReply(language) : humanHandoffReply(language),
      language,
      toolCalls: [{ name: "notify_staff", input, result: { ok: true, notified: true } }],
      mode: "mock",
      model: null,
    };
  }
  const priceHit = /(hinta|maksaa|paljonko|price|cost|how much)/.test(t);
  const time = parseTimeHint(t);
  const bookHit = !!time || /(varata|varaus|aika|ajan|aikoja|vapaa|book|appointment|slot|available|free)/.test(t);

  if (bookHit && !priceHit) {
    const today = todayInHelsinki();
    const date = parseDateHint(t, today) ?? addDays(today, 1);
    const input = { date, ...(time ? { time } : {}) };
    const result = (await runTool("check_availability", input)) as AvailabilityResult;
    return {
      reply: availabilityReply(result, language),
      language,
      toolCalls: [{ name: "check_availability", input, result }],
      mode: "mock",
      model: null,
    };
  }

  let reply: string;
  if (language === "en") {
    reply = priceHit
      ? "A dental implant costs 1,800–2,400 € including consultation, surgery and crown. Interest-free instalments are available. Would you like a free assessment visit?"
      : "Thanks for your message! I can help with prices, opening hours and booking. What would you like to know?";
  } else {
    reply = priceHit
      ? "Yhden implantin hinta on 1 800–2 400 €, ja siihen sisältyy konsultaatio, leikkaus ja kruunu. Koroton osamaksu on mahdollinen. Varataanko maksuton arviokäynti?"
      : "Kiitos viestistäsi! Voin auttaa hinnoissa, aukioloajoissa ja ajanvarauksessa. Mitä haluaisit tietää?";
  }

  return { reply, language, toolCalls: [], mode: "mock", model: null };
}
