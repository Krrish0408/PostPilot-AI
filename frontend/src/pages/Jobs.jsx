import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useResource } from "../hooks/useResource.js";
import { query } from "../api/client.js";
import { statuses, platforms, localTime, activeJob } from "../utils/display.js";
import { Resource, Badge, Empty } from "../components/common/UI.jsx";

export function Jobs() {
  const [filters, setFilters] = useState({}),
    [offset, setOffset] = useState(0);
  const list = useResource(
    query("/jobs", { ...filters, offset, limit: 15 }),
    10000,
  );
  return (
    <>
      <div className="pagehead">
        <h1>Publishing jobs</h1>
        <span className="pill">Mock delivery</span>
      </div>
      <section className="card">
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            setOffset(0);
            setFilters(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <label>
            Status
            <select name="status">
              <option value="">All statuses</option>
              {statuses.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Platform
            <select name="platform">
              <option value="">All platforms</option>
              {platforms.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Post ID
            <input name="postId" placeholder="Filter by UUID" />
          </label>
          <button>Apply filters</button>
        </form>
        <Resource resource={list}>
          {(rows) => (
            <>
              {rows.length ? (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Post / Job",
                          "Platform",
                          "Status",
                          "Scheduled",
                          "Published",
                          "Attempts",
                          "Mock provider reference",
                          "Last error",
                        ].map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((j) => (
                        <tr key={j.id}>
                          <td>
                            <Link to={"/jobs/" + j.id}>
                              {j.post?.topic || j.postId}
                            </Link>
                            <small>{j.id}</small>
                          </td>
                          <td>
                            {j.platform}
                            <small>Revision {j.approvedRevision}</small>
                          </td>
                          <td>
                            <Badge value={j.status} />
                          </td>
                          <td>{localTime(j.scheduledAt)}</td>
                          <td>{localTime(j.publishedAt)}</td>
                          <td>
                            {j.attemptCount}/{j.maxAttempts}
                          </td>
                          <td>{j.providerReference || "Not issued"}</td>
                          <td>{j.lastError || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty>No jobs on this page.</Empty>
              )}
              <div className="pager">
                <button
                  disabled={!offset}
                  onClick={() => setOffset(offset - 15)}
                >
                  Previous
                </button>
                <small>Page {offset / 15 + 1}</small>
                <button
                  disabled={rows.length < 15}
                  onClick={() => setOffset(offset + 15)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </Resource>
      </section>
    </>
  );
}
export function AttemptTimeline({ attempts }) {
  return (
    <section className="card">
      <h2>Attempt history</h2>
      {attempts.length ? (
        attempts.map((a) => (
          <div className="timeline" key={a.id}>
            <div className="actions">
              <strong>Attempt {a.attemptNumber}</strong>
              <Badge value={a.status} />
            </div>
            <small>
              Started {localTime(a.startedAt)} · Completed{" "}
              {localTime(a.completedAt)}
            </small>
            {a.errorMessage && <p>{a.errorMessage}</p>}
          </div>
        ))
      ) : (
        <Empty>No delivery attempts yet.</Empty>
      )}
    </section>
  );
}
export function JobDetail() {
  const { id } = useParams();
  const job = useResource("/jobs/" + id, 5000, undefined, activeJob);
  return (
    <Resource resource={job}>
      {(j) => (
        <>
          <Link to="/jobs">← Publishing jobs</Link>
          <div className="pagehead">
            <h1>Mock delivery</h1>
            <Badge value={j.status} />
          </div>
          <section className="card">
            <h2>
              {j.platform} · Revision {j.approvedRevision}
            </h2>
            <p>Job ID: {j.id}</p>
            <Link to={"/posts/" + j.postId}>Open associated post →</Link>
            <p>
              Scheduled: {localTime(j.scheduledAt)} · Published:{" "}
              {localTime(j.publishedAt)}
            </p>
            <p>
              Attempts: {j.attemptCount}/{j.maxAttempts}
            </p>
            <p>
              Mock provider reference: {j.providerReference || "Not issued"}
            </p>
            {j.lastError && <p>Last error: {j.lastError}</p>}
          </section>
          <section className="card">
            <h2>Approved content snapshot</h2>
            <p className="copy">{j.approvedSnapshot.caption}</p>
            <p>{j.approvedSnapshot.hashtags.join(" ")}</p>
            <b>{j.approvedSnapshot.cta}</b>
          </section>
          <AttemptTimeline attempts={j.attempts} />
        </>
      )}
    </Resource>
  );
}
