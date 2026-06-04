//
// TimeConfigValidator (Memo 106 Kap. 4) — mandatory parse-config, NO silent default.
//
// The config declaratively maps the date/time columns of an event CSV. timeMode
// resolves the column ambiguity (combined | separate | none) and drives the
// Zeitraum-vs-Zeitpunkt convention (Kap. 4a). endColumn must be set EXPLICITLY —
// a literal `null` means "no own end column"; a MISSING field is an error (so the
// author cannot silently forget it). timezone is mandatory (IANA). dateFormat is
// a preset ('iso' | 'de' | 'us') or a token string (e.g. 'YYYY-MM-DD').
//
// Returns { status, messages } — never throws. Error prefixes: TIME-CFG-*.
//
const ALLOWED_SEPARATORS = [ 'comma', 'semicolon', 'tab' ]
const ALLOWED_TIME_MODES = [ 'combined', 'separate', 'none' ]
const ALLOWED_UNITS = [ 'hours', 'days', 'weeks', 'months' ]


export class TimeConfigValidator {
    static validate( { config } ) {
        const struct = { status: false, messages: [] }

        if( config === undefined || config === null || typeof config !== 'object' || Array.isArray( config ) ) {
            struct.messages.push( 'TIME-CFG-001: parseConfig is required and must be an object (no silent default)' )
            return struct
        }

        TimeConfigValidator.#checkRequiredEnum( { struct, key: 'separator', value: config.separator, allowed: ALLOWED_SEPARATORS } )
        TimeConfigValidator.#checkRequiredString( { struct, key: 'startColumn', value: config.startColumn } )
        TimeConfigValidator.#checkRequiredEnum( { struct, key: 'timeMode', value: config.timeMode, allowed: ALLOWED_TIME_MODES } )
        TimeConfigValidator.#checkRequiredString( { struct, key: 'dateFormat', value: config.dateFormat } )
        TimeConfigValidator.#checkRequiredString( { struct, key: 'timezone', value: config.timezone } )
        TimeConfigValidator.#checkEndColumn( { struct, config } )
        TimeConfigValidator.#checkSeparateTimeColumns( { struct, config } )
        TimeConfigValidator.#checkDefaultDuration( { struct, config } )

        if( struct.messages.length === 0 ) { struct.status = true }
        return struct
    }


    static #checkRequiredString( { struct, key, value } ) {
        if( value === undefined || value === null || value === '' ) {
            struct.messages.push( `TIME-CFG-002: ${key} is required (no silent default)` )
            return
        }
        if( typeof value !== 'string' ) {
            struct.messages.push( `TIME-CFG-002: ${key} must be a string` )
        }
    }


    static #checkRequiredEnum( { struct, key, value, allowed } ) {
        if( value === undefined || value === null || value === '' ) {
            struct.messages.push( `TIME-CFG-002: ${key} is required (no silent default)` )
            return
        }
        if( !allowed.includes( value ) ) {
            struct.messages.push( `TIME-CFG-003: ${key} must be one of ${allowed.join( ',' )} (got "${value}")` )
        }
    }


    static #checkEndColumn( { struct, config } ) {
        if( !Object.prototype.hasOwnProperty.call( config, 'endColumn' ) ) {
            struct.messages.push( 'TIME-CFG-002: endColumn is required — set it to null explicitly if there is no own end column (no silent default)' )
            return
        }
        const value = config.endColumn
        if( value === null ) { return }
        if( typeof value !== 'string' || value === '' ) {
            struct.messages.push( 'TIME-CFG-002: endColumn must be a non-empty string or null' )
        }
    }


    static #checkSeparateTimeColumns( { struct, config } ) {
        if( config.timeMode !== 'separate' ) { return }
        if( config.startTimeColumn === undefined || config.startTimeColumn === null || config.startTimeColumn === '' ) {
            struct.messages.push( 'TIME-CFG-004: startTimeColumn is required when timeMode=separate' )
        } else if( typeof config.startTimeColumn !== 'string' ) {
            struct.messages.push( 'TIME-CFG-004: startTimeColumn must be a string' )
        }
        if( config.endTimeColumn !== undefined && config.endTimeColumn !== null && typeof config.endTimeColumn !== 'string' ) {
            struct.messages.push( 'TIME-CFG-004: endTimeColumn must be a string or null when present' )
        }
    }


    static #checkDefaultDuration( { struct, config } ) {
        const value = config.defaultDuration
        if( value === undefined || value === null ) { return }
        if( typeof value !== 'object' || Array.isArray( value ) ) {
            struct.messages.push( 'TIME-CFG-005: defaultDuration must be null or an object { amount, unit }' )
            return
        }
        if( typeof value.amount !== 'number' || Number.isNaN( value.amount ) || value.amount <= 0 ) {
            struct.messages.push( 'TIME-CFG-005: defaultDuration.amount must be a positive number' )
        }
        if( !ALLOWED_UNITS.includes( value.unit ) ) {
            struct.messages.push( `TIME-CFG-005: defaultDuration.unit must be one of ${ALLOWED_UNITS.join( ',' )}` )
        }
    }
}
