import { useCallback, useEffect, useMemo, useState } from "react"

/**
 * Find all non-overlapping case-insensitive match start indices in text.
 * Empty query or query longer than text → [].
 */
export function findMatches(text: string, query: string): number[] {
  if (query.length === 0 || query.length > text.length) {
    return []
  }

  const haystack = text.toLowerCase()
  const needle = query.toLowerCase()
  const results: number[] = []

  let i = 0
  const lastStart = haystack.length - needle.length
  while (i <= lastStart) {
    if (haystack.startsWith(needle, i)) {
      results.push(i)
      // non-overlapping: skip past this match
      i += needle.length
    } else {
      i += 1
    }
  }

  return results
}

export interface FindState {
  query: string
  setQuery: (q: string) => void
  /** start indices of matches */
  matches: number[]
  /** active match index, -1 when no matches */
  activeIndex: number
  next: () => void
  prev: () => void
}

/**
 * Hook holding search state for a given text body.
 * - matches = findMatches(text, query)
 * - activeIndex resets to 0 when query/text changes; -1 when no matches
 * - next()/prev() wrap around circularly (no-op when no matches)
 */
export function useFindInText(text: string): FindState {
  const [query, setQueryState] = useState("")
  const matches = useMemo(() => findMatches(text, query), [text, query])
  const [activeIndex, setActiveIndex] = useState(-1)

  // Reset the active match whenever the query or the underlying text changes.
  useEffect(() => {
    setActiveIndex(matches.length > 0 ? 0 : -1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, text])

  const setQuery = useCallback((q: string) => {
    setQueryState(q)
  }, [])

  const next = useCallback(() => {
    if (matches.length === 0) return
    setActiveIndex((idx) => (idx + 1) % matches.length)
  }, [matches.length])

  const prev = useCallback(() => {
    if (matches.length === 0) return
    setActiveIndex((idx) => (idx - 1 + matches.length) % matches.length)
  }, [matches.length])

  return { query, setQuery, matches, activeIndex, next, prev }
}
