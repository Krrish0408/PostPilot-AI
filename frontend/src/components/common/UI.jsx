import { useEffect, useRef, useState } from "react";
import { AlertCircle, Inbox, CircleCheck } from "lucide-react";
import { titleCase } from "../../utils/display.js";

export function Badge({ value }) {
  return (
    <span className={"badge status-" + value}>
      <i />
      {titleCase(value)}
    </span>
  );
}
export function Empty({ children }) {
  return (
    <div className="empty">
      <Inbox size={25} />
      <p>{children}</p>
    </div>
  );
}
export function ErrorBox({ children, retry }) {
  return (
    <div className="error" role="alert">
      <AlertCircle size={16} />
      <span>{children}</span>
      {retry && <button onClick={retry}>Retry</button>}
    </div>
  );
}
export function Resource({ resource, children }) {
  return (
    <>
      {resource.error && (
        <ErrorBox retry={resource.reload}>{resource.error}</ErrorBox>
      )}
      {resource.data != null
        ? children(resource.data)
        : !resource.error && (
            <div className="skeleton" role="status" aria-label="Loading" />
          )}
    </>
  );
}
export function Confirm({ message, onCancel, onConfirm }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={onCancel}>
      <h2>Confirm action</h2>
      <p>{message}</p>
      <div className="actions">
        <button autoFocus onClick={onCancel}>
          Cancel
        </button>
        <button className="primary" onClick={onConfirm}>
          Confirm
        </button>
      </div>
    </dialog>
  );
}
export function notify(message) {
  window.dispatchEvent(new CustomEvent("pilot-notice", { detail: message }));
}
export function Toasts() {
  const [message, set] = useState("");
  useEffect(() => {
    let timer;
    const receive = (e) => {
      set(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => set(""), 4500);
    };
    window.addEventListener("pilot-notice", receive);
    return () => {
      window.removeEventListener("pilot-notice", receive);
      clearTimeout(timer);
    };
  }, []);
  return (
    <div role="status" className="toast-area">
      {message && (
        <div>
          <CircleCheck size={18} />
          {message}
        </div>
      )}
    </div>
  );
}
