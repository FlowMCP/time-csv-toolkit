import { describe, test, expect } from '@jest/globals'
import { DateNormalizer } from '../../src/converters/event/DateNormalizer.mjs'


describe( 'DateNormalizer — Zeitraum-vs-Zeitpunkt convention (Kap. 4a)', () => {
    test( 'date WITHOUT time -> period, allDay, 24h span (Bildungszeit, date-only)', () => {
        const config = {
            separator: 'semicolon', startColumn: 'datum_beginn', endColumn: null,
            timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
        }
        const { event, bounds } = DateNormalizer.normalize( { row: { datum_beginn: '2026-01-30', titel: 'Kurs' }, parseConfig: config } )
        expect( event.kind ).toBe( 'period' )
        expect( event.allDay ).toBe( true )
        expect( event.start ).toBe( '2026-01-30' )
        expect( event.end ).toBe( '2026-01-30' )
        // 24h span: end-of-period minus start-of-period = 86400000 ms (Berlin winter, no DST shift)
        expect( bounds.endMs - bounds.startMs ).toBe( 86400000 )
    } )


    test( 'date WITH separate time -> instant, end=null (Polizei-Versammlungen)', () => {
        const config = {
            separator: 'semicolon', startColumn: 'datum', endColumn: null,
            timeMode: 'separate', startTimeColumn: 'von', endTimeColumn: 'bis',
            dateFormat: 'de', timezone: 'Europe/Berlin'
        }
        const row = { datum: '04.06.2026', von: '10:00', bis: '11:00', thema: 'Demo' }
        const { event } = DateNormalizer.normalize( { row, parseConfig: config } )
        // start has a time -> instant unless an end column provides a range; endColumn is null here
        expect( event.kind ).toBe( 'instant' )
        expect( event.allDay ).toBe( false )
        expect( event.start ).toBe( '2026-06-04T10:00:00+02:00' )
        expect( event.end ).toBe( null )
    } )


    test( 'explicit start+end date columns -> explicit period (Volksfeste range)', () => {
        const config = {
            separator: 'semicolon', startColumn: 'von', endColumn: 'bis',
            timeMode: 'none', dateFormat: 'de', timezone: 'Europe/Berlin'
        }
        const row = { von: '01.07.2026', bis: '03.07.2026', name: 'Sommerfest', zeit: '14-22 Uhr' }
        const { event, bounds } = DateNormalizer.normalize( { row, parseConfig: config } )
        expect( event.kind ).toBe( 'period' )
        expect( event.allDay ).toBe( true )
        expect( event.start ).toBe( '2026-07-01' )
        expect( event.end ).toBe( '2026-07-03' )
        // inclusive 3-day range -> exclusive end is 2026-07-04 00:00, so 3 days span (summer DST: still 3*86400000)
        expect( bounds.endMs - bounds.startMs ).toBe( 3 * 86400000 )
    } )
} )


describe( 'DateNormalizer — additive ISO-8601 (Kap. 5/8)', () => {
    test( 'original column is NEVER overwritten; <col>_ISO8601 added in derived', () => {
        const config = {
            separator: 'semicolon', startColumn: 'datum_beginn', endColumn: 'datum_ende',
            timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
        }
        const row = { datum_beginn: '2026-01-30', datum_ende: '2026-02-01', titel: 'Kurs' }
        const { event } = DateNormalizer.normalize( { row, parseConfig: config } )
        // raw is untouched
        expect( event.raw.datum_beginn ).toBe( '2026-01-30' )
        expect( event.raw.datum_ende ).toBe( '2026-02-01' )
        expect( event.raw.titel ).toBe( 'Kurs' )
        // additive ISO columns present
        expect( event.derived.datum_beginn_ISO8601 ).toBe( '2026-01-30' )
        expect( event.derived.datum_ende_ISO8601 ).toBe( '2026-02-01' )
    } )


    test( 'non-date columns stay only in raw (passthrough)', () => {
        const config = {
            separator: 'semicolon', startColumn: 'datum_beginn', endColumn: null,
            timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
        }
        const { event } = DateNormalizer.normalize( { row: { datum_beginn: '2026-01-30', ort: 'Berlin' }, parseConfig: config } )
        expect( event.raw.ort ).toBe( 'Berlin' )
        expect( event.derived.ort_ISO8601 ).toBeUndefined()
    } )


    test( 'meta carries timezone and ISO calendar week', () => {
        const config = {
            separator: 'semicolon', startColumn: 'd', endColumn: null,
            timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
        }
        const { event } = DateNormalizer.normalize( { row: { d: '2026-06-04' }, parseConfig: config } )
        expect( event.meta.timezone ).toBe( 'Europe/Berlin' )
        expect( event.meta.calendarWeek ).toBe( '2026-W23' )
        expect( event.meta.source ).toBe( 'time-csv' )
    } )
} )


describe( 'DateNormalizer — skips', () => {
    test( 'empty start date returns null (skipped)', () => {
        const config = {
            separator: 'semicolon', startColumn: 'd', endColumn: null,
            timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
        }
        expect( DateNormalizer.normalize( { row: { d: '' }, parseConfig: config } ) ).toBe( null )
    } )

    test( 'unparseable start date returns null (skipped, not thrown)', () => {
        const config = {
            separator: 'semicolon', startColumn: 'd', endColumn: null,
            timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
        }
        expect( DateNormalizer.normalize( { row: { d: 'irgendwann' }, parseConfig: config } ) ).toBe( null )
    } )
} )
