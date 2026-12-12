"use client"

import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cn } from "cn"

/** shadcn/ui Slider (Base UI). Styled with PROHOR tokens. */
function Slider({ className, ...props }: SliderPrimitive.Root.Props) {
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn("relative flex w-full touch-none items-center select-none", className)} {...props}>
      <SliderPrimitive.Control className="flex h-6 w-full items-center">
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-pro-border">
          <SliderPrimitive.Indicator className="absolute h-full rounded-full bg-pro-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block size-5 rounded-full border-2 border-pro-primary bg-pro-surface shadow-sm transition-transform outline-none hover:scale-110 focus-visible:ring-4 focus-visible:ring-pro-primary/30" />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
