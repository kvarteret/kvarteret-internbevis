jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111" }),
}))
let mockLegacy = false
const mockView = {
    month: "2027-01",
    months: [{ month: "2027-01" }],
    mine: [] as WishCalendarView["mine"],
    shifts: [] as WishCalendarShift[],
}
jest.mock("@/features/shifts/vm/useWishCalendar", () => ({
    useWishCalendar: () => ({
        view: mockView,
        legacy: mockLegacy ? { save: mockSave } : undefined,
        refetch: jest.fn(),
    }),
}))
const mockSave = jest.fn().mockResolvedValue(true)
jest.mock("@/features/shifts/vm/useSaveWishAnswers", () => ({
    useSaveWishAnswers: () => ({ save: mockSave }),
}))

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react-native"
import i18n from "i18next"
import { wishItemSchema } from "@/features/shifts/domain/shiftsSchemas"
import {
    buildWishCalendarView,
    type WishCalendarShift,
    type WishCalendarView,
} from "@/features/shifts/domain/wishCalendar"
import { wishTimes } from "@/features/shifts/domain/wishTimes"
import { WishCalendarPanel } from "@/features/shifts/ui/components/WishCalendarPanel"

const shift = (id: number, date: number, evening = false, bar = 1) => {
    const day = `2027-01-${String(date)}`
    const item = wishItemSchema.parse({
        shift_id: id,
        group_id: bar,
        shift_number: evening ? 2 : 1,
        title: "Vakt",
        starts_at: day + (evening ? "T16:30:00+01:00" : "T11:30:00+01:00"),
        ends_at: day + (evening ? "T22:00:00+01:00" : "T17:00:00+01:00"),
        answer: null,
        future: { extra: true },
    })
    return buildWishCalendarView({
        month: "2027-01",
        today: "2027-01-01",
        now: new Date("2027-01-01"),
        groups: [{ group_id: bar, name: `Bar ${String(bar)}` }],
        placements: [],
        wishes: [item],
    }).shifts[0]
}
beforeEach(() => {
    mockLegacy = false
    mockSave.mockClear()
    mockView.mine = []
})
const monday = () => fireEvent.press(screen.getByLabelText("Velg alle mandager"))
it("uses the existing save for old servers and hides clear", () => {
    mockLegacy = true
    mockView.shifts = [shift(11, 11)]
    render(<WishCalendarPanel />)
    monday()
    fireEvent.press(screen.getByText("Kan"))
    expect(mockSave).toHaveBeenCalledWith(mockView.shifts, "can")
    expect(screen.queryByText("Fjern svar")).toBeNull()
})
it.each([
    true,
    false,
])("starts a fresh selection only on a successful legacy save (%s)", async ok => {
    mockLegacy = true
    mockSave.mockResolvedValueOnce(ok)
    mockView.shifts = [shift(11, 11), shift(18, 18)]
    render(<WishCalendarPanel />)
    fireEvent.press(screen.getByLabelText(/^11. januar:/))
    await act(async () => {
        fireEvent.press(screen.getByText("Kan"))
    })
    fireEvent.press(screen.getByLabelText(/^18. januar:/))
    expect(screen.getByText(ok ? "1 dag valgt" : "2 dager valgt")).toBeTruthy()
})
it("dismisses a saved selection on an empty date without another write", async () => {
    mockLegacy = true
    mockView.shifts = [shift(11, 11)]
    render(<WishCalendarPanel />)
    monday()
    await act(async () => {
        fireEvent.press(screen.getByText("Kan"))
    })
    fireEvent.press(screen.getByLabelText(/^12. januar:/))
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    expect(mockSave).toHaveBeenCalledTimes(1)
})
it("keeps the evenings selected after saving three mornings, repeats to clear and starts fresh on the next date", async () => {
    mockView.shifts = [11, 18, 25].flatMap(day => [shift(day, day), shift(day + 1, day, true)])
    const draft = {
        snapshot: jest.fn(async (ids: number[]) =>
            ids.map(id => ({
                shift_id: id,
                revision: "a",
                inherit: false,
                answer: mockView.shifts.find(s => s.shift_id === id)?.answer ?? null,
            })),
        ),
        save: jest.fn(async rows => rows),
    }
    const view = render(<WishCalendarPanel draft={draft} />)
    monday()
    const answer = async () =>
        act(async () => {
            fireEvent.press(screen.getAllByText("Kan")[0])
        })
    await answer()
    expect(screen.getByText("✓ 3 skift oppdatert")).toBeTruthy()
    mockView.shifts = mockView.shifts.map((item, i) => (i % 2 ? item : { ...item, answer: "can" }))
    view.rerender(<WishCalendarPanel draft={draft} />)
    expect(screen.getByText("3 dager valgt")).toBeTruthy()
    await answer()
    expect(draft.save).toHaveBeenLastCalledWith(
        [11, 18, 25].map(shift_id => ({ shift_id, inherit: false, answer: null, revision: "a" })),
    )
    fireEvent.press(screen.getByLabelText(/^18. januar:/))
    expect(screen.getByText("1 dag valgt")).toBeTruthy()
})
it("previews three Mondays by Oslo time, then removes one without writing", () => {
    mockView.shifts = [11, 18, 25].flatMap(day => [shift(day, day), shift(day + 1, day, true)])
    const rows = wishTimes(mockView.shifts)
    expect(rows.map(row => row.items.map(item => item.shift_id))).toEqual([
        [11, 18, 25],
        [12, 19, 26],
    ])
    render(<WishCalendarPanel />)
    monday()
    expect(screen.getByText("3 dager valgt")).toBeTruthy()
    expect(screen.getByText(/11:30–17:00/)).toBeTruthy()
    expect(screen.getByText(/16:30–22:00/)).toBeTruthy()
    fireEvent.press(screen.getByLabelText(/^18. januar:/))
    expect(screen.getAllByText("11, 25 · Ikke svart")).toHaveLength(2)
    for (const label of ["Vil gjerne", "Kan", "Kan ikke"]) {
        for (const button of screen.getAllByText(label)) {
            expect(button).toBeDisabled()
            fireEvent.press(button)
        }
    }
    expect(mockSave).not.toHaveBeenCalled()
})
it("requires explicit Alle for five Shifts and clears selection on Bar change", () => {
    mockView.shifts = [
        shift(1, 11),
        shift(2, 11, true),
        shift(3, 11, false, 2),
        shift(4, 11, false, 3),
        shift(5, 11, false, 4),
    ]
    mockView.shifts[0].answer = "can"
    render(<WishCalendarPanel />)
    expect(screen.queryByLabelText("Velg alle mandager")).toBeNull()
    fireEvent.press(screen.getByText("Alle"))
    monday()
    expect(screen.getByText("1 av 5 skift besvart")).toBeTruthy()
    expect(screen.getAllByText("Kan")).toHaveLength(5)
    fireEvent.press(screen.getByText("Bar 2"))
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    monday()
    expect(screen.getAllByText("Kan")).toHaveLength(1)
    expect(screen.queryByText("Alle skift")).toBeNull()
})
it("keeps evenings separate when a morning closes and reports mixed answers", () => {
    const rows = wishTimes([
        { ...shift(1, 11), accepts_wishes: false },
        shift(2, 11, true),
        shift(3, 18),
        { ...shift(4, 18, true), answer: "want" },
    ])
    expect(rows.map(row => [row.answer, row.items.map(item => item.shift_id)])).toEqual([
        ["mixed", [2, 4]],
        [null, [3]],
    ])
})

