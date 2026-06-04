import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals'
import { EventUrlStore } from '../../src/converters/event/EventUrlStore.mjs'
import { EventDefaultMethods } from '../../src/converters/event/EventDefaultMethods.mjs'
import { FlowMcpAdapter } from '../../src/adapters/FlowMcpAdapter.mjs'


const DATE_ONLY_URL = 'https://example.org/bildungszeit.csv'
const SEPARATE_URL = 'https://example.org/versammlungen.csv'

const DATE_ONLY_CSV = [
    'datum_beginn;datum_ende;titel',
    '2026-06-01;2026-06-01;Montagskurs',
    '2026-06-02;2026-06-02;Dienstagskurs',
    '2026-06-08;2026-06-08;NaechsteWoche',
    ';;LeeresDatum'
].join( '\n' )

const SEPARATE_CSV = [
    'datum;von;bis;thema',
    '04.06.2026;10:00;11:00;Demo A',
    '05.06.2026;14:00;15:00;Demo B'
].join( '\n' )

const DATE_ONLY_CONFIG = {
    separator: 'semicolon', startColumn: 'datum_beginn', endColumn: 'datum_ende',
    timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
}
const SEPARATE_CONFIG = {
    separator: 'semicolon', startColumn: 'datum', endColumn: null,
    timeMode: 'separate', startTimeColumn: 'von', endTimeColumn: 'bis',
    dateFormat: 'de', timezone: 'Europe/Berlin'
}


const csvFor = ( url ) => {
    if( url === DATE_ONLY_URL ) { return DATE_ONLY_CSV }
    if( url === SEPARATE_URL ) { return SEPARATE_CSV }
    return ''
}


describe( 'EventUrlStore + EventDefaultMethods + FlowMcpAdapter', () => {
    beforeEach( () => {
        EventUrlStore.clear()
        global.fetch = jest.fn( async ( url ) => ( { ok: true, status: 200, text: async () => csvFor( url ) } ) )
    } )

    afterEach( () => {
        delete global.fetch
    } )


    test( 'loadFromUrl normalizes events and skips empty-date rows', async () => {
        const res = await EventUrlStore.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        expect( res.recordCount ).toBe( 3 )
        expect( res.skipped ).toBe( 1 )
        expect( res.capabilities.temporalQuery ).toBe( true )
        expect( res.capabilities.hasTimeOfDay ).toBe( false )
    } )


    test( 'loadFromUrl rejects a missing required column (TIME-URL-003)', async () => {
        await expect(
            EventUrlStore.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: { ...DATE_ONLY_CONFIG, startColumn: 'nope' } } )
        ).rejects.toThrow( 'TIME-URL-003' )
    } )


    test( 'loadFromUrl rejects a non-HTTPS url (TIME-URL-001)', async () => {
        await expect(
            EventUrlStore.loadFromUrl( { url: 'http://insecure.example/x.csv', parseConfig: DATE_ONLY_CONFIG } )
        ).rejects.toThrow( 'TIME-URL-001' )
    } )


    test( 'querying a never-loaded url throws TIME-URL-004', () => {
        expect( () => EventDefaultMethods.eventsInRange( { url: 'https://nope.example/x.csv', start: '2026-01-01', end: '2026-12-31' } ) )
            .toThrow( 'TIME-URL-004' )
    } )


    test( 'eventsInRange returns only events intersecting [start,end]', async () => {
        await EventUrlStore.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        const out = EventDefaultMethods.eventsInRange( { url: DATE_ONLY_URL, start: '2026-06-01', end: '2026-06-03' } )
        expect( out.meta.count ).toBe( 2 )
        const titles = out.events.map( ( e ) => e.raw.titel )
        expect( titles ).toEqual( [ 'Montagskurs', 'Dienstagskurs' ] )
        expect( out.meta.source ).toBe( 'time-csv' )
    } )


    test( 'eventsInRange weekday filter keeps only mondays', async () => {
        await EventUrlStore.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        const out = EventDefaultMethods.eventsInRange( { url: DATE_ONLY_URL, start: '2026-06-01', end: '2026-06-30', weekdays: [ 'monday' ] } )
        const titles = out.events.map( ( e ) => e.raw.titel )
        expect( titles ).toEqual( [ 'Montagskurs', 'NaechsteWoche' ] )
    } )


    test( 'eventsInCalendarWeek (ISO-8601) — W23/2026 excludes the next-week monday', async () => {
        await EventUrlStore.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        const out = EventDefaultMethods.eventsInCalendarWeek( { url: DATE_ONLY_URL, year: 2026, week: 23 } )
        const titles = out.events.map( ( e ) => e.raw.titel )
        expect( titles ).toEqual( [ 'Montagskurs', 'Dienstagskurs' ] )
    } )


    test( 'eventsOnWeekdays filters the full loaded set', async () => {
        await EventUrlStore.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        const out = EventDefaultMethods.eventsOnWeekdays( { url: DATE_ONLY_URL, weekdays: [ 'tuesday' ] } )
        expect( out.events.map( ( e ) => e.raw.titel ) ).toEqual( [ 'Dienstagskurs' ] )
    } )


    test( 'separate-time feed yields instants with capability hasTimeOfDay', async () => {
        const res = await EventUrlStore.loadFromUrl( { url: SEPARATE_URL, parseConfig: SEPARATE_CONFIG } )
        expect( res.capabilities.hasTimeOfDay ).toBe( true )
        const out = EventDefaultMethods.eventsInRange( { url: SEPARATE_URL, start: '2026-06-04', end: '2026-06-04' } )
        expect( out.meta.count ).toBe( 1 )
        expect( out.events[ 0 ].kind ).toBe( 'instant' )
        expect( out.events[ 0 ].start ).toBe( '2026-06-04T10:00:00+02:00' )
    } )
} )


