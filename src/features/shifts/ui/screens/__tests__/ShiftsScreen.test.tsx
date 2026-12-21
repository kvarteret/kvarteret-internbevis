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
const mockGroups = { value: [] as unknown[] }
jest.mock("@/features/shifts/vm/useShiftsQueries", () => ({
    useShiftGroups: () => ({ isPending: false, isError: false, data: mockGroups.value }),
    usePlacements: () => ({
        data: [
            { ends_at: "2999-01-01T02:00:00Z" },
            { ends_at: "2999-01-02T02:00:00Z" },
            { ends_at: "2000-01-01T02:00:00Z" },
        ],
    }),
}))

import { fireEvent, render, screen } from "@testing-library/react-native"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"

describe("ShiftsScreen", () => {
    beforeEach(() => {
        mockGroups.value = [{ group_id: 7, name: "Stjernesalen" }]
    })

    it("says so, without an error, when none of the person's bars use Skiftlista", () => {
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
