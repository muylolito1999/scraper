import { ALWAYS_INCLUDED_OFFICIALS } from '../config.js';
import type { OfficialIdentity } from '../types.js';

type OfficialKey = Pick<OfficialIdentity, 'surname' | 'name'>;

function isAlwaysIncluded(r: OfficialKey, alwaysInclude: OfficialKey[]): boolean {
  return alwaysInclude.some((o) => o.surname === r.surname && o.name === r.name);
}

export function filterByProvinces<T extends OfficialIdentity>(
  records: T[],
  provinces: Set<string>,
  alwaysInclude: OfficialKey[] = ALWAYS_INCLUDED_OFFICIALS,
): T[] {
  return records.filter(
    (r) => provinces.has(r.province) || isAlwaysIncluded(r, alwaysInclude),
  );
}
