import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import {
  Alert,
  EmptyState,
  ErrorBox,
  Pagination,
  RoleBadge,
  SearchInput,
  Select,
  Spinner,
  TagChip,
} from "../components/common";
import { pageParams, useAction, useApi, useUrlState } from "../hooks";
import { meService, projectsService, TASK_STATUSES, tasksService } from "../services";
import { InvitationList } from "./Invitations";
import { isOverdue } from "./Tasks";

const PROJECTS_PAGE = 6;
const TASKS_PAGE = 10;

const emptyProject = { name: "", description: "" };

export function ProjectForm({ initial = emptyProject, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const { pending, error, run } = useAction();

  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() =>
      onSubmit({ name: form.name.trim(), description: form.description.trim() || null }),
    );
    if (ok && !onCancel) setForm(emptyProject);
  };

  return (
    <form className="form" onSubmit={submit}>
      <Alert>{error}</Alert>
      <input
        placeholder="Project name"
        required
        maxLength={255}
        value={form.name}
        onChange={(e) => setForm({ ...form, name: e.target.value })}
      />
      <textarea
        placeholder="Description (optional)"
        rows={2}
        maxLength={5000}
        value={form.description ?? ""}
        onChange={(e) => setForm({ ...form, description: e.target.value })}
      />
      <div className="row">
        <button className="btn btn-sm" disabled={pending}>
          {pending ? "Saving..." : submitLabel}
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

function ProjectCard({ project, onChanged, onDeleted }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useAction();

  const update = async (body) => {
    const saved = await projectsService.update(project.id, body);
    onChanged();
    setEditing(false);
    return saved;
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${project.name}" and all its tasks?`)) return;
    if (await run(() => projectsService.remove(project.id))) onDeleted();
  };

  return (
    <article className="card">
      {editing ? (
        <ProjectForm
          initial={{ name: project.name, description: project.description ?? "" }}
          submitLabel="Save"
          onSubmit={update}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <div className="project-card-head">
            <h3>{project.name}</h3>
            <RoleBadge role="owner" />
          </div>
          <p className="muted clamp">{project.description || "No description"}</p>
          <Alert>{error}</Alert>
          <div className="row">
            <Link className="btn btn-sm" to={`/projects/${project.id}`}>
              Open board
            </Link>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={remove}>
              {pending ? "Deleting..." : "Delete"}
            </button>
          </div>
        </>
      )}
    </article>
  );
}

function Stats({ version }) {
  const { data, error } = useApi(() => meService.stats(), [version]);
  if (error) return <Alert>{error}</Alert>;
  if (!data) return null;
  const items = [
    ["🗂️", "Projects owned", data.owned_projects],
    ["🤝", "Joined projects", data.member_projects],
    ["✉️", "Invitations", data.pending_invitations, data.pending_invitations > 0 ? "stat-accent" : ""],
    ["📝", "To do", data.assigned_tasks.todo],
    ["⚙️", "In progress", data.assigned_tasks.in_progress],
    ["✅", "Done", data.assigned_tasks.done],
    ["📅", "Due this week", data.due_this_week],
    ["⏰", "Overdue", data.overdue_tasks, data.overdue_tasks > 0 ? "stat-danger" : ""],
  ];
  return (
    <div className="stats">
      {items.map(([icon, label, value, cls]) => (
        <div key={label} className={`stat ${cls ?? ""}`}>
          <div className="stat-icon">{icon}</div>
          <div>
            <div className="stat-value">{value}</div>
            <div className="small muted">{label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function AssignedTasks({ query, setQuery, onChanged }) {
  const { data, setData, loading, error, reload } = useApi(
    () =>
      meService.tasks({
        status: query.tstatus,
        sort: "due_date",
        ...pageParams(query.tpage, TASKS_PAGE),
      }),
    [query.tstatus, query.tpage],
  );
  const action = useAction();

  const changeStatus = async (task, status) => {
    const saved = await action.run(() => tasksService.setStatus(task.id, status));
    if (saved) {
      setData({ ...data, items: data.items.map((t) => (t.id === saved.id ? saved : t)) });
      onChanged();
    }
  };

  return (
    <section>
      <div className="section-head">
        <h2>Tasks assigned to me</h2>
        <Select
          label="Status"
          value={query.tstatus}
          onChange={(tstatus) => setQuery({ tstatus, tpage: 1 })}
          emptyLabel="Any"
          options={Object.entries(TASK_STATUSES)}
        />
      </div>
      {loading && <Spinner />}
      <ErrorBox error={error} onRetry={reload} />
      <Alert>{action.error}</Alert>
      {data && data.items.length === 0 && <EmptyState icon="🎉" title="Nothing assigned to you" />}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Tags</th>
                  <th>Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((t) => (
                  <tr key={t.id}>
                    <td>{t.title}</td>
                    <td>
                      <Link to={`/projects/${t.project.id}`}>{t.project.name}</Link>
                    </td>
                    <td>
                      {t.tags.map((tag) => (
                        <TagChip key={tag.id} tag={tag} />
                      ))}
                    </td>
                    <td className={isOverdue(t) ? "overdue" : ""}>{t.due_date ?? "—"}</td>
                    <td>
                      <select value={t.status} disabled={action.pending} onChange={(e) => changeStatus(t, e.target.value)}>
                        {Object.entries(TASK_STATUSES).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={query.tpage} pageSize={TASKS_PAGE} total={data.total} onPage={(tpage) => setQuery({ tpage })} />
        </>
      )}
    </section>
  );
}

// Protected page: personal statistics, own projects (CRUD) and assigned tasks.
export default function Dashboard() {
  const { user } = useAuth();
  const [query, setQuery] = useUrlState({ q: "", page: 1, tstatus: "", tpage: 1 });
  const [statsVersion, setStatsVersion] = useState(0);
  const refreshStats = () => setStatsVersion((v) => v + 1);

  const { data, loading, error, reload } = useApi(
    () => meService.projects({ q: query.q, sort: "-created_at", ...pageParams(query.page, PROJECTS_PAGE) }),
    [query.q, query.page],
  );

  const afterChange = () => {
    reload();
    refreshStats();
  };

  const create = async (body) => {
    const created = await projectsService.create(body);
    if (query.page === 1 && !query.q) afterChange();
    else setQuery({ q: "", page: 1 });
    refreshStats();
    return created;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hi, {user.name.split(" ")[0]} 👋</h1>
          <p className="muted">Here is what is going on in your projects.</p>
        </div>
        <Link to="/projects" className="btn btn-outline btn-sm">
          All projects →
        </Link>
      </div>
      <Stats version={statsVersion} />

      <section className="card">
        <div className="section-head">
          <h2>Pending invitations</h2>
          <Link to="/invitations" className="small">
            View all
          </Link>
        </div>
        <InvitationList compact onChanged={refreshStats} />
      </section>

      <div className="section-head">
        <h2>Projects I own</h2>
        <SearchInput value={query.q} placeholder="Search my projects" onSearch={(q) => setQuery({ q, page: 1 })} />
      </div>
      <div className="grid">
        <article className="card card-new">
          <h3>New project</h3>
          <ProjectForm submitLabel="Create project" onSubmit={create} />
        </article>
        {loading && <Spinner />}
        <ErrorBox error={error} onRetry={reload} />
        {data?.items.map((p) => (
          <ProjectCard key={p.id} project={p} onChanged={afterChange} onDeleted={afterChange} />
        ))}
      </div>
      {data && data.total === 0 && query.q && <p className="muted">No projects match “{query.q}”.</p>}
      {data && (
        <Pagination page={query.page} pageSize={PROJECTS_PAGE} total={data.total} onPage={(page) => setQuery({ page })} />
      )}

      <AssignedTasks query={query} setQuery={setQuery} onChanged={refreshStats} />
    </>
  );
}
