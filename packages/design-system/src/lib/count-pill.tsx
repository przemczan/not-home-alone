/** The small count after a tab's label, and after its entry in a menu. */
export function CountPill({ children }: { readonly children: number }) {
  return (
    <span className="flex-none rounded-full border border-solid border-border bg-muted px-1.25 py-0.5 type-overline text-muted-foreground tabular-nums">
      {children}
    </span>
  );
}
