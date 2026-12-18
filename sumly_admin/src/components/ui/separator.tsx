import { Separator as SeparatorPrimitive } from "radix-ui";
import { ComponentPropsWithoutRef, ElementRef, forwardRef } from "react";
import { cn } from "@/lib/utils";

export const Separator = forwardRef<
  ElementRef<typeof SeparatorPrimitive.Root>,
  ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>
>(({ className, orientation = "horizontal", decorative = true, ...props }, ref) => (
  <SeparatorPrimitive.Root
    ref={ref}
    {...props}
    data-slot="separator"
    className={cn(className)}
    decorative={decorative}
    orientation={orientation}
    data-orientation={orientation}
  />
));

Separator.displayName = SeparatorPrimitive.Root.displayName;
