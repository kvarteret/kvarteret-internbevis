import type React from "react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { View } from "react-native"
import { SHIFT_MESSAGE_MAX_LENGTH } from "@/features/shifts/domain/shiftsMessage"
import { Button } from "@/shared/ui/Button"
import { Text } from "@/shared/ui/Text"
import { TextField } from "@/shared/ui/TextField"

export type MessageDraft = { message: string; focused: boolean }

interface MessagePromptProps {
    draft?: MessageDraft
    onDraftChange?: (draft: MessageDraft) => void
    prompt: string
    // Shown under the prompt; "warning" when it matters more.
    note?: { text: string; tone: "info" | "warning" } | null
    confirmLabel: string
    disabled: boolean
    destructive?: boolean
    onConfirm: (message: string | undefined) => void
    onCancel: () => void
}

// Inline confirmation step with an optional message to the leaders.
export const MessagePrompt = ({
    draft,
    onDraftChange,
    prompt,
    note = null,
    confirmLabel,
    disabled,
    destructive = false,
    onConfirm,
    onCancel,
}: MessagePromptProps): React.JSX.Element => {
    const { t } = useTranslation()
    const [localMessage, setMessage] = useState("")
    const message = draft?.message ?? localMessage
    return (
        <View className="gap-2 rounded-xl bg-surface-muted p-3">
            <Text className="text-sm">{prompt}</Text>
            {note ? (
                <Text
                    className={
                        note.tone === "warning"
                            ? "text-sm font-medium text-state-warning"
                            : "text-sm text-text-secondary"
                    }
                >
                    {note.text}
                </Text>
            ) : null}
            <TextField
                value={message}
                autoFocus={draft?.focused}
                onFocus={() => onDraftChange?.({ message, focused: true })}
                onBlur={() => onDraftChange?.({ message, focused: false })}
                onChangeText={text => {
                    if (onDraftChange) onDraftChange({ message: text, focused: true })
                    else setMessage(text)
                }}
                placeholder={t("shiftsMessagePlaceholder")}
                maxLength={SHIFT_MESSAGE_MAX_LENGTH}
                multiline
                editable={!disabled}
            />
            <Text className="self-end text-xs text-text-secondary">
                {`${message.length} / ${SHIFT_MESSAGE_MAX_LENGTH}`}
            </Text>
            <Button
                variant={destructive ? "destructive" : "default"}
                disabled={disabled}
                onPress={() => onConfirm(message.trim() || undefined)}
            >
                <Text className="text-surface">{confirmLabel}</Text>
            </Button>
            <Button variant="ghost" disabled={disabled} onPress={onCancel}>
                <Text>{t("shiftsCancel")}</Text>
            </Button>
        </View>
    )
}
