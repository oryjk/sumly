import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva("inline-flex items-center justify-center whitespace-nowrap [&_svg]:pointer-events-none [&_svg]:shrink-0", {
  variants: {
    variant: { primary: "", secondary: "", destructive: "", ghost: "" },
    size: { default: "", sm: "", lg: "", icon: "", "icon-sm": "" },
  },
  defaultVariants: { variant: "secondary", size: "default" },
});

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

// 没有显式传 type 时默认 button：按钮放进表单里也不会误触发提交
function Button({ className, variant, size, type = "button", asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      {...props}
      type={type}
      data-slot="button"
      data-variant={variant ?? "secondary"}
      data-size={size ?? "default"}
      className={cn(buttonVariants({ variant, size, className }))}
    />
  );
}

export { Button, buttonVariants };
