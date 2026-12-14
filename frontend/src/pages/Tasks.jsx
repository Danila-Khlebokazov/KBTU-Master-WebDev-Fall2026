import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import {
  ErrorBox,
  GuestCta,
  Pagination,
  PrivacyBadge,
  SearchInput,
  Select,
  Spinner,
  StatusBadge,
  TagChip,
} from "../components/common";
import { pageParams, useApi, useUrlState } from "../hooks";
import { TASK_STATUSES, tagsService, tasksService, usersService } from "../services";

const PAGE_SIZE = 15;
const SORTS = [
  ["-updated_at", "Recently updated"],
  ["due_date", "Due date ↑"],
  ["-due_date", "Due date ↓"],
  ["-priority", "Priority high → low"],
  ["priority", "Priority low → high"],
  ["title", "Title A–Z"],
];
const DEFAULTS = {
  q: "",
  status: "",
  min_priority: "",
  tag_id: "",
  assignee: "",
  overdue: "",
  sort: "-updated_at",
  page: 1,
};

function assigneeFilter(value, user) {
  if (value === "me") return { assignee_id: user?.id };
  if (value === "none") return { unassigned: true };
  return { assignee_id: value };
}

// Public search over all visible tasks; every filter lives in the URL.
export default function Tasks() {
  const { user } = useAuth();
  const [query, setQuery] = useUrlState(DEFAULTS);

  const lookups = useApi(async () => {
    const [tags, users] = await Promise.all([tagsService.all(), usersService.all()]);
    return { tags, users };
  });

  const { data, loading, error, reload } = useApi(
    () =>
      tasksService.list({
        q: query.q,
        status: query.status,
        min_priority: query.min_priority,
        tag_id: query.tag_id,
        overdue: query.overdue,
        sort: query.sort,
        ...assigneeFilter(query.assignee, user),
        ...pageParams(query.page, PAGE_SIZE),
      }),
    [JSON.stringify(query), user?.id],
  );

  const assigneeOptions = [
    ...(user ? [["me", "Assigned to me"]] : []),
    ["none", "Unassigned"],
    ...(lookups.data?.users ?? []).map((u) => [String(u.id), u.name]),
  ];

  return (
    <>
      <h1>Tasks</h1>
      <p className="muted">
        Search tasks across {user ? "all projects you can see" : "all public projects"}. Filters are kept in the URL — reload or share the
        link.
      </p>
      {!user && <GuestCta>Log in to see tasks of private projects and filter tasks assigned to you.</GuestCta>}

      <div className="toolbar">
        <SearchInput value={query.q} placeholder="Search title or description" onSearch={(q) => setQuery({ q })} />
        <Select
          label="Status"
          value={query.status}
          onChange={(status) => setQuery({ status })}
          emptyLabel="Any"
          options={Object.entries(TASK_STATUSES)}
        />
        <Select
          label="Priority"
          value={query.min_priority}
          onChange={(min_priority) => setQuery({ min_priority })}
          emptyLabel="Any"
          options={[5, 4, 3, 2].map((p) => [String(p), `≥ P${p}`])}
        />
        <Select
          label="Tag"
          value={query.tag_id}
          onChange={(tag_id) => setQuery({ tag_id })}
          emptyLabel="Any"
          options={(lookups.data?.tags ?? []).map((t) => [String(t.id), t.name])}
        />
        <Select
          label="Assignee"
          value={query.assignee}
          onChange={(assignee) => setQuery({ assignee })}
          emptyLabel="Anyone"
          options={assigneeOptions}
        />
        <label className="inline checkbox">
          <input
            type="checkbox"
            checked={query.overdue === "true"}
            onChange={(e) => setQuery({ overdue: e.target.checked ? "true" : "" })}
          />
          Overdue only
        </label>
        <Select label="Sort" value={query.sort} onChange={(sort) => setQuery({ sort })} options={SORTS} />
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => setQuery(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, DEFAULTS[k]])))}
        >
          Reset
        </button>
      </div>

      {loading && <Spinner />}
      <ErrorBox error={error || lookups.error} onRetry={reload} />

      {data && data.items.length === 0 && <p className="muted">No tasks match your filters.</p>}
      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Due</th>
                  <th>Assignee</th>
                  <th>Tags</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((t) => (
                  <tr key={t.id}>
                    <td>{t.title}</td>
                    <td>
                      <Link to={`/projects/${t.project.id}`}>{t.project.name}</Link> <PrivacyBadge isPublic={t.project.is_public} />
                    </td>
                    <td>
                      <StatusBadge status={t.status} />
                    </td>
                    <td>P{t.priority}</td>
                    <td className={isOverdue(t) ? "overdue" : ""}>{t.due_date ?? "—"}</td>
                    <td>{t.assignee ? t.assignee.name : <span className="muted">—</span>}</td>
                    <td>
                      {t.tags.map((tag) => (
                        <TagChip key={tag.id} tag={tag} />
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={query.page} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => setQuery({ page })} />
        </>
      )}
    </>
  );
}

export function isOverdue(task) {
  return Boolean(task.due_date) && task.status !== "done" && task.due_date < new Date().toISOString().slice(0, 10);
}
