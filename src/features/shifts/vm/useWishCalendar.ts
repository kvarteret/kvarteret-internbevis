import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { appEnv } from "@/app/config/env"
import { useSession } from "@/app/providers/SessionProvider"
import { osloDayKey } from "@/features/shifts/domain/shiftsView"
import { resolveDefaultMonth, type WishCalendarView } from "@/features/shifts/domain/wishCalendar"
import { useSaveWishAnswers } from "@/features/shifts/vm/useSaveWishAnswers"
import {
    loadWishMonth,
    retryOnlyTransient,
    shiftsKeys,
} from "@/features/shifts/vm/useShiftsQueries"
import { useShiftsRepository } from "@/features/shifts/vm/useShiftsRepository"

// The month view being shown. Until the person picks a month, it opens on the first month
// from this one that has shifts to answer; months fetched on the way land in the cache.
export const useWishCalendar = (initialMonth?: string) => {
    const { user } = useSession()
    const legacy = useSaveWishAnswers()
    const repository = useShiftsRepository()
    const queryClient = useQueryClient()
    const [chosen, setChosen] = useState<string | null>(initialMonth ?? null)
    const userId = user?.id
    const enabled = Boolean(user)

    const load = async (month: string): Promise<WishCalendarView> => {
        const view = await loadWishMonth(month, userId, repository, queryClient)
        queryClient.setQueryData(shiftsKeys.wishMonth(userId, month), view)
        return view
    }

    const initial = useQuery({
        queryKey: shiftsKeys.wishDefaultMonth(userId),
        queryFn: async (): Promise<string> => {
            const current = await load(osloDayKey(new Date()).slice(0, 7))
            const fetched: Record<string, WishCalendarView> = {}
            let step = resolveDefaultMonth(current, fetched)
            while (step.kind === "probe") {
                try {
                    fetched[step.month] = await load(step.month)
                } catch {
                    // A month that cannot be read is no reason to hide the current one.
                    return current.month
                }
                step = resolveDefaultMonth(current, fetched)
            }
            return step.month
        },
        enabled: enabled && chosen === null,
        staleTime: 15_000,
        retry: retryOnlyTransient,
    })

    const month = chosen ?? initial.data ?? null
    const monthQuery = useQuery({
        queryKey: shiftsKeys.wishMonth(userId, month ?? ""),
        queryFn: () => loadWishMonth(month ?? "", userId, repository, queryClient),
        enabled: enabled && month !== null,
        staleTime: 15_000,
        retry: retryOnlyTransient,
    })

    const active = month === null ? initial : monthQuery
    return {
        view: monthQuery.data,
        draft: appEnv.draftWishes ? repository.draft : undefined,
        legacy: appEnv.draftWishes ? undefined : legacy,
        isPending: active.isPending,
        error: active.isError && !monthQuery.data ? active.error : null,
        selectMonth: setChosen,
        refetch: () => (month === null ? initial.refetch() : monthQuery.refetch()),
    }
}
