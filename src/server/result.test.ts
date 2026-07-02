import { describe, expect, it } from "vitest"

import { err, isOk, map, match, ok, type Result } from "@/server/result"

describe("Result", () => {
  it("ok/err build the right shape", () => {
    expect(ok(42)).toEqual({ ok: true, value: 42 })
    expect(err("bad")).toEqual({ ok: false, error: "bad" })
  })

  it("isOk narrows success", () => {
    expect(isOk(ok(1))).toBe(true)
    expect(isOk(err("e"))).toBe(false)
  })

  it("match runs the branch for the variant", () => {
    const handlers = { ok: (v: number) => `ok:${v}`, err: (e: string) => `err:${e}` }
    expect(match(ok(1), handlers)).toBe("ok:1")
    expect(match(err("boom"), handlers)).toBe("err:boom")
  })

  it("map transforms success and passes failures through", () => {
    expect(map(ok(2), (n) => n * 10)).toEqual({ ok: true, value: 20 })
    const failure: Result<number, string> = err("e")
    expect(map(failure, (n) => n * 10)).toBe(failure)
  })
})