it("drops a pending batch when publication removes a Shift, even on the same date", () => {
    mockView.shifts = [shift(1, 11), shift(2, 11, true)]
    const { rerender } = render(<WishCalendarPanel />)
    monday()
    expect(screen.getByText("1 dag valgt")).toBeTruthy()
    mockView.shifts = [shift(2, 11, true)]
    rerender(<WishCalendarPanel />)
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    monday()
    expect(screen.queryByText(/11:30/)).toBeNull()
    expect(screen.getByText(/16:30/)).toBeTruthy()
    expect(mockSave).not.toHaveBeenCalled()
})
it("shows a single Shift without filters and labels a saved answer in English", async () => {
    await i18n.changeLanguage("en")
    try {
        mockView.shifts = [{ ...shift(1, 11), answer: "want" }]
        render(<WishCalendarPanel />)
        expect(screen.queryByTestId("wish-scope-row")).toBeNull()
        fireEvent.press(screen.getByLabelText("Select every Monday"))
        expect(screen.getByText("11 · Would like")).toBeTruthy()
        expect(screen.getByText("Can")).toBeDisabled()
    } finally {
        cleanup()
        await i18n.changeLanguage("no")
    }
})

const withAssignment = (includeBarName = true) =>
    buildWishCalendarView({
        month: "2027-01",
        today: "2027-01-01",
        now: new Date("2027-01-01"),
        groups: includeBarName
            ? [
                  { group_id: 1, name: "Bar 1" },
                  { group_id: 2, name: "Halvtimen" },
              ]
            : [{ group_id: 1, name: "Bar 1" }],
        wishes: [{ ...shift(1, 11), ends_at: "2027-01-11T17:00:00+01:00" }],
        placements: [
            {
                placement_id: 7,
                place_kind: "skjenker",
                shift_id: 2,
                group_id: 2,
                title: "Vakt",
                venue: "Halvtimen",
                starts_at: "2027-01-18T10:30:00Z",
                ends_at: "2027-01-18T16:00:00Z",
                arrives_at: null,
                leaves_at: null,
                absent: false,
            },
        ],
    })
