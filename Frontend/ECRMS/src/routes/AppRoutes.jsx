
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Home from "../pages/Home";
import Register from "../pages/Register";
import Login from "../pages/Login";
import DashboardLayout from "../components/DashboardLayout";

function AppRoutes() {
    return (
        <BrowserRouter>
            <Routes>
               
                <Route path="/register" element={<Register/>}/>
                <Route path="/login" element={<Login/>} />
                
            {/* Common Dashboard Layout */}
            <Route element={<DashboardLayout />}>

                <Route path="/" element={<Home />} />

                {/* Add more pages here */}
                {/* <Route path="/projects" element={<Projects />} /> */}
                {/* <Route path="/change-requests" element={<ChangeRequests />} /> */}
                {/* <Route path="/attachments" element={<Attachments />} /> */}

            </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </BrowserRouter>
    );
}

export default AppRoutes;

