# time-csv-toolkit

FlowMCP **time add-on** (In-Memory): load event CSV files from a URL with a mandatory
parse config, validate-on-load, normalize dates to **ISO 8601 additively** (original
columns never overwritten), and run a **deterministic, structured** method family
(`addInterval`, `eventsInRange`, `eventsInCalendarWeek`, `eventsOnWeekdays`,
`timeResolve`). No external date library — native-first. No SQLite, no file seal.

It is the time-axis sibling of the geo add-ons (`geo-csv-tsv-toolkit` et al.).

## Two principles

1. **LLMs cannot do date arithmetic reliably** (`"+24h to Jan 30"` is ambiguous: 24h ≠ 1 day;
   leap years; month boundaries). → the API is **deterministic and structured** (amount + unit
   enum, explicit range, weekday enum, ISO calendar week), never natural language.
2. **A date is either a period or an instant — the time decides.** A date **without** a time is a
   **24h period** (the natural span of the calendar day, `allDay`); a date **with** a time is an
   **instant**. Only the date is structured — everything else is passthrough.

## Runtime category

URL / In-Memory resource (Memo 096 model). A complete CSV is fetched in one request, parsed with
an RFC-4180 quote-aware parser, normalized into canonical event objects and held in memory keyed
by url (24h TTL). `addInterval` is a **pure calculator** and needs no url.

## Install

```bash
npm install github:FlowMCP/time-csv-toolkit
```

> FlowMCP is not on npm — always use the `github:FlowMCP/...` reference.

## Load

```js
import { FlowMcpAdapter } from 'time-csv-toolkit'

await FlowMcpAdapter.loadFromUrl( {
    url: 'https://www.berlin.de/.../bildungszeit/.../all.csv?q=',
    parseConfig: {
        separator:  'semicolon',     // comma | semicolon | tab
        startColumn: 'datum_beginn', // reference start date
        endColumn:   'datum_ende',   // string | null (null = no own end column — must be explicit)
        timeMode:    'none',         // combined | separate | none
        dateFormat:  'iso',          // preset iso|de|us, or a YYYY/MM/DD token
        timezone:    'Europe/Berlin' // IANA
    }
} )
```

For a feed with separate time columns (e.g. police assemblies):

```js
parseConfig: {
    separator: 'semicolon', startColumn: 'datum', endColumn: null,
    timeMode: 'separate', startTimeColumn: 'von', endTimeColumn: 'bis',
    dateFormat: 'de', timezone: 'Europe/Berlin'
}
```

## Methods

| Method | Input | Output |
|--------|-------|--------|
| `addInterval` | `{ from='now'\|ISO, amount, unit: hours\|days\|weeks\|months }` | `{ result: ISO, … }` — pure, no url |
| `eventsInRange` | `{ url, start: ISO, end: ISO, weekdays?, limit=100 }` | Event-Collection — events whose period/instant intersects `[start,end]` |
| `eventsInCalendarWeek` | `{ url, year, week: 1..53, weekdays?, limit=100 }` | Event-Collection — ISO-8601 week (Monday start, week 1 = first Thursday) |
| `eventsOnWeekdays` | `{ url, weekdays, limit=100 }` | Event-Collection — full loaded set filtered by weekday |
| `timeResolve` | exactly one of `{ range \| calendarWeek \| addInterval \| weekday }` | dispatches; 0/>1 → `TIME-RESOLVE-001` |

### Canonical event object (additive normalization)

```
{
    kind:    'period' | 'instant',
    start:   <ISO-8601>,                       // structured anchor
    end:     <ISO-8601> | null,                // set for period, null for instant
    allDay:  boolean,                          // true when no time-of-day (24h period)
    raw:     { ...all original columns UNCHANGED },
    derived: { '<startColumn>_ISO8601': <ISO>, '<endColumn>_ISO8601': <ISO> },  // ADDITIVE
    meta:    { source, timezone, calendarWeek }
}
```

The original column is **never overwritten**; a `<column>_ISO8601` mirror is added in `derived`.

## Date strategy (native-first, no unknown libraries)

Order: **native** (`Date`/`Intl`) → **self-written** (a deterministic format parser; native `Date`
does not parse `DD.MM.YYYY` reliably) → **moment** (only if 1+2 are insufficient). `dayjs` / `luxon`
and other unknown modules are excluded. Day/month arithmetic is UTC-deterministic; timezone offsets
are resolved DST-correct via a two-pass `Intl` probe.

## Mandatory Config (no silent defaults)

All of `separator`, `startColumn`, `endColumn` (explicit `null` allowed), `timeMode`, `dateFormat`
and `timezone` are required — load fails otherwise. `startTimeColumn` is required when
`timeMode='separate'`. `defaultDuration` (`{ amount, unit }`) is the only optional override.

## Error Codes

| Code | Meaning |
|------|---------|
| `TIME-CFG-001..005` | parse-config validation (missing/invalid field, separate-time, defaultDuration) |
| `TIME-URL-001..005` | url not HTTPS / fetch failed / missing column / not loaded / parseConfig missing |
| `TIME-DATE-001` | a date/time value could not be parsed with the configured format |
| `TIME-RESOLVE-001` | `timeResolve` got zero or more than one selector (never guessed) |

## Capability Matrix

| Capability | Trigger |
|------------|---------|
| `temporalQuery` | at least one event normalized |
| `hasTimeOfDay` | at least one event carries a time-of-day (instant / timed) |
| `hasRange` | at least one event spans an explicit multi-instant period |

## FlowMCP integration

The curated entry-point schema is `time` (provider `time/time.mjs`) which declares
`requiredLibraries: ['time-csv-toolkit']` and exposes `addInterval`, `eventsInRange`,
`eventsInCalendarWeek` and `timeResolve` behind a human-readable `feed` enum (the url + parse-config
live in a curated registry — the model never supplies a parse-config). `FlowMcpAdapter.buildToolDefinitions`
also emits capability-aware auto-tools for the URL-resource model.

## Provider Data Policy

This add-on orchestrates third-party data sources. Each source has its own Terms of Service. Users
are responsible for reviewing and adhering to them. No provider data is bundled.

## Tests

```bash
npm test
npm run test:coverage:src
```

## License

MIT © FlowMCP
