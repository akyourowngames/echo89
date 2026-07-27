import { NextRequest, NextResponse } from "next/server";
import { validateMemoryDNA } from "@/lib/memory";

export const runtime = "nodejs";
export const maxDuration = 30;

const kiloBaseUrl = "https://api.kilo.ai/api/gateway";
const defaultFreeModel = "poolside/laguna-xs-2.1:free";

interface KiloModel {
  id?: string;
}

let modelCache: { expiresAt: number; ids: string[] } | undefined;

function safeText(value: unknown, maxLength: number): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, maxLength)
    : "";
}

function safeList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").map((item) => safeText(item, 40)).filter(Boolean).slice(0, 8)
    : [];
}

async function availableFreeModelIds(): Promise<string[]> {
  if (modelCache && modelCache.expiresAt > Date.now()) return modelCache.ids;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_000);
  try {
    const response = await fetch(`${kiloBaseUrl}/models`, { signal: controller.signal, next: { revalidate: 300 } });
    if (!response.ok) return [defaultFreeModel];
    const result = await response.json() as { data?: KiloModel[] };
    const ids = result.data?.map((model) => model.id).filter((id): id is string => Boolean(id?.endsWith(":free"))) ?? [];
    const resolved = ids.length ? ids : [defaultFreeModel];
    modelCache = { ids: resolved, expiresAt: Date.now() + 5 * 60_000 };
    return resolved;
  } finally {
    clearTimeout(timeout);
  }
}

async function selectModel(): Promise<string> {
  const available = await availableFreeModelIds();
  const configured = safeText(process.env.KILO_MEMORY_MODEL, 160);
  if (configured && available.includes(configured)) return configured;
  return available.includes(defaultFreeModel) ? defaultFreeModel : available[0];
}

function extractJson(value: string): unknown {
  const first = value.indexOf("{");
  const last = value.lastIndexOf("}");
  if (first < 0 || last < first) throw new SyntaxError("No JSON object returned");
  return JSON.parse(value.slice(first, last + 1));
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  try {
    const payload = {
      title: safeText(body.title, 120),
      note: safeText(body.note, 2_000),
      moods: safeList(body.moods),
      place: safeText(body.place, 120),
      trackTitle: safeText(body.trackTitle, 160),
      artist: safeText(body.artist, 120),
      album: safeText(body.album, 120),
    };
    if (!payload.note && !payload.trackTitle) return NextResponse.json({ error: "A note or track title is required." }, { status: 400 });

    const model = await selectModel();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.KILO_API_KEY) headers.Authorization = `Bearer ${process.env.KILO_API_KEY}`;
    const response = await fetch(`${kiloBaseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 700,
        messages: [
          {
            role: "system",
            content: "Convert a music listening moment into one JSON object only. It must have moods (1-6 strings), sceneTags (1-8 strings), emotionalProfile (energy, valence, intensity, nostalgia, focus as numbers 0-1), and visualProfile (atmosphere, gradientHint, motionHint as short strings). Do not infer diagnoses, trauma, precise locations, people, or events the user did not state. If the note is empty, stay neutral and organize only the supplied song and time context; never invent a life event.",
          },
          { role: "user", content: JSON.stringify(payload) },
        ],
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));
    if (!response.ok) return NextResponse.json({ configured: Boolean(process.env.KILO_API_KEY), provider: "kilo", model, error: "Kilo enrichment is temporarily unavailable. Local analysis remains active." }, { status: 502 });

    const result = await response.json() as { choices?: Array<{ message?: { content?: string | null } }> };
    const content = result.choices?.[0]?.message?.content;
    if (!content) return NextResponse.json({ provider: "kilo", model, error: "Kilo returned no usable result." }, { status: 502 });
    const dna = validateMemoryDNA(extractJson(content));
    if (!dna) return NextResponse.json({ provider: "kilo", model, error: "Kilo returned an invalid Memory DNA result." }, { status: 502 });
    return NextResponse.json({ configured: Boolean(process.env.KILO_API_KEY), provider: "kilo", model, dna });
  } catch {
    return NextResponse.json({ provider: "kilo", error: "Kilo enrichment could not finish. Local analysis remains active." }, { status: 502 });
  }
}
