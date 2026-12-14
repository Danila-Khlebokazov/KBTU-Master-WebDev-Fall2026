import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { Alert, ErrorBox, GuestCta, PrivacyBadge, SearchInput, Select, Spinner, TagChip } from "../components/common";
import { useAction, useApi, useUrlState } from "../hooks";
import { projectsService, TASK_STATUSES, tagsService, tasksService, usersService } from "../services";
import { isOverdue } from "./Tasks";

const STATUS_LABELS = TASK_STATUSES;
const STATUSES = Object.keys(STATUS_LABELS);
const SORTS = [
  ["-priority", "Priority high → low"],
  ["due_date", "Due date"],
  ["-updated_at", "Recently updated"],
  ["title", "Title A–Z"],
];

const toForm = (t) => ({
  title: t?.title ?? "",
  description: t?.description ?? "",
  status: t?.status ?? "todo",
  priority: t?.priority ?? 3,
  due_date: t?.due_date ?? "",
  assignee_id: t?.assignee_id ?? "",
  tag_ids: t?.tags.map((tag) => tag.id) ?? [],
});

const toBody = (f) => ({
  title: f.title.trim(),
  description: f.description.trim() || null,
  status: f.status,
  priority: Number(f.priority),
  due_date: f.due_date || null,
  assignee_id: f.assignee_id === "" ? null : Number(f.assignee_id),
  tag_ids: f.tag_ids,
});

