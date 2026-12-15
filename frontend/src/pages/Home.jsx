import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { Spinner } from "../components/common";

const FEATURES = [
  ["🔒", "Private by default", "Every project is visible only to you and the people you invite. Nothing is public."],
  ["✉️", "Invite your team", "Invite registered users by username. They accept or decline the invitation from their account."],
  ["🗂️", "Kanban boards", "Split work into tasks, move them between To do, In progress and Done."],
  ["🏷️", "Tags & priorities", "Label tasks, set priority and due dates, see what is overdue at a glance."],
  ["🔎", "Search & filters", "Find any task by text, status, tag, assignee or due date. Filters live in the URL."],
  ["📊", "Personal dashboard", "Your projects, tasks assigned to you and pending invitations in one place."],
];

// Landing page for guests. Logged-in users go straight to their dashboard.
export default function Home() {
  const { user, initializing } = useAuth();
  if (initializing) return <Spinner label="Checking session..." />;
  if (user) return <Navigate to="/dashboard" replace />;

  return (
    <>
      <section className="landing-hero">
        <span className="pill">Team task tracker</span>
        <h1>
          Plan projects with your team, <span className="gradient-text">privately</span>.
        </h1>
        <p className="lead muted">
          Create projects, invite teammates to your account&apos;s projects, assign tasks and track progress on a kanban board.
        </p>
        <div className="row center">
          <Link to="/signup" className="btn btn-lg">
            Create free account
          </Link>
          <Link to="/login" className="btn btn-outline btn-lg">
            Log in
          </Link>
        </div>
      </section>

      <section className="features">
        {FEATURES.map(([icon, title, text]) => (
          <article key={title} className="card feature">
            <div className="feature-icon">{icon}</div>
            <h3>{title}</h3>
            <p className="muted">{text}</p>
          </article>
        ))}
      </section>

      <section className="card how">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <b>Sign up</b> and create a project.
          </li>
          <li>
            <b>Invite</b> teammates by their username.
          </li>
          <li>
            They <b>accept</b> the invitation and see the board.
          </li>
          <li>
            <b>Assign</b> tasks and move them to Done.
          </li>
        </ol>
      </section>
    </>
  );
}
