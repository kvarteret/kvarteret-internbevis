jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
jest.mock("@/shared/ui/DashboardShellLayout", () => ({
    DashboardShellLayout: ({ children }: { children: unknown }) => children,
}))
jest.mock("@/features/shifts/ui/components/OpenShiftsList", () => ({ OpenShiftsList: () => null }))
jest.mock("@/features/shifts/ui/components/WishCalendarPanel", () => ({
    WishCalendarPanel: () => null,
}))
jest.mock("@/features/shifts/ui/components/MyShiftsList", () => {
    const { Text } = require("react-native")
    return { MyShiftsList: () => <Text>mine-list</Text> }
})
jest.mock("@/app/providers/SessionProvider", () => ({ useSession: () => ({ user: { id: 11 } }) }))
const mockRead = jest.fn()
jest.mock("@/features/shifts/vm/useShiftsRepository", () => ({
    useShiftsRepository: () => ({ listPlacements: mockRead }),
}))

import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, render, screen, waitFor } from "@testing-library/react-native"
import { AppState } from "react-native"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"
import { shiftsKeys } from "@/features/shifts/vm/useShiftsQueries"

const grant = [{ starts_at: "2027-01-01T00:00:00Z", ends_at: "2027-01-01T03:00:00Z" }]
let client: QueryClient
const openMine = () =>
    render(
        <QueryClientProvider client={client}>
            <ShiftsScreen requestedTab="mine" />
        </QueryClientProvider>,
    )
const hidden = () => expect(screen.queryByText("mine-list")).toBeNull()
const visible = () => expect(screen.getByText("mine-list")).toBeTruthy()
const revoked = () =>
    expect(screen.getByText("Ingen av barene dine bruker Skiftlista ennå.")).toBeTruthy()
beforeEach(() => {
    jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() })
    jest.useFakeTimers()
    jest.setSystemTime(new Date("2027-01-01T01:00:00Z"))
    client = new QueryClient()
    client.setQueryData(shiftsKeys.groups(11), [])
    client.setQueryData(shiftsKeys.mine(11), grant)
    mockRead.mockReset().mockResolvedValue(grant)
})
afterEach(() => {
    client.clear()
    onlineManager.setOnline(true)
    jest.restoreAllMocks()
    jest.useRealTimers()
})
it("checks again on immediate remount before displaying cached Mine", async () => {
    const first = openMine()
    await waitFor(visible)
    first.unmount()
    mockRead.mockResolvedValue([])
    openMine()
    hidden()
    await waitFor(revoked)
    expect(mockRead).toHaveBeenCalledTimes(2)
})
it("rechecks an open grant within 15 seconds and hides it during the read", async () => {
    openMine()
    await waitFor(visible)
    let finish!: (value: unknown[]) => void
    mockRead.mockReturnValue(
        new Promise(resolve => {
            finish = resolve
        }),
    )
    act(() => jest.advanceTimersByTime(15000))
    expect(mockRead).toHaveBeenCalledTimes(2)
    await waitFor(hidden)
    await act(async () => finish([]))
    await waitFor(revoked)
    hidden()
})
it("checks even a fresh grant on foreground", async () => {
    const spy = jest.spyOn(AppState, "addEventListener")
    openMine()
    await waitFor(visible)
    mockRead.mockResolvedValue([])
    const change = spy.mock.calls.find(([event]) => event === "change")?.[1]
    act(() => change?.("background"))
    hidden()
    act(() => change?.("active"))
    hidden()
    await waitFor(revoked)
})
it("checks a cached grant when Group access ends during the visit", async () => {
    client.setQueryData(shiftsKeys.groups(11), [{ group_id: 7, name: "Stjernesalen" }])
    openMine()
    visible()
    mockRead.mockResolvedValue([])
    act(() => {
        client.setQueryData(shiftsKeys.groups(11), [])
    })
    await waitFor(revoked)
    hidden()
})
it("blocks paused reads offline", () => {
    onlineManager.setOnline(false)
    openMine()
    hidden()
    expect(client.getQueryState(shiftsKeys.mine(11))?.fetchStatus).toBe("paused")
})
it("keeps cached data hidden after a failed check and retry", async () => {
    mockRead.mockRejectedValue(new Error("offline"))
    openMine()
    hidden()
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 2500 })
    hidden()
})
it("expires at the exclusive departure even before the next read", async () => {
    mockRead.mockResolvedValue([{ ...grant[0], leaves_at: "2027-01-01T01:00:02Z" }])
    openMine()
    await waitFor(visible)
    act(() => jest.advanceTimersByTime(2000))
    revoked()
})
it("leaves independent Group access on the normal cache policy", () => {
    client.setQueryData(shiftsKeys.groups(11), [{ group_id: 7, name: "Stjernesalen" }])
    openMine()
    act(() => jest.advanceTimersByTime(16000))
    visible()
    expect(screen.getByText("Ledige")).toBeTruthy()
    expect(mockRead).not.toHaveBeenCalled()
})
