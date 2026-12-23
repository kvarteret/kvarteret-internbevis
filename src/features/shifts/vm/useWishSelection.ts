import { useCallback, useMemo, useState } from "react"
import {
    affectedShifts,
    buildMonthGrid,
    pruneSelection,
    toggleDay,
    toggleWeekday,
    type WishCalendarView,
    type WishDay,
} from "@/features/shifts/domain/wishCalendar"

// Which days are picked and which shifts the answer applies to. Days that stop being
// selectable (another month, a week that got published) drop out by themselves.
export const useWishSelection = (view: WishCalendarView) => {
    const bars = useMemo(() => {
        const names = new Map<number, string>()
        for (const shift of view.shifts)
            names.set(shift.group_id, shift.group_name || String(shift.group_id))
        // Publishing the last draft Shift must not hide a Bar with assignments.
        for (const own of view.mine)
            names.set(own.groupId, own.groupName || names.get(own.groupId) || String(own.groupId))
        return names
    }, [view.shifts, view.mine])
    // #157 exposes no home preference. Never infer one from response order.
    const [chosen, setChosen] = useState<number | "all" | null>(null)
    const bar =
        bars.size === 1
            ? [...bars.keys()][0]
            : chosen === "all" || (chosen !== null && bars.has(chosen))
              ? chosen
              : null
    const scoped = useMemo(
        () =>
            bar === "all" || !bars.size
                ? view
                : {
                      ...view,
                      shifts: view.shifts.filter(shift => shift.group_id === bar),
                      mine: view.mine.filter(item => item.groupId === bar),
                  },
        [view, bar, bars],
    )
    const grid = useMemo(() => buildMonthGrid(scoped), [scoped])

    // A refreshed month can contain different Bars or newly published Shifts.
    // Never transfer a pending selection onto the replacement data.
    const signature = JSON.stringify([
        bar,
        scoped.shifts.map(s => [
            s.shift_id,
            s.shift_number,
            s.starts_at,
            s.ends_at,
            s.group_id,
            s.accepts_wishes,
            s.past,
            s.title,
        ]),
    ])
    const [previous, setPrevious] = useState(signature)
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
    if (previous !== signature) {
        setPrevious(signature)
        setPicked(new Set())
    }

    const selected = useMemo(() => pruneSelection(grid, picked), [grid, picked])

    const shifts = useMemo(() => affectedShifts(scoped, selected, null), [scoped, selected])

    return {
        selected,
        bar,
        bars,
        grid,
        shifts,
        clear: () => setPicked(new Set()),
        toggleDay: useCallback(
            (day: WishDay, fresh = false) =>
                setPicked(current =>
                    toggleDay(fresh ? new Set() : pruneSelection(grid, current), day),
                ),
            [grid],
        ),
        toggleWeekday: useCallback(
            (index: number, fresh = false) =>
                setPicked(current =>
                    toggleWeekday(grid, fresh ? new Set() : pruneSelection(grid, current), index),
                ),
            [grid],
        ),
        setBar: (id: number | "all") => {
            setPicked(new Set())
            setChosen(id)
        },
    }
}
