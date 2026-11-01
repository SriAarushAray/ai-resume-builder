import { Outlet } from "react-router-dom";
import { useState, useEffect } from "react";
import Sidebar from "./Sidebar";

function Layout() {
  // Mirror the sidebar collapsed state so main content offset adjusts
  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem("sidebar_collapsed") === "true";
  });

  useEffect(() => {
    const onStorage = () => {
      setCollapsed(localStorage.getItem("sidebar_collapsed") === "true");
    };
    // Poll every 150ms since localStorage events don't fire in same tab
    const interval = setInterval(onStorage, 150);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex min-h-screen bg-navy-900">
      {/* Sidebar — fixed */}
      <Sidebar />

      {/* Main content — offset adjusts with sidebar width */}
      <main
        className="flex-1 min-h-screen transition-all duration-300"
        style={{ marginLeft: collapsed ? "68px" : "260px" }}
      >
        <Outlet />
      </main>
    </div>
  );
}

export default Layout;
