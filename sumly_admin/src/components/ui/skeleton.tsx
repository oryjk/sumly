import * as React from "react";

import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div {...props} data-slot="skeleton" className={cn(className)} />;
}

export { Skeleton };
