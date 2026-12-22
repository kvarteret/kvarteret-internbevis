import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import React, { useCallback, useEffect, useRef, useState } from "react"
import { appEnv } from "@/app/config/env"
import { setPendingRoute } from "@/app/navigation/pendingRoute"
import { useSession } from "@/app/providers/SessionProvider"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"

type Params = { tab?: string; notice?: string; bar?: string; dag?: string }

export default function SkiftTabRoute(): React.JSX.Element {
    const { user } = useSession()
    return <AccountSkiftRoute key={user?.id} />
}

function AccountSkiftRoute(): React.JSX.Element | null {
    const { user, isAnonymous } = useSession()
    const router = useRouter()
    const { tab, notice, bar, dag } = useLocalSearchParams<Params>()
    // The screen keeps its selection. Drop consumed params so links apply
    // once and not on every return. A new visit starts with a fresh screen.
    const [shownNotice, setShownNotice] = useState<string | null>(null)
    const [shownDay, setShownDay] = useState<{ bar: string; dag: string } | null>(null)

    useEffect(() => {
        if (!user || (!tab && !notice && !bar && !dag)) return
        if (notice) setShownNotice(notice)
        if (bar && dag) setShownDay({ bar, dag })
        // After this render: when a link starts the app, the navigator is not ready before that
        // and drops the change, and then the same link opened again would look like no change.
        const timer = setTimeout(() => {
            router.setParams({ tab: undefined, notice: undefined, bar: undefined, dag: undefined })
        }, 0)
        return () => clearTimeout(timer)
    }, [user, tab, notice, bar, dag, router])

    // Feedback covers the current visit. Keep its calendar mounted until Back.
    const openingFeedback = useRef(false)
    const openFeedback = () => {
        openingFeedback.current = true
        router.push("/feedback")
    }
    const [focused, setFocused] = useState(false)
    useFocusEffect(
        useCallback(() => {
            openingFeedback.current = false
            setFocused(true)
            return () => {
                if (openingFeedback.current) return
                setFocused(false)
                setShownNotice(null)
                setShownDay(null)
            }
        }, []),
    )

    if (!user) {
        // A leader's link to free places: sign in first, then come back to it.
        if (!isAnonymous && bar && dag) {
            setPendingRoute({ pathname: "/(tabs)/skift", params: { tab: "open", bar, dag } })
            return <Redirect href="/login" />
        }
        return <Redirect href="/(tabs)/kvarteret" />
    }

    if (!focused) return null
    return (
        <ShiftsScreen
            onPilotFeedback={appEnv.shiftsPilot ? openFeedback : undefined}
            requestedTab={tab}
            notice={shownNotice}
            requestedDayLink={shownDay}
        />
    )
}
