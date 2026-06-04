import { EventUrlStore } from './EventUrlStore.mjs'
import { DateEngine } from './DateEngine.mjs'


//
// EventDefaultMethods (Memo 106 Kap. 6) — the deterministic, STRUCTURED method
// family. No natural-language input anywhere: amount+unit enum, explicit ISO
// range, ISO-8601 calendar week, human-readable weekday enum.
//
//   addInterval          -> Zahl + Einheit-Enum (Tag ≠ 24h). Pure calculation.
//   eventsInRange        -> explicit [start,end] intersection (+ optional weekday filter)
//   eventsInCalendarWeek -> ISO-8601 calendar week (Monday start, week 1 = first Thursday)
//   eventsOnWeekdays     -> serves the `weekday` timeResolve selector (Kap. 5): filter
//                           the full loaded set by weekday, reusing the same matcher
//   timeResolve          -> dispatcher: EXACTLY ONE selector, 0/>1 -> TIME-RESOLVE-001
//
// The event-querying methods return an Event-Collection { events, meta } over the
// in-memory events held by EventUrlStore (keyed by url). All interval math is UTC-ms
// and deterministic; weekdays are evaluated in the store's timezone.
//
const SOURCE = 'time-csv'
const WEEKDAYS = [ 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday' ]

const EVENT_COLLECTION_SCHEMA = {
    type: 'object',
    properties: {
        events: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    kind:    { type: 'string', enum: [ 'period', 'instant' ] },
                    start:   { type: 'string' },
                    end:     { type: [ 'string', 'null' ] },
                    allDay:  { type: 'boolean' },
                    raw:     { type: 'object' },
                    derived: { type: 'object' },
                    meta:    { type: 'object' }
                }
            }
        },
        meta: {
            type: 'object',
            properties: {
                count:    { type: 'integer' },
                source:   { type: 'string' },
                timezone: { type: 'string' }
            }
        }
    }
}

const METHOD_CATALOG = [
    {
        name: 'addInterval',
        requiresCapabilities: [],
        params: {
            from:   { type: 'string',  required: false, default: 'now', description: "Anchor: 'now' or an ISO-8601 date/datetime" },
            amount: { type: 'number',  required: true,  description: 'How many units to add (may be negative)' },
            unit:   { type: 'string',  required: true,  description: 'One of: hours, days, weeks, months (explicit — a day is not 24h)' }
        },
        outputSchema: {
            type: 'object',
            properties: { result: { type: 'string' }, from: { type: 'string' }, amount: { type: 'number' }, unit: { type: 'string' } }
        }
    },
    {
        name: 'eventsInRange',
        requiresCapabilities: [ 'temporalQuery' ],
        params: {
            url:      { type: 'string',  required: true,  description: 'Loaded event CSV url' },
            start:    { type: 'string',  required: true,  description: 'Range start (ISO date YYYY-MM-DD, inclusive)' },
            end:      { type: 'string',  required: true,  description: 'Range end (ISO date YYYY-MM-DD, inclusive day)' },
            weekdays: { type: 'array',   required: false, description: 'Optional weekday filter: monday..sunday' },
            limit:    { type: 'integer', required: false, default: 100, description: 'Max results' }
        },
        outputSchema: EVENT_COLLECTION_SCHEMA
    },
    {
        name: 'eventsInCalendarWeek',
        requiresCapabilities: [ 'temporalQuery' ],
        params: {
            url:      { type: 'string',  required: true,  description: 'Loaded event CSV url' },
            year:     { type: 'integer', required: true,  description: 'ISO week-numbering year' },
            week:     { type: 'integer', required: true,  description: 'ISO-8601 week number (1..53)' },
            weekdays: { type: 'array',   required: false, description: 'Optional weekday filter: monday..sunday' },
            limit:    { type: 'integer', required: false, default: 100, description: 'Max results' }
        },
        outputSchema: EVENT_COLLECTION_SCHEMA
    },
    {
        name: 'eventsOnWeekdays',
        requiresCapabilities: [ 'temporalQuery' ],
        params: {
            url:      { type: 'string',  required: true,  description: 'Loaded event CSV url' },
            weekdays: { type: 'array',   required: true,  description: 'Weekday filter: monday..sunday' },
            limit:    { type: 'integer', required: false, default: 100, description: 'Max results' }
        },
        outputSchema: EVENT_COLLECTION_SCHEMA
    }
]


export class EventDefaultMethods {
    static getAllMethods() {
        return METHOD_CATALOG.map( ( m ) => ( { ...m } ) )
    }


    static getMethodsForCapabilities( { capabilities } ) {
        return METHOD_CATALOG
            .filter( ( method ) => method.requiresCapabilities.every( ( cap ) => capabilities[ cap ] === true ) )
            .map( ( m ) => ( { ...m } ) )
    }


    static getMethodByName( { name } ) {
        const method = METHOD_CATALOG.find( ( m ) => m.name === name )
        if( !method ) { throw new Error( `Unknown method: ${name}` ) }
        return { ...method }
    }


    static clearCache() {
        EventUrlStore.clear()
    }


    static addInterval( { from = 'now', amount, unit } ) {
        const result = DateEngine.addInterval( { from, amount, unit } )
        return { result, from, amount, unit }
    }


