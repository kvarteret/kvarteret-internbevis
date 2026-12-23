import { formatTimeRange, osloClock } from "@/features/shifts/domain/shiftsView"
import { isSelectableShift, type WishCalendarShift } from "@/features/shifts/domain/wishCalendar"

const timeLabel = (shift: WishCalendarShift) =>
    shift.ends_at ? formatTimeRange(shift.starts_at, shift.ends_at) : osloClock(shift.starts_at)

// Never infer a batch from the remaining dates, hours or names. An older
// server or a conflicting number still allows individual answers.
export const wishTimes = (shifts: readonly WishCalendarShift[]) => {
    const rows = new Map<string, WishCalendarShift[]>()
    const dates = new Set<string>()
    const ambiguous = new Set<string>()
    const slot = (s: WishCalendarShift) => [s.group_id, s.shift_number].join(":")
    for (const shift of shifts) {
        const date = [slot(shift), shift.day].join(":")
        if (dates.has(date)) ambiguous.add(slot(shift))
        dates.add(date)
    }
    for (const shift of shifts
        .filter(isSelectableShift)
        .sort(
            (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.shift_id - b.shift_id,
        )) {
        const key =
            shift.shift_number && !ambiguous.has(slot(shift))
                ? slot(shift)
                : `single:${shift.shift_id}`
        const row = rows.get(key) ?? []
        row.push(shift)
        rows.set(key, row)
    }
    return Array.from(rows, ([key, items]) => {
        const first = items[0]
        return {
            key,
            items,
            time: items.every(
                item => item.title === first.title && timeLabel(item) === timeLabel(first),
            )
                ? timeLabel(first)
                : items.map(item => [item.day, item.title, timeLabel(item)].join(" · ")).join("\n"),
            answer: items.every(item => item.answer === first.answer)
                ? first.answer
                : ("mixed" as const),
        }
    })
}
