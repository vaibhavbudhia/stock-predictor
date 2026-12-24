import { AlertTriangle, Info, Loader2 } from "lucide-react";

export function LoadingCard({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-10 text-sm text-slate-300">
      <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorCard({ title = "Request failed", message }: { title?: string; message: string }) {
  return (
    <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-5 text-sm text-rose-100">
      <div className="flex items-center gap-2 font-semibold text-rose-300">
        <AlertTriangle className="h-4 w-4" />
        <span>{title}</span>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-rose-100/90">
        {message}
      </p>
      <p className="mt-2 text-xs text-rose-200/75">
        Tip: ensure Docker Desktop is running (<code>docker start marketpulse-db</code>) and the API
        server is up (<code>uvicorn marketpulse.api.m4_app:app --reload --port 8000</code>).
      </p>
    </div>
  );
}

export function EmptyCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center">
      <Info className="mx-auto h-5 w-5 text-slate-500" />
      <p className="mt-2 text-sm font-medium text-slate-200">{title}</p>
      <p className="mt-1 text-xs text-slate-400">{message}</p>
    </div>
  );
}
