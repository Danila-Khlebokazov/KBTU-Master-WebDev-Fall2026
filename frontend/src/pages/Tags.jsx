import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { Alert, ErrorBox, SearchInput, Spinner, TagChip } from "../components/common";
import { useAction, useApi, useUrlState } from "../hooks";
import { tagsService } from "../services";

function TagRow({ tag, canEdit, onSaved, onDeleted }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: tag.name, color: tag.color });
  const { pending, error, run } = useAction();

  const save = async (e) => {
    e.preventDefault();
    const saved = await run(() => tagsService.replace(tag.id, form));
    if (saved) {
      onSaved(saved);
      setEditing(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete tag "${tag.name}"? It will be removed from all tasks.`)) return;
    if (await run(() => tagsService.remove(tag.id))) onDeleted(tag.id);
  };

  return (
    <li className="tag-row">
      {editing ? (
        <form className="row" onSubmit={save}>
          <input required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
          <button className="btn btn-sm" disabled={pending}>
            {pending ? "Saving..." : "Save"}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="row">
          <TagChip tag={tag} />
          <Link className="small" to={`/tasks?tag_id=${tag.id}`}>
            tasks →
          </Link>
          <span className="spacer" />
          {canEdit ? (
            <>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
                Edit
              </button>
              <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={remove}>
                Delete
              </button>
            </>
          ) : (
            <span className="small muted">{tag.created_by_id ? "created by another user" : "built-in"}</span>
          )}
        </div>
      )}
      <Alert>{error}</Alert>
    </li>
  );
}

export default function Tags() {
  const { user } = useAuth();
  const [query, setQuery] = useUrlState({ q: "", mine: "" });
  const { data, setData, loading, error, reload } = useApi(
    () => tagsService.list({ q: query.q, mine: query.mine, sort: "name" }),
    [query.q, query.mine],
  );
  const tags = data?.items;
  const setTags = (items) => setData({ items, total: items.length });
  const [form, setForm] = useState({ name: "", color: "#3b82f6" });
  const action = useAction();

  const create = async (e) => {
    e.preventDefault();
    const created = await action.run(() => tagsService.create({ ...form, name: form.name.trim() }));
    if (created) {
      setTags([...(tags ?? []), created].sort((a, b) => a.name.localeCompare(b.name)));
      setForm({ ...form, name: "" });
    }
  };

  return (
    <>
      <h1>Tags</h1>
      <p className="muted">
        Tags are shared by everyone and can be attached to any task. You can edit or delete only the tags you created.
      </p>
      <section className="card">
        <form className="row" onSubmit={create}>
          <input placeholder="New tag name" required maxLength={50} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
          <button className="btn" disabled={action.pending}>
            {action.pending ? "Adding..." : "Add tag"}
          </button>
        </form>
        <Alert>{action.error}</Alert>
      </section>
      <div className="toolbar">
        <SearchInput value={query.q} placeholder="Search tags" onSearch={(q) => setQuery({ q })} />
        <label className="inline checkbox">
          <input type="checkbox" checked={query.mine === "true"} onChange={(e) => setQuery({ mine: e.target.checked ? "true" : "" })} />
          Only mine
        </label>
      </div>
      {loading && <Spinner />}
      <ErrorBox error={error} onRetry={reload} />
      {tags && tags.length === 0 && <p className="muted">No tags found.</p>}
      {tags && tags.length > 0 && (
        <ul className="tag-list card">
          {tags.map((tag) => (
            <TagRow
              key={tag.id}
              tag={tag}
              canEdit={tag.created_by_id === user.id}
              onSaved={(saved) => setTags(tags.map((t) => (t.id === saved.id ? saved : t)))}
              onDeleted={(id) => setTags(tags.filter((t) => t.id !== id))}
            />
          ))}
        </ul>
      )}
    </>
  );
}
