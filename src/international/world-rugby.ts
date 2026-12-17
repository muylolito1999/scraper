import { parse } from 'node-html-parser';
import { fetchJson, sleep } from '../api/client.js';
import { inRange, kickOff, toSortable, type DateRange } from '../dates.js';
import type { MatchContext, OfficialRecord } from '../types.js';
import { matchOfficials, type Roster } from './officials.js';

const API = 'https://api.wr-rims-prod.pulselive.com';
// World Rugby Officiating publishes both match tables and panel announcements under this tag.
const APPOINTMENTS = `${API}/content/worldrugby/text/en?tagNames=wr-mo-appts&pageSize=30`;

interface Article {
  title: string;
  body: string;
}

interface CalendarMatch {
  teams: { name: string }[];
  time: { millis: number; label: string };
  competition: string;
}

interface Page<T> {
  pageInfo: { numPages: number };
  content: T[];
}

async function* pages<T>(url: string, delayMs: number) {
  for (let page = 0; ; page++) {
    if (page) await sleep(delayMs);
    const data = await fetchJson<Page<T>>(`${url}&page=${page}`);
    if (!Array.isArray(data.content) || !Number.isInteger(data.pageInfo?.numPages)) {
      throw new Error('Risposta World Rugby non valida');
    }
    yield data.content;
    if (page + 1 >= data.pageInfo.numPages) return;
  }
}

function parseTable(article: Article, roster: Roster): OfficialRecord[] {
  const records: OfficialRecord[] = [];
  for (const row of parse(article.body).querySelectorAll('tr')) {
    const [fixture, officials] = row.querySelectorAll('td');
    if (!fixture || !officials || /match cancelled/i.test(fixture.text)) continue;
    const lines = fixture.structuredText.split('\n').map((s) => s.trim()).filter(Boolean);
    const [homeTeam, guestTeam] = lines[0]?.replace(/^.*?:\s*/, '').split(/\s+v\s+/i) ?? [];
    const date = lines.at(-1)?.match(/(\d{1,2})\s+([a-z]+),?\s+(\d{4})/i);
    if (!homeTeam || !guestTeam || !date) continue;
    const day = Date.parse(`${date[1]} ${date[2]} ${date[3]} UTC`);
    if (!Number.isFinite(day)) continue;

    const appointments = officials.structuredText.split('\n').flatMap((line) => {
      const parts = line.match(/^\s*([^:]+):\s*(.+?)\s*(?:\([^)]+\))?\s*$/);
      return parts ? [{ role: parts[1], name: parts[2] }] : [];
    });
    records.push(...matchOfficials(roster, {
      category: article.title, phase: '', group: '', matchday: '',
      homeTeam, guestTeam, venue: lines.slice(1, -1).join(', '),
      date: kickOff(day).date, time: '',
    }, appointments));
  }
  return records;
}

function shiftDate(iso: string, days: number) {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

async function calendar(date: string, delayMs: number): Promise<CalendarMatch[]> {
  const query = new URLSearchParams({
    states: 'U,UP,L,CC,C', pageSize: '100', sort: 'asc',
    startDate: shiftDate(date, -1), endDate: shiftDate(date, 1),
  });
  const matches: CalendarMatch[] = [];
  for await (const results of pages<CalendarMatch>(`${API}/rugby/v3/match?${query}`, delayMs)) {
    matches.push(...results.filter((m) => m.time?.label === date));
  }
  return matches;
}

function findTime(match: MatchContext, fixtures: CalendarMatch[]) {
  // The calendar adds age suffixes ("Wales U20") omitted from the appointment table.
  const age = match.category.match(/\bU\d{2}\b/i)?.[0];
  const names = [match.homeTeam, match.guestTeam];
  const candidates = fixtures.filter((game) => {
    if (age && !game.competition?.includes(age) && !game.teams[0]?.name.endsWith(age)) return false;
    return names.every((name, i) => {
      const team = game.teams[i]?.name;
      return team === name || (age && team === `${name} ${age}`);
    });
  });
  const millis = candidates[0]?.time.millis;
  if (candidates.length === 1 && Number.isFinite(millis)) return kickOff(millis);
}

export async function fetchWorldRugby(
  roster: Roster, range: DateRange, delayMs: number, warn: (message: string) => void,
): Promise<OfficialRecord[]> {
  // Table dates are local to the stadium. Apply the exact Rome range after looking up kick-offs.
  const window = { from: shiftDate(range.from, -1), to: shiftDate(range.to, 1) };
  const records: OfficialRecord[] = [];
  let articles = 0;
  try {
    for await (const batch of pages<Article>(APPOINTMENTS, delayMs)) {
      articles += batch.length;
      for (const article of batch) {
        if (!article.body?.includes(window.from.slice(0, 4)) &&
            !article.body?.includes(window.to.slice(0, 4))) continue;
        const rows = parseTable(article, roster);
        records.push(...rows.filter((r) => inRange(r.match.date, window)));
      }
    }
    if (!articles) throw new Error('Archivio designazioni vuoto');
  } catch (error) {
    warn(`World Rugby: archivio incompleto (${error})`);
  }

  const calendars = new Map<string, CalendarMatch[]>();
  for (const match of new Set(records.map((r) => r.match))) {
    const date = toSortable(match.date);
    let fixtures = calendars.get(date);
    if (!fixtures) {
      await sleep(delayMs);
      try {
        fixtures = await calendar(date, delayMs);
      } catch (error) {
        warn(`World Rugby: calendario del ${match.date} non disponibile (${error})`);
        fixtures = [];
      }
      calendars.set(date, fixtures);
    }
    const time = findTime(match, fixtures);
    if (time) Object.assign(match, time);
    else if (inRange(match.date, range)) {
      warn(`World Rugby: orario non verificato per ${match.homeTeam} vs ${match.guestTeam}, ${match.date}`);
    }
  }
  return records;
}
