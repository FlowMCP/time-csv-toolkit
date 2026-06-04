import { TimeConfigValidator } from './TimeConfigValidator.mjs'
import { CsvParser } from '../../shared/CsvParser.mjs'
import { DateNormalizer } from './DateNormalizer.mjs'
import { TimeCapabilityDetector } from './TimeCapabilityDetector.mjs'


//
// EventUrlStore (Memo 106 Kap. 3.1/5/10) — URL-mode in-memory store for event
// CSVs, mirroring the geo CsvUrlStore. It fetches a COMPLETE CSV in a single
// request, validates the mandatory parse-config on load (no silent default),
// parses it with the shared RFC-4180 quote-aware CsvParser, normalizes every row
// into a canonical event object (additive ISO-8601, Zeitraum-vs-Zeitpunkt) and
// holds everything in memory keyed by url with a 24h TTL.
//
// Cache entry: { events, bounds, headers, capabilities, timezone, skipped, timestamp }.
// `bounds` is a parallel array of { startMs, endMs } for deterministic range math.
//
const _cacheByUrl = new Map()
const CACHE_TTL_MS = 86400000


export class EventUrlStore {
    static async loadFromUrl( { url, parseConfig, force = false } ) {
        const { status, messages } = EventUrlStore.#validationLoadFromUrl( { url, parseConfig } )
        if( !status ) { throw new Error( messages.join( '; ' ) ) }

        const now = Date.now()
        const cached = _cacheByUrl.get( url )
        if( !force && cached && ( now - cached.timestamp ) < CACHE_TTL_MS ) {
            return {
                url,
                capabilities: cached.capabilities,
                recordCount: cached.events.length,
                skipped: cached.skipped,
                fromCache: true
            }
        }

        const buffer = await EventUrlStore.#fetchBuffer( { url } )
        const { headers, rows } = EventUrlStore.#parseAndValidate( { buffer, url, parseConfig } )

        const normalized = rows
            .map( ( row ) => DateNormalizer.normalize( { row, parseConfig } ) )
        const usable = normalized.filter( ( entry ) => entry !== null )
        const events = usable.map( ( entry ) => entry.event )
        const bounds = usable.map( ( entry ) => entry.bounds )
        const skipped = normalized.length - usable.length
        const capabilities = TimeCapabilityDetector.detect( { events } )

        _cacheByUrl.set( url, {
            events,
            bounds,
            headers,
            capabilities,
            timezone: parseConfig.timezone,
            skipped,
            timestamp: now
        } )

        return { url, capabilities, recordCount: events.length, skipped, fromCache: false }
    }


    static getEvents( { url } ) {
        const cached = _cacheByUrl.get( url )
        if( !cached ) {
            throw new Error( `TIME-URL-004: no in-memory data for url '${url}'. Call loadFromUrl first.` )
        }
        return { events: cached.events, bounds: cached.bounds, timezone: cached.timezone }
    }


    static getCapabilities( { url } ) {
        const cached = _cacheByUrl.get( url )
        if( !cached ) {
            throw new Error( `TIME-URL-004: no in-memory data for url '${url}'. Call loadFromUrl first.` )
        }
        return { capabilities: cached.capabilities }
    }


    static isLoaded( { url } ) {
        return { loaded: _cacheByUrl.has( url ) }
    }


    static clear() {
        _cacheByUrl.clear()
    }


    static async #fetchBuffer( { url } ) {
        let response = null
        try {
            response = await fetch( url )
        } catch( e ) {
            throw new Error( `TIME-URL-002: fetch failed for '${url}': ${e.message}` )
        }
        if( !response.ok ) {
            throw new Error( `TIME-URL-002: fetch failed for '${url}': HTTP ${response.status}` )
        }
        const text = await response.text()
        return Buffer.from( text, 'utf-8' )
    }


    static #parseAndValidate( { buffer, url, parseConfig } ) {
        const parsed = CsvParser.parse( {
            buffer,
            filename: url,
            separator: parseConfig.separator
        } )
        if( !parsed.status ) {
            const detail = parsed.messages
                .map( ( m ) => `${m.code}: ${m.message}` )
                .join( '; ' )
            throw new Error( `TIME-URL-002: '${url}' is not parseable CSV — ${detail}` )
        }

        const headerSet = new Set( parsed.headers )
        const required = [ parseConfig.startColumn ]
        if( parseConfig.endColumn !== null && parseConfig.endColumn !== undefined ) {
            required.push( parseConfig.endColumn )
        }
        if( parseConfig.timeMode === 'separate' ) {
            required.push( parseConfig.startTimeColumn )
            if( parseConfig.endTimeColumn !== undefined && parseConfig.endTimeColumn !== null ) {
                required.push( parseConfig.endTimeColumn )
            }
        }
        const missing = required.filter( ( col ) => !headerSet.has( col ) )
        if( missing.length > 0 ) {
            throw new Error( `TIME-URL-003: '${url}' is missing required column(s): ${missing.join( ', ' )}` )
        }

        return { headers: parsed.headers, rows: parsed.rows }
    }


    static #validationLoadFromUrl( { url, parseConfig } ) {
        const struct = { status: false, messages: [] }
        if( url === undefined || url === null ) {
            struct.messages.push( 'TIME-URL-001: url is required' )
            return struct
        }
        if( typeof url !== 'string' ) {
            struct.messages.push( 'TIME-URL-001: url must be a string' )
            return struct
        }
        if( !url.startsWith( 'https://' ) ) {
            struct.messages.push( `TIME-URL-001: url must use HTTPS, got '${url}'` )
            return struct
        }
        if( parseConfig === undefined || parseConfig === null ) {
            struct.messages.push( 'TIME-URL-005: parseConfig is required (no silent default)' )
            return struct
        }
        const configReport = TimeConfigValidator.validate( { config: parseConfig } )
        if( !configReport.status ) {
            configReport.messages
                .forEach( ( m ) => struct.messages.push( `TIME-URL-005: ${m}` ) )
            return struct
        }
        struct.status = true
        return struct
    }
}
