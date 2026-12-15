
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import "../styles/Register.css";
import connectLogo from "../assets/logo.png";

function Register() {
    const [formData, setFormData] = useState({
        name: "",
        email: "",
        password: "",
        confirmPassword: "",
    });

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState({});
    const [success, setSuccess] = useState("");

    // Automatically hide success and error messages
    useEffect(() => {
        if (!success) return;

        const timer = setTimeout(() => {
            setSuccess("");
        }, 3000);

        return () => clearTimeout(timer);
    }, [success]);

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData({
            ...formData,
            [name]: value,
        });

        setErrors((prev) => ({
            ...prev,
            [name]: "",
        }));

        setSuccess("");
    };


    const validateForm = () => {
        const newErrors = {};

        if (!formData.name.trim()) {
            newErrors.name = "Full name is required.";
        }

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

        if (!formData.confirmPassword) {
            newErrors.confirmPassword = "Please confirm your password.";
        } else if (formData.password !== formData.confirmPassword) {
            newErrors.confirmPassword = "Passwords do not match.";
        }

        setErrors(newErrors);

        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        setSuccess("");
        setErrors({});

        // Validate all fields together
        if (!validateForm()) {
            return;
        }

        const developerRoleId = import.meta.env.VITE_DEVELOPER_ROLE_ID;

        if (!developerRoleId) {
            setErrors({
                email: "Registration configuration error. Please contact support.",
            });
            return;
        }

        try {
            setLoading(true);

            const response = await api.post("/auth/register", {
                name: formData.name.trim(),
                email: formData.email.trim(),
                password: formData.password,
                role_id: developerRoleId,
            });

            setSuccess("Registration successful! You can now login.");

            setFormData({
                name: "",
                email: "",
                password: "",
                confirmPassword: "",
            });

            setErrors({});

            console.log("Registration Response:", response.data);

        } catch (err) {
            console.error("Registration Error:", err);

            const detail = err.response?.data?.detail;
            const serverErrors = {};

            if (Array.isArray(detail)) {
                detail.forEach((item) => {
                    const field = item.loc?.[item.loc.length - 1];

                    if (
                        ["name", "email", "password", "confirmPassword"].includes(field)
                    ) {
                        serverErrors[field] = item.msg;
                    }
                });
            } else if (typeof detail === "string") {
                if (detail.toLowerCase().includes("email")) {
                    serverErrors.email = detail;
                } else {
                    serverErrors.confirmPassword = detail;
                }
            }

            if (Object.keys(serverErrors).length === 0) {
                serverErrors.confirmPassword =
                    "Registration failed. Please try again.";
            }

            setErrors(serverErrors);

        } finally {
            setLoading(false);
        }
    };


    return (
        <div className="register-page">

            <div className="container-fluid">
                <div className="row min-vh-100">

                    {/* LEFT SIDE - REGISTRATION FORM */}
                    <div className="col-lg-6 register-left">

                        <div className="register-form-wrapper">

                            <div className="mb-4">

                                <h2 className="register-heading">
                                    Create Account
                                </h2>

                                <p className="register-subtitle">
                                    Join ECRMS and manage your work efficiently.
                                </p>

                            </div>



                            {/* API Success Message */}
                            {success && (
                                <div className="alert alert-success" role="alert">
                                    {success}
                                </div>
                            )}

                            <form onSubmit={handleSubmit} noValidate>

                                {/* Full Name */}
                                <div className="mb-3">

                                    <label className="form-label">
                                        Full Name
                                    </label>

                                    <input
                                        type="text"
                                        name="name"
                                        className="form-control register-input"
                                        placeholder="Enter your full name"
                                        value={formData.name}
                                        onChange={handleChange}
                                        required
                                        disabled={loading}
                                    />
                                    {errors.name && (
                                        <small className="text-danger d-block mt-1">
                                            {errors.name}
                                        </small>
                                    )}

                                </div>

                                {/* Email */}
                                <div className="mb-3">

                                    <label className="form-label">
                                        Email Address
                                    </label>

                                    <input
                                        type="email"
                                        name="email"
                                        className="form-control register-input"
                                        placeholder="Enter your email address"
                                        value={formData.email}
                                        onChange={handleChange}
                                        required
                                        disabled={loading}
                                    />
                                    {errors.email && (
                                        <small className="text-danger d-block mt-1">
                                            {errors.email}
                                        </small>
                                    )}

                                </div>

                                {/* Password */}
                                <div className="mb-3">

                                    <label className="form-label">
                                        Password
                                    </label>

                                    <div className="input-group">

                                        <input
                                            type={showPassword ? "text" : "password"}
                                            name="password"
                                            className="form-control register-input"
                                            placeholder="Enter your password"
                                            value={formData.password}
                                            onChange={handleChange}
                                            required
                                            disabled={loading}
                                        />

                                        <button
                                            type="button"
                                            className="btn password-toggle"
                                            onClick={() => setShowPassword(!showPassword)}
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

                                {/* Confirm Password */}
                                <div className="mb-4">

                                    <label className="form-label">
                                        Confirm Password
                                    </label>

                                    <div className="input-group">

                                        <input
                                            type={showConfirmPassword ? "text" : "password"}
                                            name="confirmPassword"
                                            className="form-control register-input"
                                            placeholder="Confirm your password"
                                            value={formData.confirmPassword}
                                            onChange={handleChange}
                                            required
                                            disabled={loading}
                                        />

                                        <button
                                            type="button"
                                            className="btn password-toggle"
                                            onClick={() =>
                                                setShowConfirmPassword(!showConfirmPassword)
                                            }
                                            disabled={loading}
                                        >
                                            {showConfirmPassword ? "Hide" : "Show"}
                                        </button>

                                    </div>
                                    {errors.confirmPassword && (
                                        <small className="text-danger d-block mt-1">
                                            {errors.confirmPassword}
                                        </small>
                                    )}

                                </div>

                                {/* Register Button */}
                                <button
                                    type="submit"
                                    className="btn register-btn w-100"
                                    disabled={loading}
                                >
                                    {loading ? (
                                        <>
                                            <span
                                                className="spinner-border spinner-border-sm me-2"
                                                role="status"
                                                aria-hidden="true"
                                            />
                                            Registering...
                                        </>
                                    ) : (
                                        "Create Account"
                                    )}
                                </button>

                            </form>

                            {/* Login Link */}
                            <div className="text-center register-login mt-4">

                                <span>
                                    Already have an account?
                                </span>{" "}

                                <Link to="/login">
                                    Login
                                </Link>

                            </div>

                            <p className="register-footer text-center mt-5">
                                © 2026 ECRMS. All rights reserved.
                            </p>

                        </div>

                    </div>

                    {/* RIGHT SIDE - LOGO */}
                    <div className="col-lg-6 register-right">

                        <div className="register-brand-content">

                            <img
                                src={connectLogo}
                                alt="Connect Logo"
                                className="register-brand-logo"
                            />

                            <h2 className="brand-title">
                                Connect. Collaborate. Create.
                            </h2>

                            <p className="brand-description">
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

export default Register;
