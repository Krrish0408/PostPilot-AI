import { Link, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { query } from "../api/client.js";
import { useResource } from "../hooks/useResource.js";
import { Badge, Resource, Empty } from "../components/common/UI.jsx";
import { localTime } from "../utils/display.js";
export default function Posts() {
  const [params, setParams] = useSearchParams();
  const businessId = params.get("businessId") || "",
    approvalStatus = params.get("approvalStatus") || "";
  const posts = useResource(query("/posts", { businessId, approvalStatus })),
    businesses = useResource("/businesses");
  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  return (
    <>
      <div className="pagehead">
        <h1>All posts</h1>
        <Link className="button primary" to="/posts/new">
          <Plus size={16} />
          Create post
        </Link>
      </div>
      <section className="card">
        <div className="filters">
          <Resource resource={businesses}>
            {(items) => (
              <label>
                Business
                <select
                  value={businessId}
                  onChange={(e) => filter("businessId", e.target.value)}
                >
                  <option value="">All businesses</option>
                  {items.map((b) => (
                    <option value={b.id} key={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </Resource>
          <label>
            Approval status
            <select
              value={approvalStatus}
              onChange={(e) => filter("approvalStatus", e.target.value)}
            >
              <option value="">All statuses</option>
              {["DRAFT", "APPROVED", "REJECTED"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        <Resource resource={posts}>
          {(rows) =>
            rows.length ? (
              rows.map((p) => (
                <Link className="post-row" key={p.id} to={"/posts/" + p.id}>
                  <div className="actions">
                    <h2>{p.topic}</h2>
                    <small>Revision {p.revision}</small>
                  </div>
                  <p className="clamp">{p.caption}</p>
                  <div className="actions">
                    <Badge value={p.approvalStatus} />
                    <Badge value={p.validationStatus} />
                    <small>
                      Created {localTime(p.createdAt)} · Updated{" "}
                      {localTime(p.updatedAt)}
                    </small>
                  </div>
                </Link>
              ))
            ) : (
              <Empty>No posts match these filters.</Empty>
            )
          }
        </Resource>
      </section>
    </>
  );
}
