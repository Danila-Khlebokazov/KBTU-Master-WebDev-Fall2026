import { Link, useNavigate } from "react-router-dom";
import { Alert, Avatar, EmptyState, ErrorBox, notifyInvitationsChanged, Spinner } from "../components/common";
import { useAction, useApi } from "../hooks";
import { meService } from "../services";

// Pending invitations of the current user with accept / decline buttons.
export function InvitationList({ onChanged, compact = false }) {
  const navigate = useNavigate();
  const { data, setData, loading, error, reload } = useApi(() => meService.invitations(), []);
  const action = useAction();

  const drop = (id) => {
    setData(data.filter((i) => i.id !== id));
    notifyInvitationsChanged();
    onChanged?.();
  };

  const accept = async (inv) => {
    if (await action.run(() => meService.acceptInvitation(inv.id))) {
      drop(inv.id);
      if (!compact) navigate(`/projects/${inv.project.id}`);
    }
  };

  const decline = async (inv) => {
    if (!window.confirm(`Decline the invitation to "${inv.project.name}"?`)) return;
    if (await action.run(() => meService.declineInvitation(inv.id))) drop(inv.id);
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.length)
    return compact ? (
      <p className="muted small">No pending invitations.</p>
    ) : (
      <EmptyState icon="✉️" title="No invitations">
        When someone invites you to a project, it will show up here.
      </EmptyState>
    );

  return (
    <>
      <Alert>{action.error}</Alert>
      <ul className="invite-list">
        {data.map((inv) => (
          <li key={inv.id} className="invite">
            <Avatar name={inv.invited_by?.name ?? "?"} />
            <div className="invite-text">
              <div>
                <b>{inv.invited_by?.name ?? "Someone"}</b> invited you to <b>{inv.project.name}</b>
              </div>
              <div className="small muted">{new Date(inv.created_at).toLocaleString()}</div>
            </div>
            <div className="row">
              <button type="button" className="btn btn-sm" disabled={action.pending} onClick={() => accept(inv)}>
                Accept
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={action.pending} onClick={() => decline(inv)}>
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Invitations() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Invitations</h1>
          <p className="muted">Projects other people invited you to. Accept to see the board and work on tasks.</p>
        </div>
        <Link to="/projects" className="btn btn-outline btn-sm">
          My projects
        </Link>
      </div>
      <div className="card">
        <InvitationList />
      </div>
    </>
  );
}
