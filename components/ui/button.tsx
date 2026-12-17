import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
const style = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: { default: "primary", outline: "outlinebtn", ghost: "ghost" },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof style> & { asChild?: boolean }) {
  const C = asChild ? Slot : "button";
  return (
    <C
      data-slot="button"
      className={twMerge(style({ variant }), className)}
      {...props}
    />
  );
}
