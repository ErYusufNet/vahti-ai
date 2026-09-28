import { NextResponse } from "next/server";
import { reindexKnowledge } from "@/lib/rag/store";
import { requireUser } from "@/lib/authz";

/**
 * Görev 7 — POST /api/knowledge/reindex
 * Siementää mock-tietopankin tietokantaan (jos tyhjä) ja laskee embeddingit
 * kaikille tietueille, joilta ne puuttuvat. Ilman DB:tä palauttaa selityksen.
 */
export async function POST() {
  const { error } = await requireUser({ role: "admin" });
  if (error) return error;
  return NextResponse.json(await reindexKnowledge());
}
