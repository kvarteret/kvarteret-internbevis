let mockFocused = true
let mockUser = 1
const mockPush = jest.fn()
const mockRouter = { push: mockPush }
jest.mock("expo-router", () => {
    const { useEffect } = require("react")
    return {
        useRouter: () => mockRouter,
        useLocalSearchParams: () => ({}),
        useFocusEffect: (effect: () => () => void) =>
            useEffect(() => (mockFocused ? effect() : undefined), [effect, mockFocused]),
    }
})
jest.mock("@/app/providers/SessionProvider", () => ({
    useSession: () => ({ user: { id: mockUser }, isAnonymous: false }),
}))
jest.mock("@/app/config/env", () => ({ appEnv: { shiftsPilot: true } }))
jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
jest.mock("@/features/shifts/vm/useShiftsQueries", () => ({
    useShiftGroups: () => ({ data: [{ group_id: 7, name: "Stjernesalen" }] }),
    useEntryPlacements: () => ({
        data:
            mockUser === 1
                ? [{ starts_at: "2027-01-01T16:00:00Z", ends_at: "2027-01-01T20:00:00Z" }]
                : [],
    }),
}))
jest.mock("@/features/shifts/ui/components/MyShiftsList", () => {
    const { Text } = require("react-native")
    return { MyShiftsList: () => <Text>mine-list</Text> }
})
jest.mock("@/features/shifts/ui/components/OpenShiftsList", () => ({ OpenShiftsList: () => null }))
jest.mock("@/features/shifts/vm/useSaveWishAnswers", () => ({
    useSaveWishAnswers: () => ({
        save: jest.fn(),
        isSaving: false,
        feedback: null,
        clearFeedback: jest.fn(),
    }),
}))
jest.mock("@/features/shifts/vm/useWishCalendar", () => ({
    useWishCalendar: () => ({ view: mockView, draft: { snapshot: jest.fn(), save: jest.fn() } }),
}))

import { fireEvent, render, screen } from "@testing-library/react-native"
import { buildWishCalendarView } from "@/features/shifts/domain/wishCalendar"
import SkiftTabRoute from "@/routes/(tabs)/skift-tab"

const mockView = buildWishCalendarView({
    month: "2027-01",
    today: "2027-01-01",
    now: new Date("2027-01-01"),
    groups: [{ group_id: 7, name: "Stjernesalen" }],
    placements: [],
    wishes: [11, 18, 25].map(day => ({
        shift_id: day,
        shift_number: 1,
        group_id: 7,
        title: "Vakt",
        answer: null,
        starts_at: `2027-01-${day}T11:30:00+01:00`,
        ends_at: `2027-01-${day}T17:00:00+01:00`,
    })),
})

beforeEach(() => {
    mockFocused = true
    mockUser = 1
    jest.useFakeTimers().setSystemTime(new Date("2027-01-01T10:00:00Z"))
})
afterEach(() => {
    jest.useRealTimers()
})

const openFeedback = () => {
    const view = render(<SkiftTabRoute />)
    expect(screen.getByText("mine-list")).toBeTruthy()
    fireEvent.press(screen.getByText("Ønsker"))
    fireEvent.press(screen.getByLabelText("Velg alle mandager"))
    fireEvent.press(screen.getByLabelText(/^18. januar:/))
    expect(screen.getByText("2 dager valgt")).toBeTruthy()
    fireEvent.press(screen.getByRole("link", { name: /Tilbakemelding/ }))
    expect(mockPush).toHaveBeenCalledWith("/feedback")
    mockFocused = false
    view.rerender(<SkiftTabRoute />)
    return view
}

it("returns from Feedback to the active calendar and selected days", () => {
    const view = openFeedback()
    mockFocused = true
    view.rerender(<SkiftTabRoute />)
    expect(screen.getByText("2 dager valgt")).toBeTruthy()
    expect(screen.getByText("Vil gjerne")).toBeEnabled()
})

it("drops the calendar on a genuine new visit after returning from Feedback", () => {
    const view = openFeedback()
    mockFocused = true
    view.rerender(<SkiftTabRoute />)
    mockFocused = false
    view.rerender(<SkiftTabRoute />)
    mockFocused = true
    view.rerender(<SkiftTabRoute />)
    expect(screen.getByText("mine-list")).toBeTruthy()
})

it("never carries selected dates to an account switched during Feedback", () => {
    const view = openFeedback()
    mockUser = 2
    view.rerender(<SkiftTabRoute />)
    mockFocused = true
    view.rerender(<SkiftTabRoute />)
    expect(screen.getByLabelText("Velg alle mandager")).toBeTruthy()
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
})
