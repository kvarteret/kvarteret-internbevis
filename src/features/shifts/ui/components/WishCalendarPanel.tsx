import type React from "react"
import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, RefreshControl, ScrollView, View } from "react-native"
import {
    describeDay,
    formatMonthName,
    hasSelectableDay,
    linkedWeek,
    type WishCalendarView,
    type WishDay,
    type WishScopeLink,
} from "@/features/shifts/domain/wishCalendar"
import { MonthSwitcher } from "@/features/shifts/ui/components/MonthSwitcher"
import { describeShiftsError } from "@/features/shifts/ui/components/ShiftsErrorText"
import { ShiftsStateMessage } from "@/features/shifts/ui/components/ShiftsStateMessage"
import { WeekdayLetters } from "@/features/shifts/ui/components/WeekdayLetters"
import { WishActionBar } from "@/features/shifts/ui/components/WishActionBar"
import { WishCalendar } from "@/features/shifts/ui/components/WishCalendar"
import { WishExplanation } from "@/features/shifts/ui/components/WishExplanation"
import { type DraftWishes, useDraftWishes } from "@/features/shifts/vm/useDraftWishes"
import { useWishCalendar } from "@/features/shifts/vm/useWishCalendar"
import { useWishSelection } from "@/features/shifts/vm/useWishSelection"
import { useThemeRuntimeColors } from "@/shared/theme/use-theme-runtime-colors"
import { Text } from "@/shared/ui/Text"

