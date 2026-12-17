# fir-officials-scraper

A TypeScript CLI tool that collects referees, assistant referees and TMOs from FIR, both EPCR cups, the United Rugby Championship and World Rugby Officiating.

By default it targets Emilia-Romagna provinces: BO, FE, FC, MO, PR, PC, RA, RE, RN.

## How it works

The scraper runs a five-stage pipeline:

1. **Fetch championships** — queries the FIR API (`federugby.it/matchcentre/firapi.php`) for all domestic championships in the given season.
2. **Fetch details** — for each championship, fetches the full hierarchy of phases, groups, matchdays, and matches, with a configurable delay between requests to avoid rate-limiting.
3. **Extract officials** — walks the nested hierarchy using generator functions and parses official names and provinces from each match (up to 4 per match: referee, two assistants, TMO).
4. **Filter and combine** — applies the province and date filters to FIR, then adds international assignments for the selected officials. `ALWAYS_INCLUDED_OFFICIALS` in `src/config.ts` includes Dario Merli regardless of province.
5. **Output** — sorts results and writes RFC 4180-compliant CSV.

### International assignments

The CLI and both GitHub workflows include all sources automatically. The international season runs from 1 July to 30 June. Dates and kick-off times in the CSV use Europe/Rome, including daylight saving time.

- [EPCR Match Officials](https://www.epcrugby.com/european-professional-club-rugby/match-officials) provides separate feeds for the Investec Champions Cup and EPCR Challenge Cup. The scraper reads the public website configuration on each run.
- [URC Match Centre](https://www.unitedrugby.com/match-centre) provides the season's fixtures and officials.
- [World Rugby Officiating](https://www.world.rugby/the-game/high-performance/officiating) publishes appointment tables. The scraper skips panel announcements and checks the [calendar](https://www.world.rugby/tournaments/fixtures-results) for each matching fixture. If the kick-off cannot be verified, the assignment keeps its published date and a blank time, with a warning.

These sources omit Italian provinces. `INTERNATIONAL_OFFICIALS` in [src/config.ts](src/config.ts) lists the people represented in the local `Grafiche-Base` folder, with province codes checked against FIR. Update that list when the group changes. One entry covers all roles. The GitHub runner needs no images or local paths. Domestic assignments still use the province supplied by FIR.

## Project structure

```
src/
├── index.ts              # Entry point, CLI argument parsing, orchestration
├── types.ts              # TypeScript type definitions
├── config.ts             # Constants (API URL, provinces, retry config, sort orders)
├── dates.ts              # Date filtering and conversion to Italian time
├── international/       # EPCR, URC, World Rugby and official name matching
├── logger.ts             # Log-level-aware logger
├── api/
│   ├── client.ts         # HTTP fetch with retry and exponential backoff
│   └── endpoints.ts      # FIR API calls (championship list, details)
├── parser/
│   ├── hierarchy.ts      # Generator that yields matches from the nested hierarchy
│   └── officials.ts      # Parses official names, provinces, and roles
├── filter/
│   └── provinces.ts      # Province-set filter
└── output/
    ├── formatter.ts      # CSV formatting and multi-level sorting
    └── writer.ts         # File/stdout writer

tests/
├── parser/
│   ├── hierarchy.test.ts
│   └── officials.test.ts
├── filter/
│   └── provinces.test.ts
├── output/
│   └── formatter.test.ts
└── fixtures/
    └── sample_dettagli.json   # Real API response used in tests
```

## Usage

```bash
npm install
npm start -- --season 2026/2027
```

### CLI flags

| Flag | Description | Default |
|---|---|---|
| `--season` | Season in `YYYY/YYYY` format (required) | — |
| `--out <path>` | Output file path | `output.txt` |
| `--provinces <codes>` | Comma-separated province codes | BO,FE,FC,MO,PR,PC,RA,RE,RN |
| `--date <date\|range>` | Single date (`DD/MM/YYYY`) or range (`DD/MM/YYYY-DD/MM/YYYY`) | all dates |
| `--dry-run` | Preview results without writing to file | off |
| `--delay <ms>` | Delay between API requests in milliseconds | 500 |
| `--log-level` | `debug`, `info`, `warn`, or `error` | `info` |

### Examples

```bash
# Scrape full season, default provinces
npm start -- --season 2026/2027

# Specific provinces and date range
npm start -- --season 2026/2027 --provinces BO,MO,PR --date 01/02/2027-28/02/2027

# Dry run with debug logging
npm start -- --season 2026/2027 --dry-run --log-level debug
```

## Scheduled runs

`.github/workflows/weekly-scrape.yml` is scheduled every **Thursday at 15:00 Europe/Rome**, with a DST gate for summer/winter time. GitHub Actions may start later when runners are busy. It scrapes officials for Thursday through the following Wednesday (current season, default provinces), covering the weekend and any matches on adjacent days, and commits the result to `output/YYYY-MM-DD.txt` and `output/latest.json`. It can also be started by hand from the Actions tab ("Run workflow"), which covers today plus 6 days. Extraction logs are attached to each run for 30 days.

`output/latest.json` contains the source interval, extraction timestamp, record count, SHA-256 of the exact CSV and any extraction warnings. An unavailable international source produces a warning and the other results are retained. The run fails if no domestic championship details can be fetched.

### Local Instagram graphics

The Windows companion in [`automation/`](automation/README.md) downloads the published CSV into the existing `Grafiche-Rugby` folder and calls its local generator. It produces one 1080 × 1080 PNG per supported assignment and a ZIP. Missing portraits/role variants, unknown logos, incomplete data and unsupported font characters are recorded in a readable log; valid assignments continue independently.

The companion checks every 10 minutes and at sign-in. It checks freshness and hashes, skips unchanged inputs, and retries the graphics after local assets/configuration change. The GitHub token is not needed or stored for these public downloads. Portraits, logos and the Flama font stay on the local computer and are not uploaded to this public repository.

`.github/workflows/scrape.yml` is the manual workflow with custom season, date and provinces; its CSV is attached to the run as an artifact.

## Output format

CSV with columns:

```
Surname,Name,Role,Team1 vs Team2,Category,Date,Time,Location
```

Records are sorted by:
1. Date (ascending)
2. Time (ascending)
3. Category (predefined priority order)
4. Group/girone (ascending)
5. Home team (ascending)
6. Role (Arbitro → Assistente → TMO)

## Tests

```bash
npm test
```

Uses Node.js built-in test runner with `tsx` for TypeScript execution. Covers hierarchy parsing, official name parsing, province filtering, and CSV formatting/sorting.

## Design notes

- **HTML parsing** — `node-html-parser` reads World Rugby appointment tables. HTTP requests use Node.js `fetch`.
- **Retry with backoff** — the HTTP client retries up to 3 times with exponential backoff and handles 429 rate-limit responses.
- **Generator-based parsing** — `extractMatches()` yields matches lazily from the deeply nested API response, keeping memory usage low.
- **RFC 4180 CSV** — fields containing commas, quotes, or newlines are properly quoted and escaped.
