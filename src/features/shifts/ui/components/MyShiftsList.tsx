import type { TFunction } from "i18next"
import type React from "react"
import { useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { RefreshControl, ScrollView, View } from "react-native"
import type { ShiftNotice } from "@/features/shifts/domain/shiftNotice"
import type { OwnPlacement } from "@/features/shifts/domain/shiftsSchemas"
import {
    formatDayLabel,
    formatTimeRange,
    groupByDay,
    isLateAbsence,
    joinNames,
    osloDayKey,
} from "@/features/shifts/domain/shiftsView"
import { type MessageDraft, MessagePrompt } from "@/features/shifts/ui/components/MessagePrompt"
import { QualificationsSection } from "@/features/shifts/ui/components/QualificationsSection"
import { ShiftActionBanner } from "@/features/shifts/ui/components/ShiftActionBanner"
import {
    describeShiftsError,
    placeKindLabel,
} from "@/features/shifts/ui/components/ShiftsErrorText"
import { ShiftsStateMessage } from "@/features/shifts/ui/components/ShiftsStateMessage"
import { type ShiftAction, shiftActions } from "@/features/shifts/vm/shiftActions"
import { useShiftActions } from "@/features/shifts/vm/useShiftActions"
import { usePlacements } from "@/features/shifts/vm/useShiftsQueries"
import { useUpcomingPlacements } from "@/features/shifts/vm/useUpcomingPlacements"
import { useThemeRuntimeColors } from "@/shared/theme/use-theme-runtime-colors"
import { Button } from "@/shared/ui/Button"
import { Card } from "@/shared/ui/Card"
import { Text } from "@/shared/ui/Text"

// "Opplæring: du lærer opp Kari (skjenker)." / "Opplæringsskift: Even lærer deg opp."
const trainingLine = (placement: OwnPlacement, t: TFunction): string | null => {
    const training = placement.training
    if (!training) return null
    const and = t("shiftsAnd")
    if (training.role === "trainer") {
        const people = training.people.map(
            p => `${p.name} (${placeKindLabel(p.place_kind, t).toLocaleLowerCase()})`,
        )
        return t("shiftsTrainingTrainer", { people: joinNames(people, and) })
    }
    return training.people.length > 0
        ? t("shiftsTrainingTrainee", {
              people: joinNames(
                  training.people.map(p => p.name),
                  and,
              ),
          })
        : t("shiftsTrainingTraineeAlone")
}

interface MyShiftCardProps {
    draft?: MessageDraft
    update: (draft?: MessageDraft) => void
    placement: OwnPlacement
    busy: boolean
    perform: (action: ShiftAction) => Promise<boolean>
}

const MyShiftCard = ({
    placement,
    busy,
    perform,
    draft,
    update,
}: MyShiftCardProps): React.JSX.Element => {
    const { t } = useTranslation()
    const id = placement.placement_id
    const training = trainingLine(placement, t)
    // A leader may set other times for one person, e.g. coming an hour late.
    const ownTimes =
        placement.arrives_at || placement.leaves_at
            ? formatTimeRange(
                  placement.arrives_at ?? placement.starts_at,
                  placement.leaves_at ?? placement.ends_at,
              )
            : null

    return (
        <Card variant="elevated" className="gap-2 p-4">
            <View className="flex-row items-baseline justify-between gap-3">
                <Text className="flex-1 text-base font-semibold">{placement.title}</Text>
                <Text className="text-sm text-text-secondary">
                    {formatTimeRange(placement.starts_at, placement.ends_at)}
                </Text>
            </View>
            <Text className="text-sm text-text-secondary">
                {placement.venue} · {placeKindLabel(placement.place_kind, t)}
            </Text>
            {ownTimes ? (
                <Text className="text-sm text-state-info">
                    {t("shiftsOwnTimes", { times: ownTimes })}
                </Text>
            ) : null}
            {training ? <Text className="text-sm text-state-info">{training}</Text> : null}
            {placement.absent ? (
                <Text className="text-sm text-state-warning">{t("shiftsAbsentMarked")}</Text>
            ) : null}

            {draft ? (
                <MessagePrompt
                    draft={draft}
                    onDraftChange={update}
                    prompt={t("shiftsAbsencePrompt")}
                    note={
                        isLateAbsence(placement, new Date())
                            ? { text: t("shiftsAbsenceLate"), tone: "warning" }
                            : { text: t("shiftsAbsenceResponsible"), tone: "info" }
                    }
                    confirmLabel={t("shiftsAbsenceConfirm")}
                    destructive
                    disabled={busy}
                    onCancel={() => update()}
                    onConfirm={message =>
                        void perform(shiftActions.reportAbsence(id, message)).then(
                            ok => ok && update(),
                        )
                    }
                />
            ) : (
                <View className="gap-2 pt-1">
                    {placement.absent ? (
                        <Button
                            variant="secondary"
                            disabled={busy}
                            onPress={() => void perform(shiftActions.withdrawAbsence(id))}
                        >
                            <Text>{t("shiftsAbsenceWithdraw")}</Text>
                        </Button>
                    ) : (
                        <Button
                            variant="secondary"
                            disabled={busy}
                            onPress={() => update({ message: "", focused: false })}
                        >
                            <Text>{t("shiftsAbsenceReport")}</Text>
                        </Button>
                    )}
                </View>
            )}
        </Card>
    )
}

// Verification removes the native controls. Keep their state only for this visit
// and prune expired or replaced Placements even while the list is hidden.
const useMineInteraction = (upcoming: OwnPlacement[], limited: boolean) => {
    const order = limited ? upcoming.map(item => item.placement_id).join(",") : ""
    const offset = useRef({ order, point: { x: 0, y: 0 } })
    useLayoutEffect(() => {
        if (offset.current.order !== order) offset.current = { order, point: { x: 0, y: 0 } }
    }, [order])

    const [drafts, setDrafts] = useState(new Map<string, MessageDraft>())
    // Compare the complete parsed Placement, even if the same ID is reused.
    const keyFor = (item: OwnPlacement) =>
        limited ? JSON.stringify(item) : `${item.placement_id}-${osloDayKey(item.starts_at)}`
    const active = new Set(drafts.size ? upcoming.map(keyFor) : [])
    if (Array.from(drafts.keys()).some(key => !active.has(key))) {
        setDrafts(new Map(Array.from(drafts).filter(([key]) => active.has(key))))
    }

    const update = (key: string, draft?: MessageDraft) => {
        setDrafts(previous => {
            const next = new Map(previous)
            if (draft) next.set(key, draft)
            else next.delete(key)
            return next
        })
    }

    return { drafts, keyFor, update, offset, order }
}

interface MyShiftsListProps {
    targetPlacement?: number | null
    checking?: boolean
    limited?: boolean
    // Shown at the top, for example after taking a place.
    notice?: ShiftNotice | null
}

export const MyShiftsList = ({
    targetPlacement,
    notice = null,
    limited = false,
    checking = false,
}: MyShiftsListProps): React.JSX.Element => {
    const { t, i18n } = useTranslation()
    const { textPrimary } = useThemeRuntimeColors()
    const query = usePlacements(!limited)
    const { perform, isBusy, feedback } = useShiftActions()
    const [pulling, setPulling] = useState(false)
    const upcoming = useUpcomingPlacements(query.data) ?? []
    const days = groupByDay(upcoming)
    const { drafts, keyFor, update, offset, order } = useMineInteraction(upcoming, limited)
    if (checking) return <ShiftsStateMessage kind="loading" />
    // Pin the linked card and its day first for this visit. Only use current Mine data.
    const targetDay = days.find(day =>
        day.items.some(item => item.placement_id === targetPlacement),
    )
    if (targetDay) {
        days.splice(days.indexOf(targetDay), 1)
        days.unshift(targetDay)
        const index = targetDay.items.findIndex(item => item.placement_id === targetPlacement)
        targetDay.items.unshift(...targetDay.items.splice(index, 1))
    }

    const onRefresh = async (): Promise<void> => {
        setPulling(true)
        try {
            await query.refetch()
        } finally {
            setPulling(false)
        }
    }

    return (
        <ScrollView
            className="flex-1"
            contentOffset={
                limited && offset.current.order === order ? offset.current.point : undefined
            }
            onScroll={
                limited
                    ? event => {
                          offset.current = { order, point: event.nativeEvent.contentOffset }
                      }
                    : undefined
            }
            scrollEventThrottle={16}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerClassName="gap-4 px-4 pb-36 pt-2.5"
            keyboardShouldPersistTaps="handled"
            refreshControl={
                <RefreshControl
                    refreshing={pulling}
                    onRefresh={() => void onRefresh()}
                    tintColor={textPrimary}
                />
            }
        >
            <ShiftActionBanner
                feedback={feedback ?? (notice ? { kind: "success", notice } : null)}
            />
            {query.isPending ? (
                <ShiftsStateMessage kind="loading" />
            ) : query.isError && !query.data ? (
                <ShiftsStateMessage
                    kind="error"
                    message={describeShiftsError(query.error, t)}
                    onRetry={() => void query.refetch()}
                />
            ) : days.length === 0 ? (
                <ShiftsStateMessage kind="empty" message={t("shiftsMineEmpty")} />
            ) : (
                days.map(day => (
                    <View key={day.day} className="gap-2">
                        <Text className="text-sm font-semibold text-text-secondary">
                            {formatDayLabel(day.day, i18n.language)}
                        </Text>
                        {day.items.map(placement => {
                            const key = keyFor(placement)
                            return (
                                <MyShiftCard
                                    key={placement.placement_id}
                                    draft={drafts.get(key)}
                                    update={draft => update(key, draft)}
                                    placement={placement}
                                    busy={isBusy}
                                    perform={perform}
                                />
                            )
                        })}
                    </View>
                ))
            )}
            {!limited && <QualificationsSection busy={isBusy} perform={perform} />}
        </ScrollView>
    )
}
