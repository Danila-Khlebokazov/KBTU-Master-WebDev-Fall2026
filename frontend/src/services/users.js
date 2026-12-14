import { api, toQuery } from "./http";

export const usersService = {
  list: (params) => api(`/users${toQuery(params)}`, { withTotal: true }),
  // Users for assignee pickers / filters (API max page size is 100)
  all: async () => (await api("/users?limit=100&sort=name", { withTotal: true })).items,
  get: (id) => api(`/users/${id}`),
  profile: (id) => api(`/users/${id}/profile`),
};
