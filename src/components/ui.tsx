import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describeError } from "../api/problem";
import type { CursorList } from "../api/hooks";
import { formatNumber } from "../lib/format";

export type Tone = "neutral" | "good" | "warn" | "bad" | "info";

/** A status is never only a color: the symbol and the word say it too. */
const SYMBOL: Record<Tone, string> = { neutral: "", good: "✓", warn: "!", bad: "✕", info: "•" };

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  const symbol = SYMBOL[tone];
  return (
    <span className={`badge badge-${tone}`}>
      {symbol && <span aria-hidden="true">{symbol} </span>}
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function Loading({ what = "Loading" }: { what?: string }) {
  return (
    <p role="status" className="loading">
      {what}…
    </p>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { headline, detail, hint } = describeError(error);
  return (
    <div role="alert" className="notice notice-error">
      <strong>{headline}</strong>
      {detail && <p>{detail}</p>}
      {hint && <p className="hint">{hint}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Loading, failing or showing: what every page that reads one thing does. */
export function QueryBoundary<T>({
  query,
  what,
  children,
}: {
  query: UseQueryResult<T>;
  what?: string;
  children: (data: T) => ReactNode;
}) {
  if (query.status === "pending") return <Loading {...(what ? { what } : {})} />;
  if (query.status === "error")
    return <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

/** The same for a list that grows page by page. */
export function ListBoundary<T>({
  list,
  noun,
  empty,
  children,
}: {
  list: CursorList<T>;
  noun: string;
  empty: string;
  children: (items: T[]) => ReactNode;
}) {
  if (list.status === "pending") return <Loading />;
  if (list.status === "error") return <ErrorNotice error={list.error} onRetry={list.refetch} />;
  if (list.items.length === 0) return <EmptyState>{empty}</EmptyState>;
  return (
    <>
      {children(list.items)}
      <p className="list-footer">
        <span>
          Showing {formatNumber(list.items.length)} {noun}
          {list.hasNextPage ? " so far" : ""}
        </span>
        {list.hasNextPage && (
          <button type="button" onClick={list.fetchNextPage} disabled={list.isFetchingNextPage}>
            {list.isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        )}
      </p>
    </>
  );
}

/**
 * A table that may be wider than the screen. The box scrolls sideways, and a box that scrolls has to be reachable with
 * the keyboard (WCAG 2.1.1, and the "scrollable-region-focusable" rule of axe): it takes focus, and it has a name, so
 * that a screen reader says what it is. Every table goes through this; tests/tables.test.tsx sees to it.
 */
export function ScrollTable({ label, id, children }: { label: string; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What a control needs to be tied to its label and to the note under it. */
export interface ControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
}

interface FieldProps {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  children: (control: ControlProps) => ReactNode;
}

/** A label, a control and the note under it (the hint, or the error instead of it), tied together for screen readers. */
export function Field({ id, label, error, hint, children }: FieldProps) {
  const note = error ?? hint;
  const control: ControlProps = { id };
  if (note) control["aria-describedby"] = `${id}-note`;
  if (error) control["aria-invalid"] = true;
  return (
    <div className={`field${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children(control)}
      {note && (
        <small id={`${id}-note`} className={error ? "note error-text" : "note"}>
          {note}
        </small>
      )}
    </div>
  );
}
