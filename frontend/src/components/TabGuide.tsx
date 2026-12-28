import type { NavTab } from "./Layout";

/** Plain-language help shown at the top of every tab: [what you see, how it works, what to do]. */
const GUIDE: Record<NavTab, [string, string, string]> = {
  multi: [
    "A quick look at where each stock might go over the next 5 minutes, 15 minutes, hour and day.",
    "The computer compares recent price and trading activity with what happened in the past. Each bar shows its chances: red for down, grey for little change, green for up.",
    "Search a stock, or tick the box to see only the ones that may make a big move.",
  ],
  scanner: [
    "The demo stocks side by side, so you can compare them.",
    "Each gets a score that only helps order the list. It is not the chance of making money.",
    "Pick a time period, then click a stock name to see more.",
  ],
  stock: [
    "A closer look at one stock.",
    "It shows the chances of up, little change or down, and which recent facts pushed the computer's answer.",
    "Change the time period to see whether the picture is different.",
  ],
  live: [
    "Recent prices and your alerts.",
    "Prices come from a free source and can arrive late. Check the label beside each price.",
    "Use this to keep an eye on stocks, not to time a trade.",
  ],
  universe: [
    "The list of stocks you can browse.",
    "Starring a stock adds it to your watchlist.",
    "Click a stock to open it.",
  ],
  paper: [
    "A practice account with pretend money.",
    "Buying and selling here works like the real thing, including fees, but no real order is ever placed.",
    "Sign in, then try an idea without risking anything.",
  ],
  log: [
    "A diary of past daily predictions.",
    "Each one is saved before the result is known, then compared with what really happened. “Pending” means the result is not in yet.",
    "Use it to check how often the app was right.",
  ],
  performance: [
    "How the daily method would have done in the past.",
    "It replays old days and subtracts trading fees. Past results do not promise future ones.",
    "Compare it with simply holding the stocks, or keeping cash.",
  ],
  data: [
    "Whether the price history is up to date.",
    "Old prices mean the answers may be out of date.",
    "Look here if something seems stuck.",
  ],
  ops: [
    "A health check of the app, mainly for its developer.",
    "It reports speed, errors and safety checks.",
    "You can skip this tab if you only want stock information.",
  ],
};

export function TabGuide({ tab }: { tab: NavTab }) {
  const [what, how, todo] = GUIDE[tab];
  return (
    <aside className="mb-5 rounded-xl border border-sky-500/30 bg-sky-950/20 p-4 text-sm text-slate-300">
      <p className="font-semibold text-white">{what}</p>
      <p className="mt-1">{how}</p>
      <p className="mt-1 text-sky-300">{todo}</p>
    </aside>
  );
}
