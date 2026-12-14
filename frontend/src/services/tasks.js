import { api, toQuery } from "./http";

export const TASK_STATUSES = { todo: "To do", in_progress: "In progress", done: "Done" };

export const tasksService = {
  list: (params) => api(`/tasks${toQuery(params)}`, { withTotal: true }),
  get: (id) => api(`/tasks/${id}`),
  replace: (id, body) => api(`/tasks/${id}`, { method: "PUT", body }),
  update: (id, changes) => api(`/tasks/${id}`, { method: "PATCH", body: changes }),
  setStatus: (id, status) => api(`/tasks/${id}`, { method: "PATCH", body: { status } }),
  remove: (id) => api(`/tasks/${id}`, { method: "DELETE" }),
};
