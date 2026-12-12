import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import Layout from "./components/layout/Layout.jsx";
import AuthGate from "./components/layout/AuthGate.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import { Businesses, BusinessDetail } from "./pages/Businesses.jsx";
import CreatePost from "./pages/CreatePost.jsx";
import Posts from "./pages/Posts.jsx";
import PostDetail from "./pages/PostDetail.jsx";
import { Jobs, JobDetail } from "./pages/Jobs.jsx";
import Calendar from "./pages/Calendar.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Routes>
      <Route element={<AuthGate>{logout => <Layout onLogout={logout} />}</AuthGate>}>
        <Route index element={<Dashboard />} />
        <Route path="businesses" element={<Businesses />} />
        <Route path="businesses/:id" element={<BusinessDetail />} />
        <Route path="posts/new" element={<CreatePost />} />
        <Route path="posts" element={<Posts />} />
        <Route path="posts/:id" element={<PostDetail />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/:id" element={<JobDetail />} />
        <Route path="calendar" element={<Calendar />} />
        <Route
          path="*"
          element={
            <>
              <h1>Page not found</h1>
              <Link to="/">Return to overview</Link>
            </>
          }
        />
      </Route>
    </Routes>
  </BrowserRouter>,
);
