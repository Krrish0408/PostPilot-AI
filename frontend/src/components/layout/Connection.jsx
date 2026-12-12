import { useState } from "react";
import { useResource } from "../../hooks/useResource.js";

// Liveness is independent of the database and Redis. Probe dependencies on demand.
export default function Connection() {
  const health = useResource("/health", 30000);
  const [open, setOpen] = useState(false);
  const ready = useResource(open ? "/ready" : null, 15000);
  const online = !health.error && health.data?.status === "ok";
  return (
    <details
      className={"connection " + (online ? "online" : "")}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <i />
        {health.error
          ? "API offline"
          : online
            ? "API connected"
            : "Checking API"}
      </summary>
      <div className="connection-detail">
        <b>Backend readiness</b>
        <p>
          {ready.error
            ? "One or more dependencies are unavailable."
            : ready.data?.status === "ready"
              ? "PostgreSQL and Redis are ready."
              : "Checking dependencies…"}
        </p>
        <button
          onClick={() => {
            ready.reload();
            health.reload();
          }}
        >
          Check again
        </button>
      </div>
    </details>
  );
}
