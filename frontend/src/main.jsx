import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./AuthContext";
import { GuestRoute, Layout, ProtectedRoute } from "./components/common";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Profile from "./pages/Profile";
import Dashboard from "./pages/Dashboard";
import ProjectBoard from "./pages/ProjectBoard";
import Tags from "./pages/Tags";
import Tasks from "./pages/Tasks";
import Projects from "./pages/Projects";
import Invitations from "./pages/Invitations";
import "./styles.css";

function NotFound() {
  return (
    <div className="empty-state">
      <div className="empty-icon">🧭</div>
      <h2>404 — Page not found</h2>
      <Link to="/">Go home</Link>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            {/* Guests: landing page + auth only. There is no public content. */}
            <Route index element={<Home />} />
            <Route element={<GuestRoute />}>
              <Route path="login" element={<Login />} />
              <Route path="signup" element={<Signup />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/:projectId" element={<ProjectBoard />} />
              <Route path="tasks" element={<Tasks />} />
              <Route path="invitations" element={<Invitations />} />
              <Route path="my-projects" element={<Navigate to="/dashboard" replace />} />
              <Route path="profile" element={<Profile />} />
              <Route path="tags" element={<Tags />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
