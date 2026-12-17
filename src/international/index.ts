import { sleep } from '../api/client.js';
import { inRange, type DateRange } from '../dates.js';
import { log } from '../logger.js';
import type { OfficialRecord } from '../types.js';
import { cups, epcrHeaders, fetchCup, fetchUrc } from './clubs.js';
import { buildRoster } from './officials.js';
import { fetchWorldRugby } from './world-rugby.js';

interface Options {
  seasonCode: string;
  provinces: Set<string>;
  dateRange?: DateRange;
  delayMs: number;
}

export async function fetchInternational(
  { seasonCode, provinces, dateRange, delayMs }: Options, warnings: string[],
): Promise<OfficialRecord[]> {
  const roster = buildRoster(provinces);
  const year = seasonCode.slice(0, 4);
  const season = `${year}01`; // RugbyViz uses the season's starting year plus 01.
  const range = { from: `${year}-07-01`, to: `${seasonCode.slice(4)}-06-30` };
  if (dateRange && dateRange.from > range.from) range.from = dateRange.from;
  if (dateRange && dateRange.to < range.to) range.to = dateRange.to;
  if (!roster.size || range.from > range.to) return [];

  const records = new Map<string, OfficialRecord>();
  function warn(message: string) {
    warnings.push(message);
    log('warn', message);
  }

  async function collect(source: string, fetchRecords: () => Promise<OfficialRecord[]>) {
    const before = records.size;
    try {
      for (const record of await fetchRecords()) {
        const { match, surname, name, role } = record;
        if (!inRange(match.date, range)) continue;
        const id = [match.date, match.category, match.homeTeam, match.guestTeam, surname, name, role];
        records.set(JSON.stringify(id), record);
      }
      log('info', `${source}: ${records.size - before} matching appointments`);
    } catch (error) {
      warn(`${source}: designazioni non disponibili (${error})`);
    }
  }

  try {
    const headers = await epcrHeaders();
    for (const cup of cups) {
      await sleep(delayMs);
      await collect(cup.category, () => fetchCup(cup, headers, season, roster));
    }
  } catch (error) {
    warn(`EPCR: designazioni non disponibili (${error})`);
  }
  await collect('URC', () => fetchUrc(season, roster));
  await collect('World Rugby', () => fetchWorldRugby(roster, range, delayMs, warn));
  return [...records.values()];
}
