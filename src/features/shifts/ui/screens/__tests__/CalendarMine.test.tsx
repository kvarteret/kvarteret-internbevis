jest.mock("@expo/vector-icons", () => ({ MaterialIcons: () => null }))
jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
jest.mock("@/shared/ui/DashboardShellLayout", () => ({
    DashboardShellLayout: ({ children }: { children: unknown }) => children,
}))
jest.mock("@/features/shifts/ui/components/OpenShiftsList", () => ({ OpenShiftsList: () => null }))
jest.mock("@/features/shifts/vm/useShiftActions", () => ({
    useShiftActions: () => ({ perform: jest.fn(), isBusy: false, feedback: null }),
}))
jest.mock("@/features/shifts/vm/useShiftsQueries", () => ({
    useEntryPlacements: () => ({ data: mockPlacements }),
    usePlacements: () => ({ data: mockPlacements }),
    useQualifications: () => ({ data: [] }),
    useShiftGroups: () => ({ data: mockGroups }),
}))
jest.mock("@/features/shifts/vm/useWishCalendar", () => ({
    useWishCalendar: () => ({ view: mockView, draft: { snapshot: jest.fn(), save: jest.fn() } }),
}))

import { fireEvent, render, screen } from "@testing-library/react-native"
import { buildWishCalendarView } from "@/features/shifts/domain/wishCalendar"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"

const mockGroups = [
    { group_id: 7, name: "Stjernesalen" },
    { group_id: 8, name: "Sibling" },
]
const mockPlacements = [3, 1, 2].map(id => ({
    placement_id: 100 + id,
    shift_id: id,
    group_id: 7,
    title: `Vakt ${id}`,
    venue: "Stjernesalen",
    place_kind: "skjenker",
    absent: false,
    starts_at:
        id === 3
            ? "2027-01-15T19:00:00Z"
            : id === 2
              ? "2027-01-15T10:00:00Z"
              : "2027-01-14T11:00:00Z",
    ends_at:
        id === 3
            ? "2027-01-16T02:00:00Z"
            : id === 2
              ? "2027-01-15T15:00:00Z"
              : "2027-01-14T15:00:00Z",
    arrives_at: id === 3 ? "2027-01-15T21:15:00Z" : null,
    leaves_at: null,
}))
const mockView = buildWishCalendarView({
    month: "2027-01",
    today: "2027-01-01",
    now: new Date("2027-01-01"),
    groups: mockGroups,
    placements: mockPlacements,
    wishes: [7, 8].map(group_id => ({
        group_id,
        shift_id: 40 + group_id,
        title: group_id === 7 ? "Trial" : "Draft",
        answer: "can",
        starts_at: "2027-01-15T13:00:00Z",
        ends_at: "2027-01-15T14:00:00Z",
    })),
})

afterEach(() => {
    jest.useRealTimers()
})

it("keeps Trial and sibling draft answers in Alle and opens the chosen Placement first", () => {
    jest.useFakeTimers().setSystemTime(new Date("2027-01-01"))
    render(<ShiftsScreen requestedTab="wishes" />)
    fireEvent.press(screen.getByText("Alle"))
    expect(screen.getByLabelText(/^15. januar:.*Trial kan.*Draft kan/)).toBeTruthy()
    expect(screen.getAllByRole("link").map(link => link.props.accessibilityLabel)).toEqual([
        expect.stringContaining("12:00"),
        expect.stringContaining("11:00"),
        expect.stringContaining("22:15"),
    ])
    fireEvent.press(screen.getByText("22:15"))
    const titles = () => screen.getAllByText(/^Vakt /).map(card => card.props.children)
    expect(titles()).toEqual(["Vakt 3", "Vakt 2", "Vakt 1"])
    fireEvent.press(screen.getByText("Ønsker"))
    fireEvent.press(screen.getByText("Stjernesalen"))
    fireEvent.press(screen.getByText("11:00"))
    expect(titles()).toEqual(["Vakt 2", "Vakt 3", "Vakt 1"])
    fireEvent.press(screen.getByText("Ønsker"))
    fireEvent.press(screen.getByText(/^Mine /))
    expect(titles()).toEqual(["Vakt 1", "Vakt 2", "Vakt 3"])
})

it("opens the unfinished overnight Shift from its Oslo start date", () => {
    jest.useFakeTimers().setSystemTime(new Date("2027-01-16T00:30:00Z"))
    render(<ShiftsScreen requestedTab="wishes" />)
    fireEvent.press(screen.getByText("Stjernesalen"))
    fireEvent.press(screen.getByRole("link", { name: /2027-01-15, 22:15/ }))
    expect(screen.getByText("Vakt 3")).toBeTruthy()
    expect(screen.queryByText("Vakt 2")).toBeNull()
})
