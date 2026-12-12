import { Link } from "react-router-dom";
import {
  Layers,
  CalendarDays,
  CircleCheck,
  CircleAlert,
  RefreshCw,
  Plus,
  ArrowUpRight,
  Send,
  Activity,
  Clock3,
} from "lucide-react";
import { useResource } from "../hooks/useResource.js";
import { Badge, Empty, Resource } from "../components/common/UI.jsx";
import StatCard from "../components/dashboard/StatCard.jsx";
import { statuses, titleCase, localTime } from "../utils/display.js";

const colors = ["#c4b8fa", "#9b82ed", "#6652cc", "#29866f", "#d36068"];
export default function Dashboard() {
  const stats = useResource("/dashboard/stats", 15000);
  const jobs = useResource("/jobs?limit=6", 15000);
  return (
    <>
      <div className="pagehead">
        <div>
          <div className="eyebrow">
            <i />{" "}
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </div>
          <h1>Workspace overview</h1>
        </div>
        <button
          onClick={() => {
            stats.reload();
            jobs.reload();
          }}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>
      <section className="hero">
        <div>
          <h2>Content studio</h2>
          <p>Generate drafts from your verified business facts.</p>
          <div className="actions">
            <Link className="button light" to="/posts/new">
              <Plus size={16} />
              Create post
            </Link>
            <Link className="hero-link" to="/businesses">
              Manage businesses <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        <div className="orbit" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} style={{ "--n": i }} />
          ))}
          <span>
            <Send size={52} strokeWidth={1.3} />
          </span>
        </div>
      </section>
      <Resource resource={stats}>
        {(s) => {
          const counts = statuses.map((key) => s[key.toLowerCase() + "Jobs"]);
          const total = counts.reduce((a, b) => a + b, 0);
          let offset = 0;
          const gradient = counts
            .map((n, i) => {
              const start = offset;
              offset += (n / (total || 1)) * 100;
              return colors[i] + " " + start + "% " + offset + "%";
            })
            .join(",");
          return (
            <>
              <div className="stats">
                {[
                  [Layers, "Total posts", s.totalPosts, "purple"],
                  [
                    CalendarDays,
                    "Scheduled posts",
                    s.distinctScheduledPosts,
                    "blue",
                  ],
                  [
                    CircleCheck,
                    "Published posts",
                    s.distinctPublishedPosts,
                    "mint",
                  ],
                  [CircleAlert, "Failed jobs", s.failedJobs, "peach"],
                ].map(([icon, label, value, tone]) => (
                  <StatCard key={label} {...{ icon, label, value, tone }} />
                ))}
              </div>
              <div className="overview-grid">
                <section className="card">
                  <div className="section-title">
                    <span className="mini-icon">
                      <Activity size={17} />
                    </span>
                    <h2>Publishing distribution</h2>
                  </div>
                  <div className="distribution">
                    <div
                      className="donut"
                      style={{
                        background: total
                          ? "conic-gradient(" + gradient + ")"
                          : undefined,
                      }}
                    >
                      <div>
                        <strong>{total}</strong>
                        <small>Total jobs</small>
                      </div>
                    </div>
                    <ul className="legend">
                      {statuses.map((k, i) => (
                        <li key={k}>
                          <i style={{ background: colors[i] }} />
                          {titleCase(k)}
                          <b>{counts[i]}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
                <section className="card">
                  <div className="section-title">
                    <span className="mini-icon">
                      <Layers size={17} />
                    </span>
                    <h2>Review pipeline</h2>
                  </div>
                  {["DRAFT", "APPROVED", "REJECTED"].map((k) => (
                    <Link
                      className="pipeline"
                      key={k}
                      to={"/posts?approvalStatus=" + k}
                    >
                      <Badge value={k} />
                      <strong>{s[k.toLowerCase() + "Posts"]}</strong>
                      <ArrowUpRight size={14} />
                    </Link>
                  ))}
                </section>
              </div>
            </>
          );
        }}
      </Resource>
      <section className="card">
        <div className="section-title">
          <span className="mini-icon">
            <Clock3 size={17} />
          </span>
          <h2>Recent publishing activity</h2>
          <Link className="right" to="/jobs">
            View jobs →
          </Link>
        </div>
        <Resource resource={jobs}>
          {(rows) =>
            rows.length ? (
              rows.map((j) => (
                <Link className="row" key={j.id} to={"/jobs/" + j.id}>
                  <strong>{j.post.topic}</strong>
                  <small>
                    {titleCase(j.platform)} · {localTime(j.createdAt)}
                  </small>
                  <Badge value={j.status} />
                </Link>
              ))
            ) : (
              <Empty>
                No publishing jobs yet. Approved posts can be sent to mock
                publishing.
              </Empty>
            )
          }
        </Resource>
      </section>
    </>
  );
}
