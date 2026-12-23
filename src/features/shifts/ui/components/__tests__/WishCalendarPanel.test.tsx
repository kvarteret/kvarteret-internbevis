jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
const mockCalendar = { view: undefined as unknown, isPending: false, error: null as unknown }
const mockSelectMonth = jest.fn()
jest.mock("@/features/shifts/vm/useWishCalendar", () => ({
    useWishCalendar: () => ({
        view: mockCalendar.view,
        isPending: mockCalendar.isPending,
        error: mockCalendar.error,
        selectMonth: mockSelectMonth,
        refetch: jest.fn().mockResolvedValue({ isSuccess: true }),
    }),
}))

import { act, fireEvent, render, screen, within } from "@testing-library/react-native"
import { createShiftsApiError } from "@/features/shifts/domain/shiftsError"
import { WishCalendarPanel } from "@/features/shifts/ui/components/WishCalendarPanel"

const shift = (id: number, day: string, overrides: Record<string, unknown> = {}) => ({
    shift_id: id,
    shift_number: id % 2 ? 1 : 2,
    group_id: 1,
    group_name: "Stjerne",
    day,
    starts_at: `${day}T${id % 2 ? "11:30" : "17:00"}:00+01:00`,
    ends_at: `${day}T20:00:00+01:00`,
    title: id % 2 ? "Dagskift" : "Kveldsskift",
    answer: null,
    accepts_wishes: true,
    past: false,
    ...overrides,
})

const month = (shifts: unknown[], overrides: Record<string, unknown> = {}) => ({
    month: "2026-12",
    months: [{ month: "2026-11" }, { month: "2026-12" }],
    mine: [],
    shifts,
    ...overrides,
})

const day = (label: string) => screen.getByLabelText(new RegExp(`^${label}:`))

