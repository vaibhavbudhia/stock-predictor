"""Month 5 Authentication & DB-backed Watchlists — zero extra dependencies.

Uses Python standard library cryptography primitives:
  * Password hashing: PBKDF2-HMAC-SHA256 (120,000 iterations, random 16-byte salt)
    verified with `hmac.compare_digest` (constant-time).
  * Access tokens: RFC 7519 HS256 JWT signed with `MARKETPULSE_JWT_SECRET`
    (if unset, generates a strong ephemeral secret for local dev and flags it).

Provides dual stores with identical semantics:
  * PostgresAuthStore  — `mp_users` & `mp_watchlists` tables in Postgres
  * InMemoryAuthStore  — unit tests & offline smoke runs
"""
from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import json
import os
import secrets
import uuid
from dataclasses import dataclass
from typing import Protocol

PBKDF2_ITERATIONS = 120_000
TOKEN_TTL_SECONDS = 60 * 60 * 24  # 24 hours

_DEV_FALLBACK_SECRET = secrets.token_urlsafe(32)


def _jwt_secret() -> tuple[str, bool]:
    env = os.environ.get("MARKETPULSE_JWT_SECRET", "").strip()
    if env:
        return env, True
    return _DEV_FALLBACK_SECRET, False


def hash_password(password: str) -> str:
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long")
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iters_s, salt_hex, dk_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
    except Exception:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
    return hmac.compare_digest(actual, expected)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def create_access_token(
    *,
    user_id: str,
    email: str,
    display_name: str,
    role: str = "user",
    ttl_seconds: int = TOKEN_TTL_SECONDS,
    secret: str | None = None,
) -> str:
    now = int(dt.datetime.now(dt.timezone.utc).timestamp())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user_id,
        "email": email,
        "name": display_name,
        "role": role,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    key = secret if secret is not None else _jwt_secret()[0]
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str, *, secret: str | None = None) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Malformed token")
    h_b64, p_b64, s_b64 = parts
    key = secret if secret is not None else _jwt_secret()[0]
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = _b64url_encode(
        hmac.new(key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expected_sig, s_b64):
        raise ValueError("Invalid token signature")
    try:
        header = json.loads(_b64url_decode(h_b64).decode("utf-8"))
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
    except Exception as exc:
        raise ValueError("Invalid token encoding") from exc
    if header.get("alg") != "HS256":
        raise ValueError("Unsupported token algorithm")
    now = int(dt.datetime.now(dt.timezone.utc).timestamp())
    if int(payload.get("exp", 0)) <= now:
        raise ValueError("Token has expired")
    return payload


AUTH_SCHEMA = """
CREATE TABLE IF NOT EXISTS mp_users (
    user_id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mp_watchlists (
    user_id TEXT NOT NULL REFERENCES mp_users(user_id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, symbol)
);
"""


@dataclass(frozen=True)
class UserRecord:
    user_id: str
    email: str
    display_name: str
    password_hash: str
    role: str
    created_at: str

    def public_dict(self) -> dict:
        return {
            "user_id": self.user_id,
            "email": self.email,
            "display_name": self.display_name,
            "role": self.role,
            "created_at": self.created_at,
        }


class AuthStore(Protocol):
    def create_user(self, email: str, display_name: str, password: str) -> UserRecord: ...
    def get_user_by_email(self, email: str) -> UserRecord | None: ...
    def get_user_by_id(self, user_id: str) -> UserRecord | None: ...
    def get_watchlist(self, user_id: str) -> list[str]: ...
    def add_watchlist_symbol(self, user_id: str, symbol: str) -> list[str]: ...
    def remove_watchlist_symbol(self, user_id: str, symbol: str) -> list[str]: ...


class InMemoryAuthStore:
    def __init__(self) -> None:
        self._users: dict[str, UserRecord] = {}
        self._by_email: dict[str, str] = {}
        self._watchlists: dict[str, set[str]] = {}

    def create_user(self, email: str, display_name: str, password: str) -> UserRecord:
        norm = email.strip().lower()
        if not norm or "@" not in norm:
            raise ValueError("Valid email address is required")
        if norm in self._by_email:
            raise ValueError(f"Email '{norm}' is already registered")
        uid = uuid.uuid4().hex
        rec = UserRecord(
            user_id=uid,
            email=norm,
            display_name=(display_name.strip() or norm.split("@")[0]),
            password_hash=hash_password(password),
            role="user",
            created_at=dt.datetime.now(dt.timezone.utc).isoformat(),
        )
        self._users[uid] = rec
        self._by_email[norm] = uid
        self._watchlists[uid] = set()
        return rec

    def get_user_by_email(self, email: str) -> UserRecord | None:
        uid = self._by_email.get(email.strip().lower())
        return self._users.get(uid) if uid else None

    def get_user_by_id(self, user_id: str) -> UserRecord | None:
        return self._users.get(user_id)

    def get_watchlist(self, user_id: str) -> list[str]:
        return sorted(self._watchlists.get(user_id, set()))

    def add_watchlist_symbol(self, user_id: str, symbol: str) -> list[str]:
        sym = symbol.strip().upper()
        if not sym:
            raise ValueError("Symbol cannot be empty")
        self._watchlists.setdefault(user_id, set()).add(sym)
        return self.get_watchlist(user_id)

    def remove_watchlist_symbol(self, user_id: str, symbol: str) -> list[str]:
        sym = symbol.strip().upper()
        self._watchlists.setdefault(user_id, set()).discard(sym)
        return self.get_watchlist(user_id)


class PostgresAuthStore:
    def __init__(self, dsn: str) -> None:
        self.dsn = dsn

    def _connect(self):
        import psycopg
        con = psycopg.connect(self.dsn)
        con.execute(AUTH_SCHEMA)
        con.commit()
        return con

    def create_user(self, email: str, display_name: str, password: str) -> UserRecord:
        norm = email.strip().lower()
        if not norm or "@" not in norm:
            raise ValueError("Valid email address is required")
        uid = uuid.uuid4().hex
        name = display_name.strip() or norm.split("@")[0]
        pw_hash = hash_password(password)
        con = self._connect()
        try:
            existing = con.execute(
                "SELECT 1 FROM mp_users WHERE email = %s", (norm,)
            ).fetchone()
            if existing:
                raise ValueError(f"Email '{norm}' is already registered")
            row = con.execute(
                """
                INSERT INTO mp_users (user_id, email, display_name, password_hash, role)
                VALUES (%s, %s, %s, %s, 'user')
                RETURNING user_id, email, display_name, password_hash, role, created_at
                """,
                (uid, norm, name, pw_hash),
            ).fetchone()
            con.commit()
            return UserRecord(
                user_id=row[0], email=row[1], display_name=row[2],
                password_hash=row[3], role=row[4], created_at=row[5].isoformat(),
            )
        finally:
            con.close()

    def get_user_by_email(self, email: str) -> UserRecord | None:
        norm = email.strip().lower()
        con = self._connect()
        try:
            row = con.execute(
                "SELECT user_id, email, display_name, password_hash, role, created_at FROM mp_users WHERE email = %s",
                (norm,),
            ).fetchone()
            if not row:
                return None
            return UserRecord(
                user_id=row[0], email=row[1], display_name=row[2],
                password_hash=row[3], role=row[4], created_at=row[5].isoformat(),
            )
        finally:
            con.close()

    def get_user_by_id(self, user_id: str) -> UserRecord | None:
        con = self._connect()
        try:
            row = con.execute(
                "SELECT user_id, email, display_name, password_hash, role, created_at FROM mp_users WHERE user_id = %s",
                (user_id,),
            ).fetchone()
            if not row:
                return None
            return UserRecord(
                user_id=row[0], email=row[1], display_name=row[2],
                password_hash=row[3], role=row[4], created_at=row[5].isoformat(),
            )
        finally:
            con.close()

    def get_watchlist(self, user_id: str) -> list[str]:
        con = self._connect()
        try:
            rows = con.execute(
                "SELECT symbol FROM mp_watchlists WHERE user_id = %s ORDER BY symbol ASC",
                (user_id,),
            ).fetchall()
            return [str(r[0]) for r in rows]
        finally:
            con.close()

    def add_watchlist_symbol(self, user_id: str, symbol: str) -> list[str]:
        sym = symbol.strip().upper()
        if not sym:
            raise ValueError("Symbol cannot be empty")
        con = self._connect()
        try:
            con.execute(
                "INSERT INTO mp_watchlists (user_id, symbol) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (user_id, sym),
            )
            con.commit()
        finally:
            con.close()
        return self.get_watchlist(user_id)

    def remove_watchlist_symbol(self, user_id: str, symbol: str) -> list[str]:
        sym = symbol.strip().upper()
        con = self._connect()
        try:
            con.execute(
                "DELETE FROM mp_watchlists WHERE user_id = %s AND symbol = %s",
                (user_id, sym),
            )
            con.commit()
        finally:
            con.close()
        return self.get_watchlist(user_id)


def jwt_secret_configured() -> bool:
    return _jwt_secret()[1]
