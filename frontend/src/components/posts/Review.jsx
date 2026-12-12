import { useState } from "react";
import { Camera, MessageCircle, Heart } from "lucide-react";
import { Badge } from "../common/UI.jsx";
export function Findings({ post }) {
  return (
    <section className="card">
      <div className="section-title">
        <h2>Claim validation</h2>
        <Badge value={post.validationStatus} />
      </div>
      {post.validationFindings?.length ? (
        post.validationFindings.map((f, i) => (
          <article className="finding" key={i}>
            <small>{f.severity}</small>
            <b>{f.claim}</b>
            <p>{f.reason}</p>
            <p>Suggested correction: {f.suggestedCorrection}</p>
          </article>
        ))
      ) : (
        <p>
          {post.validationStatus === "PASSED"
            ? "No unsupported claims flagged."
            : "No findings recorded."}
        </p>
      )}
    </section>
  );
}
export function Preview({ content, name }) {
  const [platform, set] = useState("Facebook");
  return (
    <section className="card">
      <div className="section-title">
        <h2>Content preview</h2>
        <select
          aria-label="Preview platform"
          value={platform}
          onChange={(e) => set(e.target.value)}
        >
          <option>Facebook</option>
          <option>Instagram</option>
        </select>
      </div>
      <div className={"preview " + platform}>
        <div className="actions">
          <span className="avatar">
            {platform === "Instagram" ? <Camera size={17} /> : <b>f</b>}
          </span>
          <b>{name || "Business post"}</b>
        </div>
        <p className="copy">{content.caption}</p>
        <p className="tags">{content.hashtags.join(" ")}</p>
        <strong>{content.cta}</strong>
        <div className="actions muted" aria-hidden="true">
          <Heart size={16} />
          <MessageCircle size={16} />
        </div>
      </div>
    </section>
  );
}
export function ReviewActions({ post, disabled, decision }) {
  const [comments, set] = useState("");
  const draft = post.approvalStatus === "DRAFT" && !disabled;
  return (
    <section className="card form">
      <h2>Human review</h2>
      <label>
        Review comments <small>Required for rejection</small>
        <textarea
          maxLength={1000}
          value={comments}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="actions">
        <button
          className="primary"
          disabled={!draft || post.validationStatus !== "PASSED"}
          onClick={() => decision("approve", comments)}
        >
          Approve revision
        </button>
        <button
          disabled={!draft || !comments.trim()}
          onClick={() => decision("reject", comments)}
        >
          Reject revision
        </button>
      </div>
      {!draft || post.validationStatus !== "PASSED" ? (
        <small>Approval requires a saved draft with passed validation.</small>
      ) : null}
    </section>
  );
}
