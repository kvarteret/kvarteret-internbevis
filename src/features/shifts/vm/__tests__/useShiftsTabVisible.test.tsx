let mockUser: { id: number } | null = { id: 41 }
jest.mock("@/app/providers/SessionProvider", () => ({
    useSession: () => ({ user: mockUser }),
}))
const mockListPlacements = jest.fn()
const mockListGroups = jest.fn()
jest.mock("@/features/shifts/vm/useShiftsRepository", () => ({
    useShiftsRepository: () => ({ listGroups: mockListGroups, listPlacements: mockListPlacements }),
}))
const mockStore: Record<string, string> = {}
jest.mock("@/core/storage/asyncStorage", () => ({
    getStoredValue: async (key: string) => mockStore[key] ?? null,
    setStoredValue: async (key: string, value: string) => {
        mockStore[key] = value
    },
}))

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react-native"
import type React from "react"
import { AppState } from "react-native"
import { createShiftsApiError } from "@/features/shifts/domain/shiftsError"
import { useShiftsTabVisible } from "@/features/shifts/vm/useShiftsTabVisible"

const group = { group_id: 1, name: "Stjernesalen" }

const setup = () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    return { queryClient, ...renderHook(() => useShiftsTabVisible(), { wrapper }) }
}

beforeEach(() => {
    mockUser = { id: 41 }
    mockListGroups.mockReset()
    mockListPlacements.mockReset().mockResolvedValue([])
    for (const key of Object.keys(mockStore)) delete mockStore[key]
})

describe("useShiftsTabVisible", () => {
    it("hides the tab while loading, then shows it when a group comes back", async () => {
        let resolve: (value: unknown) => void = () => undefined
        mockListGroups.mockReturnValue(new Promise(r => (resolve = r)))
        const { result } = setup()
        expect(result.current).toBe(false)
        await act(async () => resolve([group]))
        await waitFor(() => expect(result.current).toBe(true))
    })

    it("never shows it for someone with no group", async () => {
        mockListGroups.mockResolvedValue([])
        const { result } = setup()
        await waitFor(() => expect(mockListGroups).toHaveBeenCalled())
        expect(result.current).toBe(false)
        await waitFor(() => expect(mockStore["skiftlista.tab.41"]).toBe("0"))
        expect(result.current).toBe(false)
    })

    it("hides it when signed out and does not ask Personal", () => {
        mockUser = null
        const { result } = setup()
        expect(result.current).toBe(false)
        expect(mockListGroups).not.toHaveBeenCalled()
    })

    it("keeps the tab for someone who had it when the first request fails", async () => {
        mockStore["skiftlista.tab.41"] = "1"
        mockListGroups.mockRejectedValue(
            createShiftsApiError({ kind: "network", message: "offline" }),
        )
        const { result } = setup()
        await waitFor(() => expect(result.current).toBe(true))
        await waitFor(() => expect(mockListGroups).toHaveBeenCalled())
        expect(result.current).toBe(true)
    })

    it("hides it when the first request fails and the phone remembers nothing", async () => {
        mockListGroups.mockRejectedValue(
            createShiftsApiError({ kind: "network", message: "offline" }),
        )
        const { result } = setup()
        await waitFor(() => expect(mockListGroups).toHaveBeenCalled())
        expect(result.current).toBe(false)
    })

    it("keeps the tab when a later refetch fails, since the old answer stays", async () => {
        mockListGroups.mockResolvedValueOnce([group])
        const { result, queryClient } = setup()
        await waitFor(() => expect(result.current).toBe(true))
        mockListGroups.mockRejectedValue(createShiftsApiError({ kind: "server", message: "500" }))
        await act(async () => {
            await queryClient.refetchQueries({ queryKey: ["shifts", 41, "groups"] })
        })
        expect(result.current).toBe(true)
    })

    it("shows the tab when a verv arrives while the app is open, on return to the app", async () => {
        let listener: (state: string) => void = () => undefined
        jest.spyOn(AppState, "addEventListener").mockImplementation(((
            _: string,
            fn: (s: string) => void,
        ) => {
            listener = fn
            return { remove: jest.fn() }
        }) as never)
        mockListGroups.mockResolvedValueOnce([])
        const { result, queryClient } = setup()
        await waitFor(() => expect(mockListGroups).toHaveBeenCalledTimes(1))
        expect(result.current).toBe(false)
        // The answer is 5 minutes old by now.
        queryClient.invalidateQueries({ queryKey: ["shifts", 41, "groups"], refetchType: "none" })
        mockListGroups.mockResolvedValue([group])
        await act(async () => listener("active"))
        await waitFor(() => expect(result.current).toBe(true))
    })

    it("drops the tab when a verv is removed", async () => {
        mockListGroups.mockResolvedValueOnce([group])
        const { result, queryClient } = setup()
        await waitFor(() => expect(result.current).toBe(true))
        mockListGroups.mockResolvedValue([])
        await act(async () => {
            await queryClient.refetchQueries({ queryKey: ["shifts", 41, "groups"] })
        })
        await waitFor(() => expect(result.current).toBe(false))
    })
})

describe("useShiftsTabVisible, on the tab", () => {
    it("keeps the tab for someone standing on it, even with no group", async () => {
        mockListGroups.mockResolvedValue([])
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        )
        const { result } = renderHook(() => useShiftsTabVisible({ keepWhileOpen: true }), {
            wrapper,
        })
        await waitFor(() => expect(mockListGroups).toHaveBeenCalled())
        expect(result.current).toBe(true)
    })

    it("does not keep it once signed out", () => {
        mockUser = null
        const queryClient = new QueryClient()
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        )
        const { result } = renderHook(() => useShiftsTabVisible({ keepWhileOpen: true }), {
            wrapper,
        })
        expect(result.current).toBe(false)
    })
})
it("shows Skift for a helper until their last published placement is withdrawn", async () => {
    mockListGroups.mockResolvedValue([])
    mockListPlacements.mockResolvedValue([{ ends_at: "2999-01-01T02:00:00Z" }])
    const { result, queryClient } = setup()
    await waitFor(() => expect(result.current).toBe(true))
    mockListPlacements.mockResolvedValue([])
    await act(async () => {
        await queryClient.refetchQueries({ queryKey: ["shifts", 41, "mine"] })
    })
    await waitFor(() => expect(result.current).toBe(false))
})

it("rechecks fresh helper access on foreground away from the tab", async () => {
    const spy = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() })
    mockListGroups.mockResolvedValue([])
    mockListPlacements.mockResolvedValue([{ ends_at: "2999-01-01T02:00:00Z" }])
    const { result } = setup()
    await waitFor(() => expect(result.current).toBe(true))
    mockListPlacements.mockResolvedValue([])
    const change = spy.mock.calls.filter(([event]) => event === "change").at(-1)?.[1]
    act(() => change?.("active"))
    await waitFor(() => expect(result.current).toBe(false))
    spy.mockRestore()
})
