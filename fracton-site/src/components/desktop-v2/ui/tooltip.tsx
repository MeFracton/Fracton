"use client"

import * as React from "react"
import { cn } from "cn"
import { Tooltip as TooltipPrimitive } from "radix-ui"

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  )
}

function Tooltip({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "desktop:z-50 desktop:w-fit desktop:origin-(--radix-tooltip-content-transform-origin) desktop:animate-in desktop:rounded-md desktop:bg-foreground desktop:px-3 desktop:py-1.5 desktop:text-xs desktop:text-balance desktop:text-background desktop:fade-in-0 desktop:zoom-in-95 desktop:data-[side=bottom]:slide-in-from-top-2 desktop:data-[side=left]:slide-in-from-right-2 desktop:data-[side=right]:slide-in-from-left-2 desktop:data-[side=top]:slide-in-from-bottom-2 desktop:data-[state=closed]:animate-out desktop:data-[state=closed]:fade-out-0 desktop:data-[state=closed]:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="desktop:z-50 desktop:size-2.5 desktop:translate-y-[calc(-50%_-_2px)] desktop:rotate-45 desktop:rounded-[2px] desktop:bg-foreground desktop:fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
