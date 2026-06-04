import { EventUrlStore } from '../converters/event/EventUrlStore.mjs'
import { EventDefaultMethods } from '../converters/event/EventDefaultMethods.mjs'


//
// FlowMcpAdapter (Memo 106 Kap. 3.1) — consumer API for FlowMCP-CLI, identical in
// shape to the geo csv-tsv adapter. (1) loadFromUrl fetches+parses+validates+
// normalizes in-memory with a MANDATORY parseConfig (no silent default), (2)
// buildToolDefinitions derives auto-tools from the in-memory capabilities, (3) at
// runtime executeMethod calls the EventDefaultMethods directly (keyed by url).
//
// addInterval is a pure calculator (no capability requirement, no url needed);
// the event-querying methods require a previously loaded url.
//
const PURE_METHODS = [ 'addInterval' ]
const URL_METHODS = [ 'eventsInRange', 'eventsInCalendarWeek', 'eventsOnWeekdays', 'timeResolve' ]


export class FlowMcpAdapter {
    static async loadFromUrl( { url, parseConfig } ) {
        const { status, messages } = FlowMcpAdapter.#validationUrl( { url } )
        if( !status ) { throw new Error( messages.join( '; ' ) ) }

        const { capabilities, recordCount, skipped, fromCache } = await EventUrlStore.loadFromUrl( { url, parseConfig } )
        return { loaded: true, url, capabilities, recordCount, skipped, fromCache }
    }


    static executeMethod( { url, method, params = {} } ) {
        const fn = EventDefaultMethods[ method ]
        const known = [ ...PURE_METHODS, ...URL_METHODS ]
        if( !known.includes( method ) || typeof fn !== 'function' ) {
            throw new Error( `Unknown method: ${method}` )
        }
        if( PURE_METHODS.includes( method ) ) {
            return fn( { ...params } )
        }
        const { status, messages } = FlowMcpAdapter.#validationUrl( { url } )
        if( !status ) { throw new Error( messages.join( '; ' ) ) }
        if( method === 'timeResolve' ) {
            return fn( { ...params } )
        }
        return fn( { url, ...params } )
    }


    static getAvailableMethods( { url } ) {
        const { status, messages } = FlowMcpAdapter.#validationUrl( { url } )
        if( !status ) { throw new Error( messages.join( '; ' ) ) }

        const { capabilities } = EventUrlStore.getCapabilities( { url } )
        const methods = EventDefaultMethods.getMethodsForCapabilities( { capabilities } )
        return { methods, capabilities }
    }


    static buildToolDefinitions( { url, namespace } ) {
        const { status, messages } = FlowMcpAdapter.#validationBuildToolDefinitions( { url, namespace } )
        if( !status ) { throw new Error( messages.join( '; ' ) ) }

        const { methods } = FlowMcpAdapter.getAvailableMethods( { url } )

        const tools = methods
            .map( ( method ) => {
                const properties = {}
                const required = []
                Object
                    .entries( method.params )
                    .forEach( ( [ paramName, paramDef ] ) => {
                        properties[ paramName ] = {
                            type: paramDef.type,
                            description: paramDef.description || ''
                        }
                        if( paramDef.required === true ) {
                            required.push( paramName )
                        }
                    } )
                return {
                    name: `${namespace}.${method.name}`,
                    description: `Time default method: ${method.name}`,
                    inputSchema: { type: 'object', properties, required },
                    outputSchema: method.outputSchema,
                    requiresCapabilities: method.requiresCapabilities,
                    method: method.name
                }
            } )
        return { tools }
    }


    static #validationUrl( { url } ) {
        const struct = { status: false, messages: [] }
        if( url === undefined || url === null ) {
            struct.messages.push( 'url is required' )
            return struct
        }
        if( typeof url !== 'string' ) {
            struct.messages.push( 'url must be a string' )
            return struct
        }
        if( url.length === 0 ) {
            struct.messages.push( 'url must not be empty' )
            return struct
        }
        struct.status = true
        return struct
    }


    static #validationBuildToolDefinitions( { url, namespace } ) {
        const struct = { status: false, messages: [] }
        const fields = [
            [ 'url',       url,       'string', null ],
            [ 'namespace', namespace, 'string', /^[a-z][a-z0-9-]*$/ ]
        ]
        fields
            .forEach( ( [ key, value, type, pattern ] ) => {
                if( value === undefined || value === null ) {
                    struct.messages.push( `${key} is required` )
                    return
                }
                if( typeof value !== type ) {
                    struct.messages.push( `${key} must be a ${type}` )
                    return
                }
                if( value.length === 0 ) {
                    struct.messages.push( `${key} must not be empty` )
                    return
                }
                if( pattern && !pattern.test( value ) ) {
                    struct.messages.push( `${key} must match ${pattern}` )
                }
            } )
        if( struct.messages.length === 0 ) { struct.status = true }
        return struct
    }
}
