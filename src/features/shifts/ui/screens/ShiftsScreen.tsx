import type React from "react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, View } from "react-native"
import { isShiftNotice } from "@/features/shifts/domain/shiftNotice"
import {
    type DayLink,
    isShiftTabId,
    openingShiftTab,
    parseDayLink,
    SHIFT_TABS,
    type ShiftTabId,
    withTabCount,
} from "@/features/shifts/domain/shiftsView"
import { MyShiftsList } from "@/features/shifts/ui/components/MyShiftsList"
import { OpenShiftsList } from "@/features/shifts/ui/components/OpenShiftsList"
import { describeShiftsError } from "@/features/shifts/ui/components/ShiftsErrorText"
import { ShiftsStateMessage } from "@/features/shifts/ui/components/ShiftsStateMessage"
import { WishCalendarPanel } from "@/features/shifts/ui/components/WishCalendarPanel"
import { useEntryPlacements, useShiftGroups } from "@/features/shifts/vm/useShiftsQueries"
import { useUpcomingPlacements } from "@/features/shifts/vm/useUpcomingPlacements"
import { DashboardShellLayout } from "@/shared/ui/DashboardShellLayout"
import { Text } from "@/shared/ui/Text"
import { cn } from "@/shared/utils/cn"

const TAB_LABEL_KEYS: Record<ShiftTabId, string> = {
    mine: "shiftsTabMine",
    open: "shiftsTabOpen",
    wishes: "shiftsTabWishes",
}

interface ShiftsScreenProps {
    onPilotFeedback?: () => void
    // Tab to switch to, for example "mine" after taking a place. Followed whenever it
    // changes during the same visit.
    requestedTab?: string | null
    // From the route's params, so only a notice the app knows is shown.
    notice?: string | null
    // A leader's link to one bar's free places on one day, as given in the link. A new object
    // each time a link is opened, so the same link works again after "Vis alle".
    requestedDayLink?: { bar: string; dag: string } | null
}

export const ShiftsScreen = ({
    onPilotFeedback,
    requestedTab = null,
    notice = null,
    requestedDayLink = null,
}: ShiftsScreenProps): React.JSX.Element => {
    const { t } = useTranslation()
    const known = isShiftNotice(notice) ? notice : null
    const groups = useShiftGroups()
    const [destination, setSelected] = useState<ShiftTabId | { placementId: number } | null>(
        isShiftTabId(requestedTab) ? requestedTab : null,
    )
    const choice = typeof destination === "object" && destination !== null ? "mine" : destination
    const targetPlacement = typeof destination === "object" ? destination?.placementId : null
    useEffect(() => {
        if (isShiftTabId(requestedTab)) setSelected(requestedTab)
    }, [requestedTab])
    const [dayLink, setDayLink] = useState<DayLink | null>(() =>
        parseDayLink(requestedDayLink?.bar, requestedDayLink?.dag),
    )
    useEffect(() => {
        const link = parseDayLink(requestedDayLink?.bar, requestedDayLink?.dag)
        // The route lets go of the link when the person leaves the tab, and then the day
        // filter goes too: the link applies once.
        setDayLink(link)
        // Also when the person has moved to another tab since the last link.
        if (link) setSelected("open")
    }, [requestedDayLink])
    // Shared with the Mine tab, so the count costs no extra request.
    const limited = groups.data?.length === 0
    const placements = useEntryPlacements(groups.data?.length)
    const now = new Date()
    const upcoming = useUpcomingPlacements(placements.data)?.length
    // A cached success can still be awaiting the entry read. Only the first
    // automatic choice waits. Later refreshes must leave the active tab alone.
    const needsPlacements = limited || !choice
    const waitingForEntry =
        needsPlacements &&
        (placements.isPending || placements.isFetching || placements.waitingForAccess)
    const entryError = groups.isError
        ? groups
        : needsPlacements && placements.isError
          ? placements
          : null
    const selected = limited ? "mine" : (choice ?? openingShiftTab(placements.data ?? [], now))

    useEffect(() => {
        if (!choice && !waitingForEntry && !groups.isPending && !entryError && !limited) {
            setSelected(current => current ?? selected)
        }
    }, [choice, groups.isPending, entryError, limited, waitingForEntry, selected])

    // Keep the interaction owner mounted through a live limited check.
    // A failed read, expired grant or ended visit unmounts it entirely.
    const mineKey = limited ? `limited-${placements.accountId}` : `group-${placements.accountId}`
    if (groups.isPending || (!groups.isError && waitingForEntry)) {
        return (
            <DashboardShellLayout>
                {limited && Boolean(upcoming) && placements.isSuccess ? (
                    <MyShiftsList key={mineKey} limited checking />
                ) : (
                    <ShiftsStateMessage kind="loading" />
                )}
            </DashboardShellLayout>
        )
    }

    if (entryError) {
        return (
            <DashboardShellLayout>
                <ShiftsStateMessage
                    kind="error"
                    message={describeShiftsError(entryError.error, t)}
                    onRetry={() => void entryError.refetch()}
                />
            </DashboardShellLayout>
        )
    }

    if (limited && !upcoming) {
        // Neither group access nor an active published placement.
        return (
            <DashboardShellLayout>
                <ShiftsStateMessage kind="unavailable" message={t("shiftsNotAvailable")} />
            </DashboardShellLayout>
        )
    }

    return (
        <DashboardShellLayout>
            <View className="flex-row flex-wrap gap-2 px-4 pb-2 pt-2.5">
                {SHIFT_TABS.filter(tab => !limited || tab === "mine").map(tab => {
                    const active = tab === selected
                    const label = t(TAB_LABEL_KEYS[tab])
                    return (
                        <Pressable
                            key={tab}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                            onPress={() => setSelected(tab)}
                            className={cn(
                                "rounded-full border px-4 py-2",
                                active ? "border-tab-active bg-tab-active" : "border-border",
                            )}
                        >
                            <Text className={cn("text-sm font-medium", active && "text-surface")}>
                                {tab === "mine" ? withTabCount(label, upcoming) : label}
                            </Text>
                        </Pressable>
                    )
                })}
            </View>
            {selected === "open" ? (
                <OpenShiftsList
                    notice={known}
                    dayLink={
                        dayLink && {
                            ...dayLink,
                            barName: groups.data?.find(g => g.group_id === dayLink.groupId)?.name,
                        }
                    }
                    onShowAll={() => setDayLink(null)}
                />
            ) : selected === "wishes" ? (
                <WishCalendarPanel onAssignment={id => setSelected({ placementId: id })} />
            ) : (
                <MyShiftsList
                    key={mineKey}
                    targetPlacement={targetPlacement}
                    limited={limited}
                    notice={known}
                />
            )}
            {onPilotFeedback && (
                <Pressable
                    accessibilityRole="link"
                    onPress={onPilotFeedback}
                    className="min-h-12 justify-center px-4 py-2"
                >
                    <Text className="text-sm underline">{t("shiftsPilotFeedback")}</Text>
                </Pressable>
            )}
        </DashboardShellLayout>
    )
}
