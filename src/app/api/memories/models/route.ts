import { NextResponse } from "next/server";

export const runtime = "nodejs";

const kiloBaseUrl = "https://api.kilo.ai/api/gateway";

interface KiloModel {
  id?: string;
  name?: string;
  owned_by?: string;
  context_length?: number;
}

export async function GET() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_000);
  try {
    const response = await fetch(`${kiloBaseUrl}/models`, { signal: controller.signal, next: { revalidate: 300 } });
    if (!response.ok) return NextResponse.json({ provider: "kilo", error: "Kilo model search is temporarily unavailable." }, { status: 502 });
    const result = await response.json() as { data?: KiloModel[] };
    const models = result.data
      ?.filter((model) => model.id?.endsWith(":free"))
      .slice(0, 20)
      .map((model) => ({ id: model.id, name: model.name, provider: model.owned_by, contextLength: model.context_length })) ?? [];
    return NextResponse.json({ provider: "kilo", source: "https://api.kilo.ai/api/gateway/models", models });
  } catch {
    return NextResponse.json({ provider: "kilo", error: "Kilo model search could not finish." }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
