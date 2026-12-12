import { useState } from "react";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import {
  Send,
  LayoutDashboard,
  Files,
  Building2,
  CalendarDays,
  RadioTower,
  SquarePen,
  Menu,
  X,
  PanelLeft,
  ChevronRight,
  FlaskConical,
} from "lucide-react";
import Connection from "./Connection.jsx";
import { Toasts } from "../common/UI.jsx";

const links = [
  ["/", "Overview", LayoutDashboard],
  ["/posts/new", "Create post", SquarePen],
  ["/posts", "All posts", Files],
  ["/businesses", "Businesses", Building2],
  ["/jobs", "Publishing jobs", RadioTower],
  ["/calendar", "Calendar", CalendarDays],
];
function Sidebar({ open, onClose }) {
  return (
    <aside className={"sidebar " + (open ? "opened" : "")}>
      <Link className="brand" to="/" onClick={onClose}>
        <span className="logo">
          <Send size={21} />
        </span>
        PostPilot<span className="ai">AI</span>
      </Link>
      <button
        className="mobile close"
        aria-label="Close navigation"
        onClick={onClose}
      >
        <X />
      </button>
      <nav id="main-navigation" aria-label="Main navigation">
        {links.map(([path, label, Icon], i) => (
          <div key={path}>
            {(i === 0 || i === 4) && (
              <small className="nav-label">
                {i === 0 ? "Workspace" : "Publishing"}
              </small>
            )}
            <NavLink end to={path} onClick={onClose}>
              <Icon size={18} />
              {label}
            </NavLink>
          </div>
        ))}
      </nav>
      <div className="mode">
        <FlaskConical size={19} />
        <div>
          <strong>Mock publishing</strong>
          <small>No live accounts connected</small>
        </div>
      </div>
    </aside>
  );
}

function Header({ open, title, onOpen, onLogout }) {
  return (
    <header>
      <button
        className="mobile"
        onClick={onOpen}
        aria-expanded={open}
        aria-controls="main-navigation"
        aria-label="Open navigation"
      >
        <Menu />
      </button>
      <PanelLeft size={17} className="desktop" />
      <span>Workspace</span>
      <ChevronRight size={14} />
      <b>{title}</b>
      <Connection />
      <button onClick={onLogout}>Sign out</button>
    </header>
  );
}

export default function Layout({ onLogout }) {
  const [open, set] = useState(false);
  const { pathname } = useLocation();
  const title =
    links.find(([path]) => path === pathname)?.[1] ||
    (pathname.startsWith("/posts/")
      ? "Post detail"
      : pathname.startsWith("/jobs/")
        ? "Job detail"
        : "Business profile");
  return (
    <div className="shell">
      <Sidebar open={open} onClose={() => set(false)} />
      {open && (
        <button
          className="backdrop"
          aria-label="Dismiss navigation"
          onClick={() => set(false)}
        />
      )}
      <div className="workspace">
        <Header open={open} title={title} onOpen={() => set(true)} onLogout={onLogout} />
        <main key={pathname}>
          <Outlet />
        </main>
      </div>
      <Toasts />
    </div>
  );
}
