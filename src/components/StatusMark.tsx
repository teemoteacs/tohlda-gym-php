export type StatusTone = "quiet" | "watch" | "act";

export function StatusMark({ tone, children }: { tone: StatusTone; children: string }) {
  return (
    <span className={`status-mark status-${tone}`}>
      {tone !== "quiet" && <span className="status-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
