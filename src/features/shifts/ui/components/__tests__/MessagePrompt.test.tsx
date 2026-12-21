jest.mock("@/shared/theme/use-theme-runtime-colors", () => ({
    useThemeRuntimeColors: () => ({ textPrimary: "#111", textSecondary: "#666" }),
}))
jest.mock("@/shared/ui/TextField", () => {
    const { TextInput } = require("react-native")
    return { TextField: (props: object) => <TextInput testID="message" {...props} /> }
})

import { fireEvent, render, screen } from "@testing-library/react-native"
import { SHIFT_MESSAGE_MAX_LENGTH } from "@/features/shifts/domain/shiftsMessage"
import { MessagePrompt } from "@/features/shifts/ui/components/MessagePrompt"

const setup = () =>
    render(
        <MessagePrompt
            prompt="Melde frafall?"
            confirmLabel="Meld"
            disabled={false}
            onConfirm={jest.fn()}
            onCancel={jest.fn()}
        />,
    )

describe("MessagePrompt", () => {
    it("stops at the length Personal accepts, 280", () => {
        expect(SHIFT_MESSAGE_MAX_LENGTH).toBe(280)
        setup()
        expect(screen.getByTestId("message").props.maxLength).toBe(280)
    })

    it("shows how much of the limit is used", () => {
        setup()
        expect(screen.getByText("0 / 280")).toBeTruthy()
        fireEvent.changeText(screen.getByTestId("message"), "Syk")
        expect(screen.getByText("3 / 280")).toBeTruthy()
    })
})
