import { MultiPage } from "./pages/MultiPage";

export function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <main className="mx-auto max-w-5xl px-5 py-8">
        <h1 className="mb-1 text-2xl font-bold">MarketPulse AI</h1>
        <p className="mb-8 text-sm text-amber-200">
          Statistical estimates only. Not investment advice or SEBI-registered recommendations.
        </p>
        <MultiPage />
      </main>
    </div>
  );
}
