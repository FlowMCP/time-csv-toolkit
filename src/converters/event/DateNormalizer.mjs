import { DateEngine } from './DateEngine.mjs'


//
// DateNormalizer (Memo 106 Kap. 4a/5/8) — the Zeitraum-vs-Zeitpunkt convention
// plus the additive ISO-8601 standard.
//
// Convention (Kap. 4a, deterministic):
//   - date WITHOUT time  -> period, the natural 24h span [day 00:00, day+1 00:00), allDay=true
//   - date WITH time     -> instant, end=null, allDay=false
//   - start + end column -> explicit period [start, end]
//   The 24h default is the calendar day's own span — NOT an invented duration.
//
// Additive output (Kap. 5/8): the ORIGINAL columns are never overwritten. For each
// normalized date column an extra `<column>_ISO8601` key is added in `derived`, and
// the canonical `start`/`end` carry the ISO-8601 anchors. Every other column stays
// untouched in `raw`.
//
// Returns { event, bounds } where bounds = { startMs, endMs } are UTC-ms interval
// bounds for deterministic range math (endMs exclusive). Returns null when the start
// date column is empty/unparseable (caller counts the skip).
//
const SOURCE = 'time-csv'


export class DateNormalizer {
    static normalize( { row, parseConfig } ) {
        const startRaw = row[ parseConfig.startColumn ]
        if( startRaw === undefined || startRaw === null || String( startRaw ).trim() === '' ) {
            return null
        }

        let startDate = null
        try {
            startDate = DateEngine.parseDateParts( { value: startRaw, dateFormat: parseConfig.dateFormat } )
        } catch( e ) {
            return null
        }

        const startTime = DateNormalizer.#timeFor( { row, parseConfig, which: 'start', sameColumnValue: startRaw } )
        const hasStartTime = startTime !== null

        const endInfo = DateNormalizer.#endInfo( { row, parseConfig } )
        const hasEndDate = endInfo.endDate !== null
        const hasEndTime = endInfo.endTime !== null

        const tz = parseConfig.timezone
        const startMs = DateNormalizer.#wallMs( { date: startDate, time: startTime, tz } )

        const kind = ( hasEndDate || !hasStartTime ) ? 'period' : 'instant'
        const allDay = !hasStartTime && !hasEndTime

        const { endMs, endIso } = DateNormalizer.#resolveEnd( {
            startDate, startMs, hasStartTime, hasEndDate, hasEndTime, endInfo, tz
        } )

        const startIso = hasStartTime
            ? DateEngine.toIsoInstant( { utcMs: startMs, timeZone: tz } )
            : DateEngine.toIsoDate( startDate )

        const derived = {}
        derived[ `${parseConfig.startColumn}_ISO8601` ] = startIso
        if( hasEndDate && parseConfig.endColumn !== null && parseConfig.endColumn !== undefined ) {
            derived[ `${parseConfig.endColumn}_ISO8601` ] = endIso
        }

        const calendarWeek = DateEngine.isoWeekOf( startDate )
        const event = {
            kind,
            start: startIso,
            end: kind === 'instant' ? null : endIso,
            allDay,
            raw: { ...row },
            derived,
            meta: {
                source: SOURCE,
                timezone: tz,
                calendarWeek: `${calendarWeek.year}-W${String( calendarWeek.week ).padStart( 2, '0' )}`
            }
        }
        return { event, bounds: { startMs, endMs } }
    }


    static #timeFor( { row, parseConfig, which, sameColumnValue } ) {
        if( parseConfig.timeMode === 'none' ) { return null }
        if( parseConfig.timeMode === 'combined' ) {
            const value = which === 'start' ? sameColumnValue : row[ parseConfig.endColumn ]
            return DateEngine.parseTimeParts( { value } )
        }
        // separate
        const column = which === 'start' ? parseConfig.startTimeColumn : parseConfig.endTimeColumn
        if( column === undefined || column === null ) { return null }
        return DateEngine.parseTimeParts( { value: row[ column ] } )
    }


    static #endInfo( { row, parseConfig } ) {
        if( parseConfig.endColumn === null || parseConfig.endColumn === undefined ) {
            return { endDate: null, endTime: null }
        }
        const endRaw = row[ parseConfig.endColumn ]
        if( endRaw === undefined || endRaw === null || String( endRaw ).trim() === '' ) {
            return { endDate: null, endTime: null }
        }
        let endDate = null
        try {
            endDate = DateEngine.parseDateParts( { value: endRaw, dateFormat: parseConfig.dateFormat } )
        } catch( e ) {
            return { endDate: null, endTime: null }
        }
        const endTime = DateNormalizer.#timeFor( { row, parseConfig, which: 'end', sameColumnValue: endRaw } )
        return { endDate, endTime }
    }


    static #resolveEnd( { startDate, startMs, hasStartTime, hasEndDate, hasEndTime, endInfo, tz } ) {
        if( hasEndDate ) {
            if( hasEndTime ) {
                const endMs = DateNormalizer.#wallMs( { date: endInfo.endDate, time: endInfo.endTime, tz } )
                return { endMs, endIso: DateEngine.toIsoInstant( { utcMs: endMs, timeZone: tz } ) }
            }
            const nextDay = DateEngine.nextDay( endInfo.endDate )
            const endMs = DateNormalizer.#wallMs( { date: nextDay, time: null, tz } )
            return { endMs, endIso: DateEngine.toIsoDate( endInfo.endDate ) }
        }
        if( hasStartTime ) {
            return { endMs: startMs, endIso: null }
        }
        const nextDay = DateEngine.nextDay( startDate )
        const endMs = DateNormalizer.#wallMs( { date: nextDay, time: null, tz } )
        return { endMs, endIso: DateEngine.toIsoDate( startDate ) }
    }


    static #wallMs( { date, time, tz } ) {
        return DateEngine.zonedWallTimeToUtcMs( {
            year: date.year,
            month: date.month,
            day: date.day,
            hour: time !== null ? time.hour : 0,
            minute: time !== null ? time.minute : 0,
            second: time !== null ? time.second : 0,
            timeZone: tz
        } )
    }
}