describe("WishCalendarPanel", () => {
    beforeEach(() => {
        jest.clearAllMocks()
        mockCalendar.isPending = false
        mockCalendar.error = null
        mockCalendar.view = month([
            shift(1, "2026-12-04", { answer: "want" }),
            shift(2, "2026-12-04", { answer: "cannot" }),
            shift(3, "2026-12-11"),
            shift(4, "2026-12-11"),
            shift(5, "2026-12-18", { accepts_wishes: false, answer: "can" }),
        ])
    })

    it("shows the month, text equivalents of the dot colours and the not-set state", () => {
        render(<WishCalendarPanel />)
        expect(screen.getByText("Desember 2026")).toBeTruthy()
        expect(day("4. desember").props.accessibilityLabel).toBe(
            "4. desember: Dagskift vil, Kveldsskift kan ikke",
        )
        expect(day("11. desember").props.accessibilityLabel).toBe(
            "11. desember: Dagskift ikke satt, Kveldsskift ikke satt",
        )
        expect(day("18. desember").props.accessibilityLabel).toContain("uka er publisert")
        expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    })

    it("hides clear without the draft adapter", () => {
        render(<WishCalendarPanel />)
        fireEvent.press(day("11. desember"))
        expect(screen.queryByText("Fjern svar")).toBeNull()
    })

    it("has no action bar without a selection, and shows it with one", () => {
        render(<WishCalendarPanel />)
        expect(screen.queryByTestId("wish-action-bar")).toBeNull()
        expect(screen.queryByText("Vil gjerne")).toBeNull()
        fireEvent.press(day("4. desember"))
        const bar = screen.getByTestId("wish-action-bar")
        expect(within(bar).getByText("1 dag valgt")).toBeTruthy()
        for (const label of ["Vil gjerne", "Kan", "Kan ikke"]) {
            expect(within(bar).getAllByText(label).length).toBeGreaterThan(0)
        }
        fireEvent.press(day("4. desember"))
        expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    })

    it("keeps 'Forklaring' collapsed until pressed, then shows the hint and the legend", () => {
        render(<WishCalendarPanel />)
        expect(screen.getByText("Forklaring")).toBeTruthy()
        expect(screen.queryByText(/Hver prikk er ett skift/)).toBeNull()
        expect(screen.queryByText("dine skift")).toBeNull()
        fireEvent.press(screen.getByText("Forklaring"))
        expect(screen.getByText(/Hver prikk er ett skift/)).toBeTruthy()
        for (const label of ["vil", "kan", "kan ikke", "ikke satt", "dine skift"]) {
            expect(screen.getAllByText(label).length).toBeGreaterThan(0)
        }
        fireEvent.press(screen.getByText("Forklaring"))
        expect(screen.queryByText(/Hver prikk er ett skift/)).toBeNull()
    })

    it("selects every selectable day of a weekday with its letter, not the published one", () => {
        render(<WishCalendarPanel />)
        fireEvent.press(screen.getByLabelText("Velg alle fredager"))
        expect(screen.getByText("2 dager valgt")).toBeTruthy()
        expect(day("18. desember").props.accessibilityState.selected).toBe(false)
    })

    it("explains a published day and does not select it", () => {
        render(<WishCalendarPanel />)
        fireEvent.press(day("18. desember"))
        expect(screen.getByText("Uka er publisert")).toBeTruthy()
        expect(day("18. desember").props.accessibilityState.selected).toBe(false)
    })

    it("says nothing for a past day", () => {
        mockCalendar.view = month([shift(1, "2026-12-02", { past: true, accepts_wishes: false })])
        render(<WishCalendarPanel />)
        fireEvent.press(day("2. desember"))
        expect(screen.queryByText("Uka er publisert")).toBeNull()
    })

    it("hides 'Svaret gjelder' when the only bar has one shift a day", () => {
        mockCalendar.view = month([
            shift(1, "2026-12-04"),
            shift(2, "2026-12-11"),
            shift(3, "2026-12-18"),
        ])
        render(<WishCalendarPanel />)
        expect(screen.queryByText("Svaret gjelder")).toBeNull()
        expect(screen.queryByText("Alle skift")).toBeNull()
    })

    it("steps through the months and stops at both ends", () => {
        mockCalendar.view = month([shift(1, "2026-12-04")], {
            months: [
                { month: "2026-09" },
                { month: "2026-10" },
                { month: "2026-11" },
                { month: "2026-12" },
            ],
        })
        render(<WishCalendarPanel />)
        fireEvent.press(screen.getByLabelText("Neste måned"))
        expect(mockSelectMonth).not.toHaveBeenCalled()
        expect(screen.getByLabelText("Neste måned").props.accessibilityState.disabled).toBe(true)
        fireEvent.press(screen.getByLabelText("Forrige måned"))
        expect(mockSelectMonth).toHaveBeenCalledWith("2026-11")
    })

    it("does not step before the first month", () => {
        mockCalendar.view = month([shift(1, "2026-11-04")], {
            month: "2026-11",
        })
        render(<WishCalendarPanel />)
        expect(screen.getByLabelText("Forrige måned").props.accessibilityState.disabled).toBe(true)
        fireEvent.press(screen.getByLabelText("Forrige måned"))
        expect(mockSelectMonth).not.toHaveBeenCalled()
        fireEvent.press(screen.getByLabelText("Neste måned"))
        expect(mockSelectMonth).toHaveBeenCalledWith("2026-12")
    })

    it("shows the month name between the buttons", () => {
        render(<WishCalendarPanel />)
        expect(screen.getByText("Desember 2026")).toBeTruthy()
    })

    it("shows an earlier month dimmed, not selectable, with the answers and the read-only line", () => {
        mockCalendar.view = month(
            [shift(1, "2026-11-04", { past: true, accepts_wishes: false, answer: "want" })],
            {
                month: "2026-11",
                mine: [
                    {
                        placementId: 9,
                        title: "Vakt",
                        start: "2026-12-04T12:00:00Z",
                        day: "2026-11-04",
                        groupId: 1,
                        groupName: "Stjerne",
                    },
                ],
            },
        )
        render(<WishCalendarPanel />)
        expect(screen.getByText("Denne måneden kan ikke endres")).toBeTruthy()
        expect(day("4. november").props.accessibilityLabel).toContain("vil")
        expect(day("4. november").props.accessibilityLabel).toContain("du har skift")
        fireEvent.press(day("4. november"))
        expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    })

    it("does not show the read-only line when a day can be changed", () => {
        render(<WishCalendarPanel />)
        expect(screen.queryByText("Denne måneden kan ikke endres")).toBeNull()
    })

    it.each([
        ["four rows", "2027-02"],
        ["five rows", "2026-12"],
        ["six rows", "2026-11"],
    ])("renders six week rows for a month with %s", (_name, key) => {
        mockCalendar.view = month([], { month: key })
        render(<WishCalendarPanel />)
        expect(screen.getAllByTestId("wish-week-row")).toHaveLength(6)
    })

    it("shows loading and error states", () => {
        mockCalendar.view = undefined
        mockCalendar.isPending = true
        const { unmount } = render(<WishCalendarPanel />)
        expect(screen.queryByText("Desember 2026")).toBeNull()
        unmount()
        mockCalendar.isPending = false
        mockCalendar.error = createShiftsApiError({ kind: "network", message: "x" })
        render(<WishCalendarPanel />)
        expect(screen.getByText("Prøv igjen")).toBeTruthy()
    })
})

