import { api, tokens } from "./http";

export const authService = {
  signup: ({ username, email, name, password }) =>
    api("/auth/signup", { method: "POST", body: { username, email, name, password }, auth: false }),

  async login(username, password) {
    const pair = await api("/auth/login", { method: "POST", body: { username, password }, auth: false });
    tokens.set(pair);
    return pair;
  },

  // Revokes the tokens on the server, then forgets them locally (even if the server call fails)
  async logout() {
    try {
      // An expired access token is refreshed first, so the server really revokes the session
      if (tokens.access) await api("/auth/logout", { method: "POST", quiet401: true });
    } catch {
      // token already invalid / network down: local logout is still correct
    } finally {
      tokens.clear("logout");
    }
  },

  // Local-only logout (e.g. after the account was deleted)
  forget: () => tokens.clear("logout"),

  hasSession: () => Boolean(tokens.access),

  // Subscribe to "tokens dropped" (logout / expired refresh token); returns unsubscribe
  onSessionEnd: (fn) => tokens.onClear(fn),
};
