import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { WishAnswer, WishCalendarShift } from "@/features/shifts/domain/wishCalendar"

import { wishTimes } from "@/features/shifts/domain/wishTimes"

type State = { shift_id: number; answer: WishAnswer | null; inherit: boolean; revision: string }

// Never fall back to a legacy write after a failed revision check.
export interface DraftWishes {
    snapshot(ids: number[]): Promise<State[]>
    save(rows: State[]): Promise<State[]>
}

type Scope = number | "all" | null

type Undo = { scope: Scope; rows: State[]; expires: number }
type Choice = { key: string; items: WishCalendarShift[]; answer: WishAnswer | null }
type Operation =
    | { status: "idle" }
    | { status: "saving"; undo?: Undo }
    | { status: "failed"; undo?: Undo; choice?: Choice; scope: Scope }
    | { status: "undoable"; undo: Undo }
    | { status: "unresolved" }

const current = (undo?: Undo) => (undo && Date.now() < undo.expires ? undo : undefined)

export function useDraftWishes(
    draft: DraftWishes | undefined,
    refresh: () => Promise<unknown>,
    scope: Scope,
    shifts: readonly WishCalendarShift[],
    selected: WishCalendarShift[],
) {
    const [operation, setOperation] = useState<Operation>({ status: "idle" })
    const previous = "undo" in operation ? operation.undo : undefined
    // Leaving and returning to a Bar must also invalidate a pending snapshot.
    const view = useMemo(() => ({ scope, shifts }), [scope, shifts])
    const active = useRef<typeof view | null>(null)
    useLayoutEffect(() => {
        active.current = view
        return () => {
            active.current = null
        }
    }, [view])

    useEffect(() => {
        if (!previous) return
        const timer = setTimeout(
            () =>
                setOperation(state => {
                    if (!("undo" in state) || state.undo !== previous) return state
                    return state.status === "undoable"
                        ? { status: "idle" }
                        : { ...state, undo: undefined }
                }),
            Math.max(0, previous.expires - Date.now()),
        )
        return () => clearTimeout(timer)
    }, [previous])

    const recover = async () => {
        const result = await refresh()
        if (result && typeof result === "object" && "isSuccess" in result && result.isSuccess)
            setOperation(state => (state.status === "unresolved" ? { status: "idle" } : state))
    }
    const pending = operation.status === "saving" || operation.status === "unresolved"
    // Claim the write before a second tap can see the same render. Release once the
    // outcome (including any new undo revisions) has reached the controls.
    const writing = useRef(false)
    useLayoutEffect(() => {
        if (operation.status !== "saving") writing.current = false
    }, [operation])
    const visible =
        current(previous)?.scope === scope &&
        previous?.rows.every(row =>
            shifts.some(
                s => s.shift_id === row.shift_id && (scope === "all" || scope === s.group_id),
            ),
        )
    const savedSelection = useRef<WishCalendarShift[] | null>(null)
    const change = async (selection?: Choice) => {
        if (!draft || pending || writing.current || active.current !== view) return
        const undo = current(previous)
        if (!selection && (!visible || !undo)) return
        writing.current = true
        setOperation({ status: "saving", undo })
        let request: State[] | undefined
        try {
            if (selection) {
                const before = await draft.snapshot(selection.items.map(s => s.shift_id))
                if (
                    active.current !== view ||
                    before.length !== selection.items.length ||
                    before.some(
                        (s, i) =>
                            s.shift_id !== selection.items[i].shift_id ||
                            s.answer !== selection.items[i].answer,
                    )
                )
                    throw Error("Wish changed")
                request = before.map(s => ({ ...s, answer: selection.answer, inherit: false }))
                const saved = await draft.save(request)
                if (
                    saved.length !== request.length ||
                    saved.some((row, i) => row.shift_id !== before[i].shift_id)
                )
                    throw Error("Unexpected draft response")
                savedSelection.current = selected
                setOperation({
                    status: "undoable",
                    undo: {
                        scope,
                        expires: Date.now() + 5000,
                        rows: before.map((s, i) => ({ ...s, revision: saved[i].revision })),
                    },
                })
            } else if (undo) {
                request = undo.rows
                await draft.save(request)
                setOperation({ status: "idle" })
            }
        } catch {
            // A rejected write can also mean the success reply was lost. Only unchanged
            // revisions prove that the old undo is still safe to offer.
            if (request) {
                const sent = request
                try {
                    const actual = await draft.snapshot(sent.map(s => s.shift_id))
                    if (
                        actual.length !== sent.length ||
                        actual.some(
                            (s, i) =>
                                s.shift_id !== sent[i].shift_id || s.revision !== sent[i].revision,
                        )
                    ) {
                        setOperation({ status: "unresolved" })
                        return
                    }
                } catch {
                    setOperation({ status: "unresolved" })
                    return
                }
            }
            setOperation({ status: "failed", undo: current(undo), choice: selection, scope })
        } finally {
            await refresh()
        }
    }
    const choice =
        operation.status === "failed" && operation.scope === scope ? operation.choice : undefined
    const row = choice && wishTimes(selected).find(candidate => candidate.key === choice.key)
    const canRetry =
        choice &&
        row &&
        row.items.length === choice.items.length &&
        choice.items.every((item, index) => {
            const current = row.items[index]
            return (
                current.shift_id === item.shift_id &&
                current.shift_number === item.shift_number &&
                current.answer === item.answer &&
                current.starts_at === item.starts_at &&
                current.ends_at === item.ends_at &&
                current.group_id === item.group_id
            )
        })
    return {
        legacySaved: () => {
            savedSelection.current = selected
        },
        fresh: () => {
            const previous = savedSelection.current
            savedSelection.current = null
            return (
                !!previous &&
                previous.length === selected.length &&
                previous.every((s, i) => s.shift_id === selected[i]?.shift_id)
            )
        },
        saving: operation.status === "saving",
        repeat: canRetry ? () => void change(choice) : undefined,
        pending,
        retry: operation.status === "unresolved" ? () => void recover() : undefined,
        confirmed: operation.status === "undoable" && visible ? operation.undo.rows.length : 0,
        failed: operation.status === "failed" || operation.status === "unresolved",
        undo: !pending && visible ? () => void change() : undefined,
        save: draft
            ? (items: WishCalendarShift[], answer: WishAnswer | null, key: string) =>
                  void change({ items, answer, key })
            : undefined,
    }
}
