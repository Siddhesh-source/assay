"use client";

import { Slot } from "radix-ui";
import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Render the single child (for example a link) with button styling. */
  asChild?: boolean;
};

const base =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer rounded-control font-medium select-none " +
  "transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-instant-duration) ease-instant active:translate-y-px motion-reduce:active:translate-y-0 " +
  "disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-bg shadow-primary hover:bg-ink/88 active:bg-ink/80 disabled:bg-ink/10 disabled:text-ink-muted disabled:shadow-none",
  secondary: "border border-line-strong bg-surface text-ink shadow-raised hover:border-ink-muted/60 hover:bg-band active:bg-ink/8 disabled:border-line disabled:text-ink-muted disabled:shadow-none",
  ghost: "text-ink hover:bg-ink/5 active:bg-ink/10 disabled:text-ink-muted",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-dense",
  md: "h-9 px-4 text-body",
  lg: "h-10 px-5 text-body",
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