it("a linked Week limits answers and placements to its Bar across the month boundary", () => {
    const scope = { groupId: 1, monday: "2026-11-30" }
    mockCalendar.view = month([shift(5, "2026-11-30")], { month: "2026-11" })
    const panel = render(<WishCalendarPanel scope={scope} />)
    fireEvent.press(day("30. november"))
    expect(screen.getByTestId("wish-action-bar")).toBeTruthy()
    fireEvent.press(screen.getByLabelText("Neste måned"))
    expect(mockSelectMonth).toHaveBeenCalledWith("2026-12")
    mockCalendar.view = month(
        [shift(1, "2026-12-04"), shift(2, "2026-12-04", { group_id: 2 }), shift(3, "2026-12-11")],
        {
            mine: [
                {
                    placementId: 9,
                    title: "Vakt",
                    start: "2026-12-04T12:00:00Z",
                    day: "2026-12-04",
                    groupId: 2,
                    groupName: "Sibling",
                },
            ],
        },
    )
    panel.rerender(<WishCalendarPanel scope={scope} />)
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    expect(screen.queryByText("Sibling")).toBeNull()
    expect(day("4. desember").props.accessibilityLabel).toBe("4. desember: Dagskift ikke satt")
    expect(day("11. desember").props.accessibilityLabel).not.toContain("Dagskift")
    fireEvent.press(day("4. desember"))
    expect(screen.getByTestId("wish-action-bar")).toBeTruthy()
})

