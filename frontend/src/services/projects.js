import { api, toQuery } from "./http";

export const projectsService = {
  list: (params) => api(`/projects${toQuery(params)}`, { withTotal: true }),
  get: (id) => api(`/projects/${id}`),
  create: (body) => api("/projects", { method: "POST", body }),
  update: (id, changes) => api(`/projects/${id}`, { method: "PATCH", body: changes }),
  remove: (id) => api(`/projects/${id}`, { method: "DELETE" }),

  tasks: (id, params) => api(`/projects/${id}/tasks${toQuery(params)}`, { withTotal: true }),
  // Whole board: follows pagination until every matching task is loaded
  async allTasks(id, params) {
    const items = [];
    let total = 0;
    do {
      const page = await api(`/projects/${id}/tasks${toQuery({ ...params, limit: 100, offset: items.length })}`, {
        withTotal: true,
      });
      items.push(...page.items);
      total = page.total;
      if (page.items.length === 0) break;
    } while (items.length < total);
    return { items, total };
  },
  createTask: (id, body) => api(`/projects/${id}/tasks`, { method: "POST", body }),

  // Members & invitations
  members: (id) => api(`/projects/${id}/members`),
  removeMember: (id, userId) => api(`/projects/${id}/members/${userId}`, { method: "DELETE" }),
  invitations: (id) => api(`/projects/${id}/invitations`),
  invite: (id, username) => api(`/projects/${id}/invitations`, { method: "POST", body: { username } }),
  cancelInvitation: (id, invitationId) => api(`/projects/${id}/invitations/${invitationId}`, { method: "DELETE" }),
};
