import { describe, test, expect } from '@jest/globals'
import { TimeConfigValidator } from '../../src/converters/event/TimeConfigValidator.mjs'


describe( 'TimeConfigValidator', () => {
    const validNone = {
        separator: 'semicolon',
        startColumn: 'datum_beginn',
        endColumn: 'datum_ende',
        timeMode: 'none',
        dateFormat: 'iso',
        timezone: 'Europe/Berlin',
        defaultDuration: null
    }
    const validSeparate = {
        separator: 'semicolon',
        startColumn: 'datum',
        endColumn: null,
        timeMode: 'separate',
        startTimeColumn: 'von',
        endTimeColumn: 'bis',
        dateFormat: 'de',
        timezone: 'Europe/Berlin'
    }


    test( 'accepts a complete valid none-mode config', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: validNone } )
        expect( status ).toBe( true )
        expect( messages.length ).toBe( 0 )
    } )


    test( 'accepts a complete valid separate-mode config', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: validSeparate } )
        expect( status ).toBe( true )
        expect( messages.length ).toBe( 0 )
    } )


    test( 'empty config is rejected (no silent default)', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: {} } )
        expect( status ).toBe( false )
        const joined = messages.join( ' | ' )
        expect( joined ).toContain( 'separator' )
        expect( joined ).toContain( 'startColumn' )
        expect( joined ).toContain( 'timeMode' )
        expect( joined ).toContain( 'dateFormat' )
        expect( joined ).toContain( 'timezone' )
        expect( joined ).toContain( 'endColumn' )
    } )


    test( 'null config is rejected with TIME-CFG-001', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: null } )
        expect( status ).toBe( false )
        expect( messages[ 0 ] ).toContain( 'TIME-CFG-001' )
    } )


    test( 'missing endColumn FIELD is rejected (must be explicit null)', () => {
        const config = { ...validNone }
        delete config.endColumn
        const { status, messages } = TimeConfigValidator.validate( { config } )
        expect( status ).toBe( false )
        expect( messages.some( ( m ) => m.includes( 'endColumn' ) && m.includes( 'TIME-CFG-002' ) ) ).toBe( true )
    } )


    test( 'explicit endColumn null is accepted', () => {
        const { status } = TimeConfigValidator.validate( { config: { ...validNone, endColumn: null } } )
        expect( status ).toBe( true )
    } )


    test( 'separate mode without startTimeColumn is rejected (TIME-CFG-004)', () => {
        const config = { ...validSeparate }
        delete config.startTimeColumn
        const { status, messages } = TimeConfigValidator.validate( { config } )
        expect( status ).toBe( false )
        expect( messages.some( ( m ) => m.includes( 'TIME-CFG-004' ) ) ).toBe( true )
    } )


    test( 'invalid separator enum is rejected (TIME-CFG-003)', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: { ...validNone, separator: 'pipe' } } )
        expect( status ).toBe( false )
        expect( messages.some( ( m ) => m.includes( 'TIME-CFG-003' ) && m.includes( 'separator' ) ) ).toBe( true )
    } )


    test( 'invalid timeMode enum is rejected', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: { ...validNone, timeMode: 'maybe' } } )
        expect( status ).toBe( false )
        expect( messages.some( ( m ) => m.includes( 'timeMode' ) ) ).toBe( true )
    } )


    test( 'defaultDuration with bad unit is rejected (TIME-CFG-005)', () => {
        const { status, messages } = TimeConfigValidator.validate( { config: { ...validNone, defaultDuration: { amount: 2, unit: 'fortnights' } } } )
        expect( status ).toBe( false )
        expect( messages.some( ( m ) => m.includes( 'TIME-CFG-005' ) ) ).toBe( true )
    } )


    test( 'defaultDuration with valid object is accepted', () => {
        const { status } = TimeConfigValidator.validate( { config: { ...validNone, defaultDuration: { amount: 2, unit: 'hours' } } } )
        expect( status ).toBe( true )
    } )
} )
