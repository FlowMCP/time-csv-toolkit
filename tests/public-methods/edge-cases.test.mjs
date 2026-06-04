import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals'
import { EventUrlStore } from '../../src/converters/event/EventUrlStore.mjs'
import { EventDefaultMethods } from '../../src/converters/event/EventDefaultMethods.mjs'
import { FlowMcpAdapter } from '../../src/adapters/FlowMcpAdapter.mjs'
import { TimeCapabilityDetector } from '../../src/converters/event/TimeCapabilityDetector.mjs'


const URL = 'https://example.org/feed.csv'
const CSV = [
    'datum_beginn;datum_ende;titel',
    '2026-06-01;2026-06-03;Festwoche'
].join( '\n' )
const CONFIG = {
    separator: 'semicolon', startColumn: 'datum_beginn', endColumn: 'datum_ende',
    timeMode: 'none', dateFormat: 'iso', timezone: 'Europe/Berlin'
}


describe( 'FlowMcpAdapter validation branches', () => {
    test( 'executeMethod url method without url throws', () => {
        expect( () => FlowMcpAdapter.executeMethod( { method: 'eventsInRange', params: { start: '2026-01-01', end: '2026-12-31' } } ) )
            .toThrow( 'url is required' )
    } )

    test( 'getAvailableMethods with non-string url throws', () => {
        expect( () => FlowMcpAdapter.getAvailableMethods( { url: 42 } ) ).toThrow( 'url must be a string' )
    } )

    test( 'getAvailableMethods with empty url throws', () => {
        expect( () => FlowMcpAdapter.getAvailableMethods( { url: '' } ) ).toThrow( 'url must not be empty' )
    } )

    test( 'buildToolDefinitions rejects an invalid namespace', () => {
        expect( () => FlowMcpAdapter.buildToolDefinitions( { url: URL, namespace: 'Bad NS' } ) ).toThrow( 'namespace must match' )
    } )

    test( 'buildToolDefinitions rejects a missing namespace', () => {
        expect( () => FlowMcpAdapter.buildToolDefinitions( { url: URL } ) ).toThrow( 'namespace is required' )
    } )

    test( 'timeResolve via executeMethod dispatches', () => {
        const out = FlowMcpAdapter.executeMethod( { url: URL, method: 'timeResolve', params: { addInterval: { from: '2026-01-01', amount: 1, unit: 'days' } } } )
        expect( out.result ).toBe( '2026-01-02' )
    } )
} )


describe( 'EventUrlStore error + cache branches', () => {
    afterEach( () => { delete global.fetch; EventUrlStore.clear() } )

    test( 'fetch network failure surfaces TIME-URL-002', async () => {
        EventUrlStore.clear()
        global.fetch = jest.fn( async () => { throw new Error( 'ECONNREFUSED' ) } )
        await expect( EventUrlStore.loadFromUrl( { url: URL, parseConfig: CONFIG } ) ).rejects.toThrow( 'TIME-URL-002' )
    } )

    test( 'non-2xx response surfaces TIME-URL-002', async () => {
        EventUrlStore.clear()
        global.fetch = jest.fn( async () => ( { ok: false, status: 503, text: async () => '' } ) )
        await expect( EventUrlStore.loadFromUrl( { url: URL, parseConfig: CONFIG } ) ).rejects.toThrow( 'TIME-URL-002' )
    } )

    test( 'second load hits the in-memory cache (fromCache true)', async () => {
        EventUrlStore.clear()
        global.fetch = jest.fn( async () => ( { ok: true, status: 200, text: async () => CSV } ) )
        const first = await EventUrlStore.loadFromUrl( { url: URL, parseConfig: CONFIG } )
        expect( first.fromCache ).toBe( false )
        const second = await EventUrlStore.loadFromUrl( { url: URL, parseConfig: CONFIG } )
        expect( second.fromCache ).toBe( true )
        expect( global.fetch ).toHaveBeenCalledTimes( 1 )
    } )

    test( 'getCapabilities for an unloaded url throws TIME-URL-004', () => {
        EventUrlStore.clear()
        expect( () => EventUrlStore.getCapabilities( { url: 'https://nope.example/y.csv' } ) ).toThrow( 'TIME-URL-004' )
    } )

    test( 'isLoaded reflects state', async () => {
        EventUrlStore.clear()
        expect( EventUrlStore.isLoaded( { url: URL } ).loaded ).toBe( false )
        global.fetch = jest.fn( async () => ( { ok: true, status: 200, text: async () => CSV } ) )
        await EventUrlStore.loadFromUrl( { url: URL, parseConfig: CONFIG } )
        expect( EventUrlStore.isLoaded( { url: URL } ).loaded ).toBe( true )
    } )
} )


describe( 'EventDefaultMethods guard branches', () => {
    beforeEach( async () => {
        EventUrlStore.clear()
        global.fetch = jest.fn( async () => ( { ok: true, status: 200, text: async () => CSV } ) )
        await EventUrlStore.loadFromUrl( { url: URL, parseConfig: CONFIG } )
    } )
    afterEach( () => { delete global.fetch; EventUrlStore.clear() } )

    test( 'invalid weekday throws', () => {
        expect( () => EventDefaultMethods.eventsInRange( { url: URL, start: '2026-06-01', end: '2026-06-30', weekdays: [ 'funday' ] } ) )
            .toThrow( 'invalid weekday' )
    } )

    test( 'eventsOnWeekdays with empty array throws', () => {
        expect( () => EventDefaultMethods.eventsOnWeekdays( { url: URL, weekdays: [] } ) ).toThrow( 'TIME-DATE-001' )
    } )

    test( 'eventsInCalendarWeek rejects an out-of-range week', () => {
        expect( () => EventDefaultMethods.eventsInCalendarWeek( { url: URL, year: 2026, week: 54 } ) ).toThrow( 'TIME-DATE-001' )
    } )

    test( 'limit caps the result size', () => {
        const out = EventDefaultMethods.eventsInRange( { url: URL, start: '2026-06-01', end: '2026-06-30', limit: 0 } )
        expect( out.meta.count ).toBe( 0 )
    } )

    test( 'getAllMethods + getMethodByName + unknown', () => {
        expect( EventDefaultMethods.getAllMethods().length ).toBeGreaterThanOrEqual( 4 )
        expect( EventDefaultMethods.getMethodByName( { name: 'addInterval' } ).name ).toBe( 'addInterval' )
        expect( () => EventDefaultMethods.getMethodByName( { name: 'nope' } ) ).toThrow( 'Unknown method' )
    } )
} )


describe( 'TimeCapabilityDetector', () => {
    test( 'empty events -> all false', () => {
        expect( TimeCapabilityDetector.detect( { events: [] } ) ).toEqual( { temporalQuery: false, hasTimeOfDay: false, hasRange: false } )
    } )

    test( 'non-array input is tolerated', () => {
        expect( TimeCapabilityDetector.detect( { events: undefined } ).temporalQuery ).toBe( false )
    } )

    test( 'detects range when an event spans distinct start/end', () => {
        const events = [ { kind: 'period', start: '2026-06-01', end: '2026-06-03', allDay: true } ]
        expect( TimeCapabilityDetector.detect( { events } ).hasRange ).toBe( true )
    } )
} )
