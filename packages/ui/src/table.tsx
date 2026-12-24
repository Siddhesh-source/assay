import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** The panel a table and its footer sit in. */
export function TableFrame({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div data-slot="table-frame" className={cn("overflow-hidden rounded-card border border-line bg-surface shadow-panel", className)} {...props} />;
}

/** Data table (`relative` keeps screen-reader-only text inside the scroller): 13/18 type, 48px rows, tabular figures always on. */
export function Table({ className, ...props }: ComponentPropsWithRef<"table">) {
  return (
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-left text-dense tabular-nums text-ink", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: ComponentPropsWithRef<"thead">) {
  return <thead className={cn("border-b border-line bg-band", className)} {...props} />;
}

export function TableBody({ className, ...props }: ComponentPropsWithRef<"tbody">) {
  return <tbody className={cn("[&>tr:last-child]:border-b-0", className)} {...props} />;
}

export type TableRowProps = ComponentPropsWithRef<"tr"> & { selected?: boolean };

export function TableRow({ selected = false, className, ...props }: TableRowProps) {
  return (
    <tr
      data-state={selected ? "selected" : undefined}
      aria-selected={selected || undefined}
      className={cn(
        "border-b border-line transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-band/60",
        "data-[state=selected]:bg-accent/7 [&[data-state=selected]>td:first-child]:shadow-[inset_3px_0_0_var(--accent)]",
        className,
      )}
      {...props}
    />
  );
}

type CellAlign = { numeric?: boolean };

export function TableHead({ numeric = false, className, ...props }: ComponentPropsWithRef<"th"> & CellAlign) {
  return (
    <th
      scope="col"
      className={cn("h-10 px-3 first:pl-4 last:pr-3 sm:first:pl-5 sm:last:pr-5 align-middle font-medium whitespace-nowrap text-ink-muted", numeric && "text-right", className)}
      {...props}
    />
  );
}

export function TableCell({ numeric = false, className, ...props }: ComponentPropsWithRef<"td"> & CellAlign) {
  return <td className={cn("h-12 px-3 py-2.5 first:pl-4 last:pr-3 sm:first:pl-5 sm:last:pr-5 align-middle", numeric && "text-right", className)} {...props} />;
}

export function TableCaption({ className, ...props }: ComponentPropsWithRef<"caption">) {
  return <caption className={cn("caption-bottom pt-3 text-left text-dense text-ink-muted", className)} {...props} />;
}
