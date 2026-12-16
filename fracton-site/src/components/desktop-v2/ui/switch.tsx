import * as React from "react"
import { cn } from "cn"
import { Switch as SwitchPrimitive } from "radix-ui"

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "desktop:peer desktop:inline-flex desktop:h-[1.15rem] desktop:w-8 desktop:shrink-0 desktop:items-center desktop:rounded-full desktop:border desktop:border-transparent desktop:shadow-xs desktop:transition-all desktop:outline-none desktop:focus-visible:border-ring desktop:focus-visible:ring-[3px] desktop:focus-visible:ring-ring/50 desktop:disabled:cursor-not-allowed desktop:disabled:opacity-50 desktop:data-[state=checked]:bg-primary desktop:data-[state=unchecked]:bg-input",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="desktop:pointer-events-none desktop:block desktop:size-4 desktop:rounded-full desktop:bg-background desktop:ring-0 desktop:transition-transform desktop:data-[state=checked]:translate-x-[calc(100%-2px)] desktop:data-[state=unchecked]:translate-x-0"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
