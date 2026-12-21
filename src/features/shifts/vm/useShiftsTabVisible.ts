import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { AppState } from "react-native"
import { useSession } from "@/app/providers/SessionProvider"
import { getStoredValue, setStoredValue } from "@/core/storage/asyncStorage"
import { shiftsTabStorageKey, shiftsTabVisible } from "@/features/shifts/domain/shiftsTab"
import { shiftsKeys, useShiftGroups } from "@/features/shifts/vm/useShiftsQueries"

const readRemembered = async (userId: number): Promise<boolean> => {
    try {
        return (await getStoredValue(shiftsTabStorageKey(userId))) === "1"
    } catch {
        return false
    }
}

// The Skift tab shows only for people whose bars use Skiftlista (Personal returns a group).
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
        })
        return () => subscription.remove()
    }, [queryClient, userId])

    // Someone already on the tab keeps it until they leave, so it never vanishes under them.
    return (
        (keepWhileOpen && userId !== undefined) ||
        shiftsTabVisible({
            signedIn: userId !== undefined,
            groupCount,
            remembered: remembered.data,
        })
    )
}
