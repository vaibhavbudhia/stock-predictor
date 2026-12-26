"""Month 6 Paper-Trading Portfolio Engine (Blueprint §3.6, §7.3 & §12).

Simulates cash-equity buy/sell orders using Month 3's realistic Indian cost
presets (`india_delivery`, `india_intraday`, `zero`) with ZERO live broker
connectivity or real order execution.

Dual stores share the same interface:
  * PostgresPaperTradingStore — `mp_paper_accounts`, `mp_paper_positions`, `mp_paper_orders`
  * InMemoryPaperTradingStore — unit tests & offline smoke runs
"""
from __future__ import annotations

import datetime as dt
import uuid
from dataclasses import asdict, dataclass
from typing import Protocol

from marketpulse.services.config import COST_PRESETS, CostModel

DEFAULT_INITIAL_CASH = 100_000.0


@dataclass(frozen=True)
class PaperPosition:
    symbol: str
    quantity: int
    avg_cost: float

    def to_dict(self, market_price: float | None = None) -> dict:
        px = float(market_price) if market_price and market_price > 0 else self.avg_cost
        market_value = round(self.quantity * px, 2)
        cost_basis = round(self.quantity * self.avg_cost, 2)
        unrealized = round(market_value - cost_basis, 2)
        unrealized_pct = round((unrealized / cost_basis) * 100.0, 2) if cost_basis > 0 else 0.0
        return {
            "symbol": self.symbol,
            "quantity": self.quantity,
            "avg_cost": round(self.avg_cost, 2),
            "market_price": round(px, 2),
            "cost_basis": cost_basis,
            "market_value": market_value,
            "unrealized_pnl": unrealized,
            "unrealized_pnl_pct": unrealized_pct,
        }


@dataclass(frozen=True)
class PaperOrder:
    order_id: str
    user_id: str
    symbol: str
    side: str                  # "BUY" | "SELL"
    quantity: int
    fill_price: float
    gross_value: float
    cost_preset: str
    costs_inr: float
    net_cash_delta: float
    realized_pnl: float
    status: str                # "FILLED"
    note: str
    created_at: str

    def to_dict(self) -> dict:
        return asdict(self)


def _compute_fill(
    side: str,
    quantity: int,
    price: float,
    cost_preset: str,
) -> tuple[float, float, float, CostModel]:
    if quantity <= 0:
        raise ValueError("Quantity must be a positive integer")
    if price <= 0:
        raise ValueError("Price must be greater than zero")
    cm = COST_PRESETS.get(cost_preset)
    if cm is None:
        raise ValueError(f"Unknown cost_preset '{cost_preset}'. Use one of {sorted(COST_PRESETS)}.")
    gross = round(quantity * price, 2)
    if side == "BUY":
        costs = round(gross * cm.buy_cost_rate(), 2)
        cash_delta = round(-(gross + costs), 2)
    elif side == "SELL":
        costs = round(gross * cm.sell_cost_rate(), 2)
        cash_delta = round(gross - costs, 2)
    else:
        raise ValueError("side must be 'BUY' or 'SELL'")
    return gross, costs, cash_delta, cm


PAPER_SCHEMA = """
CREATE TABLE IF NOT EXISTS mp_paper_accounts (
    user_id TEXT PRIMARY KEY,
    initial_cash DOUBLE PRECISION NOT NULL,
    cash_balance DOUBLE PRECISION NOT NULL,
    realized_pnl DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    total_costs_paid DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mp_paper_positions (
    user_id TEXT NOT NULL REFERENCES mp_paper_accounts(user_id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    avg_cost DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (user_id, symbol)
);

CREATE TABLE IF NOT EXISTS mp_paper_orders (
    order_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES mp_paper_accounts(user_id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    fill_price DOUBLE PRECISION NOT NULL,
    gross_value DOUBLE PRECISION NOT NULL,
    cost_preset TEXT NOT NULL,
    costs_inr DOUBLE PRECISION NOT NULL,
    net_cash_delta DOUBLE PRECISION NOT NULL,
    realized_pnl DOUBLE PRECISION NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mp_paper_orders_user ON mp_paper_orders (user_id, created_at DESC);
"""


class PaperTradingStore(Protocol):
    def place_order(
        self,
        *,
        user_id: str,
        symbol: str,
        side: str,
        quantity: int,
        price: float,
        cost_preset: str = "india_delivery",
        note: str = "",
    ) -> PaperOrder: ...

    def get_portfolio(
        self,
        user_id: str,
        *,
        market_prices: dict[str, float] | None = None,
    ) -> dict: ...

    def list_orders(self, user_id: str, *, limit: int = 100) -> list[PaperOrder]: ...

    def reset_account(self, user_id: str, *, initial_cash: float = DEFAULT_INITIAL_CASH) -> dict: ...


