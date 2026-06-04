//
// TimeCapabilityDetector (Memo 106 Kap. 3.1) — derives capability flags from the
// normalized events, mirroring CsvCapabilityDetector but on the time axis:
//
//   temporalQuery : at least one event was normalized (range/week/interval usable)
//   hasTimeOfDay  : at least one event carries a time-of-day (instant or timed period)
//   hasRange      : at least one event spans an explicit multi-instant period
//
export class TimeCapabilityDetector {
    static detect( { events } ) {
        const list = Array.isArray( events ) ? events : []
        const hasEvents = list.length > 0
        return {
            temporalQuery: hasEvents,
            hasTimeOfDay: list.some( ( e ) => e.allDay === false ),
            hasRange: list.some( ( e ) => e.kind === 'period' && e.end !== null && e.end !== e.start )
        }
    }
}
