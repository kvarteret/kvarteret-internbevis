jest.mock("@/core/storage/sessionStorage", () => ({
    SESSION_STORAGE_KEYS: { accessToken: "accessToken" },
    setSessionValue: jest.fn(),
}))

jest.mock("@/core/observability", () => ({
    createClientRequestId: () => "request-id",
    emitOperationalDiagnostic: jest.fn(),
}))

import { setSessionValue } from "@/core/storage/sessionStorage"
import { createShiftsRepository } from "@/features/shifts/data/shiftsRepository"
import { isShiftsApiError } from "@/features/shifts/domain/shiftsError"

const BASE = "https://personal.samfunnetibergen.no/api/v1/mobile-card"

const response = (
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
): Partial<Response> => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: () => (body === undefined ? Promise.reject(new Error("no body")) : Promise.resolve(body)),
})

const freePlace = {
    place_id: 31,
    place_kind: "skjenker",
    shift_id: 21,
    group_id: 7,
    title: "Kveldsskift",
    venue: "Stjernesalen",
    starts_at: "2027-01-15T19:00:00Z",
    ends_at: "2027-01-16T02:00:00Z",
    free: 2,
    allowed: false,
    refusals: [{ code: "prerequisite_not_met", data: { course_id: 3 }, later_field: 1 }],
    action: "request",
    requested: false,
    // A field a later backend adds must never break parsing (ADR-0001).
    added_later: { nested: true },
}

