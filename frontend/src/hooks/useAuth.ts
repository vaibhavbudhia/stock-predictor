import { useCallback, useEffect, useState } from "react";
import { m5Api } from "../api/m5Client";
import type { AuthUser } from "../types/m5";

const TOKEN_KEY = "marketpulse.auth.v1";

export function useAuth() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<AuthUser | null>(null);
  const [serverWatchlist, setServerWatchlist] = useState<string[]>([]);
  const [jwtFromEnv, setJwtFromEnv] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);

  const persistToken = useCallback((next: string | null) => {
    setToken(next);
    try {
      if (next) localStorage.setItem(TOKEN_KEY, next);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore storage errors */
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setServerWatchlist([]);
      return;
    }
    setLoading(true);
    m5Api
      .me(token)
      .then((res) => {
        setUser(res.user);
        setServerWatchlist(res.watchlist);
        setJwtFromEnv(res.jwt_secret_from_env);
      })
      .catch(() => {
        persistToken(null);
        setUser(null);
        setServerWatchlist([]);
      })
      .finally(() => setLoading(false));
  }, [token, persistToken]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await m5Api.login({ email, password });
      persistToken(res.access_token);
      setUser(res.user);
      setJwtFromEnv(res.jwt_secret_from_env);
      const wl = await m5Api.getWatchlist(res.access_token);
      setServerWatchlist(wl.symbols);
    },
    [persistToken]
  );

  const register = useCallback(
    async (email: string, password: string, displayName: string) => {
      const res = await m5Api.register({ email, password, display_name: displayName });
      persistToken(res.access_token);
      setUser(res.user);
      setJwtFromEnv(res.jwt_secret_from_env);
      setServerWatchlist([]);
    },
    [persistToken]
  );

  const logout = useCallback(() => {
    persistToken(null);
    setUser(null);
    setServerWatchlist([]);
  }, [persistToken]);

  const toggleServerSymbol = useCallback(
    async (symbol: string) => {
      if (!token) return;
      const sym = symbol.toUpperCase();
      const exists = serverWatchlist.includes(sym);
      const res = exists
        ? await m5Api.removeWatchlist(token, sym)
        : await m5Api.addWatchlist(token, sym);
      setServerWatchlist(res.symbols);
    },
    [token, serverWatchlist]
  );

  return {
    token,
    user,
    isAuthenticated: Boolean(user && token),
    loading,
    jwtFromEnv,
    serverWatchlist,
    login,
    register,
    logout,
    toggleServerSymbol,
  };
}
