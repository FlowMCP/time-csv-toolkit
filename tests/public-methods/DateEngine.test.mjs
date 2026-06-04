import { describe, test, expect } from '@jest/globals'
import { DateEngine } from '../../src/converters/event/DateEngine.mjs'


describe( 'DateEngine.parseDateParts', () => {
    test( 'iso preset', () => {
        expect( DateEngine.parseDateParts( { value: '2026-01-30', dateFormat: 'iso' } ) ).toEqual( { year: 2026, month: 1, day: 30 } )
    } )

    test( 'de preset', () => {
        expect( DateEngine.parseDateParts( { value: '04.06.2026', dateFormat: 'de' } ) ).toEqual( { year: 2026, month: 6, day: 4 } )
    } )

    test( 'us preset', () => {
        expect( DateEngine.parseDateParts( { value: '06/04/2026', dateFormat: 'us' } ) ).toEqual( { year: 2026, month: 6, day: 4 } )
    } )

    test( 'token format YYYY/MM/DD', () => {
        expect( DateEngine.parseDateParts( { value: '2026/12/01', dateFormat: 'YYYY/MM/DD' } ) ).toEqual( { year: 2026, month: 12, day: 1 } )
    } )

    test( 'iso preset extracts date from a combined datetime string', () => {
        expect( DateEngine.parseDateParts( { value: '2026-01-30 10:00', dateFormat: 'iso' } ) ).toEqual( { year: 2026, month: 1, day: 30 } )
    } )

    test( 'empty value throws TIME-DATE-001', () => {
        expect( () => DateEngine.parseDateParts( { value: '', dateFormat: 'iso' } ) ).toThrow( 'TIME-DATE-001' )
    } )

    test( 'unparseable value throws TIME-DATE-001', () => {
        expect( () => DateEngine.parseDateParts( { value: 'not-a-date', dateFormat: 'iso' } ) ).toThrow( 'TIME-DATE-001' )
    } )
} )


describe( 'DateEngine.parseTimeParts', () => {
    test( 'HH:MM', () => {
        expect( DateEngine.parseTimeParts( { value: '10:00' } ) ).toEqual( { hour: 10, minute: 0, second: 0 } )
    } )
    test( 'HH:MM:SS', () => {
        expect( DateEngine.parseTimeParts( { value: '23:59:59' } ) ).toEqual( { hour: 23, minute: 59, second: 59 } )
    } )
    test( 'no time returns null', () => {
        expect( DateEngine.parseTimeParts( { value: 'morgens' } ) ).toBe( null )
    } )
    test( 'invalid hour returns null', () => {
        expect( DateEngine.parseTimeParts( { value: '25:00' } ) ).toBe( null )
    } )
} )


describe( 'DateEngine.addInterval (deterministic, unit explicit)', () => {
    test( '+3 days on a date-only value crosses month boundary', () => {
        expect( DateEngine.addInterval( { from: '2026-01-30', amount: 3, unit: 'days' } ) ).toBe( '2026-02-02' )
    } )
    test( '+1 month on Jan 31 -> Mar 3 (native UTC rollover, deterministic)', () => {
        expect( DateEngine.addInterval( { from: '2026-01-31', amount: 1, unit: 'months' } ) ).toBe( '2026-03-03' )
    } )
    test( '+24 hours on a date-only midnight is NOT necessarily +1 calendar day label but a full instant', () => {
        const out = DateEngine.addInterval( { from: '2026-01-30', amount: 24, unit: 'hours' } )
        expect( out ).toBe( '2026-01-31T00:00:00Z' )
    } )
    test( '+2 weeks', () => {
        expect( DateEngine.addInterval( { from: '2026-01-01', amount: 2, unit: 'weeks' } ) ).toBe( '2026-01-15' )
    } )
    test( 'leap year: +1 day on 2024-02-28 -> 2024-02-29', () => {
        expect( DateEngine.addInterval( { from: '2024-02-28', amount: 1, unit: 'days' } ) ).toBe( '2024-02-29' )
    } )
    test( 'unknown unit throws', () => {
        expect( () => DateEngine.addInterval( { from: '2026-01-01', amount: 1, unit: 'fortnights' } ) ).toThrow( 'TIME-DATE-001' )
    } )
} )


describe( 'DateEngine timezone + ISO-8601', () => {
    test( 'zonedWallTimeToUtcMs + toIsoInstant round-trip (Berlin winter, +01:00)', () => {
        const utcMs = DateEngine.zonedWallTimeToUtcMs( { year: 2026, month: 1, day: 30, hour: 10, minute: 0, second: 0, timeZone: 'Europe/Berlin' } )
        expect( DateEngine.toIsoInstant( { utcMs, timeZone: 'Europe/Berlin' } ) ).toBe( '2026-01-30T10:00:00+01:00' )
    } )
    test( 'Berlin summer DST gives +02:00', () => {
        const utcMs = DateEngine.zonedWallTimeToUtcMs( { year: 2026, month: 7, day: 1, hour: 14, minute: 30, second: 0, timeZone: 'Europe/Berlin' } )
        expect( DateEngine.toIsoInstant( { utcMs, timeZone: 'Europe/Berlin' } ) ).toBe( '2026-07-01T14:30:00+02:00' )
    } )
    test( 'toIsoDate pads correctly', () => {
        expect( DateEngine.toIsoDate( { year: 2026, month: 3, day: 5 } ) ).toBe( '2026-03-05' )
    } )
} )


describe( 'DateEngine ISO-8601 calendar week', () => {
    test( '2026-01-01 is in ISO week 1 of 2026', () => {
        expect( DateEngine.isoWeekOf( { year: 2026, month: 1, day: 1 } ) ).toEqual( { year: 2026, week: 1 } )
    } )
    test( '2021-01-01 belongs to ISO week 53 of 2020', () => {
        expect( DateEngine.isoWeekOf( { year: 2021, month: 1, day: 1 } ) ).toEqual( { year: 2020, week: 53 } )
    } )
    test( 'isoWeekMonday of 2026-W23 is Monday 2026-06-01', () => {
        expect( DateEngine.isoWeekMonday( { isoYear: 2026, week: 23 } ) ).toEqual( { year: 2026, month: 6, day: 1 } )
    } )
    test( 'round-trip: Monday of a week is in that week', () => {
        const monday = DateEngine.isoWeekMonday( { isoYear: 2026, week: 10 } )
        expect( DateEngine.isoWeekOf( monday ) ).toEqual( { year: 2026, week: 10 } )
    } )
} )


describe( 'DateEngine.weekdayName', () => {
    test( '2026-06-01 is a monday in Berlin', () => {
        const utcMs = DateEngine.zonedWallTimeToUtcMs( { year: 2026, month: 6, day: 1, hour: 12, minute: 0, second: 0, timeZone: 'Europe/Berlin' } )
        expect( DateEngine.weekdayName( { utcMs, timeZone: 'Europe/Berlin' } ) ).toBe( 'monday' )
    } )
} )
