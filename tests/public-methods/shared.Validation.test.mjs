import { describe, test, expect } from '@jest/globals'
import { Validation } from '../../src/shared/Validation.mjs'


describe( 'Validation (TIME codes)', () => {
    test( 'create returns a fresh collector with status true', () => {
        const report = Validation.create().report()
        expect( report.status ).toBe( true )
        expect( report.summary.errorCount ).toBe( 0 )
    } )

    test( 'getCodes exposes the TIME catalog', () => {
        const codes = Validation.getCodes()
        expect( codes[ 'TIME-CFG-001' ].severity ).toBe( 'ERROR' )
        expect( codes[ 'TIME-201' ].severity ).toBe( 'INFO' )
    } )

    test( 'getCodeMeta throws on unknown code', () => {
        expect( () => Validation.getCodeMeta( { code: 'TIME-999' } ) ).toThrow( 'Unknown TIME code' )
    } )

    test( 'error records an ERROR and flips status', () => {
        const v = Validation.create()
        v.error( 'TIME-URL-002', 'x.csv', 'fetch failed' )
        const report = v.report()
        expect( report.status ).toBe( false )
        expect( report.errors[ 0 ].code ).toBe( 'TIME-URL-002' )
    } )

    test( 'error rejects a non-ERROR code', () => {
        const v = Validation.create()
        expect( () => v.error( 'TIME-201', 'x', 'msg' ) ).toThrow( 'is not an ERROR' )
    } )

    test( 'warning and info accumulate by severity', () => {
        const v = Validation.create()
        v.warning( 'TIME-101', 'x', 'short row' )
        v.info( 'TIME-201', 'x', 'has time' )
        const report = v.report()
        expect( report.status ).toBe( true )
        expect( report.summary.warningCount ).toBe( 1 )
        expect( report.summary.infoCount ).toBe( 1 )
    } )
} )
