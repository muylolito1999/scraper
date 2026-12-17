import { INTERNATIONAL_OFFICIALS } from '../config.js';
import { filterByProvinces } from '../filter/provinces.js';
import type { MatchContext, OfficialIdentity, OfficialRecord, OfficialRole } from '../types.js';

export type Roster = Map<string, OfficialIdentity>;

export interface Appointment {
  name: string;
  role: string;
}

function key(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toUpperCase().normalize('NFC');
}

export function buildRoster(provinces: Set<string>): Roster {
  const officials = filterByProvinces(INTERNATIONAL_OFFICIALS, provinces);
  return new Map(officials.map((o) => [key(`${o.name} ${o.surname}`), o]));
}

function parseRole(value: string): OfficialRole | undefined {
  const role = value.trim().toLowerCase();
  if (role === 'referee') return 'Arbitro';
  if (/^(?:touch judge\/assistant|assistant referee)(?: [12])?$/.test(role)) return 'Assistente';
  if (['television match official', 'tmo', 'tmo/fpro'].includes(role)) return 'TMO';
}

export function matchOfficials(
  roster: Roster, match: MatchContext, appointments: Appointment[],
): OfficialRecord[] {
  const records: OfficialRecord[] = [];
  for (const { name, role } of appointments) {
    if (!name || !role) continue;
    const official = roster.get(key(name));
    const position = parseRole(role);
    if (official && position) records.push({ ...official, role: position, match });
  }
  return records;
}
