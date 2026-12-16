import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "desktop:inline-flex desktop:shrink-0 desktop:items-center desktop:justify-center desktop:gap-2 desktop:rounded-md desktop:text-sm desktop:font-medium desktop:whitespace-nowrap desktop:transition-all desktop:outline-none desktop:focus-visible:border-ring desktop:focus-visible:ring-[3px] desktop:focus-visible:ring-ring/50 desktop:disabled:pointer-events-none desktop:disabled:opacity-50 desktop:aria-invalid:border-destructive desktop:aria-invalid:ring-destructive/20 desktop:dark:aria-invalid:ring-destructive/40 desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4",
  {
    variants: {
      variant: {
        default: "desktop:bg-primary desktop:text-primary-foreground desktop:hover:bg-primary/90",
        destructive:
          "desktop:bg-destructive desktop:text-white desktop:hover:bg-destructive/90 desktop:focus-visible:ring-destructive/20 desktop:dark:bg-destructive/60 desktop:dark:focus-visible:ring-destructive/40",
        outline:
          "desktop:border desktop:bg-background desktop:shadow-xs desktop:hover:bg-accent desktop:hover:text-accent-foreground desktop:dark:border-input desktop:dark:bg-input/30 desktop:dark:hover:bg-input/50",
        secondary:
          "desktop:bg-secondary desktop:text-secondary-foreground desktop:hover:bg-secondary/80",
        ghost:
          "desktop:hover:bg-accent desktop:hover:text-accent-foreground desktop:dark:hover:bg-accent/50",
        link: "desktop:text-primary desktop:underline-offset-4 desktop:hover:underline",
      },
      size: {
        default: "desktop:h-9 desktop:px-4 desktop:py-2 desktop:has-[>svg]:px-3",
        xs: "desktop:h-6 desktop:gap-1 desktop:rounded-md desktop:px-2 desktop:text-xs desktop:has-[>svg]:px-1.5 desktop:[&_svg:not([class*=size-])]:size-3",
        sm: "desktop:h-8 desktop:gap-1.5 desktop:rounded-md desktop:px-3 desktop:has-[>svg]:px-2.5",
        lg: "desktop:h-10 desktop:rounded-md desktop:px-6 desktop:has-[>svg]:px-4",
        icon: "desktop:size-9",
        "icon-xs": "desktop:size-6 desktop:rounded-md desktop:[&_svg:not([class*=size-])]:size-3",
        "icon-sm": "desktop:size-8",
        "icon-lg": "desktop:size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