describe( 'EventDefaultMethods.addInterval + timeResolve', () => {
    test( 'addInterval is pure (no url) and deterministic', () => {
        expect( EventDefaultMethods.addInterval( { from: '2026-01-30', amount: 3, unit: 'days' } ).result ).toBe( '2026-02-02' )
    } )

    test( 'timeResolve dispatches addInterval', () => {
        const out = EventDefaultMethods.timeResolve( { addInterval: { from: '2026-01-30', amount: 3, unit: 'days' } } )
        expect( out.result ).toBe( '2026-02-02' )
    } )

    test( 'timeResolve with ZERO selectors throws TIME-RESOLVE-001', () => {
        expect( () => EventDefaultMethods.timeResolve( {} ) ).toThrow( 'TIME-RESOLVE-001' )
    } )

    test( 'timeResolve with TWO selectors throws TIME-RESOLVE-001 (never guessed)', () => {
        expect( () => EventDefaultMethods.timeResolve( {
            addInterval: { amount: 1, unit: 'days' },
            calendarWeek: { url: 'x', year: 2026, week: 1 }
        } ) ).toThrow( 'TIME-RESOLVE-001' )
    } )
} )


describe( 'FlowMcpAdapter', () => {
    beforeEach( () => {
        EventUrlStore.clear()
        global.fetch = jest.fn( async ( url ) => ( { ok: true, status: 200, text: async () => csvFor( url ) } ) )
    } )
    afterEach( () => { delete global.fetch } )


    test( 'loadFromUrl + buildToolDefinitions emits namespaced tools', async () => {
        await FlowMcpAdapter.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        const { tools } = FlowMcpAdapter.buildToolDefinitions( { url: DATE_ONLY_URL, namespace: 'kurse' } )
        const names = tools.map( ( t ) => t.name )
        expect( names ).toContain( 'kurse.eventsInRange' )
        expect( names ).toContain( 'kurse.eventsInCalendarWeek' )
        expect( names ).toContain( 'kurse.addInterval' )
    } )


    test( 'executeMethod routes a pure addInterval without needing a url', () => {
        const out = FlowMcpAdapter.executeMethod( { method: 'addInterval', params: { from: '2026-01-01', amount: 2, unit: 'weeks' } } )
        expect( out.result ).toBe( '2026-01-15' )
    } )


    test( 'executeMethod routes eventsInRange by url', async () => {
        await FlowMcpAdapter.loadFromUrl( { url: DATE_ONLY_URL, parseConfig: DATE_ONLY_CONFIG } )
        const out = FlowMcpAdapter.executeMethod( { url: DATE_ONLY_URL, method: 'eventsInRange', params: { start: '2026-06-01', end: '2026-06-03' } } )
        expect( out.meta.count ).toBe( 2 )
    } )


    test( 'executeMethod rejects an unknown method', () => {
        expect( () => FlowMcpAdapter.executeMethod( { url: DATE_ONLY_URL, method: 'dropTable', params: {} } ) ).toThrow( 'Unknown method' )
    } )
} )
