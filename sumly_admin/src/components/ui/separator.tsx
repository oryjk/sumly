import { Separator as SeparatorPrimitive } from "radix-ui";
import { ComponentPropsWithoutRef, ElementRef, forwardRef } from "react";
import { cn } from "@/lib/utils";

export const Separator = forwardRef<
  ElementRef<typeof SeparatorPrimitive.Root>,
  ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>
>(({ className, orientation = "horizontal", decorative = true, ...props }, ref) => (
  <SeparatorPrimitive.Root
    ref={ref}
    data-slot="separator"
    className={cn("separator", className)}
    decorative={decorative}
    orientation={orientation}
    data-orientation={orientation}
    {...props}
  />
));

Separator.displayName = SeparatorPrimitive.Root.displayName;
