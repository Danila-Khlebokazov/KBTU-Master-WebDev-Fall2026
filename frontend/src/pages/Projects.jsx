import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { EmptyState, ErrorBox, Pagination, RoleBadge, SearchInput, Select, Spinner } from "../components/common";
import { pageParams, useApi, useUrlState } from "../hooks";
import { projectsService } from "../services";
import { ProjectForm } from "./Dashboard";

const PAGE_SIZE = 9;
const SORTS = [
  ["-created_at", "Newest first"],
  ["created_at", "Oldest first"],
  ["name", "Name A–Z"],
  ["-name", "Name Z–A"],
];

// All projects I own or joined; search, role filter, sort and page live in the URL.
export default function Projects() {
  const { user } = useAuth();
  const [query, setQuery] = useUrlState({ q: "", sort: "-created_at", role: "", page: 1 });

  const { data, loading, error, reload } = useApi(
    () =>
      projectsService.list({
        q: query.q,
        sort: query.sort,
        role: query.role,
        ...pageParams(query.page, PAGE_SIZE),
      }),
    [query.q, query.sort, query.role, query.page],
  );

  const create = async (body) => {
    const created = await projectsService.create(body);
    if (query.page === 1 && !query.q && query.role !== "member") reload();
    else setQuery({ q: "", role: "", page: 1 });
    return created;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p className="muted">Projects you own and projects you joined by invitation.</p>
        </div>
      </div>

      <div className="toolbar">
        <SearchInput value={query.q} placeholder="Search by name or description" onSearch={(q) => setQuery({ q })} />
        <Select
          label="Role"
          value={query.role}
          onChange={(role) => setQuery({ role })}
          emptyLabel="All"
          options={[
            ["owner", "Owned by me"],
            ["member", "Shared with me"],
          ]}
        />
        <Select label="Sort" value={query.sort} onChange={(sort) => setQuery({ sort })} options={SORTS} />
      </div>

      <ErrorBox error={error} onRetry={reload} />

      <div className="grid">
        <article className="card card-new">
          <h3>New project</h3>
          <ProjectForm submitLabel="Create project" onSubmit={create} />
        </article>
        {loading && !data && <Spinner />}
        {data?.items.map((p) => {
          const role = p.owner_id === user.id ? "owner" : "member";
          return (
            <Link key={p.id} to={`/projects/${p.id}`} className="card project-card">
              <div className="project-card-head">
                <h3>{p.name}</h3>
                <RoleBadge role={role} />
              </div>
              <p className="muted clamp">{p.description || "No description"}</p>
              <p className="small muted">Created {new Date(p.created_at).toLocaleDateString()}</p>
              <span className="link-arrow">Open board →</span>
            </Link>
          );
        })}
      </div>
      {data && data.total === 0 && (
        <EmptyState icon="🗂️" title="No projects found">
          {query.q || query.role ? "Try other filters." : "Create your first project or accept an invitation."}
        </EmptyState>
      )}
      {data && <Pagination page={query.page} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => setQuery({ page })} />}
    </>
  );
}
