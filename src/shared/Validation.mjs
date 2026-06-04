//
// Validation — error/warning/info collector for the time add-on.
// Mirrors the shared Validation pattern of the geo-* add-ons, but with a
// TIME_* code catalog. Severity is enforced: error() only accepts ERROR codes,
// etc. report() emits a consolidated status + per-severity arrays.
//
const TIME_CODES = {
    'TIME-CFG-001': { severity: 'ERROR',   description: 'Mandatory parse config missing or not an object' },
    'TIME-CFG-002': { severity: 'ERROR',   description: 'Required config field missing (no silent default)' },
    'TIME-CFG-003': { severity: 'ERROR',   description: 'Config field has an invalid enum value' },
    'TIME-CFG-004': { severity: 'ERROR',   description: 'startTimeColumn required when timeMode=separate' },
    'TIME-CFG-005': { severity: 'ERROR',   description: 'defaultDuration must be null or { amount, unit }' },

    'TIME-URL-001': { severity: 'ERROR',   description: 'url missing, not a string, or not HTTPS' },
    'TIME-URL-002': { severity: 'ERROR',   description: 'Fetch failed (network/non-2xx) or file unparseable' },
    'TIME-URL-003': { severity: 'ERROR',   description: 'Validate-on-load: a configured column is missing in the header' },
    'TIME-URL-004': { severity: 'ERROR',   description: 'Query called for a url that was never loaded' },
    'TIME-URL-005': { severity: 'ERROR',   description: 'parseConfig missing/incomplete (no silent default)' },

    'TIME-DATE-001': { severity: 'ERROR',  description: 'A date/time value could not be parsed with the configured format' },
    'TIME-RESOLVE-001': { severity: 'ERROR', description: 'timeResolve received zero or more than one selector (never guessed)' },

    'TIME-101': { severity: 'WARNING', description: 'Row has fewer columns than header' },
    'TIME-102': { severity: 'WARNING', description: 'A date column value was empty and skipped' },

    'TIME-201': { severity: 'INFO',    description: 'Time-of-day detected (events carry instants)' },
    'TIME-202': { severity: 'INFO',    description: 'Date range detected (events carry explicit periods)' }
}


export class Validation {
    #errors
    #warnings
    #info


    constructor() {
        this.#errors = []
        this.#warnings = []
        this.#info = []
    }


    static create() {
        return new Validation()
    }


    static getCodes() {
        return { ...TIME_CODES }
    }


    static getCodeMeta( { code } ) {
        if( !TIME_CODES[ code ] ) {
            throw new Error( `Unknown TIME code: ${code}` )
        }
        return { ...TIME_CODES[ code ] }
    }


    error( code, file, message ) {
        const meta = Validation.getCodeMeta( { code } )
        if( meta.severity !== 'ERROR' ) {
            throw new Error( `Code ${code} is not an ERROR (severity: ${meta.severity})` )
        }
        this.#errors.push( { code, file, message, severity: 'ERROR' } )
    }


    warning( code, file, message ) {
        const meta = Validation.getCodeMeta( { code } )
        if( meta.severity !== 'WARNING' ) {
            throw new Error( `Code ${code} is not a WARNING (severity: ${meta.severity})` )
        }
        this.#warnings.push( { code, file, message, severity: 'WARNING' } )
    }


    info( code, file, message ) {
        const meta = Validation.getCodeMeta( { code } )
        if( meta.severity !== 'INFO' ) {
            throw new Error( `Code ${code} is not an INFO (severity: ${meta.severity})` )
        }
        this.#info.push( { code, file, message, severity: 'INFO' } )
    }


    report() {
        return {
            status: this.#errors.length === 0,
            errors: [ ...this.#errors ],
            warnings: [ ...this.#warnings ],
            info: [ ...this.#info ],
            summary: {
                errorCount: this.#errors.length,
                warningCount: this.#warnings.length,
                infoCount: this.#info.length
            }
        }
    }
}