describe("draft actions", () => {
    const original = { shift_id: 1, answer: null, inherit: true, revision: "a" }
    const saved = { ...original, answer: "want" as const, inherit: false, revision: "b" }
    const press = (text: string) => fireEvent.press(screen.getByText(text))
    const save = async () =>
        act(async () => {
            press("Vil gjerne")
        })
    const mount = () => {
        mockCalendar.view = month([
            shift(1, "2026-12-04"),
            shift(2, "2026-12-04", { group_id: 2, group_name: "Sibling" }),
        ])
        const adapter = {
            snapshot: jest.fn().mockResolvedValue([original]),
            save: jest.fn().mockResolvedValue([saved]),
        }
        render(<WishCalendarPanel draft={adapter} />)
        press("Stjerne")
        fireEvent.press(day("4. desember"))
        return adapter
    }
    beforeEach(() => {
        jest.useFakeTimers()
    })
    afterEach(() => {
        jest.useRealTimers()
    })
    it("shows the number of confirmed changes", async () => {
        mount()
        await save()
        expect(screen.getByText("✓ 1 skift oppdatert")).toBeTruthy()
    })
    const doubleTap = (text: string) =>
        act(async () => {
            press(text)
            press(text)
        })
    it("starts one snapshot and keeps one usable undo for rapid taps", async () => {
        const adapter = mount()
        await doubleTap("Vil gjerne")
        expect(adapter.snapshot).toHaveBeenCalledTimes(1)
        expect(adapter.save).toHaveBeenCalledTimes(1)
        await doubleTap("Angre")
        expect(adapter.save).toHaveBeenCalledTimes(2)
        expect(adapter.save).toHaveBeenLastCalledWith([{ ...original, revision: saved.revision }])
        expect(screen.queryByText("Angre")).toBeNull()
    })
    it("retries the rejected choice on the same selection", async () => {
        const adapter = mount()
        adapter.save.mockRejectedValueOnce(new Error("offline"))
        await save()
        await doubleTap("Prøv igjen")
        expect(adapter.save).toHaveBeenCalledTimes(2)
        expect(adapter.save).toHaveBeenLastCalledWith([
            { ...original, answer: "want", inherit: false },
        ])
    })
    it("abandons a pending snapshot even if the original Bar is reopened", async () => {
        const adapter = mount()
        let resume!: () => void
        adapter.snapshot.mockReturnValueOnce(
            new Promise(resolve => {
                resume = () => resolve([original])
            }),
        )
        await save()
        press("Sibling")
        press("Stjerne")
        await act(async () => resume())
        expect(adapter.save).not.toHaveBeenCalled()
    })
    it.each([
        "snapshot",
        "save",
    ] as const)("keeps the last confirmed undo after failed %s until its original deadline", async step => {
        const adapter = mount()
        await save()
        expect(screen.getByText("Angre")).toBeTruthy()
        act(() => jest.advanceTimersByTime(4000))
        adapter[step].mockRejectedValueOnce(new Error("refused"))
        await save()
        expect(screen.getByText("Angre")).toBeTruthy()
        act(() => jest.advanceTimersByTime(1000))
        expect(screen.queryByText("Angre")).toBeNull()
    })
    it("blocks mutations until a failed save has been checked against Personal", async () => {
        const adapter = mount()
        await save()
        let resume!: () => void
        adapter.snapshot.mockResolvedValueOnce([original]).mockReturnValueOnce(
            new Promise(resolve => {
                resume = () => resolve([original])
            }),
        )
        adapter.save.mockRejectedValueOnce(new Error("lost reply"))
        await save()
        expect(screen.getByText("Vil gjerne")).toBeDisabled()
        expect(screen.queryByText("Angre")).toBeNull()
        await act(async () => resume())
        expect(screen.getByText("Angre")).toBeTruthy()
    })
    it("does not revive an expired action after returning from Alle", async () => {
        mount()
        await save()
        press("Alle")
        act(() => jest.advanceTimersByTime(5001))
        press("Stjerne")
        expect(screen.queryByText("Angre")).toBeNull()
    })
    it("a successful sibling save supersedes the first Bar's undo", async () => {
        const adapter = mount()
        await save()
        press("Sibling")
        fireEvent.press(day("4. desember"))
        adapter.snapshot.mockResolvedValueOnce([{ ...original, shift_id: 2 }])
        adapter.save.mockResolvedValueOnce([{ ...saved, shift_id: 2, revision: "c" }])
        await save()
        expect(screen.getByText("Angre")).toBeTruthy()
        press("Stjerne")
        expect(screen.queryByText("Angre")).toBeNull()
        press("Sibling")
        await act(async () => {
            press("Angre")
        })
        expect(adapter.save).toHaveBeenLastCalledWith([{ ...original, shift_id: 2, revision: "c" }])
        expect(screen.queryByText("Angre")).toBeNull()
    })
    it("keeps an Alle action out of individual Bars", async () => {
        const adapter = mount()
        press("Alle")
        fireEvent.press(day("4. desember"))
        await act(async () => {
            fireEvent.press(screen.getAllByText("Vil gjerne")[0])
        })
        expect(screen.getByText("Angre")).toBeTruthy()
        press("Stjerne")
        expect(screen.queryByText("Angre")).toBeNull()
        press("Sibling")
        expect(screen.queryByText("Angre")).toBeNull()
        press("Alle")
        await act(async () => {
            press("Angre")
        })
        expect(adapter.save).toHaveBeenLastCalledWith([{ ...original, revision: "b" }])
    })
    it.each([
        "unreadable",
        "changed",
    ])("blocks writes on %s revisions after a lost reply", async result => {
        const adapter = mount()
        await save()
        adapter.snapshot.mockResolvedValueOnce([original])
        if (result === "changed") adapter.snapshot.mockResolvedValueOnce([saved])
        else adapter.snapshot.mockRejectedValueOnce(new Error("offline"))
        adapter.save.mockRejectedValueOnce(new Error("lost reply"))
        await save()
        expect(screen.queryByText("Angre")).toBeNull()
        expect(screen.getByText("Vil gjerne")).toBeDisabled()
        await save()
        expect(adapter.save).toHaveBeenCalledTimes(2)
        await act(async () => press("Hent svar på nytt"))
        expect(screen.getByText("Vil gjerne")).toBeEnabled()
    })
})
