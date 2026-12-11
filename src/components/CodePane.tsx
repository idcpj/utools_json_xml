import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, ChevronRight, ClipboardPaste } from "lucide-react"
import { useTabsStore } from "@/store/tabs"
import { tokenizeJson, tokenizeXml, renderToHtml, escapeHtml } from "@/lib/highlight"
import { computeFoldRanges, splitHtmlByLines, type FoldInfo } from "@/lib/folding"
import { findMatches } from "@/hooks/useFind"

interface Props {
  query: string
  hitIndex: number
}

export function CodePane({ query, hitIndex }: Props) {
  const { tabs, activeTabId } = useTabsStore()
  const activeTab = tabs.find((t) => t.id === activeTabId)
  const scrollRef = useRef<HTMLDivElement>(null)

  // 出错时显示原文，正确时显示格式化后的输出
  const displayText = activeTab?.error
    ? activeTab.input
    : activeTab?.output ?? ""

  // 语法类型：出错时仍按原文尝试判断高亮
  const lang = activeTab?.lang
  const canHighlight = displayText.trim().length > 0 && lang !== "unknown"

  // 计算行号
  const lines = useMemo(() => (displayText ? displayText.split("\n") : [""]), [displayText])
  const lineCount = lines.length
  const gutterWidth = Math.max(2, String(lineCount).length) * 8 + 42

  // 可折叠区间（startLine -> FoldInfo）及折叠状态
  const foldRanges = useMemo(
    () => (canHighlight ? computeFoldRanges(displayText, lang) : new Map<number, FoldInfo>()),
    [displayText, canHighlight, lang]
  )
  const [foldedLines, setFoldedLines] = useState<Set<number>>(() => new Set())

  // 切换标签或文本变更时重置折叠状态
  useEffect(() => {
    setFoldedLines(new Set())
  }, [activeTabId, displayText])

  const toggleFold = (lineIdx: number) => {
    setFoldedLines((prev) => {
      const next = new Set(prev)
      if (next.has(lineIdx)) {
        next.delete(lineIdx)
      } else {
        next.add(lineIdx)
      }
      return next
    })
  }

  // 计算当前可见的行索引
  const visibleLines = useMemo(() => {
    const visible: number[] = []
    let i = 0
    while (i < lineCount) {
      visible.push(i)
      if (foldedLines.has(i)) {
        const info = foldRanges.get(i)
        if (info && info.endLine > i) {
          i = info.endLine + 1
          continue
        }
      }
      i++
    }
    return visible
  }, [lineCount, foldedLines, foldRanges])

  // 搜索命中位置（在展示的文本上）
  const marks = useMemo(() => {
    if (!displayText || !query) return []
    const starts = findMatches(displayText, query)
    const len = query.length
    if (starts.length === 0) return []
    const clamped = ((hitIndex % starts.length) + starts.length) % starts.length
    const active = starts[clamped]
    const rest = starts.filter((s) => s !== active)
    return [active, ...rest].map((start) => ({ start, end: start + len }))
  }, [displayText, query, hitIndex])

  const html = useMemo(() => {
    if (!displayText) return ""
    if (!canHighlight) return escapeHtml(displayText)
    const tokens =
      lang === "xml" ? tokenizeXml(displayText) : tokenizeJson(displayText)
    return renderToHtml(tokens, marks)
  }, [displayText, canHighlight, lang, marks])

  const htmlLines = useMemo(() => splitHtmlByLines(html), [html])

  const errorLineIdx = activeTab?.error && activeTab.errorLine ? activeTab.errorLine - 1 : -1
  const errorColIdx = activeTab?.error && activeTab.errorCol ? activeTab.errorCol - 1 : -1

  useEffect(() => {
    if (errorLineIdx < 0) return
    requestAnimationFrame(() => {
      scrollRef.current?.querySelector(".error-line")?.scrollIntoView({ block: "center" })
    })
  }, [activeTabId, errorLineIdx])

  // 当前命中若在折叠块内则自动展开，并滚动到可视区域
  useEffect(() => {
    if (!query || marks.length === 0) return
    const activeStart = marks[0].start
    let targetLine = 0
    for (let k = 0; k < activeStart && k < displayText.length; k++) {
      if (displayText[k] === "\n") targetLine++
    }

    setFoldedLines((prev) => {
      if (prev.size === 0) return prev
      let changed = false
      const next = new Set(prev)
      for (const start of prev) {
        const info = foldRanges.get(start)
        if (info && targetLine > start && targetLine <= info.endLine) {
          next.delete(start)
          changed = true
        }
      }
      return changed ? next : prev
    })

    requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector(".mark-active")
        ?.scrollIntoView({ block: "center" })
    })
  }, [hitIndex, query, html, marks, displayText, foldRanges])

  // 空状态
  if (!activeTab?.input.trim()) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-5 bg-white min-h-0">
        <div className="w-12 h-12 rounded-xl border border-dashed border-line flex items-center justify-center text-ink-3">
          <ClipboardPaste size={20} strokeWidth={1.5} />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium text-ink">等待粘贴内容</p>
          <p className="mt-1.5 text-xs leading-5 text-ink-3">
            在 uTools 主搜索框粘贴 JSON / XML 自动打开
            <br />
            或在此窗口内直接粘贴
          </p>
        </div>
        <div className="flex items-center gap-1 text-[10px] text-ink-3">
          <kbd className="kbd">Ctrl</kbd>
          <span>+</span>
          <kbd className="kbd">V</kbd>
        </div>
      </div>
    )
  }

  return (
    <div ref={scrollRef} className="flex-1 overflow-auto bg-surface min-h-0">
      <div className="flex min-h-full w-full min-w-max">
        {/* 行号 + 折叠控制栏：sticky + 不透明背景，避免横向滚动时代码穿透重叠 */}
        <div
          className="sticky left-0 z-10 shrink-0 bg-paper border-r border-line select-none pt-3.5 pb-3.5 pl-3 pr-1.5"
          style={{ minWidth: gutterWidth }}
        >
          {visibleLines.map((i) => {
            const canFold = foldRanges.has(i)
            const isFolded = foldedLines.has(i)
            const isErrorLine = i === errorLineIdx
            return (
              <div
                key={i}
                className={`flex items-center justify-end gap-1 h-6 ${isErrorLine ? "bg-danger-soft/90 -mx-3 px-3" : ""}`}
              >
                <span
                  className={`text-[11px] font-mono leading-6 tabular-nums ${isErrorLine ? "text-danger font-semibold" : "text-ink-3"}`}
                >
                  {i + 1}
                </span>
                {canFold ? (
                  <button
                    type="button"
                    onClick={() => toggleFold(i)}
                    title={isFolded ? "展开" : "折叠"}
                    className="w-4 h-4 flex items-center justify-center rounded-sm text-ink-3/70 hover:text-ink hover:bg-sunken/80 cursor-pointer transition-colors"
                  >
                    {isFolded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                  </button>
                ) : (
                  <span className="w-4 h-4 shrink-0" aria-hidden />
                )}
              </div>
            )
          })}
        </div>
        {/* 代码区 + 同级缩进参考线 */}
        <div className="relative flex-1 min-w-max pl-4 pr-5 py-3.5 font-mono text-[13px] leading-6 text-ink">
          {visibleLines.map((i) => {
            const lineText = lines[i] ?? ""
            const spaces = canHighlight ? (lineText.match(/^ +/)?.[0].length ?? 0) : 0
            const levels = Math.floor(spaces / 4)
            const isFolded = foldedLines.has(i)
            const foldInfo = foldRanges.get(i)
            const isErrorLine = i === errorLineIdx
            let lineHtml = htmlLines[i] ?? ""
            if (isErrorLine && !canHighlight && errorColIdx >= 0) {
              const safeCol = Math.min(errorColIdx, lineText.length)
              const before = escapeHtml(lineText.slice(0, safeCol))
              const target = escapeHtml(lineText[safeCol] ?? " ")
              const after = escapeHtml(lineText.slice(safeCol + 1))
              lineHtml = `${before}<span class="bg-danger/20 border-b-2 border-danger text-danger font-semibold">${target}</span>${after}`
            }

            return (
              <div
                key={i}
                className={`relative h-6 whitespace-pre ${isErrorLine ? "error-line bg-danger-soft/75 -ml-4 pl-4 -mr-5 pr-5" : ""}`}
              >
                {levels > 0 &&
                  Array.from({ length: levels }, (_, k) => (
                    <span
                      key={k}
                      aria-hidden
                      className="pointer-events-none select-none absolute top-0 bottom-0 w-px bg-line/75"
                      style={{ left: `${k * 4}ch` }}
                    />
                  ))}
                <span dangerouslySetInnerHTML={{ __html: lineHtml }} />
                {isFolded && foldInfo && (
                  <button
                    type="button"
                    onClick={() => toggleFold(i)}
                    title={`展开 (${foldInfo.endLine - i} 行)`}
                    className="ml-1.5 inline-flex items-center px-1.5 h-4 text-[11px] leading-none rounded bg-paper border border-line text-ink-3 hover:text-ink hover:border-ink-3/50 cursor-pointer align-middle"
                  >
                    {foldInfo.childCount > 0 ? `··· ${foldInfo.childCount} 项` : "···"}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
