import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { TASK_STATUSES } from "../services";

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

export function Layout() {
  const { user, logout, initializing } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const onLogout = async () => {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
  };
  return (
    <>
      <header className="navbar">
        <NavLink to="/" className="brand">
          ✅ Task Tracker
        </NavLink>
        <nav>
          <NavLink to="/" end>
            Explore
          </NavLink>
          <NavLink to="/tasks">Tasks</NavLink>
          {user && <NavLink to="/dashboard">Dashboard</NavLink>}
          {user && <NavLink to="/tags">Tags</NavLink>}
        </nav>
        <div className="nav-right">
          {initializing ? null : user ? (
            <>
              <NavLink to="/profile">👤 {user.username}</NavLink>
              <button type="button" className="btn btn-outline" disabled={loggingOut} onClick={onLogout}>
                {loggingOut ? "Logging out..." : "Log out"}
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login">Log in</NavLink>
              <NavLink to="/signup" className="btn">
                Sign up
              </NavLink>
            </>
          )}
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}

export function StatusBadge({ status }) {
  return <span className={`status status-${status}`}>{TASK_STATUSES[status] ?? status}</span>;
}

export function PrivacyBadge({ isPublic }) {
  return isPublic ? null : (
    <span className="badge badge-private" title="Visible only to the owner and assignees">
      🔒 private
    </span>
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

export function GuestCta({ children }) {
  return (
    <div className="cta">
      <span>{children}</span>
      <span className="row">
        <Link to="/signup" className="btn btn-sm">
          Sign up free
        </Link>
        <Link to="/login" className="btn btn-outline btn-sm">
          Log in
        </Link>
      </span>
    </div>
  );
}
