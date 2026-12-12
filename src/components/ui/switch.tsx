"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"
import { cn } from "cn"

/** shadcn/ui Switch (Base UI). Styled with PROHOR tokens. */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root data-slot="switch"
      className={cn("peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-pro-border transition-colors outline-none focus-visible:ring-4 focus-visible:ring-pro-primary/30 disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-pro-primary", className)}
      {...props}>
      <SwitchPrimitive.Thumb className="pointer-events-none block size-5 rounded-full bg-white shadow-md transition-transform data-checked:translate-x-5 data-unchecked:translate-x-0" />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
