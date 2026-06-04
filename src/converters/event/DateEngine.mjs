//
// DateEngine (Memo 106 Kap. 9) — native-first, NO external date library.
//
// Order per memo: native (Date/Intl) → self-written → moment (not used here).
// dayjs/luxon are excluded. Everything below is native + self-written:
//
//   - parseDateParts  : a self-written format parser (preset 'iso'|'de'|'us' or a
//                       YYYY/MM/DD token string). Native `Date` does NOT parse
//                       'DD.MM.YYYY' reliably, so we parse the fields ourselves.
//   - parseTimeParts  : extracts HH:MM(:SS) from a value (combined or separate).
//   - zonedWallTimeToUtcMs : converts a wall-clock time in an IANA timezone to a
//                       UTC instant, DST-correct, via a two-pass Intl offset probe.
//   - toIsoInstant / toIsoDate : ISO-8601 output (additive standard, Kap. 8).
//   - addInterval     : deterministic arithmetic. Unit is EXPLICIT (Tag ≠ 24h):
//                       hours add ms; days/weeks/months use UTC calendar fields.
//   - isoWeekOf / isoWeekMonday : ISO-8601 calendar week (Monday start, week 1 =
//                       the week with the first Thursday). Pure UTC math.
//
const PRESET_PATTERNS = {
    iso: { regex: /^(\d{4})-(\d{1,2})-(\d{1,2})/, order: [ 'year', 'month', 'day' ] },
    de:  { regex: /^(\d{1,2})\.(\d{1,2})\.(\d{4})/, order: [ 'day', 'month', 'year' ] },
    us:  { regex: /^(\d{1,2})\/(\d{1,2})\/(\d{4})/, order: [ 'month', 'day', 'year' ] }
}


export class DateEngine {
    static parseDateParts( { value, dateFormat } ) {
        if( value === undefined || value === null || String( value ).trim() === '' ) {
            throw new Error( `TIME-DATE-001: empty date value (format '${dateFormat}')` )
        }
        const text = String( value ).trim()
        const preset = PRESET_PATTERNS[ dateFormat ]
        const matcher = preset !== undefined ? preset : DateEngine.#tokenMatcher( { dateFormat } )
        const match = text.match( matcher.regex )
        if( match === null ) {
            throw new Error( `TIME-DATE-001: cannot parse date "${text}" with format "${dateFormat}"` )
        }
        const out = {}
        matcher.order
            .forEach( ( field, idx ) => {
                out[ field ] = parseInt( match[ idx + 1 ], 10 )
            } )
        DateEngine.#assertValidDate( { parts: out, text } )
        return { year: out.year, month: out.month, day: out.day }
    }


    static parseTimeParts( { value } ) {
        if( value === undefined || value === null ) { return null }
        const match = String( value ).match( /(\d{1,2}):(\d{2})(?::(\d{2}))?/ )
        if( match === null ) { return null }
        const hour = parseInt( match[ 1 ], 10 )
        const minute = parseInt( match[ 2 ], 10 )
        const second = match[ 3 ] !== undefined ? parseInt( match[ 3 ], 10 ) : 0
        if( hour > 23 || minute > 59 || second > 59 ) { return null }
        return { hour, minute, second }
    }


    static toIsoDate( { year, month, day } ) {
        return `${DateEngine.#pad( year, 4 )}-${DateEngine.#pad( month, 2 )}-${DateEngine.#pad( day, 2 )}`
    }


    static toIsoInstant( { utcMs, timeZone } ) {
        const parts = DateEngine.#localParts( { utcMs, timeZone } )
        const offsetMin = DateEngine.#offsetMinutes( { utcMs, timeZone } )
        const sign = offsetMin >= 0 ? '+' : '-'
        const abs = Math.abs( offsetMin )
        const offset = `${sign}${DateEngine.#pad( Math.floor( abs / 60 ), 2 )}:${DateEngine.#pad( abs % 60, 2 )}`
        return `${DateEngine.#pad( parts.year, 4 )}-${DateEngine.#pad( parts.month, 2 )}-${DateEngine.#pad( parts.day, 2 )}` +
            `T${DateEngine.#pad( parts.hour, 2 )}:${DateEngine.#pad( parts.minute, 2 )}:${DateEngine.#pad( parts.second, 2 )}${offset}`
    }


    static zonedWallTimeToUtcMs( { year, month, day, hour = 0, minute = 0, second = 0, timeZone } ) {
        const wallAsUtc = Date.UTC( year, month - 1, day, hour, minute, second )
        const firstOffset = DateEngine.#offsetMinutes( { utcMs: wallAsUtc, timeZone } )
        const firstGuess = wallAsUtc - ( firstOffset * 60000 )
        const secondOffset = DateEngine.#offsetMinutes( { utcMs: firstGuess, timeZone } )
        return wallAsUtc - ( secondOffset * 60000 )
    }


