import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { AppState } from "react-native"
import { useSession } from "@/app/providers/SessionProvider"
import { getStoredValue, setStoredValue } from "@/core/storage/asyncStorage"
import { shiftsTabStorageKey, shiftsTabVisible } from "@/features/shifts/domain/shiftsTab"
import { shiftsKeys, usePlacements, useShiftGroups } from "@/features/shifts/vm/useShiftsQueries"
import { useUpcomingPlacements } from "@/features/shifts/vm/useUpcomingPlacements"

const readRemembered = async (userId: number): Promise<boolean> => {
    try {
        return (await getStoredValue(shiftsTabStorageKey(userId))) === "1"
    } catch {
        return false
    }
}

// Helpers without groups can still have published placements.
export const useShiftsTabVisible = ({ keepWhileOpen = false } = {}): boolean => {
    const { user } = useSession()
    const userId = user?.id
    const queryClient = useQueryClient()
    const groups = useShiftGroups()
    const remembered = useQuery({
        queryKey: [...shiftsKeys.all(userId), "tab-remembered"],
        queryFn: () => readRemembered(userId as number),
        enabled: userId !== undefined,
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: Number.POSITIVE_INFINITY,
    })

    // Query data stays after a failed refetch, so only a person with no answer at all falls
    // back to what the phone remembers.
    const groupCount = groups.data?.length
    const mine = usePlacements(groupCount === 0)
    const upcoming = useUpcomingPlacements(groupCount === 0 ? mine.data : undefined)
    const helper = !mine.isError && Boolean(upcoming?.length)

    useEffect(() => {
        if (userId === undefined || groupCount === undefined) return
        void setStoredValue(shiftsTabStorageKey(userId), groupCount > 0 ? "1" : "0").catch(
            () => undefined,
        )
    }, [userId, groupCount])

    // Coming back to the app asks again if the answer is old (5 minutes), so a new verv shows
    // without a restart. A failed first request is also retried here.
    useEffect(() => {
        if (userId === undefined) return
        const subscription = AppState.addEventListener("change", state => {
            if (state !== "active") return
            void queryClient.refetchQueries({ queryKey: shiftsKeys.groups(userId), stale: true })
            // The open screen owns foreground validation during a visit.
            if (groupCount === 0 && !keepWhileOpen)
                void queryClient.refetchQueries({ queryKey: shiftsKeys.mine(userId) })
        })
        return () => subscription.remove()
    }, [groupCount, keepWhileOpen, queryClient, userId])

    // Someone already on the tab keeps it until they leave, so it never vanishes under them.
    return (
        (userId !== undefined && helper) ||
        (keepWhileOpen && userId !== undefined) ||
        shiftsTabVisible({
            signedIn: userId !== undefined,
            groupCount,
            remembered: remembered.data,
        })
    )
}
