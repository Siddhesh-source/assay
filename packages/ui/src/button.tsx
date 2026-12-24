"use client";

import { Slot } from "radix-ui";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Render the single child (for example a link) with button styling. */
  asChild?: boolean;
};

const base =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer rounded-control font-medium select-none " +
  "transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-instant-duration) ease-instant active:translate-y-px motion-reduce:active:translate-y-0 " +
  "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent shadow-primary hover:bg-accent/90 active:bg-accent/80",
  secondary: "border border-line bg-surface text-ink shadow-raised hover:border-ink-muted/40 hover:bg-bg active:bg-ink/5",
  ghost: "text-ink hover:bg-ink/5 active:bg-ink/10",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-dense",
  md: "h-9 px-4 text-body",
};

/** One primary button per view (TDD principle 1: one loud thing per screen). */
export function Button({
  variant = "secondary",
  size = "md",
  asChild = false,
  className,
  type,
  ...props
}: ButtonProps) {
  const classes = cn(base, focusRing, variants[variant], sizes[size], className);
  if (asChild) {
    return <Slot.Root data-variant={variant} data-size={size} className={classes} {...props} />;
  }
  return (
    <button type={type ?? "button"} data-variant={variant} data-size={size} className={classes} {...props} />
  );
}
