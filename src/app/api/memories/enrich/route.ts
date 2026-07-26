import { NextRequest, NextResponse } from "next/server";
import { validateMemoryDNA } from "@/lib/memory";

export const runtime = "nodejs";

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

const memoryDnaSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    moods: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", maxLength: 40 } },
    sceneTags: { type: "array", minItems: 1, maxItems: 8, items: { type: "string", maxLength: 60 } },
    emotionalProfile: {
      type: "object",
      additionalProperties: false,
      properties: {
        energy: { type: "number", minimum: 0, maximum: 1 },
        valence: { type: "number", minimum: 0, maximum: 1 },
        intensity: { type: "number", minimum: 0, maximum: 1 },
        nostalgia: { type: "number", minimum: 0, maximum: 1 },
        focus: { type: "number", minimum: 0, maximum: 1 },
      },
      required: ["energy", "valence", "intensity", "nostalgia", "focus"],
    },
    visualProfile: {
      type: "object",
      additionalProperties: false,
      properties: {
        atmosphere: { type: "string", maxLength: 60 },
        gradientHint: { type: "string", maxLength: 40 },
        motionHint: { type: "string", maxLength: 40 },
      },
      required: ["atmosphere", "gradientHint", "motionHint"],
    },
  },
  required: ["moods", "sceneTags", "emotionalProfile", "visualProfile"],
} as const;

export async function POST(request: NextRequest) {
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ configured: false, error: "AI enrichment is not configured. Local analysis remains active." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const payload = {
      title: safeText(body.title, 120),
      note: safeText(body.note, 2_000),
      moods: safeList(body.moods),
      place: safeText(body.place, 120),
      trackTitle: safeText(body.trackTitle, 160),
      artist: safeText(body.artist, 120),
      album: safeText(body.album, 120),
    };
    if (!payload.note) return NextResponse.json({ error: "A memory note is required." }, { status: 400 });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MEMORY_MODEL || "gpt-5.6-luna",
        reasoning: { effort: "low" },
        max_output_tokens: 800,
        input: [
          {
            role: "system",
            content: "Convert a music memory into restrained structured Memory DNA. Do not infer diagnoses, trauma, precise locations, people, or events the user did not state. Use normalized 0-1 values. Return only the requested structure.",
          },
          { role: "user", content: JSON.stringify(payload) },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "echo89_memory_dna",
            strict: true,
            schema: memoryDnaSchema,
          },
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!response.ok) return NextResponse.json({ configured: true, error: "AI enrichment is temporarily unavailable." }, { status: 502 });

    const result = await response.json() as {
      output?: Array<{ content?: Array<{ type?: string; text?: string; refusal?: string }> }>;
    };
    const text = result.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
    if (!text) return NextResponse.json({ configured: true, error: "AI enrichment returned no usable result." }, { status: 502 });
    const dna = validateMemoryDNA(JSON.parse(text));
    if (!dna) return NextResponse.json({ configured: true, error: "AI enrichment returned an invalid result." }, { status: 502 });
    return NextResponse.json({ configured: true, dna });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    return NextResponse.json({ configured: true, error: "AI enrichment could not finish." }, { status: 502 });
  }
}
