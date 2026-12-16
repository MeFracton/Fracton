import * as React from "react"
import { cn } from "cn"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/desktop-v2/ui/button"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "desktop:fixed desktop:inset-0 desktop:z-50 desktop:bg-black/50 desktop:data-[state=closed]:animate-out desktop:data-[state=closed]:fade-out-0 desktop:data-[state=open]:animate-in desktop:data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "desktop:fixed desktop:top-[50%] desktop:left-[50%] desktop:z-50 desktop:grid desktop:w-full desktop:max-w-[calc(100%-2rem)] desktop:translate-x-[-50%] desktop:translate-y-[-50%] desktop:gap-4 desktop:rounded-lg desktop:border desktop:bg-background desktop:p-6 desktop:shadow-lg desktop:duration-200 desktop:outline-none desktop:data-[state=closed]:animate-out desktop:data-[state=closed]:fade-out-0 desktop:data-[state=closed]:zoom-out-95 desktop:data-[state=open]:animate-in desktop:data-[state=open]:fade-in-0 desktop:data-[state=open]:zoom-in-95 desktop:sm:max-w-lg",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="desktop:absolute desktop:top-4 desktop:right-4 desktop:rounded-xs desktop:opacity-70 desktop:ring-offset-background desktop:transition-opacity desktop:hover:opacity-100 desktop:focus:ring-2 desktop:focus:ring-ring desktop:focus:ring-offset-2 desktop:focus:outline-hidden desktop:disabled:pointer-events-none desktop:data-[state=open]:bg-accent desktop:data-[state=open]:text-muted-foreground desktop:[&_svg]:pointer-events-none desktop:[&_svg]:shrink-0 desktop:[&_svg:not([class*=size-])]:size-4"
          >
            <XIcon />
            <span className="desktop:sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("desktop:flex desktop:flex-col desktop:gap-2 desktop:text-center desktop:sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "desktop:flex desktop:flex-col-reverse desktop:gap-2 desktop:sm:flex-row desktop:sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("desktop:text-lg desktop:leading-none desktop:font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("desktop:text-sm desktop:text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
