import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client.js";
import { Confirm, ErrorBox, notify } from "../common/UI.jsx";
import { platforms, timezone } from "../../utils/display.js";
export function PublishingForm({ post, eligible, onConflict }) {
  const [selected, set] = useState([]),
    [when, setWhen] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState(null);
  async function publish() {
    const mode = confirm;
    setConfirm("");
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const body = { revision: post.revision, platforms: selected };
      if (mode === "schedule") {
        const date = new Date(when);
        if (!(date > Date.now()))
          throw new Error("Choose a future local date and time.");
        body.scheduledAt = date.toISOString();
      }
      const data = await api("/posts/" + post.id + "/" + mode, {
        method: "POST",
        body,
      });
      setResult(data);
      notify("Mock publishing request accepted");
    } catch (err) {
      setError(err.message);
      if (err.status === 409) onConflict();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card form">
      <div className="section-title">
        <h2>Mock publishing</h2>
      </div>
      <small>
        {eligible
          ? "Only simulated deliveries; no social accounts are connected."
          : "Requires saved, validated content with explicit approval for this revision."}
      </small>
      <fieldset disabled={!eligible || busy}>
        <legend>Platforms</legend>
        <div className="actions">
          {platforms.map((k) => (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={selected.includes(k)}
                onChange={(e) =>
                  set(
                    e.target.checked
                      ? [...selected, k]
                      : selected.filter((s) => s !== k),
                  )
                }
              />
              {k}
            </label>
          ))}
        </div>
        <label>
          Schedule in {timezone}
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </label>
        <div className="actions">
          <button
            className="primary"
            disabled={!selected.length}
            onClick={() => setConfirm("publish")}
          >
            Publish now
          </button>
          <button
            disabled={!selected.length || !(new Date(when) > Date.now())}
            onClick={() => setConfirm("schedule")}
          >
            Schedule post
          </button>
        </div>
      </fieldset>
      {confirm && (
        <Confirm
          message={
            "Confirm MOCK " +
            confirm +
            " of approved revision " +
            post.revision +
            " to " +
            selected.join(" and ") +
            (confirm === "schedule"
              ? " at " + when + " (" + timezone + ")"
              : " now") +
            "?"
          }
          onConfirm={publish}
          onCancel={() => setConfirm("")}
        />
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {result && (
        <div className="notice">
          Accepted, not necessarily published.{" "}
          {result.dispatchPending &&
            "Dispatch is pending; the worker will reconcile it."}{" "}
          {result.jobs.map((j) => (
            <Link key={j.id} to={"/jobs/" + j.id}>
              View {j.platform} job →{" "}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
