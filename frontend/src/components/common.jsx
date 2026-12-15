import { useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { meService, TASK_STATUSES } from "../services";

export function Spinner({ label = "Loading..." }) {
  return (
    <div className="spinner" role="status">
      <span className="spinner-dot" /> {label}
    </div>
  );
}

export function Alert({ children, type = "error", onClose }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${type}`} role={type === "error" ? "alert" : "status"}>
      <span>{children}</span>
      {onClose && (
        <button type="button" className="link" onClick={onClose} aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  );
}

export function TagChip({ tag }) {
  return (
    <span className="tag" style={{ background: tag.color }}>
      {tag.name}
    </span>
  );
}

// Routes only for logged-in users; others are sent to /login and returned back afterwards.
export function ProtectedRoute() {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <Spinner label="Checking session..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

// Login / signup pages are pointless when already logged in. This is also the
// single place that redirects after a successful login/signup.
export function GuestRoute() {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <Spinner label="Checking session..." />;
  if (user) {
    const from = location.state?.from;
    // Return to the exact page (incl. query string) the user came from
    const target = from ? `${from.pathname}${from.search ?? ""}` : location.pathname === "/signup" ? "/profile" : "/dashboard";
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}

// Number of invitations waiting for an answer; refreshed on every navigation
// and whenever a page dispatches the "invitations-changed" event.
function useInvitationCount(user) {
  const location = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!user) {
      setCount(0);
      return undefined;
    }
    let alive = true;
    const load = () =>
      meService
        .invitations()
        .then((items) => alive && setCount(items.length))
        .catch(() => {});
    load();
    window.addEventListener("invitations-changed", load);
    return () => {
      alive = false;
      window.removeEventListener("invitations-changed", load);
    };
  }, [user, location.pathname]);
  return count;
}

export const notifyInvitationsChanged = () => window.dispatchEvent(new Event("invitations-changed"));

export function Avatar({ name = "?", size = "md" }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return (
    <span className={`avatar avatar-${size}`} style={{ background: `hsl(${hash} 65% 55%)` }} title={name}>
      {initials || "?"}
    </span>
  );
}

export function Layout() {
  const { user, logout, initializing } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const invitations = useInvitationCount(user);
  const onLogout = async () => {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
  };
  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <NavLink to={user ? "/dashboard" : "/"} className="brand">
            <span className="brand-logo">✓</span> Task Tracker
          </NavLink>
          {user && (
            <nav className="nav-links">
              <NavLink to="/dashboard">Dashboard</NavLink>
              <NavLink to="/projects">Projects</NavLink>
              <NavLink to="/tasks">Tasks</NavLink>
              <NavLink to="/tags">Tags</NavLink>
              <NavLink to="/invitations">
                Invitations {invitations > 0 && <span className="nav-count">{invitations}</span>}
              </NavLink>
            </nav>
          )}
          <div className="nav-right">
            {initializing ? null : user ? (
              <>
                <NavLink to="/profile" className="nav-user">
                  <Avatar name={user.name} size="sm" /> <span>{user.username}</span>
                </NavLink>
                <button type="button" className="btn btn-ghost btn-sm" disabled={loggingOut} onClick={onLogout}>
                  {loggingOut ? "Logging out..." : "Log out"}
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className="btn btn-ghost btn-sm">
                  Log in
                </NavLink>
                <NavLink to="/signup" className="btn btn-sm">
                  Sign up
                </NavLink>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
      <footer className="footer small muted">Task Tracker · private team boards</footer>
    </>
  );
}

export function StatusBadge({ status }) {
  return <span className={`status status-${status}`}>{TASK_STATUSES[status] ?? status}</span>;
}

export function RoleBadge({ role }) {
  return <span className={`badge badge-${role}`}>{role === "owner" ? "★ owner" : "member"}</span>;
}

export function EmptyState({ icon = "📭", title, children }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}

// Text input that reports its value after the user stops typing
export function SearchInput({ value, onSearch, placeholder = "Search...", delay = 350 }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return undefined;
    const id = setTimeout(() => onSearch(text.trim()), delay);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <input
      type="search"
      className="search"
      placeholder={placeholder}
      value={text}
      maxLength={100}
      onChange={(e) => setText(e.target.value)}
    />
  );
}

export function Select({ label, value, onChange, options, emptyLabel }) {
  return (
    <label className="inline">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Pagination({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // E.g. the last item of the last page was deleted: jump to the last existing page
  useEffect(() => {
    if (total > 0 && page > pages) onPage(pages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pages, total]);
  if (total === 0 || page > pages) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ← Prev
      </button>
      <span className="small muted">
        {from}–{to} of {total} · page {Math.min(page, pages)} / {pages}
      </span>
      <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next →
      </button>
    </nav>
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <Alert>
      {error}{" "}
      {onRetry && (
        <button type="button" className="link" onClick={onRetry}>
          Retry
        </button>
      )}
    </Alert>
  );
}
