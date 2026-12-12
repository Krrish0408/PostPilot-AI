import { useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { Plus, Building2 } from "lucide-react";
import { api } from "../api/client.js";
import { Resource, ErrorBox, Empty, notify } from "../components/common/UI.jsx";
import { useResource } from "../hooks/useResource.js";

const fields = [
  ["name", "Business name", 160],
  ["description", "Description", 2000],
  ["industry", "Industry", 160],
  ["targetAudience", "Target audience", 500],
  ["preferredTone", "Preferred tone", 200],
];
export function BusinessForm() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const navigate = useNavigate();
  async function save(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    data.verifiedFacts = data.verifiedFacts
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      fields.some(([key]) => !data[key].trim()) ||
      data.verifiedFacts.length > 50 ||
      data.verifiedFacts.some((s) => s.length > 500)
    ) {
      setError(
        "Complete every profile field. Use at most 50 facts of up to 500 characters each.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const business = await api("/businesses", { method: "POST", body: data });
      notify("Business profile saved");
      navigate("/businesses/" + business.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card form" onSubmit={save}>
      <h2>New business profile</h2>
      {fields.map(([key, label, max]) => (
        <label key={key}>
          {label}
          <input required name={key} maxLength={max} />
        </label>
      ))}
      <label>
        Verified business facts
        <textarea name="verifiedFacts" placeholder="One fact per line" />
      </label>
      <small>
        These facts help flag unsupported claims in generated content.
      </small>
      {error && <ErrorBox>{error}</ErrorBox>}
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : "Save business"}
      </button>
    </form>
  );
}
export function Businesses() {
  const list = useResource("/businesses");
  const [adding, set] = useState(false);
  return (
    <>
      <div className="pagehead">
        <h1>Businesses</h1>
        <button onClick={() => set(!adding)}>
          <Plus size={16} />
          {adding ? "Close form" : "New business"}
        </button>
      </div>
      {adding && <BusinessForm />}
      <Resource resource={list}>
        {(items) =>
          items.length ? (
            <div className="tiles">
              {items.map((b) => (
                <Link
                  key={b.id}
                  className="card business"
                  to={"/businesses/" + b.id}
                >
                  <Building2 />
                  <h2>{b.name}</h2>
                  <small>{b.industry}</small>
                  <p>{b.description}</p>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>Create a business profile to start generating posts.</Empty>
          )
        }
      </Resource>
    </>
  );
}
export function BusinessDetail() {
  const { id } = useParams();
  const data = useResource("/businesses/" + id);
  return (
    <Resource resource={data}>
      {(b) => (
        <>
          <div className="pagehead">
            <h1>{b.name}</h1>
            <Link className="button primary" to={"/posts/new?businessId=" + id}>
              Create post
            </Link>
          </div>
          <section className="card">
            {fields.slice(1).map(([key, label]) => (
              <p key={key}>
                <small>{label}</small>
                {b[key]}
              </p>
            ))}
            <h2>Verified facts</h2>
            <ul>
              {Array.isArray(b.verifiedFacts) ? (
                b.verifiedFacts.map((f, i) => <li key={i}>{String(f)}</li>)
              ) : (
                <li>{JSON.stringify(b.verifiedFacts)}</li>
              )}
            </ul>
          </section>
        </>
      )}
    </Resource>
  );
}
