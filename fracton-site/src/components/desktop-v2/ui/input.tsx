import * as React from "react"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "desktop:h-9 desktop:w-full desktop:min-w-0 desktop:rounded-md desktop:border desktop:border-input desktop:bg-transparent desktop:px-3 desktop:py-1 desktop:text-base desktop:shadow-xs desktop:transition-[color,box-shadow] desktop:outline-none desktop:selection:bg-primary desktop:selection:text-primary-foreground desktop:file:inline-flex desktop:file:h-7 desktop:file:border-0 desktop:file:bg-transparent desktop:file:text-sm desktop:file:font-medium desktop:file:text-foreground desktop:placeholder:text-muted-foreground desktop:disabled:pointer-events-none desktop:disabled:cursor-not-allowed desktop:disabled:opacity-50 desktop:md:text-sm desktop:dark:bg-input/30",
        "desktop:focus-visible:border-ring desktop:focus-visible:ring-[3px] desktop:focus-visible:ring-ring/50",
        "desktop:aria-invalid:border-destructive desktop:aria-invalid:ring-destructive/20 desktop:dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
