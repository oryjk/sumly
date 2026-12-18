import * as React from "react"

import { cn } from "@/lib/utils"

// 间距、内边距、边框、背景与圆角由 foundation.css 按 data-slot 负责
function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card"
      className={cn("flex flex-col text-card-foreground", className)}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card-header"
      className={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 has-data-[slot=card-action]:grid-cols-[1fr_auto]",
        className
      )}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card-title"
      className={cn("text-lg leading-none font-semibold", className)}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card-description"
      className={cn("text-base text-muted-foreground", className)}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card-content"
      className={cn(className)}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      data-slot="card-footer"
      className={cn("flex items-center", className)}
    />
  )
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
