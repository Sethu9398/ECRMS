
import { Routes, Route, Navigate } from "react-router-dom";

import Register from "../pages/Register";
import Login from "../pages/Login";

import DashboardLayout from "../components/DashboardLayout";
import ProtectedRoute from "../components/ProtectedRoute";
import RoleBasedDashboard from "../components/RoleBasedDashboard";
import { RoleProvider } from "../context/RoleContext";

function AppRoutes() {
    return (
        <Routes>

            {/* Public Routes */}
            <Route path="/register" element={<Register />} />
            <Route path="/login" element={<Login />} />

            {/* Protected Routes */}
            <Route element={<ProtectedRoute />}>
                <Route
                    element={
                        <RoleProvider>
                            <DashboardLayout />
                        </RoleProvider>
                    }
                >
                    <Route
                        path="/"
                        element={<RoleBasedDashboard />}
                    />

                    {/* Future protected pages */}
                </Route>
            </Route>

            {/* Unauthorized */}
            <Route
                path="/unauthorized"
                element={<h2>Unauthorized Access</h2>}
            />

            {/* Default Route */}
            <Route
                path="*"
                element={<Navigate to="/register" replace />}
            />

        </Routes>
    );
}

export default AppRoutes;
