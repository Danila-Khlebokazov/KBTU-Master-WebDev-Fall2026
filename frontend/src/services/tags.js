import { api, toQuery } from "./http";

export const tagsService = {
  list: (params) => api(`/tags${toQuery(params)}`, { withTotal: true }),
  // All tags for pickers / filters (API max page size is 100)
  all: async () => (await api("/tags?limit=100&sort=name", { withTotal: true })).items,
  create: (body) => api("/tags", { method: "POST", body }),
  replace: (id, body) => api(`/tags/${id}`, { method: "PUT", body }),
  remove: (id) => api(`/tags/${id}`, { method: "DELETE" }),
};
