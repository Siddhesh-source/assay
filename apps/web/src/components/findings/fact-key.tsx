import { Fragment } from "react";

/** A setting's name. A long one wraps after a dot, not in the middle of a word. */
export function FactKey({ name }: { name: string }) {
  return (
    <dt className="min-w-0 break-words text-ink-muted">
      {name.split(".").map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? (
            <>
              .<wbr />
            </>
          ) : null}
          {part}
        </Fragment>
      ))}
    </dt>
  );
}
