import { getFixtures } from "@/api/endpoints/fixtures";
import { getLeagues } from "@/api/endpoints/leagues";
import type { Fixture } from "@/api/types/fixtures.response";
import { isValidMatchDate, MATCH_CENTRE_TIME_ZONE, priorityLeagues } from "@/lib/match-centre";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const date = url.searchParams.get("date");
  const league = url.searchParams.get("league");
  if (!isValidMatchDate(date)) {
    return Response.json({ error: "A valid date in YYYY-MM-DD format is required." }, { status: 400 });
  }

  if (league !== null) {
    if (!/^\d+$/.test(league) || Number(league) <= 0) {
      return Response.json({ error: "A valid league id is required." }, { status: 400 });
    }
    try {
      const leagueId = Number(league);
      const metadata = await getLeagues({ id: leagueId });
      const item = metadata.response.find((entry) => entry.league.id === leagueId);
      const season = item?.seasons.find((entry) => entry.current)?.year ?? item?.seasons[0]?.year;
      if (!season) {
        return Response.json({ error: `No current season found for league ${leagueId}.` }, { status: 404 });
      }
      const result = await getFixtures({ league: leagueId, season, date, timezone: MATCH_CENTRE_TIME_ZONE });
      console.info("Match-centre league fixtures loaded", { league: leagueId, season, date, count: result.response?.length ?? 0 });
      return Response.json({ fixtures: result.response ?? [] });
    } catch (error) {
      console.error("Match-centre league fixture request failed", { league, date, error });
      return Response.json({ error: "Could not load fixtures for this league." }, { status: 502 });
    }
  }

  try {
    const results = await Promise.allSettled(priorityLeagues.map(async (leagueId) => {
      const metadata = await getLeagues({ id: leagueId });
      const item = metadata.response.find((entry) => entry.league.id === leagueId);
      const season = item?.seasons.find((entry) => entry.current)?.year ?? item?.seasons[0]?.year;
      if (!season) throw new Error(`No current season found for league ${leagueId}.`);
      return getFixtures({ league: leagueId, season, date, timezone: MATCH_CENTRE_TIME_ZONE });
    }));
    const fixtures: Fixture[] = [];
    const failed: number[] = [];
    results.forEach((result, index) => {
      if (result.status === "fulfilled") fixtures.push(...(result.value.response ?? []));
      else failed.push(priorityLeagues[index]);
    });
    if (failed.length === priorityLeagues.length) {
      console.error("All match-centre priority fixture requests failed", { date, failed });
      return Response.json({ error: "Could not load priority fixtures." }, { status: 502 });
    }
    if (failed.length) console.warn("Some match-centre priority fixture requests failed", { date, failed });
    console.info("Match-centre priority fixtures loaded", { date, count: fixtures.length, failed });
    return Response.json({ fixtures });
  } catch (error) {
    console.error("Match-centre priority fixture request failed", { date, error });
    return Response.json({ error: "Could not load priority fixtures." }, { status: 502 });
  }
}
