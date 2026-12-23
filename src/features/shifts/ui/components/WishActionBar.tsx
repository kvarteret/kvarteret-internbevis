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
    save?: (items: WishCalendarShift[], answer: WishAnswer | null, key: string) => void
    pending: boolean
    shifts: readonly WishCalendarShift[]
    dayCount: number
    allBars: boolean
}) => {
    const { t, i18n } = useTranslation()
    const date = new Intl.DateTimeFormat(i18n.language === "en" ? "en-GB" : "nb-NO", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Oslo",
    })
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
    const rows = wishTimes(shifts).map(row => {
        const { items, time } = row
        const first = items[0]
        const description = [
            first.shift_number ? t("shiftsWishPosition", { n: first.shift_number }) : null,
            time.includes("\n") ? null : first.title,
            time,
        ]
            .filter(Boolean)
            .join(" · ")
        const title = [first.group_name || first.group_id, description].join(" · ")
        const dates = items.map(item => date.format(new Date(item.starts_at)))
        const context = time.includes("\n")
            ? items.reduce((label, item, i) => label.replace(item.day, dates[i]), title)
            : [title, ...dates].join(", ")
        return { ...row, description, title, context }
    })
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
            {rows.map(({ key, items, description, title, answer, context }) => {
                const matches = rows.filter(row => row.context === context)
                const label =
                    matches.length === 1
                        ? context
                        : [
                              context,
                              t("shiftsWishOrdinal", {
                                  index: matches.findIndex(row => row.key === key) + 1,
                                  total: matches.length,
                              }),
                          ].join(", ")
                return (
                    <View key={key} className="gap-1 rounded-xl border border-border p-1.5">
                        <View
                            className={
                                description.includes("\n")
                                    ? "shrink-0 gap-1"
                                    : "shrink-0 flex-row flex-wrap justify-between gap-x-2"
                            }
                        >
                            <Text className="font-semibold">{allBars ? title : description}</Text>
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
                                    accessibilityLabel={`${label}, ${labels[value]}`}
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
                                                      key,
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
                                    accessibilityLabel={`${label}, ${t("shiftsWishClear")}`}
                                    onPress={() => save(items, null, key)}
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
