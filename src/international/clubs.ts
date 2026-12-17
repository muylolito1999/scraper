import { fetchHtml, fetchJson } from '../api/client.js';
import { kickOff } from '../dates.js';
import type { OfficialRecord } from '../types.js';
import { matchOfficials, type Appointment, type Roster } from './officials.js';

interface Fixture {
  date: string;
  round: number;
  homeTeam: { name: string };
  awayTeam: { name: string };
  venue: { name: string } | null;
  officials: Appointment[] | null;
  tbc?: number | boolean;
}

// Align the feed's abbreviated club name with EPCR's display name and logo.
function clubName(name: string): string {
  return name === 'Vannes' ? 'RC Vannes' : name;
}

function assignments(fixtures: Fixture[], category: string, roster: Roster): OfficialRecord[] {
  if (!fixtures.length) throw new Error('Calendario non disponibile');
  return fixtures.flatMap((game) => {
    if (!game.officials?.length || game.tbc) return [];
    return matchOfficials(roster, {
      category, phase: '', group: '', matchday: String(game.round),
      homeTeam: clubName(game.homeTeam.name), guestTeam: clubName(game.awayTeam.name),
      venue: game.venue?.name ?? '', ...kickOff(game.date),
    }, game.officials);
  });
}

export async function epcrHeaders(): Promise<Record<string, string>> {
  // Use the public web client configuration served with the Match Officials tabs.
  const html = await fetchHtml('https://www.epcrugby.com/european-professional-club-rugby/match-officials');
  const config = html.match(/apiKey:"([^"]+)",realmId:"epcr",appId:"web",clientId:"EPCR"/);
  if (!config) throw new Error('Configurazione pubblica EPCR non disponibile');
  return { 'X-API-KEY': config[1], 'X-REALM': 'epcr', 'X-APP-ID': 'web' };
}

export const cups = [
  { category: 'Investec Champions Cup', id: 1008 },
  { category: 'EPCR Challenge Cup', id: 1026 },
];

export async function fetchCup(
  cup: typeof cups[number], headers: Record<string, string>, season: string, roster: Roster,
): Promise<OfficialRecord[]> {
  const params = new URLSearchParams({
    provider: 'rugbyviz', season, compId: String(cup.id), officials: 'true',
  });
  const response = await fetchJson<{ data: Fixture[] }>(
    `https://rugby-union-feeds.incrowdsports.com/v1/matches?${params}`, headers,
  );
  return assignments(response.data, cup.category, roster);
}

// The URC Match Centre exposes the same official roles as EPCR.
const query = `query Appointments($seasonId: [Int]) {
  matchstats(season_id: $seasonId) {
    stats_data {
      date: dateTime round tbc
      homeTeam { team { name } }
      awayTeam { team { name } }
      venue { name }
      officials { name role }
    }
  }
}`;

interface UrcMatch {
  stats_data: Omit<Fixture, 'homeTeam' | 'awayTeam'> & {
    homeTeam: { team: { name: string } };
    awayTeam: { team: { name: string } };
  };
}

export async function fetchUrc(season: string, roster: Roster): Promise<OfficialRecord[]> {
  const params = new URLSearchParams({ query, variables: JSON.stringify({ seasonId: [Number(season)] }) });
  const result = await fetchJson<{ data: { matchstats: UrcMatch[] }; errors?: unknown[] }>(
    `https://www.unitedrugby.com/graphql?${params}`,
  );
  if (result.errors?.length) throw new Error('Calendario URC incompleto');
  const fixtures = result.data.matchstats.map(({ stats_data: game }) => ({
    ...game, homeTeam: game.homeTeam?.team, awayTeam: game.awayTeam?.team,
  }));
  return assignments(fixtures, 'United Rugby Championship', roster);
}