const assignedDay = () => screen.getByLabelText(/^18[.] januar:/)
const choose = (name: string) =>
    fireEvent.press(within(screen.getByTestId("wish-scope-row")).getByText(name))

it.each([true, false])("keeps a placement-only Bar separate, with name available %s", named => {
    const view = withAssignment(named)
    mockView.shifts = view.shifts
    mockView.mine = view.mine
    render(<WishCalendarPanel />)
    choose("Bar 1")
    expect(screen.queryByText("11:30")).toBeNull()
    expect(assignedDay().props.accessibilityLabel).not.toContain("du har skift")
    monday()
    expect(screen.getByText("11 · Ikke svart")).toBeTruthy()
    choose(named ? "Halvtimen" : "2")
    expect(assignedDay().props.accessibilityLabel).toContain("du har skift")
    monday()
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    choose("Alle")
    expect(assignedDay().props.accessibilityLabel).toContain("du har skift")
    monday()
    expect(screen.getByText("0 av 1 skift besvart")).toBeTruthy()
    expect(screen.getByText("11 · Ikke svart")).toBeTruthy()
})

it("retains the selected Bar when its last Wish becomes an assignment on refresh", () => {
    const view = withAssignment()
    mockView.shifts = [...view.shifts, { ...shift(2, 18, false, 2), group_name: "Halvtimen" }]
    mockLegacy = false
    mockSave.mockClear()
    mockView.mine = []
    const { rerender } = render(<WishCalendarPanel />)
    choose("Halvtimen")
    monday()
    expect(screen.getByText("18 · Ikke svart")).toBeTruthy()
    expect(screen.queryByText("11:30")).toBeNull()
    mockView.shifts = view.shifts
    mockView.mine = view.mine
    rerender(<WishCalendarPanel />)
    expect(screen.getByRole("link", { name: /11:30, Halvtimen/ })).toBeTruthy()
    expect(assignedDay().props.accessibilityLabel).toBe("18. januar: du har skift")
    expect(screen.getByText("Halvtimen")).toBeTruthy()
    expect(assignedDay().props.accessibilityLabel).toContain("du har skift")
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    choose("Bar 1")
    expect(screen.queryByText("11:30")).toBeNull()
    expect(assignedDay().props.accessibilityLabel).not.toContain("du har skift")
    choose("Halvtimen")
    expect(assignedDay().props.accessibilityLabel).toContain("du har skift")
    expect(mockSave).not.toHaveBeenCalled()
})

it("keeps a placement-only month visible and read-only without a selector", () => {
    mockView.shifts = []
    mockView.mine = withAssignment().mine
    render(<WishCalendarPanel />)
    expect(screen.queryByTestId("wish-scope-row")).toBeNull()
    expect(screen.getByText("Halvtimen")).toBeTruthy()
    expect(assignedDay().props.accessibilityLabel).toBe("18. januar: du har skift")
    expect(screen.getByText("Denne måneden kan ikke endres")).toBeTruthy()
    monday()
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
})

it("keeps only the draft Shift in the preview when another Bar has an assignment that day", () => {
    mockView.shifts = [shift(1, 18)]
    mockView.mine = withAssignment().mine
    render(<WishCalendarPanel />)
    choose("Alle")
    fireEvent.press(assignedDay())
    expect(assignedDay().props.accessibilityLabel).toContain("du har skift")
    expect(screen.getByText("0 av 1 skift besvart")).toBeTruthy()
    expect(screen.getByText("18 · Ikke svart")).toBeTruthy()
    choose("Bar 1")
    expect(screen.queryByText("11:30")).toBeNull()
    expect(assignedDay().props.accessibilityLabel).not.toContain("du har skift")
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
})

