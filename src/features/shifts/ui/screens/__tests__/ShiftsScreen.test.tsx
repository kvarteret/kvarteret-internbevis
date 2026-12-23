jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
jest.mock("@/shared/ui/DashboardShellLayout", () => ({
    DashboardShellLayout: ({ children }: { children: unknown }) => children,
}))
jest.mock("@/features/shifts/ui/components/OpenShiftsList", () => {
    const { Text } = require("react-native")
    return {
        OpenShiftsList: ({
            dayLink,
            onShowAll,
        }: {
            dayLink?: { day: string; barName?: string } | null
            onShowAll?: () => void
        }) => (
            <>
                <Text>{dayLink ? `open-list:${dayLink.day}:${dayLink.barName}` : "open-list"}</Text>
                <Text onPress={onShowAll}>show-all</Text>
            </>
        ),
    }
})
jest.mock("@/features/shifts/ui/components/MyShiftsList", () => {
    const { Text } = require("react-native")
    return { MyShiftsList: () => <Text>mine-list</Text> }
})
jest.mock("@/features/shifts/ui/components/WishCalendarPanel", () => {
    const { Text } = require("react-native")
    return { WishCalendarPanel: () => <Text>wish-calendar</Text> }
})
const future = [
    { starts_at: "2999-01-01T00:00:00Z", ends_at: "2999-01-01T02:00:00Z" },
    { starts_at: "2999-01-02T00:00:00Z", ends_at: "2999-01-02T02:00:00Z" },
]
const mockPlacements = {
    fetching: false,
    value: future as Array<{ starts_at: string; ends_at: string; leaves_at?: string }>,
}
const mockGroups = { value: [] as unknown[] }
jest.mock("@/features/shifts/vm/useShiftsQueries", () => ({
    useShiftGroups: () => ({ isPending: false, isError: false, data: mockGroups.value }),
    useEntryPlacements: () => ({
        data: mockPlacements.value,
        isPending: false,
        isFetching: mockPlacements.fetching,
    }),
}))

import { act, fireEvent, render, screen } from "@testing-library/react-native"
import i18n from "i18next"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"

beforeEach(() => {
    mockPlacements.fetching = false
    mockGroups.value = [{ group_id: 7, name: "Stjernesalen" }]
    mockPlacements.value = [
        ...future,
        { starts_at: "2000-01-01T00:00:00Z", ends_at: "2000-01-01T02:00:00Z" },
    ]
})

afterEach(() => {
    jest.useRealTimers()
})

describe("ShiftsScreen", () => {
    it("says so, without an error, when none of the person's bars use Skiftlista", () => {
        mockPlacements.value = []
        mockGroups.value = []
        render(<ShiftsScreen />)
        expect(screen.getByText("Ingen av barene dine bruker Skiftlista ennå.")).toBeTruthy()
        expect(screen.queryByText("mine-list")).toBeNull()
    })

    it("opens on Ønsker, counts upcoming shifts on Mine, and switches tabs", () => {
        render(<ShiftsScreen />)
        expect(screen.getByText("wish-calendar")).toBeTruthy()
        expect(screen.getByText("Mine (2)")).toBeTruthy()

        fireEvent.press(screen.getByText("Mine (2)"))
        expect(screen.getByText("mine-list")).toBeTruthy()
        fireEvent.press(screen.getByText("Ledige"))
        expect(screen.getByText("open-list")).toBeTruthy()
    })

    it("opens a leader's day link on Ledige, with the bar's name", () => {
        render(
            <ShiftsScreen requestedTab="open" requestedDayLink={{ bar: "7", dag: "2026-12-08" }} />,
        )
        expect(screen.getByText("open-list:2026-12-08:Stjernesalen")).toBeTruthy()
    })

    it("keeps the empty state for a day link to someone outside Skiftlista", () => {
        mockPlacements.value = []
        mockGroups.value = []
        render(
            <ShiftsScreen requestedTab="open" requestedDayLink={{ bar: "7", dag: "2026-12-08" }} />,
        )
        expect(screen.getByText("Ingen av barene dine bruker Skiftlista ennå.")).toBeTruthy()
        expect(screen.queryByText(/open-list/)).toBeNull()
    })

    it("opens a day link to a bar the person is not in, with no bar name", () => {
        render(
            <ShiftsScreen
                requestedTab="open"
                requestedDayLink={{ bar: "99", dag: "2026-12-08" }}
            />,
        )
        expect(screen.getByText("open-list:2026-12-08:undefined")).toBeTruthy()
    })

    it("applies a day link once: leaving the tab drops the day filter", () => {
        const view = render(
            <ShiftsScreen requestedTab="open" requestedDayLink={{ bar: "7", dag: "2026-12-08" }} />,
        )
        expect(screen.getByText("open-list:2026-12-08:Stjernesalen")).toBeTruthy()
        // The route lets go of the link when the person leaves the tab.
        view.rerender(<ShiftsScreen requestedTab={null} requestedDayLink={null} />)
        expect(screen.getByText("open-list")).toBeTruthy()
        expect(screen.queryByText(/open-list:/)).toBeNull()
    })

    it("opens the same link again after Vis alle, and from another tab", () => {
        const link = () => ({ bar: "7", dag: "2026-12-08" })
        const view = render(<ShiftsScreen requestedTab="open" requestedDayLink={link()} />)
        fireEvent.press(screen.getByText("show-all"))
        expect(screen.getByText("open-list")).toBeTruthy()
        // The same bar and day, opened again: a new link object from the route.
        view.rerender(<ShiftsScreen requestedTab="open" requestedDayLink={link()} />)
        expect(screen.getByText("open-list:2026-12-08:Stjernesalen")).toBeTruthy()

        fireEvent.press(screen.getByText("Mine (2)"))
        view.rerender(<ShiftsScreen requestedTab="open" requestedDayLink={link()} />)
        expect(screen.getByText("open-list:2026-12-08:Stjernesalen")).toBeTruthy()
    })

    it("ignores a day link that is not valid", () => {
        render(
            <ShiftsScreen requestedTab="open" requestedDayLink={{ bar: "7", dag: "i morgen" }} />,
        )
        expect(screen.getByText("open-list")).toBeTruthy()
    })

    it("follows a requested tab and ignores unknown ones", () => {
        const view = render(<ShiftsScreen requestedTab="mine" />)
        expect(screen.getByText("mine-list")).toBeTruthy()
        view.rerender(<ShiftsScreen requestedTab="courses" />)
        expect(screen.getByText("mine-list")).toBeTruthy()
    })
})

