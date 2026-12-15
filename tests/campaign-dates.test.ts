import { describe, expect, it } from 'vitest'

import {
    formatCampaignCalendarDate,
    getCampaignDayEnd,
    getCampaignDayStart,
    isValidTimeZone,
} from '@/lib/campaign-dates'

const chicago = 'America/Chicago'

describe('campaign calendar dates', () => {
    it('starts a winter campaign day at local midnight', () => {
        expect(getCampaignDayStart('2026-12-16', chicago)?.toISOString()).toBe(
            '2026-12-16T06:00:00.000Z'
        )
    })

    it('ends a winter campaign day at the last local millisecond', () => {
        expect(getCampaignDayEnd('2027-01-15', chicago)?.toISOString()).toBe(
            '2027-01-16T05:59:59.999Z'
        )
    })

    it('uses daylight time offsets in summer', () => {
        expect(getCampaignDayStart('2026-07-01', chicago)?.toISOString()).toBe(
            '2026-07-01T05:00:00.000Z'
        )
        expect(getCampaignDayEnd('2026-07-31', chicago)?.toISOString()).toBe(
            '2026-08-01T04:59:59.999Z'
        )
    })

    it('handles days when daylight saving time starts or ends', () => {
        expect(getCampaignDayStart('2026-03-08', chicago)?.toISOString()).toBe(
            '2026-03-08T06:00:00.000Z'
        )
        expect(getCampaignDayEnd('2026-03-08', chicago)?.toISOString()).toBe(
            '2026-03-09T04:59:59.999Z'
        )
        expect(getCampaignDayStart('2026-11-01', chicago)?.toISOString()).toBe(
            '2026-11-01T05:00:00.000Z'
        )
        expect(getCampaignDayEnd('2026-11-01', chicago)?.toISOString()).toBe(
            '2026-11-02T05:59:59.999Z'
        )
    })

    it('handles time zones ahead of UTC', () => {
        expect(
            getCampaignDayStart('2026-12-16', 'Asia/Tokyo')?.toISOString()
        ).toBe('2026-12-15T15:00:00.000Z')
    })

    it('rejects impossible or malformed dates', () => {
        expect(getCampaignDayStart('2026-02-30', chicago)).toBeNull()
        expect(getCampaignDayEnd('12/16/2026', chicago)).toBeNull()
    })

    it('formats an instant as its calendar date in the campaign time zone', () => {
        expect(
            formatCampaignCalendarDate(
                new Date('2027-01-16T05:59:59.999Z'),
                chicago
            )
        ).toBe('2027-01-15')
        expect(
            formatCampaignCalendarDate(
                new Date('2026-12-16T12:00:00.000Z'),
                chicago
            )
        ).toBe('2026-12-16')
    })

    it('round-trips start and end dates', () => {
        for (const date of ['2026-03-08', '2026-11-01', '2026-12-31']) {
            expect(
                formatCampaignCalendarDate(
                    getCampaignDayStart(date, chicago)!,
                    chicago
                )
            ).toBe(date)
            expect(
                formatCampaignCalendarDate(
                    getCampaignDayEnd(date, chicago)!,
                    chicago
                )
            ).toBe(date)
        }
    })

    it('validates time zone names', () => {
        expect(isValidTimeZone(chicago)).toBe(true)
        expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false)
    })
})
