const mockReplace = jest.fn()
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }))
jest.mock("expo-clipboard", () => ({}))
jest.mock("expo-constants", () => ({ executionEnvironment: "bare" }))
const mockSession = {
    value: {
        user: null as unknown,
        isAnonymous: false,
        error: null,
        setUser: jest.fn(),
        continueAnonymously: jest.fn(),
    },
}
jest.mock("@/app/providers/SessionProvider", () => ({ useSession: () => mockSession.value }))
jest.mock("@/features/auth/vm/useDeepLinkLogin", () => ({ useDeepLinkLogin: jest.fn() }))
jest.mock("@/features/auth/vm/useOtpRequest", () => ({
    useOtpRequest: () => ({
        requestCode: jest.fn(),
        isSending: false,
        requestError: null,
        clearRequestError: jest.fn(),
    }),
}))
jest.mock("@/features/auth/vm/useTokenLogin", () => ({
    useTokenLogin: () => ({
        performTokenLogin: jest.fn(),
        loginError: null,
        clearLoginError: jest.fn(),
    }),
}))
jest.mock("@/features/auth/ui/components/LoginForm", () => ({ LoginForm: () => null }))
jest.mock("@/features/auth/ui/components/LoginHero", () => ({ LoginHero: () => null }))
jest.mock("@/features/auth/ui/components/VerifyCodeForm", () => ({ VerifyCodeForm: () => null }))
jest.mock("@/shared/ui/EtjenestenFooter", () => ({ EtjenestenFooter: () => null }))
jest.mock("@/shared/ui/interop", () => ({
    SafeAreaView: ({ children }: { children: unknown }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))

import { render } from "@testing-library/react-native"
import { consumePendingRoute, setPendingRoute } from "@/app/navigation/pendingRoute"
import { LoginScreen } from "@/features/auth/ui/screens/LoginScreen"

const dayLink = {
    pathname: "/(tabs)/skift-tab",
    params: { tab: "open", bar: "7", dag: "2026-12-08" },
}

describe("LoginScreen, after sign-in", () => {
    beforeEach(() => {
        mockReplace.mockClear()
        consumePendingRoute()
        mockSession.value = { ...mockSession.value, user: null, isAnonymous: false }
    })

    it("goes back to the leader's day link that needed the login", () => {
        setPendingRoute(dayLink as never)
        mockSession.value = { ...mockSession.value, user: { id: 41 } }
        render(<LoginScreen />)
        expect(mockReplace).toHaveBeenCalledWith(dayLink)
        // Used once: the next login opens the usual first screen.
        expect(consumePendingRoute()).toBeNull()
    })

    it("opens the card when there was no link", () => {
        mockSession.value = { ...mockSession.value, user: { id: 41 } }
        render(<LoginScreen />)
        expect(mockReplace).toHaveBeenCalledWith("/(tabs)/kontroll")
    })

    it("does not use the link for an anonymous visitor, and keeps it for the real login", () => {
        setPendingRoute(dayLink as never)
        mockSession.value = { ...mockSession.value, isAnonymous: true }
        render(<LoginScreen />)
        expect(mockReplace).toHaveBeenCalledWith("/(tabs)/kontroll")
        expect(consumePendingRoute()).toEqual(dayLink)
    })

    it("stays on the login while signed out", () => {
        setPendingRoute(dayLink as never)
        render(<LoginScreen />)
        expect(mockReplace).not.toHaveBeenCalled()
        expect(consumePendingRoute()).toEqual(dayLink)
    })
})
