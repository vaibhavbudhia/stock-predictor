import { AlertTriangle, Inbox, Loader2 } from "lucide-react";

export function LoadingCard({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="card flex items-center justify-center gap-3 px-6 py-14 text-sm text-ink-secondary">
      <Loader2 className="h-4 w-4 animate-spin text-accent" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorCard({ title = "Something went wrong", message }: { title?: string; message: string }) {
  return (
    <div className="rounded-2xl border border-down/25 bg-down-soft/70 p-5 text-sm text-ink">
      <div className="flex items-center gap-2 font-medium text-down">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>{title}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-ink-secondary">
        {message}
      </p>
      <p className="mt-3 text-[11px] leading-relaxed text-ink-muted">
        Check that Postgres is running (<code className="rounded bg-black/25 px-1.5 py-0.5 text-ink-secondary">docker start marketpulse-db</code>) and the API
        server is up (<code className="rounded bg-black/25 px-1.5 py-0.5 text-ink-secondary">uvicorn marketpulse.api.m4_app:app --reload --port 8000</code>).
      </p>
    </div>
  );
}

export function EmptyCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-ink-muted">
        <Inbox className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">{message}</p>
    </div>
  );
}
