import { api, tokens, toQuery } from "./http";

export const meService = {
  get: () => api("/me"),
  update: (changes) => api("/me", { method: "PATCH", body: changes }),
  remove: () => api("/me", { method: "DELETE" }),

  async changePassword(current_password, new_password) {
    const pair = await api("/me/password", { method: "PUT", body: { current_password, new_password } });
    // Old tokens are revoked by the server; keep this session alive with the new pair
    tokens.set(pair);
    return pair;
  },

  saveProfile: (profile, exists) => api("/me/profile", { method: exists ? "PUT" : "POST", body: profile }),
  deleteProfile: () => api("/me/profile", { method: "DELETE" }),

  projects: (params) => api(`/me/projects${toQuery(params)}`, { withTotal: true }),
  tasks: (params) => api(`/me/tasks${toQuery(params)}`, { withTotal: true }),
  stats: () => api("/me/stats"),

  // Invitations to other people's projects
  invitations: () => api("/me/invitations"),
  acceptInvitation: (id) => api(`/me/invitations/${id}/accept`, { method: "POST" }),
  declineInvitation: (id) => api(`/me/invitations/${id}/decline`, { method: "POST" }),
};
