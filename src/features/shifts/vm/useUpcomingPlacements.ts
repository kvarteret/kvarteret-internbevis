import { useEffect, useReducer } from "react"
import type { OwnPlacement } from "@/features/shifts/domain/shiftsSchemas"
import { isUpcoming } from "@/features/shifts/domain/shiftsView"

// Expiry can change access while the same cached response remains on screen.
export const useUpcomingPlacements = (items: readonly OwnPlacement[] | undefined) => {
    const [, refresh] = useReducer(value => value + 1, 0)
    const now = new Date()
    const upcoming = items?.filter(item => isUpcoming(item, now))
    const nextEnd = upcoming?.reduce(
        (end, item) => Math.min(end, Date.parse(item.leaves_at ?? item.ends_at)),
        Infinity,
    )
    useEffect(() => {
        if (!nextEnd || !Number.isFinite(nextEnd)) return
        // Long delays overflow native timers. Recheck the clock at least once a day.
        const timer = setTimeout(refresh, Math.min(86_400_000, Math.max(0, nextEnd - Date.now())))
        return () => clearTimeout(timer)
    })
    return upcoming
}