    static eventsInRange( { url, start, end, weekdays = null, limit = 100 } ) {
        const { rows, timezone } = EventDefaultMethods.#loadRows( { url } )
        const startDate = DateEngine.parseDateParts( { value: start, dateFormat: 'iso' } )
        const endDate = DateEngine.parseDateParts( { value: end, dateFormat: 'iso' } )
        const qStartMs = DateEngine.zonedWallTimeToUtcMs( { ...startDate, timeZone: timezone } )
        const nextAfterEnd = DateEngine.nextDay( endDate )
        const qEndMs = DateEngine.zonedWallTimeToUtcMs( { ...nextAfterEnd, timeZone: timezone } )
        const weekdaySet = EventDefaultMethods.#normalizeWeekdays( { weekdays } )

        const matched = rows
            .filter( ( entry ) => EventDefaultMethods.#intersects( { entry, qStartMs, qEndMs } ) )
            .filter( ( entry ) => EventDefaultMethods.#matchesWeekday( { entry, weekdaySet, timezone } ) )
            .slice( 0, limit )
            .map( ( entry ) => entry.event )
        return EventDefaultMethods.#toCollection( { events: matched, timezone } )
    }


    static eventsInCalendarWeek( { url, year, week, weekdays = null, limit = 100 } ) {
        if( !Number.isInteger( year ) || !Number.isInteger( week ) || week < 1 || week > 53 ) {
            throw new Error( 'TIME-DATE-001: year and week must be integers, week in 1..53' )
        }
        const { rows, timezone } = EventDefaultMethods.#loadRows( { url } )
        const monday = DateEngine.isoWeekMonday( { isoYear: year, week } )
        const qStartMs = DateEngine.zonedWallTimeToUtcMs( { ...monday, timeZone: timezone } )
        const nextMonday = EventDefaultMethods.#addDays( { date: monday, days: 7 } )
        const qEndMs = DateEngine.zonedWallTimeToUtcMs( { ...nextMonday, timeZone: timezone } )
        const weekdaySet = EventDefaultMethods.#normalizeWeekdays( { weekdays } )

        const matched = rows
            .filter( ( entry ) => EventDefaultMethods.#intersects( { entry, qStartMs, qEndMs } ) )
            .filter( ( entry ) => EventDefaultMethods.#matchesWeekday( { entry, weekdaySet, timezone } ) )
            .slice( 0, limit )
            .map( ( entry ) => entry.event )
        return EventDefaultMethods.#toCollection( { events: matched, timezone } )
    }


    static eventsOnWeekdays( { url, weekdays, limit = 100 } ) {
        const weekdaySet = EventDefaultMethods.#normalizeWeekdays( { weekdays } )
        if( weekdaySet === null ) {
            throw new Error( 'TIME-DATE-001: eventsOnWeekdays requires a non-empty weekdays array (monday..sunday)' )
        }
        const { rows, timezone } = EventDefaultMethods.#loadRows( { url } )
        const matched = rows
            .filter( ( entry ) => EventDefaultMethods.#matchesWeekday( { entry, weekdaySet, timezone } ) )
            .slice( 0, limit )
            .map( ( entry ) => entry.event )
        return EventDefaultMethods.#toCollection( { events: matched, timezone } )
    }


    static timeResolve( { range, calendarWeek, addInterval, weekday } ) {
        const selectors = [
            [ 'range', range ],
            [ 'calendarWeek', calendarWeek ],
            [ 'addInterval', addInterval ],
            [ 'weekday', weekday ]
        ]
        const provided = selectors.filter( ( [ , value ] ) => value !== undefined && value !== null )
        if( provided.length !== 1 ) {
            const names = provided.map( ( [ key ] ) => key )
            throw new Error( `TIME-RESOLVE-001: provide EXACTLY ONE selector of { range, calendarWeek, addInterval, weekday } (got ${provided.length}${names.length > 0 ? ': ' + names.join( ',' ) : ''})` )
        }
        const [ key, value ] = provided[ 0 ]
        if( key === 'addInterval' ) { return EventDefaultMethods.addInterval( { ...value } ) }
        if( key === 'range' ) { return EventDefaultMethods.eventsInRange( { ...value } ) }
        if( key === 'calendarWeek' ) { return EventDefaultMethods.eventsInCalendarWeek( { ...value } ) }
        return EventDefaultMethods.eventsOnWeekdays( { ...value } )
    }


    static #loadRows( { url } ) {
        const { events, bounds, timezone } = EventUrlStore.getEvents( { url } )
        const rows = events.map( ( event, idx ) => ( { event, startMs: bounds[ idx ].startMs, endMs: bounds[ idx ].endMs } ) )
        return { rows, timezone }
    }


    static #intersects( { entry, qStartMs, qEndMs } ) {
        const eEnd = entry.endMs > entry.startMs ? entry.endMs : entry.startMs + 1
        return entry.startMs < qEndMs && eEnd > qStartMs
    }


    static #normalizeWeekdays( { weekdays } ) {
        if( weekdays === undefined || weekdays === null ) { return null }
        if( !Array.isArray( weekdays ) || weekdays.length === 0 ) { return null }
        const lowered = weekdays.map( ( w ) => String( w ).toLowerCase() )
        const invalid = lowered.filter( ( w ) => !WEEKDAYS.includes( w ) )
        if( invalid.length > 0 ) {
            throw new Error( `TIME-DATE-001: invalid weekday(s) ${invalid.join( ',' )} (expected ${WEEKDAYS.join( ',' )})` )
        }
        return new Set( lowered )
    }


    static #matchesWeekday( { entry, weekdaySet, timezone } ) {
        if( weekdaySet === null ) { return true }
        const name = DateEngine.weekdayName( { utcMs: entry.startMs, timeZone: timezone } )
        return weekdaySet.has( name )
    }


    static #addDays( { date, days } ) {
        const d = new Date( Date.UTC( date.year, date.month - 1, date.day ) )
        d.setUTCDate( d.getUTCDate() + days )
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
    }


    static #toCollection( { events, timezone } ) {
        return {
            events,
            meta: { count: events.length, source: SOURCE, timezone }
        }
    }
}
