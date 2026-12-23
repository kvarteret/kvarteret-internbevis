jest.mock("@/app/providers/SessionProvider", () => ({
    useSession: () => ({ user: { id: 41 } }),
}))
jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
const mockListPlacements = jest.fn()
const mockListGroups = jest.fn()
jest.mock("@/features/shifts/vm/useShiftsRepository", () => ({
    useShiftsRepository: () => ({ listGroups: mockListGroups, listPlacements: mockListPlacements }),
}))
jest.mock("@/features/shifts/ui/components/MyShiftsList", () => ({
    MyShiftsList: () => null,
}))
jest.mock("@/features/shifts/ui/components/WishCalendarPanel", () => ({
    WishCalendarPanel: () => null,
}))
jest.mock("@/features/shifts/ui/components/OpenShiftsList", () => ({
    OpenShiftsList: () => null,
}))

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native"
import { ShiftsScreen } from "@/features/shifts/ui/screens/ShiftsScreen"
import { shiftsKeys } from "@/features/shifts/vm/useShiftsQueries"

const current = () => [
    {
        starts_at: new Date(Date.now() - 3600000).toISOString(),
        ends_at: new Date(Date.now() + 3600000).toISOString(),
    },
]

const enter = (
    cached: ReturnType<typeof current>,
    recovered: ReturnType<typeof current>,
    requestedTab?: string,
    limited = false,
) => {
    const client = new QueryClient({
        defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } },
    })
    client.setQueryData(shiftsKeys.mine(41), cached, { updatedAt: Date.now() - 60000 })
    mockListGroups.mockResolvedValue(limited ? [] : [{ group_id: 7, name: "Stjernesalen" }])
    // Fail the stale read and its automatic retry. Only the next read succeeds.
    mockListPlacements
        .mockReset()
        .mockRejectedValueOnce(new Error("offline"))
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue(recovered)
    render(
        <QueryClientProvider client={client}>
            <ShiftsScreen requestedTab={requestedTab} />
        </QueryClientProvider>,
    )
    return client
}

it("waits for a successful retry after withdrawal instead of trusting cached Mine", async () => {
    enter(current(), [])
    const retry = await screen.findByText("Prøv igjen")
    expect(screen.queryByRole("tab", { selected: true })).toBeNull()
    fireEvent.press(retry)
    expect(await screen.findByRole("tab", { name: "Ønsker", selected: true })).toBeTruthy()
})

it("opens Mine on retry after publication despite a stale empty list", async () => {
    enter([], current())
    const retry = await screen.findByText("Prøv igjen")
    expect(screen.queryByRole("tab", { selected: true })).toBeNull()
    fireEvent.press(retry)
    expect(await screen.findByRole("tab", { name: "Mine (1)", selected: true })).toBeTruthy()
})

it("keeps a targeted calendar and a later manual choice through failed and recovered reads", async () => {
    const client = enter([], current(), "wishes")
    await waitFor(() => expect(client.getQueryState(shiftsKeys.mine(41))?.status).toBe("error"))
    expect(screen.getByRole("tab", { name: "Ønsker", selected: true })).toBeTruthy()
    fireEvent.press(screen.getByText("Ledige"))
    await act(async () => {
        await client.refetchQueries({ queryKey: shiftsKeys.mine(41) })
    })
    expect(await screen.findByText("Mine (1)")).toBeTruthy()
    expect(screen.getByRole("tab", { name: "Ledige", selected: true })).toBeTruthy()
})

it("hides cached limited Mine on failure and checks access again on retry", async () => {
    enter(current(), [], "open", true)
    const retry = await screen.findByText("Prøv igjen")
    expect(mockListPlacements).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole("tab")).toBeNull()
    fireEvent.press(retry)
    expect(await screen.findByText("Ingen av barene dine bruker Skiftlista ennå.")).toBeTruthy()
    expect(mockListPlacements).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole("tab")).toBeNull()
})
