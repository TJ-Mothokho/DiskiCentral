import { getLeagues } from "@/api/endpoints/leagues";
import { currentFootballSeason } from "@/lib/seasons";

export const runtime = "nodejs";

export async function GET() {
  try {
    const result = await getLeagues({ season: currentFootballSeason(), current: true });
    return Response.json({ leagues: result.response ?? [] });
  } catch {
    return Response.json({ error: "Could not load leagues." }, { status: 502 });
  }
}
