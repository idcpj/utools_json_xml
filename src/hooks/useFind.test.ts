import { describe, expect, it } from "vitest"

import { findMatches } from "./useFind"

describe("findMatches", () => {
  it("finds non-overlapping match start indices", () => {
    expect(findMatches("hello world hello", "hello")).toEqual([0, 12])
  })

  it("is case-insensitive", () => {
    expect(findMatches("Hello WORLD", "world")).toEqual([6])
  })

  it("returns [] for an empty query", () => {
    expect(findMatches("hello", "")).toEqual([])
  })

  it("returns [] when the query is longer than the text", () => {
    expect(findMatches("hi", "hello")).toEqual([])
  })

  it("returns [] when there is no match", () => {
    expect(findMatches("hello world", "xyz")).toEqual([])
  })

  it("avoids overlapping matches", () => {
    expect(findMatches("aaa", "aa")).toEqual([0])
  })

  it("handles unicode", () => {
    expect(findMatches("你好 你好", "你好")).toEqual([0, 3])
  })

  it("treats regex special characters literally", () => {
    expect(findMatches("a.b a.b", "a.b")).toEqual([0, 4])
  })
})