def _build_portfolio_dict(
    *,
    user_id: str,
    initial_cash: float,
    cash_balance: float,
    realized_pnl: float,
    total_costs_paid: float,
    positions: list[PaperPosition],
    market_prices: dict[str, float] | None,
) -> dict:
    prices = market_prices or {}
    pos_dicts = [p.to_dict(prices.get(p.symbol)) for p in positions if p.quantity > 0]
    pos_dicts.sort(key=lambda d: d["market_value"], reverse=True)
    holdings_val = round(sum(d["market_value"] for d in pos_dicts), 2)
    unrealized = round(sum(d["unrealized_pnl"] for d in pos_dicts), 2)
    total_equity = round(cash_balance + holdings_val, 2)
    total_return_pct = (
        round(((total_equity - initial_cash) / initial_cash) * 100.0, 2)
        if initial_cash > 0 else 0.0
    )
    return {
        "user_id": user_id,
        "mode": "paper_simulation",
        "real_orders_enabled": False,
        "initial_cash": round(initial_cash, 2),
        "cash_balance": round(cash_balance, 2),
        "holdings_value": holdings_val,
        "total_equity": total_equity,
        "realized_pnl": round(realized_pnl, 2),
        "unrealized_pnl": unrealized,
        "total_pnl": round(realized_pnl + unrealized, 2),
        "total_return_pct": total_return_pct,
        "total_costs_paid": round(total_costs_paid, 2),
        "position_count": len(pos_dicts),
        "positions": pos_dicts,
    }


class InMemoryPaperTradingStore:
    def __init__(self, initial_cash: float = DEFAULT_INITIAL_CASH) -> None:
        self.default_initial_cash = initial_cash
        self._accounts: dict[str, dict] = {}
        self._positions: dict[str, dict[str, PaperPosition]] = {}
        self._orders: dict[str, list[PaperOrder]] = {}

    def _ensure_account(self, user_id: str) -> dict:
        if user_id not in self._accounts:
            self._accounts[user_id] = {
                "initial_cash": float(self.default_initial_cash),
                "cash_balance": float(self.default_initial_cash),
                "realized_pnl": 0.0,
                "total_costs_paid": 0.0,
            }
            self._positions[user_id] = {}
            self._orders[user_id] = []
        return self._accounts[user_id]

    def place_order(
        self,
        *,
        user_id: str,
        symbol: str,
        side: str,
        quantity: int,
        price: float,
        cost_preset: str = "india_delivery",
        note: str = "",
    ) -> PaperOrder:
        sym = symbol.strip().upper()
        if not sym:
            raise ValueError("Symbol cannot be empty")
        side_u = side.strip().upper()
        gross, costs, cash_delta, _ = _compute_fill(side_u, quantity, price, cost_preset)
        acct = self._ensure_account(user_id)
        positions = self._positions[user_id]
        pos = positions.get(sym)
        realized = 0.0

        if side_u == "BUY":
            needed = abs(cash_delta)
            if acct["cash_balance"] < needed:
                raise ValueError(
                    f"Insufficient paper cash: need ₹{needed:,.2f}, available ₹{acct['cash_balance']:,.2f}"
                )
            if pos is None:
                positions[sym] = PaperPosition(symbol=sym, quantity=quantity, avg_cost=float(price))
            else:
                new_qty = pos.quantity + quantity
                new_avg = ((pos.quantity * pos.avg_cost) + gross) / new_qty
                positions[sym] = PaperPosition(symbol=sym, quantity=new_qty, avg_cost=new_avg)
            acct["cash_balance"] = round(acct["cash_balance"] + cash_delta, 2)
        else:
            if pos is None or pos.quantity < quantity:
                held = pos.quantity if pos else 0
                raise ValueError(f"Cannot sell {quantity} shares of {sym}: only {held} held (long-only simulation)")
            realized = round(((price - pos.avg_cost) * quantity) - costs, 2)
            remaining = pos.quantity - quantity
            if remaining == 0:
                positions.pop(sym, None)
            else:
                positions[sym] = PaperPosition(symbol=sym, quantity=remaining, avg_cost=pos.avg_cost)
            acct["cash_balance"] = round(acct["cash_balance"] + cash_delta, 2)
            acct["realized_pnl"] = round(acct["realized_pnl"] + realized, 2)

        acct["total_costs_paid"] = round(acct["total_costs_paid"] + costs, 2)
        order = PaperOrder(
            order_id=f"ORD-{uuid.uuid4().hex[:12].upper()}",
            user_id=user_id,
            symbol=sym,
            side=side_u,
            quantity=quantity,
            fill_price=round(float(price), 2),
            gross_value=gross,
            cost_preset=cost_preset,
            costs_inr=costs,
            net_cash_delta=cash_delta,
            realized_pnl=realized,
            status="FILLED",
            note=(note or "").strip()[:200],
            created_at=dt.datetime.now(dt.timezone.utc).isoformat(),
        )
        self._orders[user_id].insert(0, order)
        return order

    def get_portfolio(self, user_id: str, *, market_prices: dict[str, float] | None = None) -> dict:
        acct = self._ensure_account(user_id)
        return _build_portfolio_dict(
            user_id=user_id,
            initial_cash=acct["initial_cash"],
            cash_balance=acct["cash_balance"],
            realized_pnl=acct["realized_pnl"],
            total_costs_paid=acct["total_costs_paid"],
            positions=list(self._positions[user_id].values()),
            market_prices=market_prices,
        )

    def list_orders(self, user_id: str, *, limit: int = 100) -> list[PaperOrder]:
        self._ensure_account(user_id)
        return self._orders[user_id][:limit]

    def reset_account(self, user_id: str, *, initial_cash: float = DEFAULT_INITIAL_CASH) -> dict:
        if initial_cash <= 0:
            raise ValueError("initial_cash must be positive")
        self._accounts[user_id] = {
            "initial_cash": float(initial_cash),
            "cash_balance": float(initial_cash),
            "realized_pnl": 0.0,
            "total_costs_paid": 0.0,
        }
        self._positions[user_id] = {}
        self._orders[user_id] = []
        return self.get_portfolio(user_id)


