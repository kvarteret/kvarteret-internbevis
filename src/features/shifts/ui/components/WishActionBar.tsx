import { useTranslation } from "react-i18next"
import { Pressable, View } from "react-native"
import type { WishAnswer, WishCalendarShift } from "@/features/shifts/domain/wishCalendar"
import { wishTimes } from "@/features/shifts/domain/wishTimes"
import { Text } from "@/shared/ui/Text"
import { cn } from "@/shared/utils/cn"

export const WishActionBar = ({
    saving = false,
    shifts,
    save,
    canClear,
    pending,
    dayCount,
    allBars,
}: {
    saving?: boolean
    canClear: boolean
    save?: (items: WishCalendarShift[], answer: WishAnswer | null) => void
    pending: boolean
    shifts: readonly WishCalendarShift[]
    dayCount: number
    allBars: boolean
}) => {
    const { t } = useTranslation()
    const labels = {
        want: t("shiftsWishVil"),
        can: t("shiftsWishPossible"),
        cannot: t("shiftsWishNei"),
        mixed: t("shiftsWishMixed"),
        blank: t("shiftsWishBlank"),
    }
    const borders = {
        want: "border-state-success",
        can: "border-state-caution",
        cannot: "border-state-danger",
    }
    return (
        <View testID="wish-action-bar" className="gap-1">
            <View className="flex-row items-center justify-between">
                <Text accessibilityLiveRegion="polite">
                    {t("shiftsWishDaysSelected", { count: dayCount })}
                </Text>
                <Text accessibilityLiveRegion="polite" className="text-sm text-text-secondary">
                    {saving ? t("shiftsWishSaving") : ""}
                </Text>
            </View>
            {dayCount > 1 ? <Text>{t("shiftsWishSame")}</Text> : null}
            {allBars ? (
                <Text>
                    {t("shiftsWishCompletion", {
                        answered: shifts.filter(s => s.answer !== null).length,
                        total: shifts.length,
                    })}
                </Text>
            ) : null}
            {!save ? <Text className="text-text-secondary">{t("shiftsWishPreview")}</Text> : null}
            {wishTimes(shifts).map(({ key, items, time, answer }) => {
                const first = items[0]
                const title = [first.group_name || first.group_id, first.title, time].join(" · ")
                return (
                    <View key={key} className="gap-1 rounded-xl border border-border p-1.5">
                        <View className="flex-row flex-wrap justify-between gap-x-2">
                            <Text className="font-semibold">
                                {allBars ? title : [first.title, time].join(" · ")}
                            </Text>
                            <Text>
                                {items.map(item => Number(item.day.slice(-2))).join(", ")} ·{" "}
                                {labels[answer ?? "blank"]}
                            </Text>
                        </View>
                        <View className="flex-row flex-wrap gap-1">
                            {(["want", "can", "cannot"] as const).map(value => (
                                <Pressable
                                    key={value}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${title}, ${labels[value]}`}
                                    accessibilityState={{
                                        disabled: !save || pending,
                                        selected: answer === value,
                                    }}
                                    disabled={!save || pending}
                                    onPress={
                                        save
                                            ? () =>
                                                  save(
                                                      items,
                                                      canClear && answer === value ? null : value,
                                                  )
                                            : undefined
                                    }
                                    className={cn(
                                        "min-h-12 grow items-center justify-center rounded-xl border-2 px-2",
                                        borders[value],
                                    )}
                                >
                                    <Text>{labels[value]}</Text>
                                </Pressable>
                            ))}
                            {save && canClear ? (
                                <Pressable
                                    accessibilityRole="button"
                                    disabled={pending}
                                    onPress={() => save(items, null)}
                                >
                                    <Text>{t("shiftsWishClear")}</Text>
                                </Pressable>
                            ) : null}
                        </View>
                    </View>
                )
            })}
        </View>
    )
}
