import { type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

/** Dense data table: 13/18 type, 32px rows, tabular figures always on. */
export function Table({ className, ...props }: ComponentPropsWithRef<"table">) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-left text-dense tabular-nums text-ink", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: ComponentPropsWithRef<"thead">) {
  return <thead className={cn("border-b border-line", className)} {...props} />;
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
        "border-b border-line transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-ink/3",
        "data-[state=selected]:bg-accent/6",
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
      className={cn("h-8 px-3 align-middle font-medium whitespace-nowrap text-ink-muted", numeric && "text-right", className)}
      {...props}
    />
  );
}

export function TableCell({ numeric = false, className, ...props }: ComponentPropsWithRef<"td"> & CellAlign) {
  return <td className={cn("h-8 px-3 align-middle", numeric && "text-right", className)} {...props} />;
}

export function TableCaption({ className, ...props }: ComponentPropsWithRef<"caption">) {
  return <caption className={cn("caption-bottom pt-3 text-left text-dense text-ink-muted", className)} {...props} />;
}
