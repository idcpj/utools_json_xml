import { Wand2, Minimize2, ArrowLeftRight, ClipboardCopy, Download, AlertCircle, Check } from "lucide-react"
import { useState } from "react"
import { useTabsStore } from "@/store/tabs"
import { formatBytes } from "@/lib/formatters"
import { cn } from "@/lib/utils"

function ActionButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  variant = "default",
}: {
  icon: React.ComponentType<{ size?: number }>
  label: string
  onClick: () => void
  disabled?: boolean
  variant?: "default" | "primary" | "active"
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium border transition-all duration-150 whitespace-nowrap select-none",
        disabled
          ? "opacity-40 cursor-not-allowed bg-paper/60 border-line/80 text-ink-3"
          : variant === "active"
            ? "cursor-pointer bg-accent-deep border-accent-deep text-white shadow-xs"
            : variant === "primary"
              ? "cursor-pointer bg-accent border-accent text-white hover:bg-accent-deep hover:border-accent-deep active:scale-[0.98] shadow-xs"
              : "cursor-pointer bg-surface border-line text-ink-2 hover:bg-paper hover:text-ink hover:border-ink-3/50 active:bg-sunken active:scale-[0.98]"
      )}
    >
      <Icon size={13} />
      <span>{label}</span>
    </button>
  )
}

export function BottomBar() {
  const { tabs, activeTabId, forceFormat, minifyActive, convertActive } = useTabsStore()
  const [copied, setCopied] = useState(false)
  const activeTab = tabs.find((t) => t.id === activeTabId)

  const hasInput = !!activeTab?.input.trim()
  const hasOutput = !!activeTab?.output
  // 互转方向：JSON → XML 或 XML → JSON；无法识别时禁用
  const convertLabel =
    activeTab?.lang === "json" ? "转 XML" : activeTab?.lang === "xml" ? "转 JSON" : "转"
  const canConvert = hasInput && activeTab?.lang !== "unknown"

  // --- 出错时：整条底部为错误条，隐藏所有操作按钮 ---
  if (activeTab?.error) {
    return (
      <div className="flex items-center gap-2.5 px-4 min-h-10 py-2 bg-danger-soft border-t border-danger-line shrink-0">
        <AlertCircle size={15} className="text-danger shrink-0" />
        <span className="text-xs font-semibold text-danger shrink-0">语法错误</span>
        <span className="w-px h-3.5 bg-danger-line shrink-0" />
        <pre className="flex-1 text-xs text-danger font-mono whitespace-pre-wrap overflow-hidden">
          {activeTab.error}
        </pre>
      </div>
    )
  }

  // 正常状态：操作按钮 + 状态
  const status = hasInput
    ? activeTab!.lang !== "unknown"
      ? {
          lang: activeTab!.lang === "json" ? "JSON" : "XML",
          valid: true,
          detail: `${activeTab!.nodes} 节点 · 深度 ${activeTab!.depth}`,
        }
      : { lang: null, valid: false, detail: "无法识别格式" }
    : null

  const handleCopy = async () => {
    if (!activeTab?.output) return
    try {
      await navigator.clipboard.writeText(activeTab.output)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = activeTab.output
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handleDownload = () => {
    if (!activeTab?.output) return
    const ext = activeTab.lang === "xml" ? "xml" : "json"
    const blob = new Blob([activeTab.output], { type: "text/plain" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `formatted.${ext}`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex items-center justify-between gap-3 px-4 h-11 bg-surface border-t border-line shrink-0">
      {/* 左侧：状态信息 */}
      <div className="flex items-center gap-2.5 text-xs text-ink-2 min-w-0 whitespace-nowrap">
        {status && (
          <>
            {status.lang && (
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-2 bg-paper border border-line rounded px-1.5 py-0.5">
                {status.lang}
              </span>
            )}
            {status.valid ? (
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                有效 · {status.detail}
              </span>
            ) : (
              <span className="text-ink-3">{status.detail}</span>
            )}
            {activeTab?.output && (
              <span className="hidden sm:flex items-center gap-1 font-mono text-[11px] tabular-nums text-ink-3">
                {formatBytes(new Blob([activeTab.input]).size)}
                <span aria-hidden>→</span>
                {formatBytes(new Blob([activeTab.output]).size)}
              </span>
            )}
          </>
        )}
      </div>

      {/* 右侧：操作按钮 */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* 美化 / 压缩合为一个切换按钮：默认已是美化态，显示「压缩」；压缩后显示「美化」 */}
        {activeTab?.mode === "min" ? (
          <ActionButton icon={Wand2} label="美化" onClick={forceFormat} disabled={!hasInput} />
        ) : (
          <ActionButton icon={Minimize2} label="压缩" onClick={minifyActive} disabled={!hasInput} />
        )}
        <ActionButton
          icon={ArrowLeftRight}
          label={convertLabel}
          onClick={convertActive}
          disabled={!canConvert}
        />

        <span className="w-px h-4 bg-line mx-1" aria-hidden />

        <ActionButton
          icon={copied ? Check : ClipboardCopy}
          label={copied ? "已复制" : "复制"}
          onClick={handleCopy}
          disabled={!hasOutput}
          variant={copied ? "active" : "primary"}
        />
        <ActionButton icon={Download} label="下载" onClick={handleDownload} disabled={!hasOutput} />
      </div>
    </div>
  )
}
