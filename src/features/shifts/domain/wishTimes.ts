import { formatTimeRange, osloClock } from "@/features/shifts/domain/shiftsView"
import { isSelectableShift, type WishCalendarShift } from "@/features/shifts/domain/wishCalendar"

const timeLabel = (shift: WishCalendarShift) =>
    shift.ends_at ? formatTimeRange(shift.starts_at, shift.ends_at) : osloClock(shift.starts_at)

// Group by actual Oslo times, never by position. A missing morning must not
// move the evening into the morning batch.
export const wishTimes = (shifts: readonly WishCalendarShift[]) => {
    const rows = new Map<string, WishCalendarShift[]>()
    for (const shift of shifts
        .filter(isSelectableShift)
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))) {
        const time = timeLabel(shift)
        const key = JSON.stringify([shift.group_id, time, shift.title])
        const row = rows.get(key) ?? []
        row.push(shift)
        rows.set(key, row)
    }
    return Array.from(rows, ([key, items]) => {
        const first = items[0]
        return {
            key,
            items,
            time: timeLabel(first),
            answer: items.every(item => item.answer === first.answer)
                ? first.answer
                : ("mixed" as const),
        }
    })
}
