import { X } from "lucide-react"
import { useTabsStore } from "@/store/tabs"
import { cn } from "@/lib/utils"

export function TabBar() {
  const { tabs, activeTabId, setActive, closeTab } = useTabsStore()

  return (
    <div className="flex items-stretch gap-1 px-3 h-10 bg-surface border-b border-line overflow-x-auto shrink-0 select-none">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId
        return (
          <div
            key={tab.id}
            role="button"
            tabIndex={0}
            onClick={() => setActive(tab.id)}
            onKeyDown={(e) => e.key === "Enter" && setActive(tab.id)}
            className={cn(
              "group relative flex items-center gap-2 px-3 max-w-[220px] text-[13px] whitespace-nowrap cursor-pointer transition-colors duration-150",
              active
                ? "text-ink font-medium"
                : "text-ink-3 hover:text-ink hover:bg-paper/60"
            )}
          >
            {/* 状态点：错误 / 有效 / 未知或空 */}
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full shrink-0",
                tab.error
                  ? "bg-danger"
                  : tab.lang === "unknown"
                    ? "bg-ink-3/50"
                    : "bg-accent"
              )}
            />
            <span className="truncate">{tab.title}</span>
            <span
              role="button"
              title="关闭标签"
              onClick={(e) => {
                e.stopPropagation()
                closeTab(tab.id)
              }}
              className={cn(
                "p-0.5 rounded-sm transition-opacity duration-150 text-ink-3 hover:bg-sunken hover:text-ink",
                active ? "opacity-60 hover:opacity-100" : "opacity-0 group-hover:opacity-60 hover:!opacity-100"
              )}
            >
              <X size={12} />
            </span>
            {/* 底部高亮线指示激活标签 */}
            {active && (
              <span
                aria-hidden
                className="absolute left-0 right-0 bottom-0 h-[2px] bg-accent"
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
