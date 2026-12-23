import { Redirect, useLocalSearchParams } from "expo-router"
import type React from "react"
import { setPendingRoute } from "@/app/navigation/pendingRoute"
import { useSession } from "@/app/providers/SessionProvider"

type Params = { tab?: string; notice?: string; bar?: string; dag?: string }

// The native tab is unavailable while signed out. Resolve public links in the root stack.
export default function SkiftLink(): React.JSX.Element {
    const { user, isAnonymous } = useSession()
    const { tab, notice, bar, dag } = useLocalSearchParams<Params>()
    const pathname = "/(tabs)/skift-tab"
    if (user) return <Redirect href={{ pathname, params: { tab, notice, bar, dag } }} />
    if (!isAnonymous && typeof bar === "string" && bar && typeof dag === "string" && dag) {
        setPendingRoute({ pathname, params: { tab: "open", bar, dag } })
        return <Redirect href="/login" />
    }
    return <Redirect href="/(tabs)/kvarteret" />
}