    static addInterval( { from, amount, unit } ) {
        const known = [ 'hours', 'days', 'weeks', 'months' ]
        if( !known.includes( unit ) ) {
            throw new Error( `TIME-DATE-001: unknown unit "${unit}" (expected ${known.join( ',' )})` )
        }
        if( typeof amount !== 'number' || Number.isNaN( amount ) ) {
            throw new Error( 'TIME-DATE-001: amount must be a number' )
        }
        const isNow = from === undefined || from === null || from === 'now'
        const dateOnly = !isNow && /^\d{4}-\d{2}-\d{2}$/.test( String( from ).trim() )
        const base = isNow ? new Date() : new Date( String( from ) )
        if( Number.isNaN( base.getTime() ) ) {
            throw new Error( `TIME-DATE-001: cannot parse 'from' value "${from}"` )
        }
        const result = new Date( base.getTime() )
        if( unit === 'hours' ) { result.setUTCHours( result.getUTCHours() + amount ) }
        if( unit === 'days' ) { result.setUTCDate( result.getUTCDate() + amount ) }
        if( unit === 'weeks' ) { result.setUTCDate( result.getUTCDate() + ( amount * 7 ) ) }
        if( unit === 'months' ) { result.setUTCMonth( result.getUTCMonth() + amount ) }

        if( dateOnly && unit !== 'hours' ) {
            return DateEngine.toIsoDate( { year: result.getUTCFullYear(), month: result.getUTCMonth() + 1, day: result.getUTCDate() } )
        }
        return result.toISOString().replace( /\.\d{3}Z$/, 'Z' )
    }


    static isoWeekOf( { year, month, day } ) {
        const date = new Date( Date.UTC( year, month - 1, day ) )
        const dayNum = ( date.getUTCDay() + 6 ) % 7
        date.setUTCDate( date.getUTCDate() - dayNum + 3 )
        const isoYear = date.getUTCFullYear()
        const firstThursday = new Date( Date.UTC( isoYear, 0, 4 ) )
        const firstThursdayDayNum = ( firstThursday.getUTCDay() + 6 ) % 7
        firstThursday.setUTCDate( firstThursday.getUTCDate() - firstThursdayDayNum + 3 )
        const week = 1 + Math.round( ( date.getTime() - firstThursday.getTime() ) / ( 7 * 86400000 ) )
        return { year: isoYear, week }
    }


    static isoWeekMonday( { isoYear, week } ) {
        const jan4 = new Date( Date.UTC( isoYear, 0, 4 ) )
        const jan4DayNum = ( jan4.getUTCDay() + 6 ) % 7
        const week1Monday = new Date( jan4.getTime() )
        week1Monday.setUTCDate( jan4.getUTCDate() - jan4DayNum )
        const monday = new Date( week1Monday.getTime() )
        monday.setUTCDate( week1Monday.getUTCDate() + ( ( week - 1 ) * 7 ) )
        return { year: monday.getUTCFullYear(), month: monday.getUTCMonth() + 1, day: monday.getUTCDate() }
    }


    static nextDay( { year, month, day } ) {
        const date = new Date( Date.UTC( year, month - 1, day ) )
        date.setUTCDate( date.getUTCDate() + 1 )
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
    }


    static weekdayName( { utcMs, timeZone } ) {
        const dtf = new Intl.DateTimeFormat( 'en-US', { timeZone, weekday: 'long' } )
        return dtf.format( new Date( utcMs ) ).toLowerCase()
    }


    static #tokenMatcher( { dateFormat } ) {
        const order = []
        let regexStr = '^'
        const tokens = String( dateFormat ).match( /YYYY|MM|DD|./g ) || []
        tokens
            .forEach( ( token ) => {
                if( token === 'YYYY' ) { regexStr += '(\\d{4})'; order.push( 'year' ); return }
                if( token === 'MM' ) { regexStr += '(\\d{1,2})'; order.push( 'month' ); return }
                if( token === 'DD' ) { regexStr += '(\\d{1,2})'; order.push( 'day' ); return }
                regexStr += token.replace( /[.*+?^${}()|[\]\\]/g, '\\$&' )
            } )
        if( !order.includes( 'year' ) || !order.includes( 'month' ) || !order.includes( 'day' ) ) {
            throw new Error( `TIME-DATE-001: dateFormat token "${dateFormat}" must contain YYYY, MM and DD` )
        }
        return { regex: new RegExp( regexStr ), order }
    }


    static #assertValidDate( { parts, text } ) {
        if( parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > 31 ) {
            throw new Error( `TIME-DATE-001: out-of-range date "${text}" (month ${parts.month}, day ${parts.day})` )
        }
    }


    static #localParts( { utcMs, timeZone } ) {
        const dtf = new Intl.DateTimeFormat( 'en-US', {
            timeZone,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        } )
        const parts = dtf.formatToParts( new Date( utcMs ) )
        const get = ( type ) => parts.find( ( p ) => p.type === type )?.value
        const hour = get( 'hour' ) === '24' ? '00' : get( 'hour' )
        return {
            year: parseInt( get( 'year' ), 10 ),
            month: parseInt( get( 'month' ), 10 ),
            day: parseInt( get( 'day' ), 10 ),
            hour: parseInt( hour, 10 ),
            minute: parseInt( get( 'minute' ), 10 ),
            second: parseInt( get( 'second' ), 10 )
        }
    }


    static #offsetMinutes( { utcMs, timeZone } ) {
        const parts = DateEngine.#localParts( { utcMs, timeZone } )
        const asUtc = Date.UTC( parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second )
        return Math.round( ( asUtc - utcMs ) / 60000 )
    }


    static #pad( value, width ) {
        return String( value ).padStart( width, '0' )
    }
}