function TaskForm({ task, users, tags, canAssign = true, onSubmit, onCancel }) {
  const [form, setForm] = useState(toForm(task));
  const { pending, error, run } = useAction();
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const toggleTag = (id) =>
    setForm({
      ...form,
      tag_ids: form.tag_ids.includes(id) ? form.tag_ids.filter((x) => x !== id) : [...form.tag_ids, id],
    });

  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => onSubmit(toBody(form)));
    if (ok && !task) setForm(toForm(null));
  };

  return (
    <form className="form task-form" onSubmit={submit}>
      <Alert>{error}</Alert>
      <input placeholder="Task title" required maxLength={255} value={form.title} onChange={set("title")} />
      <textarea placeholder="Description" rows={2} maxLength={5000} value={form.description} onChange={set("description")} />
      <div className="row wrap">
        <label className="inline">
          Status
          <select value={form.status} onChange={set("status")}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          Priority
          <select value={form.priority} onChange={set("priority")}>
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          Due
          <input type="date" value={form.due_date} onChange={set("due_date")} />
        </label>
        <label className="inline">
          Assignee
          <select
            value={form.assignee_id}
            onChange={set("assignee_id")}
            disabled={!canAssign}
            title={canAssign ? undefined : "Only the project owner can assign tasks"}
          >
            <option value="">— nobody —</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} (@{u.username})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="tag-picker">
        {tags.map((tag) => (
          <label key={tag.id} className={`tag-option ${form.tag_ids.includes(tag.id) ? "selected" : ""}`}>
            <input type="checkbox" checked={form.tag_ids.includes(tag.id)} onChange={() => toggleTag(tag.id)} />
            <TagChip tag={tag} />
          </label>
        ))}
        {tags.length === 0 && (
          <span className="muted small">
            No tags yet — <Link to="/tags">create some</Link>
          </span>
        )}
      </div>
      <div className="row">
        <button className="btn btn-sm" disabled={pending}>
          {pending ? "Saving..." : task ? "Save task" : "Add task"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-outline btn-sm" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function TaskCard({ task, users, tags, canEdit, canDelete, onSaved, onDeleted }) {
  // canDelete === project owner; assignees may edit but not reassign
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useAction();
  const assignee = task.assignee;
  const idx = STATUSES.indexOf(task.status);

  const move = async (status) => {
    const saved = await run(() => tasksService.setStatus(task.id, status));
    if (saved) onSaved(saved);
  };

  const remove = async () => {
    if (!window.confirm(`Delete task "${task.title}"?`)) return;
    if (await run(() => tasksService.remove(task.id))) onDeleted(task.id);
  };

  if (editing) {
    return (
      <div className="task editing">
        <TaskForm
          task={task}
          users={users}
          tags={tags}
          canAssign={canDelete}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            const saved = await tasksService.replace(task.id, body);
            onSaved(saved);
            setEditing(false);
            return saved;
          }}
        />
      </div>
    );
  }

  return (
    <div className={`task priority-${task.priority}`}>
      <div className="task-title">{task.title}</div>
      {task.description && <div className="small muted">{task.description}</div>}
      <div className="task-meta small">
        <span title="Priority">P{task.priority}</span>
        {task.due_date && <span className={isOverdue(task) ? "overdue" : ""}>📅 {task.due_date}</span>}
        <span>👤 {assignee ? assignee.name : "unassigned"}</span>
      </div>
      <div>
        {task.tags.map((tag) => (
          <TagChip key={tag.id} tag={tag} />
        ))}
      </div>
      <Alert>{error}</Alert>
      {canEdit && (
        <div className="row task-actions">
          <button type="button" className="btn btn-outline btn-xs" disabled={pending || idx === 0} onClick={() => move(STATUSES[idx - 1])}>
            ←
          </button>
          <button
            type="button"
            className="btn btn-outline btn-xs"
            disabled={pending || idx === STATUSES.length - 1}
            onClick={() => move(STATUSES[idx + 1])}
          >
            →
          </button>
          <button type="button" className="btn btn-outline btn-xs" onClick={() => setEditing(true)}>
            Edit
          </button>
          {canDelete && (
            <button type="button" className="btn btn-danger btn-xs" disabled={pending} onClick={remove}>
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProjectBoard() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const [query, setQuery] = useUrlState({ q: "", assignee: "", tag_id: "", min_priority: "", sort: "-priority" });

  const base = useApi(async () => {
    const [project, tags, users] = await Promise.all([
      projectsService.get(projectId),
      tagsService.all(),
      usersService.all(),
    ]);
    return { project, tags, users };
  }, [projectId, user?.id]);

  const filtered = Boolean(query.q || query.assignee || query.tag_id || query.min_priority);
  const tasksState = useApi(
    () =>
      projectsService.allTasks(projectId, {
        q: query.q,
        tag_id: query.tag_id,
        min_priority: query.min_priority,
        sort: query.sort,
        ...(query.assignee === "none"
          ? { unassigned: true }
          : { assignee_id: query.assignee === "me" ? user?.id : query.assignee }),
      }),
    [projectId, JSON.stringify(query), user?.id],
  );

  if (base.loading) return <Spinner label="Loading board..." />;
  if (base.error)
    return (
      <>
        <p className="small">
          <Link to="/">← Explore projects</Link>
        </p>
        <ErrorBox error={base.error} onRetry={base.reload} />
        {!user && <GuestCta>Private projects are visible only after logging in.</GuestCta>}
      </>
    );

  const { project, tags, users } = base.data;
  const tasks = tasksState.data?.items ?? [];
  const isOwner = user?.id === project.owner_id;
  const setTasks = (next) => tasksState.setData({ ...tasksState.data, items: next });
  const onSaved = (saved) => setTasks(tasks.map((t) => (t.id === saved.id ? saved : t)));
  const onDeleted = (id) => setTasks(tasks.filter((t) => t.id !== id));

  const create = async (body) => {
    const created = await projectsService.createTask(project.id, body);
    setTasks([...tasks, created]);
    return created;
  };

  const assigneeOptions = [
    ...(user ? [["me", "Me"]] : []),
    ["none", "Unassigned"],
    ...users.map((u) => [String(u.id), u.name]),
  ];

  return (
    <>
      <p className="small">
        <Link to={isOwner ? "/dashboard" : "/"}>← Back</Link>
      </p>
      <h1>
        {project.name} <PrivacyBadge isPublic={project.is_public} />
      </h1>
      <p className="muted">
        {project.description || "No description"} · owner <b>{project.owner.name}</b> · {project.task_count} tasks
      </p>
      {!user && <GuestCta>You are viewing this board read-only. Log in to work on your own projects and tasks.</GuestCta>}
      {user && !isOwner && (
        <Alert type="info">You are viewing someone else&apos;s project. You can only edit tasks assigned to you.</Alert>
      )}

      {isOwner && (
        <details className="card">
          <summary>
            <b>+ New task</b>
          </summary>
          <TaskForm users={users} tags={tags} onSubmit={create} />
        </details>
      )}

      <div className="toolbar">
        <SearchInput value={query.q} placeholder="Filter tasks on this board" onSearch={(q) => setQuery({ q })} />
        <Select
          label="Assignee"
          value={query.assignee}
          onChange={(assignee) => setQuery({ assignee })}
          emptyLabel="Anyone"
          options={assigneeOptions}
        />
        <Select
          label="Tag"
          value={query.tag_id}
          onChange={(tag_id) => setQuery({ tag_id })}
          emptyLabel="Any"
          options={tags.map((t) => [String(t.id), t.name])}
        />
        <Select
          label="Priority"
          value={query.min_priority}
          onChange={(min_priority) => setQuery({ min_priority })}
          emptyLabel="Any"
          options={[5, 4, 3, 2].map((p) => [String(p), `≥ P${p}`])}
        />
        <Select label="Sort" value={query.sort} onChange={(sort) => setQuery({ sort })} options={SORTS} />
        {filtered && (
          <span className="small muted">
            {tasksState.data?.total ?? 0} of {project.task_count} tasks match
          </span>
        )}
      </div>

      <ErrorBox error={tasksState.error} onRetry={tasksState.reload} />
      {tasksState.loading && !tasksState.data && <Spinner label="Loading tasks..." />}

      <div className={`board ${tasksState.loading ? "loading" : ""}`}>
        {STATUSES.map((status) => {
          const column = tasks.filter((t) => t.status === status);
          return (
            <section key={status} className="column">
              <h3>
                {STATUS_LABELS[status]} <span className="badge">{column.length}</span>
              </h3>
              {column.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  users={users}
                  tags={tags}
                  canEdit={Boolean(user) && (isOwner || t.assignee_id === user.id)}
                  canDelete={isOwner}
                  onSaved={onSaved}
                  onDeleted={onDeleted}
                />
              ))}
              {column.length === 0 && <p className="muted small">No tasks</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
