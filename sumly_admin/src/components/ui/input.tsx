import * as React from "react"

import { cn } from "@/lib/utils"

// 高度、圆角、边框、背景、字号、聚焦与出错时的边框色、选中文字色由 foundation.css 按 data-slot 负责，
// 这里的工具类只管宽度、内边距、占位文字与禁用态，以及 foundation 没有画的外框线、过渡和文件按钮
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      {...props}
      type={type}
      data-slot="input"
      className={cn(
        "w-full min-w-0 px-3 py-1 transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-base file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    />
  )
}

export { Input }