it("groups named Monday and Tuesday shifts in two rows with both evening hours", () => {
    mockView.shifts = [
        { ...shift(11, 11), title: "Dag" },
        { ...shift(12, 11, true), title: "Kveld" },
        { ...shift(13, 12), title: "Dag" },
        { ...shift(14, 12, true), title: "Kveld", ends_at: "2027-01-12T23:00:00+01:00" },
    ]
    render(<WishCalendarPanel />)
    monday()
    fireEvent.press(screen.getByLabelText(/^12. januar:/))
    expect(screen.getAllByText("Vil gjerne")).toHaveLength(2)
    const rows = wishTimes(mockView.shifts)
    expect(rows.map(r => r.items.map(i => i.shift_id))).toEqual([
        [11, 13],
        [12, 14],
    ])
    expect(rows[1].time).toContain("22:00")
    expect(rows[1].time).toContain("23:00")
})
it("keeps Bars separate with a changed start and a missing morning", () => {
    const rows = wishTimes([
        { ...shift(1, 11, true), title: "Kveld" },
        { ...shift(2, 12, true), title: "Kveld", starts_at: "2027-01-12T17:30:00+01:00" },
        { ...shift(3, 12, true, 2), title: "Kveld" },
    ])
    expect(rows.map(r => r.items.map(i => i.shift_id))).toEqual([[1, 2], [3]])
})

it("isolates unnumbered and duplicate slots, never regrouping them by title", () => {
    const rows = wishTimes([
        shift(1, 11),
        shift(2, 11),
        shift(3, 12),
        { ...shift(4, 13), shift_number: null },
        { ...shift(5, 14), shift_number: undefined },
    ])
    expect(rows.map(r => r.items.map(s => s.shift_id))).toEqual([[1], [2], [3], [4], [5]])
})
it("keeps a renamed evening in its slot and skips cancelled or ineligible dates", () => {
    const rows = wishTimes([
        shift(1, 11, true),
        { ...shift(2, 12, true), title: "Late" },
        { ...shift(3, 13, true), accepts_wishes: false },
        shift(4, 14, true, 2),
    ])
    expect(rows.map(r => r.items.map(s => s.shift_id))).toEqual([[1, 2], [4]])
    expect(rows[0].time).toContain("Late")
})

it("saves, undoes and clears exactly the two evening IDs in Alle", async () => {
    mockView.shifts = [
        shift(11, 11),
        shift(12, 11, true),
        { ...shift(14, 12, true), title: "Late", ends_at: "2027-01-12T23:00:00+01:00" },
        shift(15, 12, true, 2),
    ]
    const draft = {
        snapshot: jest.fn(async (ids: number[]) =>
            ids.map(shift_id => ({ shift_id, revision: "a", answer: null, inherit: false })),
        ),
        save: jest.fn(async rows => rows),
    }
    render(<WishCalendarPanel draft={draft} />)
    choose("Alle")
    monday()
    fireEvent.press(screen.getByLabelText(/^12. januar:/))
    expect(screen.getByText(/2027-01-12 · Late · 16:30–23:00/)).toBeTruthy()
    const press = async (label: string, index: number) =>
        act(async () => {
            fireEvent.press(screen.getAllByText(label)[index])
        })
    await press("Kan", 1)
    expect(draft.snapshot).toHaveBeenCalledWith([12, 14])
    await press("Angre", 0)
    await press("Fjern svar", 1)
    expect(
        draft.save.mock.calls.map(([rows]) =>
            rows.map((row: { shift_id: number }) => row.shift_id),
        ),
    ).toEqual([
        [12, 14],
        [12, 14],
        [12, 14],
    ])
})

const makeDraft = () => ({
    snapshot: jest.fn(async (ids: number[]) =>
        ids.map(shift_id => ({ shift_id, revision: "a", answer: null, inherit: false })),
    ),
    save: jest.fn(async rows => rows),
})
const pressButton = async (name: string | RegExp) =>
    act(async () => {
        fireEvent.press(screen.getByRole("button", { name }))
    })

it.each([
    "missing",
    "renumbered",
    "conflict",
    "expanded",
])("rejects a failed row after reselecting dates (%s)", async change => {
    mockView.shifts = [shift(11, 11), shift(18, 18)]
    const draft = makeDraft()
    draft.snapshot.mockRejectedValueOnce(Error("offline"))
    const panel = render(<WishCalendarPanel draft={draft} />)
    monday()
    await pressButton(/, Kan$/)
    expect(screen.getByText("Prøv igjen")).toBeTruthy()
    if (change === "expanded") mockView.shifts = [...mockView.shifts, shift(25, 25)]
    else if (change === "conflict") mockView.shifts = [...mockView.shifts, shift(19, 18)]
    else
        mockView.shifts = mockView.shifts.map(s => ({
            ...s,
            shift_number: change === "missing" ? undefined : 2,
        }))
    panel.rerender(<WishCalendarPanel draft={draft} />)
    expect(screen.queryByTestId("wish-action-bar")).toBeNull()
    monday()
    expect(screen.getByTestId("wish-action-bar")).toBeTruthy()
    expect(screen.queryByText("Prøv igjen")).toBeNull()
    expect(draft.save).not.toHaveBeenCalled()
})

