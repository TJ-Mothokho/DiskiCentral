import Link from "next/link";
import type { Fixture } from "@/api/types/fixtures.response";
import {
  formatMatchDate,
  isFinishedFixture,
  isLiveFixture,
  matchState,
  scoreLabel,
} from "@/lib/football";

export function MatchCard({ fixture }: { fixture: Fixture }) {
  const live = isLiveFixture(fixture);
  const finished = isFinishedFixture(fixture);

  return (
    <article className="match-card group relative">
      <div className="match-card__meta">
        <Link href={`/leagues/${fixture.league.id}`} className="relative z-10 inline-flex items-center gap-1.5 hover:underline">
          <img
            src={fixture.league.logo}
            alt=""
            className="h-4 w-4 object-contain"
          />
          {fixture.league.name}
        </Link>
        <span>{formatMatchDate(fixture.fixture.date)}</span>
      </div>
      <div className="match-card__teams">
        <div className="min-w-0">
          <Link href={`/teams/${fixture.teams.home.id}`} className="relative z-10 block truncate font-semibold text-primary hover:underline">
            {fixture.teams.home.name}
          </Link>
          <Link href={`/teams/${fixture.teams.away.id}`} className="relative z-10 mt-1 block truncate text-sm text-secondary hover:underline">
            {fixture.teams.away.name}
          </Link>
        </div>
        <div className="text-right">
          <p
            className={`font-mono text-lg font-semibold ${live ? "text-live" : "text-primary"}`}
          >
            {finished || live ? scoreLabel(fixture) : matchState(fixture)}
          </p>
          <p
            className={`mt-1 text-[11px] font-medium uppercase tracking-[0.12em] ${live ? "text-live" : "text-secondary"}`}
          >
            {live ? "Live now" : finished ? "Full time" : "Up next"}
          </p>
        </div>
      </div>
      <Link href={`/matches/${fixture.fixture.id}`} aria-label={`${fixture.teams.home.name} versus ${fixture.teams.away.name} match centre`} className="absolute inset-0 rounded-[inherit] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
      <span className="pointer-events-none relative z-[1] match-card__arrow" aria-hidden="true">
        →
      </span>
    </article>
  );
}