class PostgresPaperTradingStore:
    def __init__(self, dsn: str, initial_cash: float = DEFAULT_INITIAL_CASH) -> None:
        self.dsn = dsn
        self.default_initial_cash = initial_cash

    def _connect(self):
        import psycopg
        con = psycopg.connect(self.dsn)
        con.execute(PAPER_SCHEMA)
        con.commit()
        return con

    def _ensure_account(self, con, user_id: str) -> tuple[float, float, float, float]:
        con.execute(
            """
            INSERT INTO mp_paper_accounts (user_id, initial_cash, cash_balance)
            VALUES (%s, %s, %s)
            ON CONFLICT (user_id) DO NOTHING
            """,
            (user_id, float(self.default_initial_cash), float(self.default_initial_cash)),
        )
        row = con.execute(
            "SELECT initial_cash, cash_balance, realized_pnl, total_costs_paid FROM mp_paper_accounts WHERE user_id = %s FOR UPDATE",
            (user_id,),
        ).fetchone()
        return float(row[0]), float(row[1]), float(row[2]), float(row[3])

    def place_order(
        self,
        *,
        user_id: str,
        symbol: str,
        side: str,
        quantity: int,
        price: float,
        cost_preset: str = "india_delivery",
        note: str = "",
    ) -> PaperOrder:
        sym = symbol.strip().upper()
        if not sym:
            raise ValueError("Symbol cannot be empty")
        side_u = side.strip().upper()
        gross, costs, cash_delta, _ = _compute_fill(side_u, quantity, price, cost_preset)
        con = self._connect()
        try:
            _, cash_bal, realized_total, costs_total = self._ensure_account(con, user_id)
            pos_row = con.execute(
                "SELECT quantity, avg_cost FROM mp_paper_positions WHERE user_id = %s AND symbol = %s FOR UPDATE",
                (user_id, sym),
            ).fetchone()
            realized = 0.0
            if side_u == "BUY":
                needed = abs(cash_delta)
                if cash_bal < needed:
                    raise ValueError(
                        f"Insufficient paper cash: need ₹{needed:,.2f}, available ₹{cash_bal:,.2f}"
                    )
                if pos_row is None:
                    con.execute(
                        "INSERT INTO mp_paper_positions (user_id, symbol, quantity, avg_cost) VALUES (%s, %s, %s, %s)",
                        (user_id, sym, quantity, float(price)),
                    )
                else:
                    old_q, old_avg = int(pos_row[0]), float(pos_row[1])
                    new_q = old_q + quantity
                    new_avg = ((old_q * old_avg) + gross) / new_q
                    con.execute(
                        "UPDATE mp_paper_positions SET quantity = %s, avg_cost = %s WHERE user_id = %s AND symbol = %s",
                        (new_q, new_avg, user_id, sym),
                    )
            else:
                held = int(pos_row[0]) if pos_row else 0
                if pos_row is None or held < quantity:
                    raise ValueError(f"Cannot sell {quantity} shares of {sym}: only {held} held (long-only simulation)")
                old_avg = float(pos_row[1])
                realized = round(((price - old_avg) * quantity) - costs, 2)
                rem = held - quantity
                if rem == 0:
                    con.execute(
                        "DELETE FROM mp_paper_positions WHERE user_id = %s AND symbol = %s",
                        (user_id, sym),
                    )
                else:
                    con.execute(
                        "UPDATE mp_paper_positions SET quantity = %s WHERE user_id = %s AND symbol = %s",
                        (rem, user_id, sym),
                    )
                realized_total += realized

            new_cash = round(cash_bal + cash_delta, 2)
            new_costs = round(costs_total + costs, 2)
            new_realized = round(realized_total, 2)
            con.execute(
                """
                UPDATE mp_paper_accounts
                SET cash_balance = %s, realized_pnl = %s, total_costs_paid = %s, updated_at = now()
                WHERE user_id = %s
                """,
                (new_cash, new_realized, new_costs, user_id),
            )
            order_id = f"ORD-{uuid.uuid4().hex[:12].upper()}"
            row = con.execute(
                """
                INSERT INTO mp_paper_orders (
                    order_id, user_id, symbol, side, quantity, fill_price, gross_value,
                    cost_preset, costs_inr, net_cash_delta, realized_pnl, status, note
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'FILLED',%s)
                RETURNING created_at
                """,
                (
                    order_id, user_id, sym, side_u, quantity, round(float(price), 2),
                    gross, cost_preset, costs, cash_delta, realized, (note or "").strip()[:200],
                ),
            ).fetchone()
            con.commit()
            return PaperOrder(
                order_id=order_id, user_id=user_id, symbol=sym, side=side_u,
                quantity=quantity, fill_price=round(float(price), 2), gross_value=gross,
                cost_preset=cost_preset, costs_inr=costs, net_cash_delta=cash_delta,
                realized_pnl=realized, status="FILLED", note=(note or "").strip()[:200],
                created_at=row[0].isoformat(),
            )
        finally:
            con.close()

    def get_portfolio(self, user_id: str, *, market_prices: dict[str, float] | None = None) -> dict:
        con = self._connect()
        try:
            init_c, cash_b, real_p, costs_p = self._ensure_account(con, user_id)
            rows = con.execute(
                "SELECT symbol, quantity, avg_cost FROM mp_paper_positions WHERE user_id = %s ORDER BY symbol ASC",
                (user_id,),
            ).fetchall()
            con.commit()
            positions = [PaperPosition(symbol=r[0], quantity=int(r[1]), avg_cost=float(r[2])) for r in rows]
            return _build_portfolio_dict(
                user_id=user_id,
                initial_cash=init_c,
                cash_balance=cash_b,
                realized_pnl=real_p,
                total_costs_paid=costs_p,
                positions=positions,
                market_prices=market_prices,
            )
        finally:
            con.close()

    def list_orders(self, user_id: str, *, limit: int = 100) -> list[PaperOrder]:
        con = self._connect()
        try:
            self._ensure_account(con, user_id)
            rows = con.execute(
                """
                SELECT order_id, user_id, symbol, side, quantity, fill_price, gross_value,
                       cost_preset, costs_inr, net_cash_delta, realized_pnl, status, note, created_at
                FROM mp_paper_orders
                WHERE user_id = %s
                ORDER BY created_at DESC
                LIMIT %s
                """,
                (user_id, limit),
            ).fetchall()
            con.commit()
            return [
                PaperOrder(
                    order_id=r[0], user_id=r[1], symbol=r[2], side=r[3], quantity=int(r[4]),
                    fill_price=float(r[5]), gross_value=float(r[6]), cost_preset=r[7],
                    costs_inr=float(r[8]), net_cash_delta=float(r[9]), realized_pnl=float(r[10]),
                    status=r[11], note=r[12], created_at=r[13].isoformat(),
                )
                for r in rows
            ]
        finally:
            con.close()

    def reset_account(self, user_id: str, *, initial_cash: float = DEFAULT_INITIAL_CASH) -> dict:
        if initial_cash <= 0:
            raise ValueError("initial_cash must be positive")
        con = self._connect()
        try:
            con.execute("DELETE FROM mp_paper_positions WHERE user_id = %s", (user_id,))
            con.execute("DELETE FROM mp_paper_orders WHERE user_id = %s", (user_id,))
            con.execute(
                """
                INSERT INTO mp_paper_accounts (user_id, initial_cash, cash_balance, realized_pnl, total_costs_paid, updated_at)
                VALUES (%s, %s, %s, 0.0, 0.0, now())
                ON CONFLICT (user_id) DO UPDATE
                SET initial_cash = EXCLUDED.initial_cash,
                    cash_balance = EXCLUDED.cash_balance,
                    realized_pnl = 0.0,
                    total_costs_paid = 0.0,
                    updated_at = now()
                """,
                (user_id, float(initial_cash), float(initial_cash)),
            )
            con.commit()
        finally:
            con.close()
        return self.get_portfolio(user_id)
