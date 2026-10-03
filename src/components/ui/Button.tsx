import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

type Variant = "primary" | "outline-dark" | "outline" | "blue";
type Size = "sm" | "md" | "lg";
type Shape = "pill" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 font-bold whitespace-nowrap transition duration-300 ease-standard hover:scale-105 disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  // Orange → royal blue on hover (Royalman Button)
  primary: "bg-orange text-white hover:bg-blue hover:text-white",
  // Outline on dark surfaces (hero, balance card)
  "outline-dark": "border-2 border-white/40 text-white hover:border-orange hover:text-orange",
  outline: "border border-line bg-card text-ink hover:border-orange hover:text-orange",
  blue: "bg-blue text-white hover:bg-blue-800 hover:text-white",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-[18px] text-sm",
  md: "h-11 px-6 text-[15px]",
  lg: "h-12 px-7 text-base",
};

const shapes: Record<Shape, string> = { pill: "rounded-full", lg: "rounded-lg" };

type CommonProps = { variant?: Variant; size?: Size; shape?: Shape; className?: string; children: ReactNode };

export function buttonClasses({ variant = "primary", size = "md", shape = "pill", className }: Omit<CommonProps, "children">) {
  return cn(base, variants[variant], sizes[size], shapes[shape], className);
}

export function Button({ variant, size, shape, className, ...props }: CommonProps & ComponentProps<"button">) {
  return <button type="button" className={buttonClasses({ variant, size, shape, className })} {...props} />;
}

export function ButtonLink({ variant, size, shape, className, ...props }: CommonProps & ComponentProps<typeof Link>) {
  return <Link className={buttonClasses({ variant, size, shape, className })} {...props} />;
}