describe("shiftsRepository", () => {
    const originalFetch = global.fetch
    const session = {
        getSessionToken: jest.fn(async () => "token-1"),
        renewSessionToken: jest.fn(async () => "token-2"),
    }

    beforeEach(() => {
        global.fetch = jest.fn() as typeof fetch
        jest.clearAllMocks()
        session.getSessionToken.mockResolvedValue("token-1")
    })

    it("reads a snapshot and writes a draft without echoing future fields", async () => {
        const row = { shift_id: 23, answer: null, inherit: false, revision: "a".repeat(64) }
        ;(global.fetch as jest.Mock).mockResolvedValue(
            response(200, [{ ...row, future: { added: true } }]),
        )
        const repo = createShiftsRepository(session)
        const result = await repo.draft.snapshot([23])
        expect(result).toEqual([row])
        expect(global.fetch).toHaveBeenCalledWith(
            `${BASE}/shifts/wishes/snapshot`,
            expect.objectContaining({ method: "POST", body: JSON.stringify({ shift_ids: [23] }) }),
        )
        expect(await repo.draft.save(result)).toEqual([row])
        expect(global.fetch).toHaveBeenCalledWith(
            `${BASE}/shifts/wishes/draft`,
            expect.objectContaining({ method: "PUT", body: JSON.stringify({ answers: [row] }) }),
        )
    })
    afterAll(() => {
        global.fetch = originalFetch
    })

    it("reports without a reason and withdraws with additive placement fields", async () => {
        const placement = {
            placement_id: 10,
            place_id: 31,
            shift_id: 21,
            volunteer_id: 12,
            arrives_at: null,
            leaves_at: null,
            added_later: { nested: true },
        }
        ;(global.fetch as jest.Mock)
            .mockResolvedValueOnce(response(200, { ...placement, absent: true }))
            .mockResolvedValueOnce(response(200, { ...placement, absent: false }))

        const repository = createShiftsRepository(session)
        expect((await repository.reportAbsence(10)).absent).toBe(true)
        expect((await repository.withdrawAbsence(10)).absent).toBe(false)
        const url = `${BASE}/shifts/placements/10/absence`
        expect(global.fetch).toHaveBeenCalledWith(
            url,
            expect.objectContaining({ method: "POST", body: "{}" }),
        )
        expect(global.fetch).toHaveBeenCalledWith(
            url,
            expect.objectContaining({ method: "DELETE" }),
        )
    })

    it("lists free places with the session token and ignores unknown fields", async () => {
        ;(global.fetch as jest.Mock).mockResolvedValue(response(200, [freePlace]))

        const places = await createShiftsRepository(session).listFreePlaces()

        expect(global.fetch).toHaveBeenCalledWith(
            `${BASE}/shifts/free-places`,
            expect.objectContaining({
                method: "GET",
                headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
            }),
        )
        expect(places[0].action).toBe("request")
        expect(places[0].refusals[0]).toEqual({
            code: "prerequisite_not_met",
            data: { course_id: 3 },
        })
        expect(places[0]).not.toHaveProperty("added_later")
    })

    it("reads an unknown action as none instead of failing", async () => {
        ;(global.fetch as jest.Mock).mockResolvedValue(
            response(200, [{ ...freePlace, action: "swap" }]),
        )
        const places = await createShiftsRepository(session).listFreePlaces()
        expect(places[0].action).toBeNull()
    })

    it("turns Personal's error code into the error", async () => {
        ;(global.fetch as jest.Mock).mockResolvedValue(
            response(409, { code: "place_taken", data: {} }),
        )
        const error = await createShiftsRepository(session)
            .takePlace(31)
            .catch((e: unknown) => e)
        expect(isShiftsApiError(error)).toBe(true)
        expect(error).toMatchObject({ kind: "conflict", code: "place_taken", status: 409 })
    })

    it("sends wishes and accepts 204 No Content", async () => {
        ;(global.fetch as jest.Mock).mockResolvedValue(response(204, undefined))
        await expect(
            createShiftsRepository(session).setWishes([{ shift_id: 21, answer: "want" }]),
        ).resolves.toBeUndefined()
        expect(global.fetch).toHaveBeenCalledWith(
            `${BASE}/shifts/wishes`,
            expect.objectContaining({
                method: "PUT",
                body: JSON.stringify({ answers: [{ shift_id: 21, answer: "want" }] }),
            }),
        )
    })

    it("renews the session once on 401 and keeps a renewed token", async () => {
        ;(global.fetch as jest.Mock)
            .mockResolvedValueOnce(response(401, { code: "not_permitted", data: {} }))
            .mockResolvedValueOnce(response(200, [], { "x-mobile-card-session-token": "token-3" }))

        await expect(createShiftsRepository(session).listPlacements()).resolves.toEqual([])

        expect(session.renewSessionToken).toHaveBeenCalledTimes(1)
        expect((global.fetch as jest.Mock).mock.calls[1][1].headers.Authorization).toBe(
            "Bearer token-2",
        )
        expect(setSessionValue).toHaveBeenCalledWith("accessToken", "token-3")
    })

    it("fails as auth without a session", async () => {
        session.getSessionToken.mockResolvedValue(null as unknown as string)
        await expect(createShiftsRepository(session).listGroups()).rejects.toMatchObject({
            kind: "auth",
        })
        expect(global.fetch).not.toHaveBeenCalled()
    })

    // ADR-0001: every response schema keeps parsing when a later backend adds fields, also in
    // nested objects and list items.
    describe("unknown fields in nested objects", () => {
        const later = { added_later: { nested: true } }
        const placement = {
            placement_id: 5,
            place_id: 31,
            shift_id: 21,
            volunteer_id: 9,
            arrives_at: null,
            leaves_at: null,
            absent: false,
            ...later,
        }

        it("parses a taken place with extras on the placement and the warnings", async () => {
            ;(global.fetch as jest.Mock).mockResolvedValue(
                response(200, {
                    placement,
                    warnings: [{ code: "x", severity: "yellow", data: { a: 1 }, ...later }],
                    ...later,
                }),
            )
            const result = await createShiftsRepository(session).takePlace(31)
            expect(result.placement.placement_id).toBe(5)
            expect(result.placement).not.toHaveProperty("added_later")
            expect(result.warnings[0].code).toBe("x")
            expect(result.warnings[0]).not.toHaveProperty("added_later")
        })

        it("parses own placements with extras on training and its people", async () => {
            ;(global.fetch as jest.Mock).mockResolvedValue(
                response(200, [
                    {
                        placement_id: 5,
                        place_kind: "skjenker",
                        shift_id: 21,
                        group_id: 7,
                        title: "Kveldsskift",
                        venue: "Stjernesalen",
                        starts_at: "2027-01-15T19:00:00Z",
                        ends_at: "2027-01-16T02:00:00Z",
                        arrives_at: null,
                        leaves_at: null,
                        absent: false,
                        training: {
                            role: "trainer",
                            people: [{ name: "Trainee", place_kind: "skjenker", ...later }],
                            ...later,
                        },
                        ...later,
                    },
                ]),
            )
            const [own] = await createShiftsRepository(session).listPlacements()
            expect(own.training?.people).toEqual([{ name: "Trainee", place_kind: "skjenker" }])
            expect(own.training).not.toHaveProperty("added_later")
        })

        it("parses wish items and qualifications with extra fields", async () => {
            ;(global.fetch as jest.Mock).mockResolvedValueOnce(
                response(200, [
                    {
                        shift_id: 21,
                        group_id: 7,
                        title: "Kveldsskift",
                        starts_at: "2027-01-15T19:00:00Z",
                        ends_at: "2027-01-16T02:00:00Z",
                        answer: "want",
                        ...later,
                    },
                ]),
            )
            const [wish] = await createShiftsRepository(session).listWishes("2027-01")
            expect(wish.answer).toBe("want")
            expect(wish).not.toHaveProperty("added_later")

            ;(global.fetch as jest.Mock).mockResolvedValueOnce(
                response(200, [
                    {
                        group_id: 7,
                        place_kind: "skjenker",
                        status: "approved",
                        takes_trainees: true,
                        ...later,
                    },
                ]),
            )
            const [qualification] = await createShiftsRepository(session).listQualifications()
            expect(qualification.takes_trainees).toBe(true)
            expect(qualification).not.toHaveProperty("added_later")
        })
    })
})
