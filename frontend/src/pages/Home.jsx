import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { ErrorBox, GuestCta, Pagination, PrivacyBadge, SearchInput, Select, Spinner } from "../components/common";
import { pageParams, useApi, useUrlState } from "../hooks";
import { projectsService } from "../services";

const PAGE_SIZE = 9;
const SORTS = [
  ["-created_at", "Newest first"],
  ["created_at", "Oldest first"],
  ["name", "Name A–Z"],
  ["-name", "Name Z–A"],
];

// Public page: guests see public projects, logged-in users also their private ones.
export default function Home() {
  const { user } = useAuth();
  const [query, setQuery] = useUrlState({ q: "", sort: "-created_at", visibility: "", page: 1 });

  const { data, loading, error, reload } = useApi(
    () =>
      projectsService.list({
        q: query.q,
        sort: query.sort,
        is_public: query.visibility === "" ? undefined : query.visibility === "public",
        ...pageParams(query.page, PAGE_SIZE),
      }),
    [query.q, query.sort, query.visibility, query.page, user?.id],
  );

  return (
    <>
      <section className="hero">
        <h1>Explore projects</h1>
        <p className="muted">
          {user
            ? "Public projects of all teams plus private projects you own or work on."
            : "Browse public projects and their boards. Sign up to plan your own work, keep projects private and assign tasks to teammates."}
        </p>
      </section>

      {!user && <GuestCta>Want your own boards, private projects and a personal dashboard?</GuestCta>}

      <div className="toolbar">
        <SearchInput value={query.q} placeholder="Search projects by name or description" onSearch={(q) => setQuery({ q })} />
        <Select label="Sort" value={query.sort} onChange={(sort) => setQuery({ sort })} options={SORTS} />
        {user && (
          <Select
            label="Visibility"
            value={query.visibility}
            onChange={(visibility) => setQuery({ visibility })}
            emptyLabel="All"
            options={[
              ["public", "Public"],
              ["private", "Private"],
            ]}
          />
        )}
      </div>

      {loading && <Spinner />}
      <ErrorBox error={error} onRetry={reload} />

      {data && (
        <>
          <div className="grid">
            {data.items.length === 0 && <p className="muted">No projects match your filters.</p>}
            {data.items.map((p) => (
              <article key={p.id} className="card">
                <h3>
                  {p.name} <PrivacyBadge isPublic={p.is_public} />
                </h3>
                <p className="muted clamp">{p.description || "No description"}</p>
                <p className="small">
                  Created {new Date(p.created_at).toLocaleDateString()}
                  {user?.id === p.owner_id && <span className="badge">yours</span>}
                </p>
                <Link to={`/projects/${p.id}`} className="btn btn-outline btn-sm">
                  Open board →
                </Link>
              </article>
            ))}
          </div>
          <Pagination page={query.page} pageSize={PAGE_SIZE} total={data.total} onPage={(page) => setQuery({ page })} />
        </>
      )}
    </>
  );
}
