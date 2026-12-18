import * as React from "react"

import { cn } from "@/lib/utils"

// 最小高度、圆角、边框、背景、字号、聚焦与出错时的边框色由 foundation.css 按 data-slot 负责，
// 这里的工具类只管宽度、内边距、占位文字与禁用态，以及 foundation 没有画的外框线和过渡
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      {...props}
      data-slot="textarea"
      className={cn(
        "flex w-full px-3 py-2 transition-[color,box-shadow] outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    />
  )
}

export { Textarea }
