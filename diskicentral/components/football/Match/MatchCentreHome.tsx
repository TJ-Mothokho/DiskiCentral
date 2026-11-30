"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Fixture } from "@/api/types/fixtures.response";
import type { LeagueResponseItem } from "@/api/types/leagues.response";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { addCalendarDays, currentMatchDate, MATCH_CENTRE_TIME_ZONE, priorityLeagues } from "@/lib/match-centre";
import { isFinishedFixture, isLiveFixture } from "@/lib/football";
import { MatchCard } from "./MatchCard";

function prettyDate(date: string) {
  const today = currentMatchDate();
  if (date === today) return "Today";
  if (date === addCalendarDays(today, -1)) return "Yesterday";
  if (date === addCalendarDays(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-ZA", { timeZone: MATCH_CENTRE_TIME_ZONE, weekday: "long", day: "2-digit", month: "long" })
    .format(new Date(`${date}T12:00:00Z`));
}

export function MatchCentreHome({ initialDate }: { initialDate: string }) {
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [priorityFixtures, setPriorityFixtures] = useState<Fixture[]>([]);
  const [leagues, setLeagues] = useState<LeagueResponseItem[]>([]);
  const [leagueFixtures, setLeagueFixtures] = useState<Record<number, Fixture[]>>({});
  const [loadingLeagues, setLoadingLeagues] = useState<Set<number>>(new Set());
  const [expandedCountries, setExpandedCountries] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [leagueListLoading, setLeagueListLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [errors, setErrors] = useState<Record<number, string>>({});

  const loadPriority = useCallback(async (signal?: AbortSignal, date = selectedDate) => {
    const response = await fetch(`/api/match-centre?date=${date}`, { signal, cache: "no-store" });
    if (!response.ok) throw new Error("Match data is temporarily unavailable.");
    const data = await response.json() as { fixtures: Fixture[] };
    setPriorityFixtures(data.fixtures);
  }, [selectedDate]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    loadPriority(controller.signal).catch(() => undefined).finally(() => setLoading(false));
    fetch("/api/match-centre/leagues", { signal: controller.signal, cache: "force-cache" })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data: { leagues: LeagueResponseItem[] }) => setLeagues(data.leagues))
      .catch(() => undefined)
      .finally(() => setLeagueListLoading(false));
    return () => controller.abort();
  }, [loadPriority]);

  const loadLeague = useCallback(async (leagueId: number, date = selectedDate, silent = false) => {
    if (!silent) setErrors((current) => ({ ...current, [leagueId]: "" }));
    setLoadingLeagues((current) => new Set(current).add(leagueId));
    try {
      const response = await fetch(`/api/match-centre?date=${date}&league=${leagueId}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load this league's fixtures. Try again.");
      const data = await response.json() as { fixtures: Fixture[] };
      setLeagueFixtures((current) => ({ ...current, [leagueId]: data.fixtures }));
    } catch (error) {
      if (!silent) setErrors((current) => ({ ...current, [leagueId]: error instanceof Error ? error.message : "Could not load fixtures." }));
    } finally {
      setLoadingLeagues((current) => {
        const next = new Set(current);
        next.delete(leagueId);
        return next;
      });
    }
  }, [selectedDate]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const priorityNeedsRefresh = priorityFixtures.length === 0 || priorityFixtures.some((fixture) => !isFinishedFixture(fixture));
      if (priorityNeedsRefresh) void loadPriority().catch(() => undefined);
      for (const leagueId of expanded) {
        const fixtures = leagueFixtures[leagueId];
        if (!fixtures?.length || fixtures.some((fixture) => isLiveFixture(fixture))) {
          void loadLeague(leagueId, selectedDate, true);
        }
      }
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [expanded, leagueFixtures, loadLeague, loadPriority, priorityFixtures, selectedDate]);

  const countryGroups = useMemo(() => {
    const priorityIds = new Set<number>(priorityLeagues);
    const countries = new Map<string, LeagueResponseItem[]>();
    for (const item of leagues) {
      if (priorityIds.has(item.league.id)) continue;
      const country = item.country.name.trim() || "Other";
      countries.set(country, [...(countries.get(country) ?? []), item]);
    }
    return [...countries].sort(([a], [b]) => a.localeCompare(b)).map(([country, items]) => ({
      country,
      items: items.sort((a, b) => a.league.name.localeCompare(b.league.name)),
    }));
  }, [leagues]);

  function chooseDate(date: string) {
    setSelectedDate(date);
    setLeagueFixtures({});
    setLoadingLeagues(new Set());
    void loadPriority(undefined, date).catch(() => undefined);
    const openLeagueIds = countryGroups
      .filter(({ country }) => expandedCountries.has(country))
      .flatMap(({ items }) => items.map(({ league }) => league.id));
    for (const id of openLeagueIds) void loadLeague(id, date);
  }

  function loadCountry(country: string, isOpen: boolean, leagueIds: number[]) {
    setExpandedCountries((current) => {
      const next = new Set(current);
      if (isOpen) next.add(country);
      else next.delete(country);
      return next;
    });
    if (isOpen) {
      for (const id of leagueIds) {
        if (!leagueFixtures[id]) void loadLeague(id);
      }
    }
  }

  const priorityItems = priorityLeagues.map((id) => ({
    id,
    league: leagues.find((item) => item.league.id === id)?.league ?? priorityFixtures.find((item) => item.league.id === id)?.league,
  })).filter((item) => item.league);

  return (
    <main className="page-frame py-8 sm:py-12">
      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="eyebrow">Fixtures from leagues around the world</p><h1 className="mt-2 text-4xl font-bold tracking-[-0.05em] text-primary">Match centre</h1></div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/10 bg-surface p-2 sm:justify-end">
          <button type="button" className="ui-button ui-button--secondary" aria-label="Previous day" onClick={() => chooseDate(addCalendarDays(selectedDate, -1))}>←</button>
          <label htmlFor="match-date-picker" className="min-w-36 cursor-pointer px-2 text-center font-semibold text-primary">{prettyDate(selectedDate)}<span className="mt-0.5 block text-xs font-normal text-secondary">Choose date</span></label>
          <input id="match-date-picker" aria-label="Choose fixture date" className="w-10 cursor-pointer rounded-lg border border-primary/10 bg-transparent p-1 text-xs text-primary" type="date" value={selectedDate} onChange={(event) => chooseDate(event.target.value)} />
          <button type="button" className="ui-button ui-button--secondary" aria-label="Next day" onClick={() => chooseDate(addCalendarDays(selectedDate, 1))}>→</button>
        </div>
      </header>

      <section aria-labelledby="priority-heading">
        {priorityItems.some(({ id }) => priorityFixtures.some((fixture) => fixture.league.id === id)) ? <>
        <h2 id="priority-heading" className="mb-4 text-xl font-bold text-primary">Priority leagues</h2>
        <div className="space-y-3">{priorityItems.filter(({ id }) => priorityFixtures.some((fixture) => fixture.league.id === id)).map(({ id, league }) => {
          const matches = priorityFixtures.filter((fixture) => fixture.league.id === id);
          return <details key={id} open={id === 288} className="group overflow-hidden rounded-2xl border border-primary/10 bg-surface">
            <summary className="flex cursor-pointer list-none items-center gap-3 bg-primary/[0.04] px-4 py-3 text-sm font-semibold text-primary"><img src={league!.logo} alt="" className="h-5 w-5 object-contain" /><Link href={`/leagues/${id}`} onClick={(event) => event.stopPropagation()} className="hover:underline">{league!.name}</Link><span className="ml-auto text-xs text-secondary">{matches.length}</span><span aria-hidden="true" className="text-secondary transition-transform group-open:rotate-180">⌄</span></summary>
            <div className="space-y-3 p-3">{matches.map((fixture) => <MatchCard key={fixture.fixture.id} fixture={fixture} />)}</div>
          </details>;
        })}</div>
        </> : null}
      </section>

      <section className="mt-10" aria-labelledby="other-leagues-heading">
        {!leagueListLoading && countryGroups.length ? <>
        <h2 id="other-leagues-heading" className="mb-4 text-xl font-bold text-primary">Other leagues by country</h2>
        <div className="space-y-3">{countryGroups.filter(({ country, items }) => {
          if (!expandedCountries.has(country)) return true;
          return items.some(({ league }) => (leagueFixtures[league.id]?.length ?? 0) > 0 || loadingLeagues.has(league.id) || Boolean(errors[league.id]));
        }).map(({ country, items }) => <details key={country} open={expandedCountries.has(country)} onToggle={(event) => loadCountry(country, event.currentTarget.open, items.map(({ league }) => league.id))} className="group overflow-hidden rounded-2xl border border-primary/10 bg-surface">
          <summary className="flex cursor-pointer list-none items-center gap-3 bg-primary/[0.04] px-4 py-4 font-semibold text-primary"><CountryFlag country={country} flagUrl={items[0]?.country.flag} />{country}<span className="ml-auto text-xs text-secondary">{items.length} leagues</span><span aria-hidden="true" className="text-secondary transition-transform group-open:rotate-180">⌄</span></summary>
          <div className="divide-y divide-primary/10">{items.map(({ league }) => {
            const isOpen = expanded.has(league.id);
            const fixtures = leagueFixtures[league.id];
            return <details key={league.id} open={isOpen} onToggle={(event) => {
              const nextOpen = event.currentTarget.open;
              setExpanded((current) => {
                if (current.has(league.id) === nextOpen) return current;
                const next = new Set(current);
                if (nextOpen) next.add(league.id);
                else next.delete(league.id);
                return next;
              });
            }} className="group/league px-4">
              <summary onClick={() => {
                if (!isOpen && !leagueFixtures[league.id]) void loadLeague(league.id);
              }} className="flex cursor-pointer list-none items-center gap-3 py-3 text-sm"><img src={league.logo} alt="" className="h-5 w-5 object-contain" /><Link href={`/leagues/${league.id}`} onClick={(event) => event.stopPropagation()} className="font-semibold text-primary hover:underline">{league.name}</Link><span className="text-secondary">{league.type}</span><span aria-hidden="true" className="ml-auto text-secondary transition-transform group-open/league:rotate-180">⌄</span></summary>
              {isOpen && (fixtures?.length ? <div className="pb-3"><div className="space-y-2">{fixtures.map((fixture) => <MatchCard key={fixture.fixture.id} fixture={fixture} />)}</div></div> : errors[league.id] ? <p role="alert" className="pb-3 text-sm text-red-700">{errors[league.id]}</p> : loadingLeagues.has(league.id) ? <p className="pb-3 text-sm text-secondary">Loading fixtures…</p> : null)}
            </details>;
          })}</div>
        </details>)}</div>
        </> : null}
      </section>
      {!loading && !leagueListLoading && priorityFixtures.length === 0 && expandedCountries.size > 0 &&
        [...expandedCountries].every((country) => {
          const group = countryGroups.find((item) => item.country === country);
          return group?.items.every(({ league }) => !loadingLeagues.has(league.id) && !errors[league.id] && (leagueFixtures[league.id]?.length ?? 0) === 0) ?? true;
        }) && <p className="mt-8 rounded-2xl border border-primary/10 bg-surface p-6 text-center text-secondary">No matches on this date.</p>}
    </main>
  );
}
