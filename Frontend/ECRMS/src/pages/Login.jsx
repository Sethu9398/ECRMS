
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../services/api";
import "../styles/Login.css";
import connectLogo from "../assets/logo.png";
import { useAuth } from "../context/AuthContext";

function Login() {
    const navigate = useNavigate();
    const { checkAuth } = useAuth();

    const [formData, setFormData] = useState({
        email: "",
        password: "",
    });

    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState({});
    const [success, setSuccess] = useState("");

    // Handle input changes
    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));

        setErrors((prev) => ({
            ...prev,
            [name]: "",
        }));

        setSuccess("");
    };

    // Validate login form
    const validateForm = () => {
        const newErrors = {};

        if (!formData.email.trim()) {
            newErrors.email = "Email address is required.";
        } else if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())
        ) {
            newErrors.email = "Enter a valid email address.";
        }

        if (!formData.password) {
            newErrors.password = "Password is required.";
        }

        setErrors(newErrors);

        return Object.keys(newErrors).length === 0;
    };

    // Login API
    const handleSubmit = async (e) => {
        e.preventDefault();

        setErrors({});
        setSuccess("");

        if (!validateForm()) {
            return;
        }

        try {
            setLoading(true);

            const response = await api.post("/auth/login", {
                email: formData.email.trim(),
                password: formData.password,
            });


            // Login API response
            console.log("Login Response:", response.data);

            // Fetch authenticated user details, including roles
            const loggedInUser = await checkAuth();

            if (!loggedInUser) {
                setErrors({
                    password: "Login succeeded, but session verification failed. Please try again.",
                });
                return;
            }

            // Display complete authenticated user response
            console.log("Authenticated User:", loggedInUser);
            console.log("User Roles:", loggedInUser.roles);

            // Login successful
            setSuccess(response.data.message || "Login successful!");

            // Navigate to role-based dashboard
            navigate("/", { replace: true });

        } catch (err) {
            console.error("Login Error:", err);

            const detail = err.response?.data?.detail;
            const serverErrors = {};

            if (Array.isArray(detail)) {
                detail.forEach((item) => {
                    const field = item.loc?.[item.loc.length - 1];

                    if (field === "email" || field === "password") {
                        serverErrors[field] = item.msg;
                    }
                });
            } else if (typeof detail === "string") {
                if (detail.toLowerCase().includes("inactive")) {
                    serverErrors.email = detail;
                } else {
                    serverErrors.password = detail;
                }
            }

            if (Object.keys(serverErrors).length === 0) {
                serverErrors.password =
                    "Unable to login. Please try again.";
            }

            setErrors(serverErrors);

        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-page">

            <div className="container-fluid">
                <div className="row min-vh-100">

                    {/* LEFT SIDE - LOGIN FORM */}
                    <div className="col-lg-6 login-left">

                        <div className="login-form-wrapper">

                            <div className="mb-4">

                                <h2 className="login-heading">
                                    Welcome Back
                                </h2>

                                <p className="login-subtitle">
                                    Login to your ECRMS account and continue your work.
                                </p>

                            </div>

                            {/* Success Message */}
                            {success && (
                                <div
                                    className="alert alert-success"
                                    role="alert"
                                >
                                    {success}
                                </div>
                            )}

                            <form onSubmit={handleSubmit} noValidate>

                                {/* Email */}
                                <div className="mb-3">

                                    <label className="form-label">
                                        Email Address
                                    </label>

                                    <input
                                        type="email"
                                        name="email"
                                        className="form-control login-input"
                                        placeholder="Enter your email address"
                                        value={formData.email}
                                        onChange={handleChange}
                                        disabled={loading}
                                    />

                                    {errors.email && (
                                        <small className="text-danger d-block mt-1">
                                            {errors.email}
                                        </small>
                                    )}

                                </div>

                                {/* Password */}
                                <div className="mb-4">

                                    <label className="form-label">
                                        Password
                                    </label>

                                    <div className="input-group">

                                        <input
                                            type={
                                                showPassword
                                                    ? "text"
                                                    : "password"
                                            }
                                            name="password"
                                            className="form-control login-input"
                                            placeholder="Enter your password"
                                            value={formData.password}
                                            onChange={handleChange}
                                            disabled={loading}
                                        />

                                        <button
                                            type="button"
                                            className="btn login-password-toggle"
                                            onClick={() =>
                                                setShowPassword(!showPassword)
                                            }
                                            disabled={loading}
                                        >
                                            {showPassword ? "Hide" : "Show"}
                                        </button>

                                    </div>

                                    {errors.password && (
                                        <small className="text-danger d-block mt-1">
                                            {errors.password}
                                        </small>
                                    )}

                                </div>

                                {/* Login Button */}
                                <button
                                    type="submit"
                                    className="btn login-btn w-100"
                                    disabled={loading}
                                >
                                    {loading ? (
                                        <>
                                            <span
                                                className="spinner-border spinner-border-sm me-2"
                                                role="status"
                                                aria-hidden="true"
                                            />
                                            Logging in...
                                        </>
                                    ) : (
                                        "Login"
                                    )}
                                </button>

                            </form>

                            {/* Register Link */}
                            <div className="text-center login-register mt-4">

                                <span>
                                    Don't have an account?
                                </span>{" "}

                                <Link to="/register">
                                    Create Account
                                </Link>

                            </div>

                            <p className="login-footer text-center mt-5">
                                © 2026 ECRMS. All rights reserved.
                            </p>

                        </div>

                    </div>

                    {/* RIGHT SIDE - LOGO */}
                    <div className="col-lg-6 login-right">

                        <div className="login-brand-content">

                            <img
                                src={connectLogo}
                                alt="Connect Logo"
                                className="login-brand-logo"
                            />

                            <h2 className="login-brand-title">
                                Connect. Collaborate. Create.
                            </h2>

                            <p className="login-brand-description">
                                Empowering teams to manage projects,
                                collaborate effectively and drive
                                meaningful changes.
                            </p>

                        </div>

                    </div>

                </div>
            </div>

        </div>
    );
}

export default Login;
