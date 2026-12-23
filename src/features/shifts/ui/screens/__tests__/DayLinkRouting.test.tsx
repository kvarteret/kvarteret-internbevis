import { act, fireEvent, screen } from "@testing-library/react-native"
import { router, Stack } from "expo-router"
import { renderRouter } from "expo-router/testing-library"
import React from "react"
import { Text } from "react-native"

const mockSession = { value: { user: { id: 1 } as unknown, isAnonymous: false } }
jest.mock("@/app/providers/SessionProvider", () => ({ useSession: () => mockSession.value }))
jest.mock("@/features/shifts/vm/useShiftsTabVisible", () => ({
    useShiftsTabVisible: () => !!mockSession.value.user,
}))
jest.mock("@/shared/ui/DashboardShellLayout", () => ({
    DashboardShellLayout: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => new Proxy({}, { get: () => "#000" }),
}))
jest.mock("@/features/shifts/ui/components/WishCalendarPanel", () => {
    const { Text } = require("react-native")
    return { WishCalendarPanel: () => <Text>wishes-panel</Text> }
})
jest.mock("@/features/shifts/ui/components/MyShiftsList", () => ({ MyShiftsList: () => null }))
const mockPlace = (id: number, title: string, group: number, day: string) => ({
    place_id: id,
    shift_id: id,
    group_id: group,
    group_name: "Stjernesalen",
    title,
    kind: "skjenker",
    place_kind: "skjenker",
    can_claim: true,
    can_take: true,
    can_request: true,
    refusals: [],
    requested: false,
    reasons: [],
    warnings: [],
    starts_at: `${day}T18:00:00Z`,
    ends_at: `${day}T23:00:00Z`,
})
jest.mock("@/features/shifts/vm/useShiftsQueries", () => ({
    useShiftGroups: () => ({ data: [{ group_id: 7, name: "Stjernesalen" }] }),
    useEntryPlacements: () => ({ data: [] }),
    useFreePlaces: () => ({
        data: [
            mockPlace(1, "Fredagsskift", 7, "2999-01-15"),
            mockPlace(2, "Lordagsskift", 7, "2999-01-16"),
            mockPlace(3, "Annen bar", 8, "2999-01-15"),
        ],
        refetch: jest.fn(),
    }),
}))
import "@/app/localization/i18n"
import { consumePendingRoute } from "@/app/navigation/pendingRoute"
import TabsLayout from "@/routes/(tabs)/_layout"
import SkiftTabRoute from "@/routes/(tabs)/skift-tab"
import SkiftLink from "@/routes/skift"

// The path the router gets from the address on the website's link page (its `appDayLink`):
// internbeviskvarteret://skift?tab=open&bar=7&dag=2999-01-15
const path = (day: string): string => `/skift?tab=open&bar=7&dag=${day}`

const RootLayout = () => {
    const [ready, setReady] = React.useState(false)
    React.useEffect(() => {
        const id = setTimeout(() => setReady(true), 50)
        return () => clearTimeout(id)
    }, [])
    return ready ? <Stack /> : <Text>spinner</Text>
}
const start = (initialUrl: string) => {
    renderRouter(
        {
            // As in the app: a spinner while the session is read, then the stack.
            _layout: RootLayout,
            index: () => <Text>index</Text>,
            "(tabs)/_layout": TabsLayout,
            "(tabs)/kontroll": () => <Text>kontroll</Text>,
            "(tabs)/games": () => <Text>games</Text>,
            "shift/[placeId]": () => <Text>place-detail</Text>,
            "(tabs)/skift-tab": SkiftTabRoute,
            skift: SkiftLink,
            "(tabs)/kvarteret": () => <Text>front</Text>,
            login: () => <Text>login</Text>,
        },
        { initialUrl },
    )
    act(() => {
        jest.advanceTimersByTime(200)
    })
}
const open = (p: string) =>
    act(() => {
        router.navigate(p as never)
        jest.advanceTimersByTime(200)
    })

beforeEach(() => {
    jest.useFakeTimers()
    consumePendingRoute()
    mockSession.value = { user: { id: 1 }, isAnonymous: false }
})
afterEach(() => jest.useRealTimers())

describe("a leader's day link, through the app's router", () => {
    it("cold start: only that bar and day", () => {
        start(path("2999-01-15"))
        expect(screen.getByText("Fredagsskift")).toBeTruthy()
        expect(screen.queryByText("Lordagsskift")).toBeNull()
        expect(screen.queryByText("Annen bar")).toBeNull()
    })
    it("app open on another screen", () => {
        start("/kvarteret")
        open(path("2999-01-16"))
        expect(screen.getByText("Lordagsskift")).toBeTruthy()
        expect(screen.queryByText("Fredagsskift")).toBeNull()
    })
    it("app open on a shift's page, above the tabs", () => {
        start("/kvarteret")
        open("/shift/4")
        open(path("2999-01-16"))
        expect(screen.getByText("Lordagsskift")).toBeTruthy()
    })
    it("second link after switching to Ønsker by hand", () => {
        start(path("2999-01-15"))
        fireEvent.press(screen.getByText("Ønsker"))
        expect(screen.getByText("wishes-panel")).toBeTruthy()
        open(path("2999-01-16"))
        expect(screen.getByText("Lordagsskift")).toBeTruthy()
    })
    it("same link again after Vis alle", () => {
        start(path("2999-01-15"))
        fireEvent.press(screen.getByText("Vis alle"))
        expect(screen.getByText("Lordagsskift")).toBeTruthy()
        open(path("2999-01-15"))
        expect(screen.getByText("Fredagsskift")).toBeTruthy()
        expect(screen.queryByText("Lordagsskift")).toBeNull()
    })
    it("same link again after Vis alle, when the app was already open", () => {
        start("/kvarteret")
        open(path("2999-01-15"))
        fireEvent.press(screen.getByText("Vis alle"))
        open(path("2999-01-15"))
        expect(screen.queryByText("Lordagsskift")).toBeNull()
    })
    it("signed out warm goes to login", () => {
        mockSession.value = { user: null, isAnonymous: false }
        start("/kvarteret")
        open(path("2999-01-15"))
        expect(screen.getByText("login")).toBeTruthy()
        expect(consumePendingRoute()).toEqual({
            pathname: "/(tabs)/skift-tab",
            params: { tab: "open", bar: "7", dag: "2999-01-15" },
        })
        expect(consumePendingRoute()).toBeNull()
    })
    it("signed out goes to login", () => {
        mockSession.value = { user: null, isAnonymous: false }
        start(path("2999-01-15"))
        expect(screen.getByText("login")).toBeTruthy()
        expect(consumePendingRoute()).toEqual({
            pathname: "/(tabs)/skift-tab",
            params: { tab: "open", bar: "7", dag: "2999-01-15" },
        })
        expect(consumePendingRoute()).toBeNull()
    })
    it("keeps anonymous visitors on Home without saving a day", () => {
        mockSession.value = { user: null, isAnonymous: true }
        start(path("2999-01-15"))
        expect(screen.getByText("front")).toBeTruthy()
        expect(consumePendingRoute()).toBeNull()
    })
})
