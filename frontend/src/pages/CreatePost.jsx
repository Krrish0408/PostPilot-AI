import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { api } from "../api/client.js";
import { useResource } from "../hooks/useResource.js";
import { Resource, Empty, ErrorBox, notify } from "../components/common/UI.jsx";
export default function CreatePost() {
  const list = useResource("/businesses"),
    navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function generate(e) {
    e.preventDefault();
    const body = Object.fromEntries(
      [...new FormData(e.currentTarget)]
        .map(([k, v]) => [k, v.trim()])
        .filter(([, v]) => v),
    );
    if (!body.topic) {
      setError("Enter a content topic.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const post = await api("/posts/generate", { method: "POST", body });
      notify("Draft generated");
      navigate("/posts/" + post.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Create post</h1>
      <Resource resource={list}>
        {(items) =>
          items.length ? (
            <form onSubmit={generate} className="card form">
              <h2>Generation brief</h2>
              <fieldset disabled={busy}>
                <label>
                  Business
                  <select
                    name="businessId"
                    defaultValue={params.get("businessId") || items[0].id}
                  >
                    {items.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Content topic
                  <textarea
                    required
                    name="topic"
                    maxLength={500}
                    placeholder="What should this post be about?"
                  />
                </label>
                <label>
                  Target audience
                  <input
                    name="targetAudience"
                    maxLength={500}
                    placeholder="Use business profile"
                  />
                </label>
                <label>
                  Preferred tone
                  <input
                    list="tones"
                    name="preferredTone"
                    maxLength={200}
                    placeholder="Use business profile"
                  />
                </label>
                <datalist id="tones">
                  <option>Professional</option>
                  <option>Friendly</option>
                  <option>Playful</option>
                </datalist>
                <label>
                  Target platform
                  <select name="targetPlatform">
                    <option value="">No preference</option>
                    <option>FACEBOOK</option>
                    <option>INSTAGRAM</option>
                  </select>
                </label>
                <button className="primary">
                  <Sparkles size={16} />
                  {busy ? "Generating and validating…" : "Generate draft"}
                </button>
              </fieldset>
              {error && (
                <ErrorBox>
                  {error} Check the hosted provider settings on the backend
                  before retrying.
                </ErrorBox>
              )}
            </form>
          ) : (
            <Empty>
              <Link to="/businesses">Create a business profile first</Link>
            </Empty>
          )
        }
      </Resource>
    </>
  );
}
