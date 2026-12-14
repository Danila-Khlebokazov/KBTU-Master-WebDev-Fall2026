import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authService, meService } from "./services";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(authService.hasSession());
  const [notice, setNotice] = useState(null);

  // Restore the session from stored tokens on first load (keeps the user logged in after reload)
  useEffect(() => {
    if (!authService.hasSession()) return;
    meService
      .get()
      .then(setUser)
      .catch(() => authService.forget())
      .finally(() => setInitializing(false));
  }, []);

  // Drop the user whenever tokens are cleared (logout or expired refresh token)
  useEffect(
    () =>
      authService.onSessionEnd((reason) => {
        setUser(null);
        if (reason === "expired") setNotice("Your session has expired. Please log in again.");
      }),
    [],
  );

  const login = useCallback(async (username, password) => {
    await authService.login(username, password);
    const me = await meService.get();
    setNotice(null);
    setUser(me);
    return me;
  }, []);

  const signup = useCallback(
    async (data) => {
      await authService.signup(data);
      return login(data.username, data.password);
    },
    [login],
  );

  const logout = useCallback(() => authService.logout(), []);

  const value = useMemo(
    () => ({ user, setUser, initializing, login, signup, logout, notice, setNotice }),
    [user, initializing, login, signup, logout, notice],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
