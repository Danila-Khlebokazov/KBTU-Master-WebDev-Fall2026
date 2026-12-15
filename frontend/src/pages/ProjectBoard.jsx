import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { Alert, Avatar, ErrorBox, RoleBadge, SearchInput, Select, Spinner, TagChip } from "../components/common";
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

function TaskForm({ task, users, tags, onSubmit, onCancel }) {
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
          <select value={form.assignee_id} onChange={set("assignee_id")} title="Only project members can be assignees">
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

function TaskCard({ task, users, tags, canDelete, onSaved, onDeleted }) {
  // Every member may edit / move tasks; only the owner (canDelete) may delete them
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
        {assignee ? (
          <span className="assignee">
            <Avatar name={assignee.name} size="xs" /> {assignee.name}
          </span>
        ) : (
          <span className="muted">unassigned</span>
        )}
      </div>
      <div>
        {task.tags.map((tag) => (
          <TagChip key={tag.id} tag={tag} />
        ))}
      </div>
      <Alert>{error}</Alert>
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
    </div>
  );
}

// Owner invites people by username and manages members; members can leave.
function MembersPanel({ project, members, isOwner, currentUserId, onChanged }) {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const invite = useAction();
  const action = useAction();
  const pending = useApi(() => (isOwner ? projectsService.invitations(project.id) : Promise.resolve([])), [project.id, isOwner]);

  // Username suggestions while typing (debounced)
  useEffect(() => {
    const q = username.trim();
    if (!isOwner || q.length < 2) {
      setSuggestions([]);
      return undefined;
    }
    const id = setTimeout(() => {
      usersService
        .list({ q, limit: 8 })
        .then(({ items }) => setSuggestions(items))
        .catch(() => setSuggestions([]));
    }, 300);
    return () => clearTimeout(id);
  }, [username, isOwner]);

  const sendInvite = async (e) => {
    e.preventDefault();
    const created = await invite.run(() => projectsService.invite(project.id, username.trim()));
    if (created) {
      setUsername("");
      pending.setData([created, ...(pending.data ?? [])]);
    }
  };

  const cancel = async (inv) => {
    if (await action.run(() => projectsService.cancelInvitation(project.id, inv.id)))
      pending.setData(pending.data.filter((i) => i.id !== inv.id));
  };

  const remove = async (member) => {
    const self = member.user.id === currentUserId;
    const question = self
      ? `Leave "${project.name}"? Your tasks in it will become unassigned.`
      : `Remove ${member.user.name} from the project? Their tasks will become unassigned.`;
    if (!window.confirm(question)) return;
    if (await action.run(() => projectsService.removeMember(project.id, member.user.id))) {
      if (self) navigate("/projects");
      else onChanged();
    }
  };

  return (
    <aside className="card members">
      <div className="section-head">
        <h3>Members · {members.length}</h3>
      </div>
      <Alert>{action.error}</Alert>
      <ul className="member-list">
        {members.map((m) => (
          <li key={m.user.id} className="member">
            <Avatar name={m.user.name} />
            <div className="member-text">
              <div>
                {m.user.name} {m.user.id === currentUserId && <span className="muted small">(you)</span>}
              </div>
              <div className="small muted">@{m.user.username}</div>
            </div>
            <RoleBadge role={m.role} />
            {m.role === "member" && (isOwner || m.user.id === currentUserId) && (
              <button type="button" className="btn btn-ghost btn-xs" disabled={action.pending} onClick={() => remove(m)}>
                {m.user.id === currentUserId ? "Leave" : "Remove"}
              </button>
            )}
          </li>
        ))}
      </ul>

      {isOwner && (
        <>
          <form className="invite-form" onSubmit={sendInvite}>
            <input
              placeholder="Invite by username"
              list="invite-suggestions"
              required
              maxLength={50}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <datalist id="invite-suggestions">
              {suggestions
                .filter((u) => !members.some((m) => m.user.id === u.id))
                .map((u) => (
                  <option key={u.id} value={u.username}>
                    {u.name}
                  </option>
                ))}
            </datalist>
            <button className="btn btn-sm" disabled={invite.pending}>
              {invite.pending ? "Sending..." : "Invite"}
            </button>
          </form>
          <Alert>{invite.error}</Alert>
          {pending.data?.length > 0 && (
            <>
              <div className="small muted label">Pending invitations</div>
              <ul className="member-list">
                {pending.data.map((inv) => (
                  <li key={inv.id} className="member pending">
                    <Avatar name={inv.user.name} />
                    <div className="member-text">
                      <div>{inv.user.name}</div>
                      <div className="small muted">@{inv.user.username} · waiting</div>
                    </div>
                    <button type="button" className="btn btn-ghost btn-xs" disabled={action.pending} onClick={() => cancel(inv)}>
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </aside>
  );
}

export default function ProjectBoard() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const [query, setQuery] = useUrlState({ q: "", assignee: "", tag_id: "", min_priority: "", sort: "-priority" });

  const base = useApi(async () => {
    const [project, tags, members] = await Promise.all([
      projectsService.get(projectId),
      tagsService.all(),
      projectsService.members(projectId),
    ]);
    return { project, tags, members };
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
          <Link to="/projects">← Projects</Link>
        </p>
        <ErrorBox error={base.error} onRetry={base.reload} />
      </>
    );

  const { project, tags, members } = base.data;
  const users = members.map((m) => m.user);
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
    ["me", "Me"],
    ["none", "Unassigned"],
    ...users.map((u) => [String(u.id), u.name]),
  ];

  return (
    <>
      <p className="small">
        <Link to="/projects">← Projects</Link>
      </p>
      <div className="board-head">
        <section className="card project-info">
          <div className="project-card-head">
            <h1>{project.name}</h1>
            <RoleBadge role={project.role} />
          </div>
          <p className="muted">{project.description || "No description"}</p>
          <div className="row wrap small muted">
            <span>
              Owner <b>{project.owner.name}</b>
            </span>
            <span>· {project.task_count} tasks</span>
            <span>· created {new Date(project.created_at).toLocaleDateString()}</span>
          </div>
          {!isOwner && (
            <Alert type="info">You are a member: you can add, edit and move tasks. Only the owner can delete tasks and manage members.</Alert>
          )}
          <details className="new-task">
            <summary className="btn btn-sm">+ New task</summary>
            <TaskForm users={users} tags={tags} onSubmit={create} />
          </details>
        </section>
        <MembersPanel
          project={project}
          members={members}
          isOwner={isOwner}
          currentUserId={user.id}
          onChanged={base.reload}
        />
      </div>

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
            <section key={status} className={`column column-${status}`}>
              <h3>
                {STATUS_LABELS[status]} <span className="badge">{column.length}</span>
              </h3>
              {column.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  users={users}
                  tags={tags}
                  canDelete={isOwner}
                  onSaved={onSaved}
                  onDeleted={onDeleted}
                />
              ))}
              {column.length === 0 && <p className="muted small column-empty">No tasks</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
