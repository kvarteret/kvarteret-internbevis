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
jest.mock("@/app/providers/SessionProvider", () => ({
    useSession: () => ({ user: { id: mockAccount } }),
}))
let mockAccount = 11
const mockReport = jest.fn()
const mockRead = jest.fn()
jest.mock("@/features/shifts/vm/useShiftsRepository", () => ({
    useShiftsRepository: () => ({ listPlacements: mockRead, reportAbsence: mockReport }),
}))

import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native"
import { AppState, ScrollView } from "react-native"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"
import { shiftsKeys } from "@/features/shifts/vm/useShiftsQueries"

const grant = [
    {
        title: "mine-list",
        placement_id: 5,
        venue: "Test",
        place_kind: "bartender",
        starts_at: "2027-01-01T00:00:00Z",
        ends_at: "2027-01-01T03:00:00Z",
    },
]
let client: QueryClient
const mine = () => (
    <QueryClientProvider client={client}>
        <ShiftsScreen requestedTab="mine" />
    </QueryClientProvider>
)
const openMine = () => render(mine())
const hidden = () => expect(screen.queryByText("mine-list")).toBeNull()
const visible = () => expect(screen.getByText("mine-list")).toBeTruthy()
const revoked = () =>
    expect(screen.getByText("Ingen av barene dine bruker Skiftlista ennå.")).toBeTruthy()
beforeEach(() => {
    mockAccount = 11
    mockReport.mockReset()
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

const edit = async () => {
    const view = openMine()
    await waitFor(visible)
    fireEvent.press(screen.getAllByText("Kan ikke komme")[0])
    fireEvent.changeText(screen.getByPlaceholderText(/.+/), "draft-23")
    expect(screen.getByDisplayValue("draft-23")).toBeTruthy()
    return view
}

const startCheck = async () => {
    let finish!: (items: unknown[]) => void
    mockRead.mockReturnValueOnce(
        new Promise(resolve => {
            finish = resolve
        }),
    )
    act(() => jest.advanceTimersByTime(15000))
    await waitFor(hidden)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
    expect(screen.queryByText("Meld fravær")).toBeNull()
    return async (items: unknown[]) => {
        await act(async () => finish(items))
    }
}

it("restores the prompt and scroll offset only after a slow unchanged check", async () => {
    await edit()
    const offset = { x: 0, y: 320 }
    fireEvent.scroll(screen.UNSAFE_getByType(ScrollView), {
        nativeEvent: { contentOffset: offset },
    })
    const finish = await startCheck()
    act(() => jest.advanceTimersByTime(31000))
    hidden()
    expect(mockRead).toHaveBeenCalledTimes(2)
    await finish([{ ...grant[0] }])
    await waitFor(visible)
    expect(screen.getByDisplayValue("draft-23").props.autoFocus).toBe(true)
    expect(screen.UNSAFE_getByType(ScrollView).props.contentOffset).toEqual(offset)
    expect(mockReport).not.toHaveBeenCalled()
})

it("keeps one pending submission disabled through verification and handles its result", async () => {
    let done!: () => void
    mockReport.mockReturnValueOnce(
        new Promise<void>(resolve => {
            done = resolve
        }),
    )
    await edit()
    fireEvent.press(screen.getByText("Meld fravær"))
    await waitFor(() => expect(mockReport).toHaveBeenCalledWith(5, "draft-23"))
    const finish = await startCheck()
    await finish(grant)
    await waitFor(visible)
    expect(screen.getByDisplayValue("draft-23").props.editable).toBe(false)
    fireEvent.press(screen.getByText("Meld fravær"))
    expect(mockReport).toHaveBeenCalledTimes(1)
    await act(async () => done())
    await waitFor(() =>
        expect(screen.getByText("Fraværet er registrert. Ingen varsles automatisk.")).toBeTruthy(),
    )
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})

it.each([
    { placement_id: 6 },
    { venue: "Changed" },
])("drops the draft when the grant changes %j", async change => {
    await edit()
    const finish = await startCheck()
    await finish([{ ...grant[0], ...change }])
    await waitFor(visible)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
    await act(async () => {
        await client.invalidateQueries({ queryKey: shiftsKeys.mine(11) })
    })
    await waitFor(visible)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})

it("discards the draft on account switch even if the old check finishes last", async () => {
    const view = await edit()
    const finish = await startCheck()
    client.setQueryData(shiftsKeys.groups(12), [])
    client.setQueryData(shiftsKeys.mine(12), grant)
    mockAccount = 12
    view.rerender(mine())
    await waitFor(visible)
    await finish(grant)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})

it("clears a failed check's draft before retry", async () => {
    await edit()
    mockRead.mockRejectedValue(new Error("offline"))
    act(() => jest.advanceTimersByTime(15000))
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 2500 })
    mockRead.mockResolvedValue(grant)
    fireEvent.press(screen.getByText("Prøv igjen"))
    await waitFor(visible)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})

it("ends the draft with the visit", async () => {
    const view = await edit()
    view.unmount()
    openMine()
    await waitFor(visible)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})

it("expires during verification even if a later read extends the Placement", async () => {
    mockRead.mockResolvedValueOnce([{ ...grant[0], leaves_at: "2027-01-01T01:00:18Z" }])
    await edit()
    const finish = await startCheck()
    act(() => jest.advanceTimersByTime(4000))
    await finish(grant)
    await waitFor(visible)
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})

it("keeps an unchanged draft across foreground verification without showing cached data", async () => {
    const spy = jest.spyOn(AppState, "addEventListener")
    await edit()
    const change = spy.mock.calls.find(([event]) => event === "change")?.[1]
    act(() => change?.("background"))
    hidden()
    act(() => change?.("active"))
    hidden()
    await waitFor(visible)
    expect(screen.getByDisplayValue("draft-23")).toBeTruthy()
})

it("keeps only the surviving Placement's draft when another is removed", async () => {
    const other = { ...grant[0], placement_id: 7, title: "Other" }
    mockRead.mockResolvedValue([...grant, other])
    await edit()
    fireEvent.press(screen.getAllByText("Kan ikke komme")[0])
    fireEvent.changeText(screen.getByDisplayValue(""), "other draft")
    const finish = await startCheck()
    await finish([other])
    await waitFor(() => expect(screen.getByText("Other")).toBeTruthy())
    expect(screen.getByDisplayValue("other draft")).toBeTruthy()
    expect(screen.queryByDisplayValue("draft-23")).toBeNull()
})