it("explains that identical unnumbered shifts on 18 and 19 January take separate answers", async () => {
    mockView.shifts = [18, 19].map(day => ({ ...shift(day, day), shift_number: null }))
    const draft = makeDraft()
    render(<WishCalendarPanel draft={draft} />)
    fireEvent.press(screen.getByLabelText(/^18\. januar:/))
    fireEvent.press(screen.getByLabelText(/^19\. januar:/))
    expect(screen.getByText("Svaret gjelder datoene på raden.")).toBeTruthy()
    await pressButton(/18\. januar 2027, Kan$/)
    await pressButton(/19\. januar 2027, Kan$/)
    expect(draft.snapshot.mock.calls).toEqual([[[18]], [[19]]])
})

it("addresses individual dates and same-day conflicts by accessible name", async () => {
    mockView.shifts = [shift(11, 11), shift(12, 11), shift(18, 18), shift(25, 25)].map(s => ({
        ...s,
        shift_number: null,
    }))
    const draft = makeDraft()
    render(<WishCalendarPanel draft={draft} />)
    monday()
    await pressButton(/18\. januar 2027, Kan$/)
    await pressButton(/25\. januar 2027, Fjern svar$/)
    await pressButton(/11\. januar 2027, 2 av 2, Kan$/)
    await pressButton(/11\. januar 2027, 1 av 2, Fjern svar$/)
    expect(draft.snapshot.mock.calls).toEqual([[[18]], [[25]], [[12]], [[11]]])
    expect(
        draft.save.mock.calls.map(([rows]) =>
            rows.map((s: WishCalendarShift) => [s.shift_id, s.answer]),
        ),
    ).toEqual([[[18, "can"]], [[25, null]], [[12, "can"]], [[11, null]]])
})

it("keeps January dates in their weekday columns and resets picks when switching Bars", async () => {
    mockView.shifts = [
        shift(11, 11),
        shift(12, 11, true),
        shift(13, 12),
        { ...shift(14, 12, true), ends_at: "2027-01-12T23:00:00+01:00" },
        { ...shift(15, 13, true), title: "Kveld onsdag" },
        shift(21, 11, true, 2),
        shift(22, 12, true, 2),
    ].map(s => ({ ...s, group_name: s.group_id === 1 ? "Stjernesalen" : "Grøndahls" }))
    const draft = makeDraft()
    render(<WishCalendarPanel draft={draft} />)
    for (const name of ["Stjernesalen", "Grøndahls", "Alle", "Stjernesalen", "Grøndahls"]) {
        choose(name)
        const strip = screen.getByTestId("wish-scope-row")
        expect(strip.props.className).toContain("grow-0")
        expect(strip.props.contentContainerClassName).toContain("items-start")
        expect(screen.queryByTestId("wish-action-bar")).toBeNull()
        const weeks = screen.getAllByTestId("wish-week-row")
        for (const week of weeks) expect(week.props.className).toContain("min-h-12")
        const week = within(weeks[2])
        expect(
            week.getAllByRole("button").map(b => b.props.accessibilityLabel.split(".")[0]),
        ).toEqual(["11", "12", "13", "14", "15", "16", "17"])
        for (const day of [11, 12, 13]) fireEvent.press(week.getByText(String(day)))
        expect(
            screen.getByText(name === "Grøndahls" ? "2 dager valgt" : "3 dager valgt"),
        ).toBeTruthy()
        if (name !== "Grøndahls") {
            expect(screen.getByText("Svaret gjelder datoene på raden.")).toBeTruthy()
            if (name === "Stjernesalen")
                expect(screen.getByText("11, 12 · Ikke svart")).toBeTruthy()
            const status = screen.getByText("11, 12, 13 · Ikke svart")
            expect(status.parent?.props.className).not.toContain("flex-row")
            expect(screen.getByText(/2027-01-13 · Kveld onsdag/)).toBeTruthy()
        }
        expect(screen.getAllByText("Kan")).toHaveLength(
            name === "Grøndahls" ? 1 : name === "Alle" ? 3 : 2,
        )
    }
    await pressButton(/Grøndahls.*11\. januar 2027, 12\. januar 2027, Kan$/)
    expect(draft.snapshot).toHaveBeenCalledWith([21, 22])
})
