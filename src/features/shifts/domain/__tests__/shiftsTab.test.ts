import { shiftsTabStorageKey, shiftsTabVisible } from "@/features/shifts/domain/shiftsTab"

describe("shiftsTabVisible", () => {
    it("hides the tab when signed out, whatever else is known", () => {
        expect(shiftsTabVisible({ signedIn: false, groupCount: 2, remembered: true })).toBe(false)
    })

    it("shows it when Personal returns a group, and hides it when it returns none", () => {
        expect(shiftsTabVisible({ signedIn: true, groupCount: 1, remembered: false })).toBe(true)
        expect(shiftsTabVisible({ signedIn: true, groupCount: 0, remembered: true })).toBe(false)
    })

    it("hides it while there is no answer and nothing remembered, so outsiders see no flash", () => {
        expect(
            shiftsTabVisible({ signedIn: true, groupCount: undefined, remembered: undefined }),
        ).toBe(false)
        expect(shiftsTabVisible({ signedIn: true, groupCount: undefined, remembered: false })).toBe(
            false,
        )
    })

    it("keeps the tab with no answer when the phone remembers one, e.g. after a failed request", () => {
        expect(shiftsTabVisible({ signedIn: true, groupCount: undefined, remembered: true })).toBe(
            true,
        )
    })

    it("keeps one key per person", () => {
        expect(shiftsTabStorageKey(7)).not.toBe(shiftsTabStorageKey(8))
    })
})
