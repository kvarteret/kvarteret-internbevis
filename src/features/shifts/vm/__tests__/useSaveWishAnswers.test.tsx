jest.mock("@/app/providers/SessionProvider", () => ({
    useSession: () => ({ user: { id: 41 } }),
}))
const mockRepository = { setWishes: jest.fn() }
jest.mock("@/features/shifts/vm/useShiftsRepository", () => ({
    useShiftsRepository: () => mockRepository,
}))

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react-native"
import type React from "react"
import { useSaveWishAnswers } from "@/features/shifts/vm/useSaveWishAnswers"

it("ignores rapid legacy saves and allows retry after refusal", async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(() => useSaveWishAnswers(), { wrapper })
    const shifts = [
        {
            shift_id: 11,
            group_id: 1,
            group_name: "Stjerne",
            title: "Vakt",
            day: "2027-01-11",
            starts_at: "2027-01-11T11:30:00+01:00",
            answer: null,
            accepts_wishes: true,
            past: false,
        },
    ]
    const { setWishes } = mockRepository
    setWishes.mockRejectedValueOnce(Error("offline")).mockResolvedValue(undefined)
    const save = () => result.current.save(shifts, "can")
    await act(async () => {
        expect(await Promise.all([save(), save()])).toEqual([false, false])
    })
    expect(setWishes).toHaveBeenCalledTimes(1)
    expect(result.current.feedback?.kind).toBe("error")
    await act(async () => {
        expect(await Promise.all([save(), save()])).toEqual([true, false])
    })
    expect(setWishes).toHaveBeenCalledTimes(2)
    expect(setWishes.mock.calls[1]).toEqual(setWishes.mock.calls[0])
    expect(result.current.feedback?.kind).toBe("success")
})