it("opens Mine for a published shift later today in Oslo", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    mockPlacements.value = [{ starts_at: "2026-12-20T18:00:00Z", ends_at: "2026-12-21T01:00:00Z" }]
    render(<ShiftsScreen />)
    expect(screen.getByText("mine-list")).toBeTruthy()
})

it("keeps an overnight shift current past Oslo midnight", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    mockPlacements.value = [{ starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-20T01:00:00Z" }]
    render(<ShiftsScreen />)
    expect(screen.getByText("mine-list")).toBeTruthy()
})

it("limits a helper with only a future placement to Mine even on a day link", () => {
    mockGroups.value = []
    mockPlacements.value = [
        ...future,
        { starts_at: "2000-01-01T00:00:00Z", ends_at: "2000-01-01T02:00:00Z" },
    ]
    render(<ShiftsScreen requestedTab="open" requestedDayLink={{ bar: "7", dag: "2026-12-20" }} />)
    expect(screen.getByText("mine-list")).toBeTruthy()
    expect(screen.queryByText("Ledige")).toBeNull()
    expect(screen.queryByText("Ønsker")).toBeNull()
})

it("does not switch an active calendar to Mine on refresh", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    const view = render(<ShiftsScreen />)
    expect(screen.getByText("wish-calendar")).toBeTruthy()
    mockPlacements.value = [{ starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-20T01:00:00Z" }]
    view.rerender(<ShiftsScreen />)
    expect(screen.getByText("wish-calendar")).toBeTruthy()
})

it("ends limited access at the helper's own departure", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    mockGroups.value = []
    mockPlacements.value = [
        {
            starts_at: "2026-12-19T18:00:00Z",
            ends_at: "2026-12-20T01:00:00Z",
            leaves_at: "2026-12-19T23:30:00Z",
        },
    ]
    render(<ShiftsScreen />)
    expect(screen.queryByText("mine-list")).toBeNull()
})

it("honours a targeted calendar despite an ongoing shift", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    mockPlacements.value = [{ starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-20T01:00:00Z" }]
    render(<ShiftsScreen requestedTab="wishes" />)
    expect(screen.getByText("wish-calendar")).toBeTruthy()
})

it("keeps English pilot feedback available in limited Mine", async () => {
    await i18n.changeLanguage("en")
    try {
        mockGroups.value = []
        const open = jest.fn()
        const view = render(<ShiftsScreen onPilotFeedback={open} />)
        expect(screen.getByText("mine-list")).toBeTruthy()
        fireEvent.press(
            screen.getByRole("link", { name: /Skiftlista is in pilot testing.*Feedback/ }),
        )
        expect(open).toHaveBeenCalledTimes(1)
        mockPlacements.value = []
        view.rerender(<ShiftsScreen onPilotFeedback={open} />)
        expect(screen.queryByText("mine-list")).toBeNull()
        expect(screen.queryByRole("link")).toBeNull()
        view.unmount()
    } finally {
        await i18n.changeLanguage("no")
    }
})

it("closes limited Mine when the last placement ends while the screen stays open", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:29:59Z"))
    mockGroups.value = []
    mockPlacements.value = [{ starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-19T23:30:00Z" }]
    render(<ShiftsScreen />)
    expect(screen.getByText("mine-list")).toBeTruthy()
    act(() => {
        jest.advanceTimersByTime(1000)
    })
    expect(screen.getByText("Ingen av barene dine bruker Skiftlista ennå.")).toBeTruthy()
})

const overnight = [{ starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-20T01:00:00Z" }]

it("waits for publication on ordinary entry with a stale empty cache", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    mockPlacements.fetching = true
    mockPlacements.value = []
    const view = render(<ShiftsScreen />)
    mockPlacements.value = overnight
    mockPlacements.fetching = false
    view.rerender(<ShiftsScreen />)
    expect(screen.getByText("mine-list")).toBeTruthy()
})

it("waits for withdrawal before opening from a cached overnight placement", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T23:30:00Z"))
    mockPlacements.fetching = true
    mockPlacements.value = overnight
    const view = render(<ShiftsScreen />)
    expect(screen.queryByText("mine-list")).toBeNull()
    mockPlacements.value = []
    mockPlacements.fetching = false
    view.rerender(<ShiftsScreen />)
    expect(screen.getByText("wish-calendar")).toBeTruthy()
})

it("honours explicit links during entry and keeps a later manual choice", () => {
    mockPlacements.fetching = true
    const view = render(<ShiftsScreen requestedTab="mine" />)
    expect(screen.getByText("mine-list")).toBeTruthy()
    fireEvent.press(screen.getByText("Ledige"))
    mockPlacements.fetching = false
    view.rerender(<ShiftsScreen />)
    expect(screen.getByText("open-list")).toBeTruthy()
})
