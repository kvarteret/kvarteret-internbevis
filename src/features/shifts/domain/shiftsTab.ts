// Whether the Skift tab shows. Only people in a bar that uses Skiftlista get it, because the
// app update reaches all of Kvarteret. The decision is kept apart from the request so each
// edge case can be tested.
export interface ShiftsTabInput {
    signedIn: boolean
    // How many groups Personal's /shifts/groups returned; undefined until the first answer.
    groupCount: number | undefined
    // The last answer this phone saw for this person; undefined while it is being read.
    remembered: boolean | undefined
}

export const shiftsTabVisible = ({ signedIn, groupCount, remembered }: ShiftsTabInput): boolean => {
    if (!signedIn) return false
    // A fresh answer always wins, so someone who gets or loses a verv sees it at once.
    if (groupCount !== undefined) return groupCount > 0
    // No answer yet (loading, or the request failed): keep what the phone last knew, so a
    // volunteer never loses the tab to a network error and an outsider never sees it flash.
    return remembered === true
}

export const shiftsTabStorageKey = (userId: number): string => `skiftlista.tab.${userId}`
