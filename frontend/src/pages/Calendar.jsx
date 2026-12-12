import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "../api/client.js";
import { useResource } from "../hooks/useResource.js";
import { Badge, Resource } from "../components/common/UI.jsx";
import { timezone } from "../utils/display.js";

async function agenda(path, options) {
  const jobs = new Map();
  for (let offset = 0; ; offset += 100) {
    const rows = await api(path + "?limit=100&offset=" + offset, options);
    for (const j of rows) if (j.scheduledAt) jobs.set(j.id, j);
    if (rows.length < 100) break;
  }
  return [...jobs.values()].sort(
    (a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt),
  );
}
function shift(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}
export default function Calendar() {
  const today = new Date(),
    [week, setWeek] = useState(0);
  const start = shift(today, -((today.getDay() + 6) % 7) + 7 * week);
  const jobs = useResource("/jobs", 30000, agenda);
  return (
    <>
      <div className="pagehead">
        <h1>Content calendar</h1>
        <button onClick={() => setWeek(0)}>Today</button>
      </div>
      <section className="card">
        <div className="section-title">
          <h2>
            Week of{" "}
            {start.toLocaleDateString(undefined, {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </h2>
          <button aria-label="Previous week" onClick={() => setWeek(week - 1)}>
            <ChevronLeft size={15} />
          </button>
          <button aria-label="Next week" onClick={() => setWeek(week + 1)}>
            <ChevronRight size={15} />
          </button>
        </div>
        <small>Scheduled mock deliveries · {timezone}</small>
        <Resource resource={jobs}>
          {(rows) =>
            Array.from({ length: 7 }, (_, i) => {
              const d = shift(start, i);
              const events = rows.filter(
                (j) =>
                  new Date(j.scheduledAt).toDateString() === d.toDateString(),
              );
              return (
                <div className="agenda" key={i}>
                  <b>
                    {d.toLocaleDateString(undefined, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </b>
                  <div>
                    {events.length ? (
                      events.map((j) => (
                        <Link className="row" key={j.id} to={"/jobs/" + j.id}>
                          <strong>{j.post?.topic}</strong>
                          {new Date(j.scheduledAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          · {j.platform}
                          <Badge value={j.status} />
                        </Link>
                      ))
                    ) : (
                      <small>No deliveries</small>
                    )}
                  </div>
                </div>
              );
            })
          }
        </Resource>
      </section>
    </>
  );
}
