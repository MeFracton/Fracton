import * as React from "react"
import { Command as CommandPrimitive } from "cmdk"
import { cn } from "cn"
import { SearchIcon } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/desktop-v2/ui/dialog"

function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "desktop:flex desktop:h-full desktop:w-full desktop:flex-col desktop:overflow-hidden desktop:rounded-md desktop:bg-popover desktop:text-popover-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
  children,
  className,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof Dialog> & {
  title?: string
  description?: string
  className?: string
  showCloseButton?: boolean
}) {
  return (
    <Dialog {...props}>
      <DialogHeader className="desktop:sr-only">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogContent
        className={cn("desktop:overflow-hidden desktop:p-0", className)}
        showCloseButton={showCloseButton}
      >
        <Command className="desktop:**:data-[slot=command-input-wrapper]:h-12 desktop:[&_[cmdk-group-heading]]:px-2 desktop:[&_[cmdk-group-heading]]:font-medium desktop:[&_[cmdk-group-heading]]:text-muted-foreground desktop:[&_[cmdk-group]]:px-2 desktop:[&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 desktop:[&_[cmdk-input-wrapper]_svg]:h-5 desktop:[&_[cmdk-input-wrapper]_svg]:w-5 desktop:[&_[cmdk-input]]:h-12 desktop:[&_[cmdk-item]]:px-2 desktop:[&_[cmdk-item]]:py-3 desktop:[&_[cmdk-item]_svg]:h-5 desktop:[&_[cmdk-item]_svg]:w-5">
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  )
}

function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="desktop:flex desktop:h-9 desktop:items-center desktop:gap-2 desktop:border-b desktop:px-3"
    >
      <SearchIcon className="desktop:size-4 desktop:shrink-0 desktop:opacity-50" />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          "desktop:flex desktop:h-10 desktop:w-full desktop:rounded-md desktop:bg-transparent desktop:py-3 desktop:text-sm desktop:outline-hidden desktop:placeholder:text-muted-foreground desktop:disabled:cursor-not-allowed desktop:disabled:opacity-50",
          className
        )}
        {...props}
      />
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "desktop:max-h-[300px] desktop:scroll-py-1 desktop:overflow-x-hidden desktop:overflow-y-auto",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className="desktop:py-6 desktop:text-center desktop:text-sm"
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "desktop:overflow-hidden desktop:p-1 desktop:text-foreground desktop:[&_[cmdk-group-heading]]:px-2 desktop:[&_[cmdk-group-heading]]:py-1.5 desktop:[&_[cmdk-group-heading]]:text-xs desktop:[&_[cmdk-group-heading]]:font-medium desktop:[&_[cmdk-group-heading]]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("desktop:-mx-1 desktop:h-px desktop:bg-border", className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "desktop:relative desktop:flex desktop:cursor-default desktop:items-center desktop:gap-2 desktop:rounded-sm desktop:px-2 desktop:py-1.5 desktop:text-sm desktop:outline-hidden desktop:select-none desktop:data-[disabled=true]:pointer-events-none desktop:data-[disabled=true]:opacity-50 desktop:data-[selected=true]:bg-accent desktop:data-[selected=true]:text-accent-foreground desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4 desktop:[&_svg:not([class*=text-])]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "desktop:ml-auto desktop:text-xs desktop:tracking-widest desktop:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
