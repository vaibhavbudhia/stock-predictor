import { useEffect, useState } from "react";
import { Lock, LogIn, UserPlus, X } from "lucide-react";

export function AuthModal({
  open,
  onClose,
  onLogin,
  onRegister,
}: {
  open: boolean;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string, displayName: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await onLogin(email, password);
      } else {
        await onRegister(email, password, displayName);
      }
      setPassword("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-hairline-strong bg-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent ring-1 ring-accent/20">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">
                {mode === "login" ? "Welcome back" : "Create account"}
              </h2>
              <p className="text-xs text-ink-muted">
                Sync watchlists &amp; virtual paper portfolios
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-ink-muted transition hover:bg-white/5 hover:text-ink"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-canvas/80 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`cursor-pointer rounded-lg py-2 text-xs font-medium transition ${
              mode === "login"
                ? "bg-surface-raised text-ink shadow-xs"
                : "text-ink-muted hover:text-ink-secondary"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`cursor-pointer rounded-lg py-2 text-xs font-medium transition ${
              mode === "register"
                ? "bg-surface-raised text-ink shadow-xs"
                : "text-ink-muted hover:text-ink-secondary"
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-3.5">
          {mode === "register" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Display name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aryan"
                className="control w-full px-3.5 py-2.5"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-secondary">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="control w-full px-3.5 py-2.5"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
              Password <span className="font-normal text-ink-muted">(min 8 chars)</span>
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="control w-full px-3.5 py-2.5"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-down/25 bg-down-soft px-3.5 py-2.5 text-xs text-down">
              {error}
            </div>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-sm">
            {mode === "login" ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="mt-5 text-[11px] leading-relaxed text-ink-muted">
          Local dev: set <code className="font-mono text-ink-secondary">MARKETPULSE_JWT_SECRET</code>{" "}
          to keep tokens valid across restarts. Signed-out watchlists use localStorage.
        </p>
      </div>
    </div>
  );
}
