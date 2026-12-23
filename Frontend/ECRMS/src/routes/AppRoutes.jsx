
import { Routes, Route, Navigate } from "react-router-dom";

import Register from "../pages/Register";
import Login from "../pages/Login";

import DashboardLayout from "../components/DashboardLayout";
import ProtectedRoute from "../components/ProtectedRoute";
import { RoleProvider } from "../context/RoleContext";
import CommonDashboard from "../pages/dashboards/CommonDashboard";
import UserManagement from "../pages/UserManagement";
import RoleManagement from "../pages/RoleManagement";
import ProjectManagement from "../pages/ProjectManagement";
import AdminChangeRequestManagement from "../pages/AdminChangeRequestManagement";
import MyProjects from "../pages/MyProjects";
import DeveloperChangeRequests from "../pages/DeveloperChangeRequests";
import ReviewerPendingReviews from "../pages/ReviewerPendingReviews";
import ReviewerApprovedRequests from "../pages/ReviewerApprovedRequests";
import ApproverPendingRequests from "../pages/ApproverPendingRequests";
import ReleaseManagerDeployment from "../pages/ReleaseManagerDeployment";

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
                    }>
                    <Route
                        path="/"
                        element={<CommonDashboard />}
                    />
                    <Route path="/users" element={<UserManagement />} />
                    <Route path="/roles" element={<RoleManagement />} />
                    <Route path="/projects" element={<ProjectManagement />} />
                    <Route path="/change-requests" element={<AdminChangeRequestManagement />} />
                    <Route path="/my-projects" element={<MyProjects />} />
                    <Route path="/developer/change-requests" element={<DeveloperChangeRequests />} />
                    <Route path="/reviewer/pending-reviews" element={<ReviewerPendingReviews />} />
                    <Route path="/reviewer/approved-requests" element={<ReviewerApprovedRequests/>}/>
                    <Route  path="/approver/pending-requests" element={<ApproverPendingRequests/>}/>
                    <Route path="/release-manager/deployments" element={<ReleaseManagerDeployment/>}/>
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
