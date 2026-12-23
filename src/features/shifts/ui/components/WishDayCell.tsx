import type React from "react"
import { useTranslation } from "react-i18next"
import { Pressable, View } from "react-native"
import { osloClock } from "@/features/shifts/domain/shiftsView"
import type { WishDay } from "@/features/shifts/domain/wishCalendar"
import { WishDot } from "@/features/shifts/ui/components/WishDot"
import { Text } from "@/shared/ui/Text"
import { cn } from "@/shared/utils/cn"

interface WishDayCellProps {
    onAssignment?: (placementId: number) => void
    day: WishDay
    label: string
    selected: boolean
    ringedShiftIds: ReadonlySet<number>
    onPress: (day: WishDay) => void
}

// 48 points tall (at least 44), growing with text. Empty days can dismiss a saved selection; dimmed days
// (published week, past) stay pressable so a tap can say why they cannot be changed.
export const WishDayCell = ({
    onAssignment,
    day,
    label,
    selected,
    ringedShiftIds,
    onPress,
}: WishDayCellProps): React.JSX.Element => {
    const { t } = useTranslation()
    const content = (
        <>
            <Text className="text-sm">{day.dayNumber}</Text>
            {day.dots.length > 2 ? (
                <Text className="text-xs">
                    {day.dots.filter(dot => dot.answer !== null).length}/{day.dots.length}
                </Text>
            ) : (
                <View
                    className="flex-row items-center gap-0.5"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                >
                    {day.dots.map(dot => (
                        <WishDot
                            key={dot.shiftId}
                            answer={dot.answer}
                            dimmed={dot.dimmed}
                            ringed={selected && ringedShiftIds.has(dot.shiftId)}
                        />
                    ))}
                </View>
            )}
        </>
    )
    return (
        <View
            className={cn(
                "flex-1 rounded-xl border-2",
                selected
                    ? "border-text-primary bg-surface"
                    : day.assignments.length
                      ? "border-tab-active"
                      : "border-transparent",
            )}
        >
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => onPress(day)}
                className={cn(
                    "min-h-12 grow shrink-0 items-center justify-center gap-1 py-0.5",
                    !day.selectable &&
                        !day.assignments.length &&
                        (day.dots.length ? "opacity-60" : "opacity-40"),
                )}
            >
                {content}
            </Pressable>
            {day.assignments.map(own => {
                const time = osloClock(own.start)
                return (
                    <Pressable
                        key={own.placementId}
                        accessibilityRole="link"
                        accessibilityLabel={[
                            t("shiftsTabMine"),
                            day.date,
                            time,
                            own.groupName,
                            own.title,
                        ].join(", ")}
                        onPress={() => onAssignment?.(own.placementId)}
                        className="min-h-11 items-center justify-center"
                    >
                        <Text
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            className="text-xs font-semibold underline"
                        >
                            {time}
                        </Text>
                    </Pressable>
                )
            })}
        </View>
    )
}