// "desember 2026" / "December 2026".
const formatMonthLabel = (month: string, locale: string): string => {
    const name = formatMonthName(month, locale)
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`
}

// The month view itself.
const WishMonth = ({
    view,
    draft,
    legacy,
    refresh,
    onSelectMonth,
    refreshControl,
}: {
    draft?: DraftWishes
    legacy?: ReturnType<typeof useWishCalendar>["legacy"]
    refresh: () => Promise<unknown>
    view: WishCalendarView
    onSelectMonth: (month: string) => void
    refreshControl: React.ReactElement<React.ComponentProps<typeof RefreshControl>>
}): React.JSX.Element => {
    const { t, i18n } = useTranslation()
    const locale = i18n.language === "en" ? "en-GB" : "nb-NO"
    const selection = useWishSelection(view)
    const { bars, bar, grid } = selection
    const action = useDraftWishes(draft, refresh, bar, view.shifts, selection.shifts)
    const [notice, setNotice] = useState<string | null>(null)
    const ringed = new Set(selection.shifts.map(shift => shift.shift_id))
    useEffect(() => {
        if (selection.selected.size) setNotice(null)
    }, [selection.selected])
    const words = useMemo(
        () => ({
            monthName: formatMonthName(view.month, locale),
            answers: {
                want: t("shiftsLegendVil"),
                can: t("shiftsLegendKan"),
                cannot: t("shiftsLegendNei"),
                none: t("shiftsLegendNone"),
            },
            noShifts: t("shiftsWishNoShifts"),
            published: t("shiftsWishDayPublished"),
            past: t("shiftsWishPast"),
            ownShift: t("shiftsWishOwn"),
        }),
        [t, locale, view.month],
    )

    const dismissSaved = () => {
        if (action.fresh()) selection.clear()
    }
    const onDayPress = (day: WishDay): void => {
        if (day.selectable) {
            const fresh = action.fresh()
            if (fresh && selection.selected.size === 1 && selection.selected.has(day.date))
                selection.clear()
            else selection.toggleDay(day, fresh)
        } else {
            dismissSaved()
            setNotice(day.blockedReason === "published" ? t("shiftsWishPublished") : null)
        }
    }
    return (
        <View className="flex-1">
            <ScrollView
                className="flex-1"
                contentInsetAdjustmentBehavior="automatic"
                contentContainerClassName="gap-4 px-4 pb-36 pt-2.5"
                refreshControl={refreshControl}
            >
                <MonthSwitcher
                    months={view.months}
                    current={view.month}
                    label={formatMonthLabel(view.month, locale)}
                    onChange={onSelectMonth}
                />
                {bars.size > 1 ? (
                    <>
                        <Text>{t("shiftsWishChooseBar")}</Text>
                        <ScrollView
                            horizontal
                            testID="wish-scope-row"
                            contentContainerClassName="gap-2"
                        >
                            {[...bars.entries(), ["all", t("shiftsWishAllBars")] as const].map(
                                ([id, name]) => (
                                    <Pressable
                                        key={id}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected: id === bar }}
                                        className="min-h-12 justify-center rounded-full border border-border px-4"
                                        onPress={() => {
                                            if (id !== bar) {
                                                setNotice(null)
                                                selection.setBar(id)
                                            }
                                        }}
                                    >
                                        <Text>
                                            {id === bar ? "✓ " : ""}
                                            {name}
                                        </Text>
                                    </Pressable>
                                ),
                            )}
                        </ScrollView>
                    </>
                ) : null}
                {bar !== null || !bars.size ? (
                    <>
                        {bar !== null ? (
                            <Text className="text-lg font-semibold">
                                {bar === "all" ? t("shiftsWishAllBars") : bars.get(bar)}
                            </Text>
                        ) : null}
                        <WeekdayLetters
                            locale={locale}
                            onPick={index => selection.toggleWeekday(index, action.fresh())}
                        />
                        <WishCalendar
                            grid={grid}
                            selected={selection.selected}
                            ringedShiftIds={ringed}
                            labelFor={day => describeDay(day, words)}
                            onDayPress={onDayPress}
                            onBlankPress={dismissSaved}
                        />
                        {hasSelectableDay(grid) ? null : (
                            <Text className="text-sm text-text-secondary">
                                {t("shiftsWishMonthReadOnly")}
                            </Text>
                        )}
                        {notice ? (
                            <Text
                                className="text-sm text-state-warning"
                                accessibilityLiveRegion="polite"
                            >
                                {notice}
                            </Text>
                        ) : null}
                        {action.saving || legacy?.isSaving ? (
                            <Text accessibilityLiveRegion="polite">{t("shiftsWishSaving")}</Text>
                        ) : null}
                        {action.repeat ? (
                            <Pressable accessibilityRole="button" onPress={action.repeat}>
                                <Text>{t("shiftsRetry")}</Text>
                            </Pressable>
                        ) : null}
                        {action.retry ? (
                            <Pressable accessibilityRole="button" onPress={action.retry}>
                                <Text>{t("shiftsWishReload")}</Text>
                            </Pressable>
                        ) : null}
                        {action.confirmed ? (
                            <Text accessibilityLiveRegion="polite">
                                {t("shiftsWishCount", { count: action.confirmed })}
                            </Text>
                        ) : null}
                        {action.failed || legacy?.feedback?.kind === "error" ? (
                            <Text accessibilityLiveRegion="polite">{t("shiftsWishFailed")}</Text>
                        ) : null}
                        {action.undo ? (
                            <Pressable accessibilityRole="button" onPress={action.undo}>
                                <Text>{t("shiftsWishUndo")}</Text>
                            </Pressable>
                        ) : null}
                        {selection.shifts.length ? (
                            <WishActionBar
                                save={
                                    action.save ??
                                    (legacy
                                        ? (items, answer) => {
                                              if (answer)
                                                  void legacy.save(items, answer).then(ok => {
                                                      if (ok) action.legacySaved()
                                                  })
                                          }
                                        : undefined)
                                }
                                canClear={!!action.save}
                                pending={action.pending || !!legacy?.isSaving}
                                shifts={selection.shifts}
                                dayCount={selection.selected.size}
                                allBars={bar === "all"}
                            />
                        ) : null}
                        <WishExplanation />
                    </>
                ) : null}
            </ScrollView>
        </View>
    )
}

export const WishCalendarPanel = ({
    scope,
    draft,
}: {
    scope?: WishScopeLink
    draft?: DraftWishes
}): React.JSX.Element => {
    const { t } = useTranslation()
    const { textPrimary } = useThemeRuntimeColors()
    const {
        view,
        isPending,
        error,
        selectMonth,
        refetch,
        draft: serverDraft,
        legacy,
    } = useWishCalendar(scope?.monday.slice(0, 7))
    const scopedView = useMemo(
        () => (view && scope ? linkedWeek(view, scope) : view),
        [view, scope],
    )
    const [pulling, setPulling] = useState(false)

    const onRefresh = async (): Promise<void> => {
        setPulling(true)
        try {
            await refetch()
        } finally {
            setPulling(false)
        }
    }

    const refreshControl = (
        <RefreshControl
            refreshing={pulling}
            onRefresh={() => void onRefresh()}
            tintColor={textPrimary}
        />
    )

    if (scopedView) {
        return (
            <WishMonth
                key={scopedView.month}
                draft={draft ?? serverDraft}
                legacy={legacy}
                refresh={refetch}
                view={scopedView}
                onSelectMonth={selectMonth}
                refreshControl={refreshControl}
            />
        )
    }
    return (
        <ScrollView
            className="flex-1"
            contentInsetAdjustmentBehavior="automatic"
            contentContainerClassName="gap-4 px-4 pb-36 pt-2.5"
            refreshControl={refreshControl}
        >
            {isPending ? (
                <ShiftsStateMessage kind="loading" />
            ) : (
                <ShiftsStateMessage
                    kind="error"
                    message={describeShiftsError(error, t)}
                    onRetry={() => void refetch()}
                />
            )}
        </ScrollView>
    )
}
