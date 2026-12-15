const calendarDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/

type ZonedParts = {
    day: number
    hour: number
    minute: number
    month: number
    second: number
    year: number
}

export function isValidTimeZone(timeZone: string) {
    try {
        new Intl.DateTimeFormat('en-US', { timeZone })

        return true
    } catch {
        return false
    }
}

// First instant of a YYYY-MM-DD calendar day in the given time zone.
export function getCampaignDayStart(date: string, timeZone: string) {
    return getZonedInstant(date, timeZone, [0, 0, 0, 0])
}

// Last millisecond of a YYYY-MM-DD calendar day in the given time zone.
export function getCampaignDayEnd(date: string, timeZone: string) {
    return getZonedInstant(date, timeZone, [23, 59, 59, 999])
}

// The YYYY-MM-DD calendar day that an instant falls on in the given time zone.
export function formatCampaignCalendarDate(value: Date, timeZone: string) {
    const { day, month, year } = getZonedParts(value.getTime(), timeZone)

    return `${year}-${pad(month)}-${pad(day)}`
}

function getZonedInstant(
    date: string,
    timeZone: string,
    [hour, minute, second, millisecond]: [number, number, number, number]
) {
    const match = calendarDatePattern.exec(date)

    if (!match) {
        return null
    }

    const [year, month, day] = match.slice(1).map(Number)
    const wallClock = Date.UTC(
        year,
        month - 1,
        day,
        hour,
        minute,
        second,
        millisecond
    )
    const parsed = new Date(wallClock)

    if (
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() !== month - 1 ||
        parsed.getUTCDate() !== day
    ) {
        return null
    }

    // A second pass corrects the offset when the first guess lands across a DST change.
    const firstGuess = wallClock - getTimeZoneOffset(wallClock, timeZone)

    return new Date(wallClock - getTimeZoneOffset(firstGuess, timeZone))
}

function getTimeZoneOffset(timestamp: number, timeZone: string) {
    const parts = getZonedParts(timestamp, timeZone)
    const zonedAsUtc = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second
    )

    return zonedAsUtc - Math.floor(timestamp / 1000) * 1000
}

function getZonedParts(timestamp: number, timeZone: string): ZonedParts {
    const formatter = new Intl.DateTimeFormat('en-US', {
        day: 'numeric',
        hour: 'numeric',
        hourCycle: 'h23',
        minute: 'numeric',
        month: 'numeric',
        second: 'numeric',
        timeZone,
        year: 'numeric',
    })
    const parts = Object.fromEntries(
        formatter
            .formatToParts(new Date(timestamp))
            .filter((part) => part.type !== 'literal')
            .map((part) => [part.type, Number(part.value)])
    )

    return {
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
        month: parts.month,
        second: parts.second,
        year: parts.year,
    }
}

function pad(value: number) {
    return `${value}`.padStart(2, '0')
}
