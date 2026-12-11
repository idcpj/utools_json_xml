import { Search, ChevronUp, ChevronDown, X } from "lucide-react"
import { useEffect, useRef } from "react"

interface Props {
  query: string
  setQuery: (q: string) => void
  hitIndex: number
  setHitIndex: (n: number) => void
  matchCount: number
  onClose: () => void
}

export function SearchOverlay({
  query,
  setQuery,
  hitIndex,
  setHitIndex,
  matchCount,
  onClose,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  const step = (dir: 1 | -1) => {
    if (matchCount === 0) return
    setHitIndex(hitIndex + dir)
  }

  const stepButton =
    "p-1 rounded text-ink-3 transition-colors duration-150 disabled:opacity-30 disabled:cursor-not-allowed enabled:hover:bg-sunken enabled:hover:text-ink"

  return (
    <div className="absolute top-3 right-3 z-50 flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-1.5 shadow-[0_4px_16px_rgba(29,28,24,0.10)] focus-within:border-accent/50 focus-within:ring-2 focus-within:ring-accent/15 transition-shadow">
      <Search size={13} className="text-ink-3 shrink-0" />
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setHitIndex(0)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") step(e.shiftKey ? -1 : 1)
          if (e.key === "Escape") onClose()
        }}
        placeholder="搜索"
        className="w-32 bg-transparent outline-none text-xs py-0.5 placeholder:text-ink-3 text-ink"
      />
      {query && (
        <span className="text-[11px] font-mono text-ink-3 tabular-nums w-10 text-center shrink-0">
          {matchCount === 0 ? "0/0" : `${(hitIndex % matchCount) + 1}/${matchCount}`}
        </span>
      )}
      <button
        onClick={() => step(1)}
        disabled={matchCount === 0}
        className={stepButton}
        title="下一个 (Enter)"
      >
        <ChevronDown size={14} />
      </button>
      <button
        onClick={() => step(-1)}
        disabled={matchCount === 0}
        className={stepButton}
        title="上一个 (Shift+Enter)"
      >
        <ChevronUp size={14} />
      </button>
      <button
        onClick={onClose}
        className="p-1 ml-0.5 rounded text-ink-3 transition-colors duration-150 hover:bg-sunken hover:text-ink"
        title="关闭 (Esc)"
      >
        <X size={14} />
      </button>
    </div>
  )
}
