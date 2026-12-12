import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api/client.js";
import { useResource } from "../hooks/useResource.js";
import {
  Badge,
  Confirm,
  Empty,
  ErrorBox,
  Resource,
  notify,
} from "../components/common/UI.jsx";
import {
  Findings,
  Preview,
  ReviewActions,
} from "../components/posts/Review.jsx";
import { PublishingForm } from "../components/posts/PublishingForm.jsx";
import { localTime } from "../utils/display.js";

function Editor({ post, history, refresh }) {
  const [caption, setCaption] = useState(post.caption),
    [tags, setTags] = useState(post.hashtags.join(" ")),
    [cta, setCta] = useState(post.cta || "");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false),
    [confirm, setConfirm] = useState(null);
  const content = {
    caption,
    hashtags: tags.trim() ? tags.trim().split(/\s+/) : [],
    cta,
  };
  const changes = {};
  if (caption !== post.caption) changes.caption = caption;
  if (JSON.stringify(content.hashtags) !== JSON.stringify(post.hashtags))
    changes.hashtags = content.hashtags;
  if (cta !== (post.cta || "")) changes.cta = cta;
  const dirty = Object.keys(changes).length > 0;
  const disabled = busy || dirty || conflict;
  const eligible =
    !disabled &&
    post.approvalStatus === "APPROVED" &&
    post.validationStatus === "PASSED" &&
    !history.error &&
    history.data?.some(
      (h) =>
        h.action === "APPROVED" &&
        h.revision === post.revision &&
        h.snapshot?.caption === post.caption &&
        h.snapshot?.cta === post.cta &&
        JSON.stringify(h.snapshot?.hashtags) === JSON.stringify(post.hashtags),
    );
  async function mutate(action, extra = {}) {
    setBusy(true);
    setError("");
    try {
      await api("/posts/" + post.id + (action === "edit" ? "" : "/" + action), {
        method: action === "edit" ? "PATCH" : "POST",
        body: { revision: post.revision, ...extra },
      });
      await refresh();
      notify("Post updated");
    } catch (err) {
      setError(err.message);
      if (err.status === 409) setConflict(true);
    } finally {
      setBusy(false);
    }
  }
  function ask(message, run) {
    setConfirm({ message, run });
  }
  function save(e) {
    e.preventDefault();
    if (post.approvalStatus === "APPROVED")
      ask(
        "Saving changes creates a draft revision and invalidates this approval.",
        () => mutate("edit", changes),
      );
    else mutate("edit", changes);
  }
  return (
    <>
      <Link to="/posts">← All posts</Link>
      <div className="pagehead">
        <h1>{post.topic}</h1>
        <div className="actions">
          <Badge value={post.approvalStatus} />
          <small>Revision {post.revision}</small>
        </div>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {conflict && (
        <div className="notice">
          Refresh the saved revision before continuing. Your edits have not been
          overwritten.{" "}
          <button
            onClick={() =>
              ask(
                "Load the current saved revision and discard local edits?",
                refresh,
              )
            }
          >
            Refresh revision
          </button>
        </div>
      )}
      <div className="detail-grid">
        <div>
          <form className="card form" onSubmit={save}>
            <div className="section-title">
              <h2>Post editor</h2>
              <small>{dirty ? "Unsaved changes" : "Saved"}</small>
            </div>
            <fieldset disabled={busy}>
              <label>
                Caption
                <textarea
                  required
                  rows="5"
                  maxLength={2200}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </label>
              <label>
                Hashtags
                <input
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="#Design #Studio"
                />
              </label>
              <label>
                Call to action
                <input
                  required={Boolean(post.cta)}
                  maxLength={300}
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                />
              </label>
              <small>
                Saving or regenerating creates a new draft revision and requires
                fresh approval.
              </small>
              <div className="actions">
                <button className="primary" disabled={!dirty || conflict}>
                  Save changes
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    ask(
                      "Generate a new draft revision? Previous approval will not apply.",
                      () => mutate("regenerate"),
                    )
                  }
                >
                  Regenerate
                </button>
              </div>
            </fieldset>
          </form>
          <Findings post={post} />
          <button disabled={disabled} onClick={() => mutate("validate")}>
            {busy ? "Working…" : "Revalidate saved content"}
          </button>
          <ReviewActions
            post={post}
            disabled={disabled}
            decision={(action, comments) =>
              ask(
                "Confirm " + action + " for revision " + post.revision + "?",
                () => mutate(action, { comments }),
              )
            }
          />
        </div>
        <div>
          <Preview content={content} />
          <PublishingForm
            post={post}
            eligible={eligible}
            onConflict={() => setConflict(true)}
          />
        </div>
      </div>
      <section className="card">
        <h2>Approval history</h2>
        <Resource resource={history}>
          {(items) =>
            items.length ? (
              items.map((h) => (
                <article className="timeline" key={h.id}>
                  <b>
                    {h.action} · Revision {h.revision}
                  </b>
                  <small>{localTime(h.createdAt)}</small>
                  {h.comments && <p>{h.comments}</p>}
                  <details>
                    <summary>Content snapshot</summary>
                    <pre>{JSON.stringify(h.snapshot, null, 2)}</pre>
                  </details>
                </article>
              ))
            ) : (
              <Empty>No history recorded.</Empty>
            )
          }
        </Resource>
      </section>
      {confirm && (
        <Confirm
          message={confirm.message}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            Promise.resolve(confirm.run()).catch((err) =>
              setError(err.message),
            );
          }}
        />
      )}
    </>
  );
}
export default function PostDetail() {
  const { id } = useParams(),
    path = "/posts/" + id;
  const data = useResource(path),
    history = useResource(path + "/history");
  const [updated, setUpdated] = useState(null),
    [version, setVersion] = useState(0);
  async function refresh() {
    const fresh = await api(path);
    setUpdated(fresh);
    setVersion((v) => v + 1);
    history.reload();
  }
  return (
    <Resource resource={data}>
      {(initial) => (
        <Editor
          key={id + ":" + version}
          post={updated || initial}
          history={history}
          refresh={refresh}
        />
      )}
    </Resource>
  );
}
