"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, ChevronRightIcon, CircleIcon } from "lucide-react"
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui"

function DropdownMenu({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  return <DropdownMenuPrimitive.Root data-slot="dropdown-menu" {...props} />
}

function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  return (
    <DropdownMenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />
  )
}

function DropdownMenuTrigger({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  return (
    <DropdownMenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      {...props}
    />
  )
}

function DropdownMenuContent({
  className,
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        className={cn(
          "desktop:z-50 desktop:max-h-(--radix-dropdown-menu-content-available-height) desktop:min-w-[8rem] desktop:origin-(--radix-dropdown-menu-content-transform-origin) desktop:overflow-x-hidden desktop:overflow-y-auto desktop:rounded-md desktop:border desktop:bg-popover desktop:p-1 desktop:text-popover-foreground desktop:shadow-md desktop:data-[side=bottom]:slide-in-from-top-2 desktop:data-[side=left]:slide-in-from-right-2 desktop:data-[side=right]:slide-in-from-left-2 desktop:data-[side=top]:slide-in-from-bottom-2 desktop:data-[state=closed]:animate-out desktop:data-[state=closed]:fade-out-0 desktop:data-[state=closed]:zoom-out-95 desktop:data-[state=open]:animate-in desktop:data-[state=open]:fade-in-0 desktop:data-[state=open]:zoom-in-95",
          className
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  )
}

function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return (
    <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
  )
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean
  variant?: "default" | "destructive"
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "desktop:relative desktop:flex desktop:cursor-default desktop:items-center desktop:gap-2 desktop:rounded-sm desktop:px-2 desktop:py-1.5 desktop:text-sm desktop:outline-hidden desktop:select-none desktop:focus:bg-accent desktop:focus:text-accent-foreground desktop:data-[disabled]:pointer-events-none desktop:data-[disabled]:opacity-50 desktop:data-[inset]:pl-8 desktop:data-[variant=destructive]:text-destructive desktop:data-[variant=destructive]:focus:bg-destructive/10 desktop:data-[variant=destructive]:focus:text-destructive desktop:dark:data-[variant=destructive]:focus:bg-destructive/20 desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4 desktop:[&_svg:not([class*=text-])]:text-muted-foreground desktop:data-[variant=destructive]:*:[svg]:text-destructive!",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem>) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        "desktop:relative desktop:flex desktop:cursor-default desktop:items-center desktop:gap-2 desktop:rounded-sm desktop:py-1.5 desktop:pr-2 desktop:pl-8 desktop:text-sm desktop:outline-hidden desktop:select-none desktop:focus:bg-accent desktop:focus:text-accent-foreground desktop:data-[disabled]:pointer-events-none desktop:data-[disabled]:opacity-50 desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4",
        className
      )}
      checked={checked}
      {...props}
    >
      <span className="desktop:pointer-events-none desktop:absolute desktop:left-2 desktop:flex desktop:size-3.5 desktop:items-center desktop:justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <CheckIcon className="desktop:size-4" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  )
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return (
    <DropdownMenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  )
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        "desktop:relative desktop:flex desktop:cursor-default desktop:items-center desktop:gap-2 desktop:rounded-sm desktop:py-1.5 desktop:pr-2 desktop:pl-8 desktop:text-sm desktop:outline-hidden desktop:select-none desktop:focus:bg-accent desktop:focus:text-accent-foreground desktop:data-[disabled]:pointer-events-none desktop:data-[disabled]:opacity-50 desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4",
        className
      )}
      {...props}
    >
      <span className="desktop:pointer-events-none desktop:absolute desktop:left-2 desktop:flex desktop:size-3.5 desktop:items-center desktop:justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <CircleIcon className="desktop:size-2 desktop:fill-current" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  )
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean
}) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        "desktop:px-2 desktop:py-1.5 desktop:text-sm desktop:font-medium desktop:data-[inset]:pl-8",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("desktop:-mx-1 desktop:my-1 desktop:h-px desktop:bg-border", className)}
      {...props}
    />
  )
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "desktop:ml-auto desktop:text-xs desktop:tracking-widest desktop:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSub({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {
  inset?: boolean
}) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "desktop:flex desktop:cursor-default desktop:items-center desktop:gap-2 desktop:rounded-sm desktop:px-2 desktop:py-1.5 desktop:text-sm desktop:outline-hidden desktop:select-none desktop:focus:bg-accent desktop:focus:text-accent-foreground desktop:data-[inset]:pl-8 desktop:data-[state=open]:bg-accent desktop:data-[state=open]:text-accent-foreground desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4 desktop:[&_svg:not([class*=text-])]:text-muted-foreground",
        className
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="desktop:ml-auto desktop:size-4" />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

function DropdownMenuSubContent({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.SubContent
      data-slot="dropdown-menu-sub-content"
      className={cn(
        "desktop:z-50 desktop:min-w-[8rem] desktop:origin-(--radix-dropdown-menu-content-transform-origin) desktop:overflow-hidden desktop:rounded-md desktop:border desktop:bg-popover desktop:p-1 desktop:text-popover-foreground desktop:shadow-lg desktop:data-[side=bottom]:slide-in-from-top-2 desktop:data-[side=left]:slide-in-from-right-2 desktop:data-[side=right]:slide-in-from-left-2 desktop:data-[side=top]:slide-in-from-bottom-2 desktop:data-[state=closed]:animate-out desktop:data-[state=closed]:fade-out-0 desktop:data-[state=closed]:zoom-out-95 desktop:data-[state=open]:animate-in desktop:data-[state=open]:fade-in-0 desktop:data-[state=open]:zoom-in-95",
        className
      )}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
}
