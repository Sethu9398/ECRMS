
import React, { useCallback, useEffect, useState } from "react";
import api from "../services/api";
import "../styles/ReleaseManagerDeployment.css";

const ReleaseManagerDeployment = () => {
    const [pendingRequests, setPendingRequests] = useState([]);
    const [deployments, setDeployments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [actionLoading, setActionLoading] = useState(false);

    const [modalType, setModalType] = useState("");
    const [selectedRequest, setSelectedRequest] = useState(null);
    const [selectedDeployment, setSelectedDeployment] = useState(null);

    const [scheduleForm, setScheduleForm] = useState({
        environment: "",
        start_at: "",
        notes: "",
    });

    const [failureForm, setFailureForm] = useState({
        failure_reason: "",
        incident_ref: "",
    });

    const [rollbackReason, setRollbackReason] = useState("");
    const [deploymentLogs, setDeploymentLogs] = useState([]);
    const [logsLoading, setLogsLoading] = useState(false);
    const [successMessage, setSuccessMessage] = useState("");

    // --------------------------------------------------
    // FETCH PENDING REQUESTS AND THEIR DEPLOYMENTS
    // --------------------------------------------------

    const fetchDeploymentData = useCallback(async (showLoader = true) => {
        try {
            if (showLoader) {
                setLoading(true);
            } else {
                setRefreshing(true);
            }

            setError("");

            const pendingResponse = await api.get(
                "/change-requests/deployment/pending"
            );

            const requests = pendingResponse.data?.change_requests || [];

            setPendingRequests(requests);

            // Fetch deployments for each approved change request
            const deploymentResults = await Promise.allSettled(
                requests.map(async (request) => {
                    const response = await api.get(
                        `/change-requests/${request.id}/deployments`
                    );

                    const requestDeployments = response.data?.deployments || [];

                    return requestDeployments.map((deployment) => ({
                        ...deployment,
                        change_request_id: request.id,
                        change_request_title: request.title,
                        project_id: request.project_id,
                        version: request.version,
                        risk_level: request.risk_level,
                        request_environment: request.environment,
                    }));
                })
            );

            const allDeployments = [];

            deploymentResults.forEach((result) => {
                if (result.status === "fulfilled") {
                    allDeployments.push(...result.value);
                }
            });

            setDeployments(allDeployments);
        } catch (err) {
            setError(
                err.response?.data?.detail ||
                "Unable to load deployment information."
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        fetchDeploymentData();
    }, [fetchDeploymentData]);

    // --------------------------------------------------
    // HELPER FUNCTIONS
    // --------------------------------------------------

    const getErrorMessage = (err) => {
        return (
            err.response?.data?.detail ||
            err.response?.data?.message ||
            "Something went wrong. Please try again."
        );
    };

    const formatDate = (dateValue) => {
        if (!dateValue) return "Not available";

        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) return "Not available";

        return date.toLocaleString();
    };

    const getRiskBadge = (risk) => {
        const value = (risk || "").toUpperCase();

        if (value === "HIGH" || value === "CRITICAL") {
            return "danger";
        }

        if (value === "MEDIUM") {
            return "warning";
        }

        return "success";
    };

    const getStatusBadge = (status) => {
        const statusColors = {
            SCHEDULED: "primary",
            IN_PROGRESS: "info",
            COMPLETED: "success",
            FAILED: "danger",
            ROLLED_BACK: "secondary",
        };

        return statusColors[status] || "secondary";
    };

    const getRequestDeployments = (requestId) => {
        return deployments.filter(
            (item) => item.change_request_id === requestId
        );
    };

    // --------------------------------------------------
    // MODAL HANDLERS
    // --------------------------------------------------

    const closeModal = () => {
        if (actionLoading) return;

        setModalType("");
        setSelectedRequest(null);
        setSelectedDeployment(null);
        setDeploymentLogs([]);
        setScheduleForm({
            environment: "",
            start_at: "",
            notes: "",
        });
        setFailureForm({
            failure_reason: "",
            incident_ref: "",
        });
        setRollbackReason("");
    };

    const openScheduleModal = (request) => {
        setSelectedRequest(request);

        setScheduleForm({
            environment: request.environment || "",
            start_at: "",
            notes: "",
        });

        setModalType("schedule");
    };

    const openFailureModal = (deployment) => {
        setSelectedDeployment(deployment);

        setFailureForm({
            failure_reason: "",
            incident_ref: "",
        });

        setModalType("fail");
    };

    const openRollbackModal = (deployment) => {
        setSelectedDeployment(deployment);
        setRollbackReason("");
        setModalType("rollback");
    };

    // --------------------------------------------------
    // SCHEDULE DEPLOYMENT
    // --------------------------------------------------

    const handleScheduleDeployment = async (event) => {
        event.preventDefault();

        if (!selectedRequest) return;

        if (!scheduleForm.environment.trim()) {
            setError("Please select an environment.");
            return;
        }

        if (!scheduleForm.start_at) {
            setError("Please select deployment start date and time.");
            return;
        }

        // datetime-local values are interpreted in the user's local timezone.
        // Convert the selected local time to UTC before sending it to the API.
        const startDate = new Date(scheduleForm.start_at);
        const currentTime = Date.now();

        if (
            Number.isNaN(startDate.getTime()) ||
            startDate.getTime() <= currentTime
        ) {
            setError("Deployment start time must be in the future. Please select a later date and time.");
            return;
        }

        // The backend compares against datetime.utcnow() (naive UTC).
        // Send the converted UTC datetime without the trailing Z so both
        // datetime values use the same timezone-naive UTC format.
        const utcStartDate = startDate.toISOString().slice(0, -1);

        try {
            setActionLoading(true);
            setError("");

            await api.post(
                `/change-requests/${selectedRequest.id}/deployments`,
                {
                    change_request_id: selectedRequest.id,
                    environment: scheduleForm.environment.trim(),
                    start_at: utcStartDate,
                    notes: scheduleForm.notes.trim() || null,
                }
            );

            setSuccessMessage("Deployment scheduled successfully.");
            closeModal();
            await fetchDeploymentData(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading(false);
        }
    };

    // --------------------------------------------------
    // START DEPLOYMENT
    // --------------------------------------------------

    const handleStartDeployment = async (deployment) => {
        const confirmed = window.confirm(
            "Are you sure you want to start this deployment?"
        );

        if (!confirmed) return;

        try {
            setActionLoading(true);
            setError("");

            await api.post(
                `/change-requests/deployments/${deployment.id}/start`
            );

            setSuccessMessage("Deployment started successfully.");
            await fetchDeploymentData(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading(false);
        }
    };

    // --------------------------------------------------
    // COMPLETE DEPLOYMENT
    // --------------------------------------------------

    const handleCompleteDeployment = async (deployment) => {
        const confirmed = window.confirm(
            "Are you sure you want to mark this deployment as completed?"
        );

        if (!confirmed) return;

        try {
            setActionLoading(true);
            setError("");

            await api.post(
                `/change-requests/deployments/${deployment.id}/complete`
            );

            setSuccessMessage("Deployment completed successfully.");
            await fetchDeploymentData(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading(false);
        }
    };

    // --------------------------------------------------
    // FAIL DEPLOYMENT
    // --------------------------------------------------

    const handleFailDeployment = async (event) => {
        event.preventDefault();

        if (!selectedDeployment) return;

        if (!failureForm.failure_reason.trim()) {
            setError("Failure reason is required.");
            return;
        }

        try {
            setActionLoading(true);
            setError("");

            await api.post(
                `/change-requests/deployments/${selectedDeployment.id}/fail`,
                {
                    failure_reason: failureForm.failure_reason.trim(),
                    incident_ref: failureForm.incident_ref.trim() || null,
                }
            );

            setSuccessMessage("Deployment marked as failed.");
            closeModal();
            await fetchDeploymentData(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading(false);
        }
    };

    // --------------------------------------------------
    // ROLLBACK DEPLOYMENT
    // --------------------------------------------------

    const handleRollbackDeployment = async (event) => {
        event.preventDefault();

        if (!selectedDeployment) return;

        if (rollbackReason.trim().length < 3) {
            setError("Rollback reason must contain at least 3 characters.");
            return;
        }

        try {
            setActionLoading(true);
            setError("");

            await api.post(
                `/change-requests/deployments/${selectedDeployment.id}/rollback`,
                {
                    rollback_reason: rollbackReason.trim(),
                }
            );

            setSuccessMessage("Deployment rolled back successfully.");
            closeModal();
            await fetchDeploymentData(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionLoading(false);
        }
    };

    // --------------------------------------------------
    // VIEW DEPLOYMENT LOGS
    // --------------------------------------------------

    const handleViewLogs = async (deployment) => {
        setSelectedDeployment(deployment);
        setDeploymentLogs([]);
        setModalType("logs");
        setLogsLoading(true);
        setError("");

        try {
            const response = await api.get(
                `/change-requests/deployments/${deployment.id}/logs`
            );

            setDeploymentLogs(response.data?.logs || []);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLogsLoading(false);
        }
    };

    // --------------------------------------------------
    // DEPLOYMENT CARD
    // --------------------------------------------------

    const renderDeploymentCard = (deployment) => {
        const status = (deployment.status || "").toUpperCase();

        return (
            <div className="card rm-deployment-card mb-3" key={deployment.id}>
                <div className="card-body">

                    <div className="d-flex justify-content-between align-items-start mb-2">
                        <span className="badge bg-light text-dark border">
                            {deployment.environment}
                        </span>

                        <span className={`badge bg-${getStatusBadge(status)}`}>
                            {status.replaceAll("_", " ")}
                        </span>
                    </div>

                    <h6 className="fw-bold text-dark mb-2">
                        {deployment.change_request_title || "Change Request"}
                    </h6>

                    <p className="text-muted small mb-2">
                        Deployment ID: {deployment.id}
                    </p>

                    <div className="small text-muted mb-2">
                        <div className="mb-1">
                            <i className="bi bi-calendar-event me-2"></i>
                            {formatDate(deployment.start_at)}
                        </div>

                        {deployment.end_at && (
                            <div className="mb-1">
                                <i className="bi bi-clock-history me-2"></i>
                                Ended: {formatDate(deployment.end_at)}
                            </div>
                        )}

                        {deployment.notes && (
                            <div className="mt-2">
                                <strong>Notes:</strong> {deployment.notes}
                            </div>
                        )}
                    </div>

                    <div className="d-flex flex-wrap gap-2 mt-3">

                        {status === "SCHEDULED" && (
                            <button
                                className="btn btn-sm btn-primary"
                                onClick={() => handleStartDeployment(deployment)}
                                disabled={actionLoading}
                            >
                                <i className="bi bi-play-fill me-1"></i>
                                Start
                            </button>
                        )}

                        {status === "IN_PROGRESS" && (
                            <>
                                <button
                                    className="btn btn-sm btn-success"
                                    onClick={() => handleCompleteDeployment(deployment)}
                                    disabled={actionLoading}
                                >
                                    <i className="bi bi-check-circle me-1"></i>
                                    Complete
                                </button>

                                <button
                                    className="btn btn-sm btn-danger"
                                    onClick={() => openFailureModal(deployment)}
                                    disabled={actionLoading}
                                >
                                    <i className="bi bi-x-circle me-1"></i>
                                    Fail
                                </button>
                            </>
                        )}

                        {status === "COMPLETED" && (
                            <button
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => openRollbackModal(deployment)}
                                disabled={actionLoading}
                            >
                                <i className="bi bi-arrow-counterclockwise me-1"></i>
                                Rollback
                            </button>
                        )}

                        <button
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => handleViewLogs(deployment)}
                        >
                            <i className="bi bi-journal-text me-1"></i>
                            Logs
                        </button>

                    </div>
                </div>
            </div>
        );
    };

    // --------------------------------------------------
    // PENDING REQUEST CARD
    // --------------------------------------------------

    const renderPendingCard = (request) => {
        const requestDeploymentList = getRequestDeployments(request.id);

        // Show pending card only when no deployment has been scheduled.
        if (requestDeploymentList.length > 0) return null;

        return (
            <div className="card rm-deployment-card mb-3" key={request.id}>
                <div className="card-body">

                    <div className="d-flex justify-content-between align-items-start mb-2">
                        <span className="badge bg-light text-dark border">
                            {request.environment || "Environment not specified"}
                        </span>

                        <span className={`badge bg-${getRiskBadge(request.risk_level)}`}>
                            {request.risk_level || "Risk not specified"}
                        </span>
                    </div>

                    <h6 className="fw-bold text-dark mb-2">
                        {request.title}
                    </h6>

                    <p className="text-muted small mb-2">
                        {request.description || "No description available."}
                    </p>

                    <div className="small text-muted mb-3">
                        <div className="mb-1">
                            <i className="bi bi-code-square me-2"></i>
                            Version: {request.version ?? "N/A"}
                        </div>

                        <div className="mb-1">
                            <i className="bi bi-globe me-2"></i>
                            Project ID: {request.project_id}
                        </div>
                    </div>

                    <button
                        className="btn btn-sm btn-primary w-100"
                        onClick={() => openScheduleModal(request)}
                    >
                        <i className="bi bi-calendar-plus me-2"></i>
                        Schedule Deployment
                    </button>

                </div>
            </div>
        );
    };

    // --------------------------------------------------
    // FILTER DEPLOYMENTS BY STATUS
    // --------------------------------------------------

    const scheduledDeployments = deployments.filter(
        (item) => item.status === "SCHEDULED"
    );

    const inProgressDeployments = deployments.filter(
        (item) => item.status === "IN_PROGRESS"
    );

    const completedFailedDeployments = deployments.filter(
        (item) =>
            ["COMPLETED", "FAILED", "ROLLED_BACK"].includes(item.status)
    );

    const pendingCount = pendingRequests.filter(
        (request) => getRequestDeployments(request.id).length === 0
    ).length;

    // --------------------------------------------------
    // PAGE UI
    // --------------------------------------------------

    return (
        <div className="container-fluid py-4 rm-deployment-page">

            {/* Header */}
            <div className="d-flex flex-wrap justify-content-between align-items-center mb-4">
                <div>
                    <h3 className="fw-bold text-dark mb-1">
                        Deployment Management
                    </h3>
                    <p className="text-muted mb-0">
                        Manage and monitor your project deployments
                    </p>
                </div>

                <button
                    className="btn btn-outline-primary mt-3 mt-md-0"
                    onClick={() => fetchDeploymentData(false)}
                    disabled={refreshing || loading}
                >
                    <i className={`bi ${refreshing ? "bi-arrow-repeat" : "bi-arrow-clockwise"} me-2`}></i>
                    {refreshing ? "Refreshing..." : "Refresh"}
                </button>
            </div>

            {/* Success Message */}
            {successMessage && (
                <div className="alert alert-success alert-dismissible fade show">
                    {successMessage}
                    <button
                        type="button"
                        className="btn-close"
                        onClick={() => setSuccessMessage("")}
                    ></button>
                </div>
            )}

            {/* Error Message */}
            {error && (
                <div className="alert alert-danger alert-dismissible fade show">
                    {error}
                    <button
                        type="button"
                        className="btn-close"
                        onClick={() => setError("")}
                    ></button>
                </div>
            )}

            {/* Loading */}
            {loading ? (
                <div className="text-center py-5">
                    <div className="spinner-border text-primary" role="status"></div>
                    <p className="text-muted mt-3 mb-0">
                        Loading deployment information...
                    </p>
                </div>
            ) : (
                <>
                    {/* Summary Cards */}
                    <div className="row g-3 mb-4">

                        <div className="col-6 col-lg-3">
                            <div className="card border-0 shadow-sm rm-summary-card">
                                <div className="card-body">
                                    <p className="text-muted small mb-1">Pending</p>
                                    <h3 className="fw-bold mb-0">{pendingCount}</h3>
                                </div>
                            </div>
                        </div>

                        <div className="col-6 col-lg-3">
                            <div className="card border-0 shadow-sm rm-summary-card">
                                <div className="card-body">
                                    <p className="text-muted small mb-1">Scheduled</p>
                                    <h3 className="fw-bold text-primary mb-0">
                                        {scheduledDeployments.length}
                                    </h3>
                                </div>
                            </div>
                        </div>

                        <div className="col-6 col-lg-3">
                            <div className="card border-0 shadow-sm rm-summary-card">
                                <div className="card-body">
                                    <p className="text-muted small mb-1">In Progress</p>
                                    <h3 className="fw-bold text-info mb-0">
                                        {inProgressDeployments.length}
                                    </h3>
                                </div>
                            </div>
                        </div>

                        <div className="col-6 col-lg-3">
                            <div className="card border-0 shadow-sm rm-summary-card">
                                <div className="card-body">
                                    <p className="text-muted small mb-1">Completed / Failed</p>
                                    <h3 className="fw-bold text-success mb-0">
                                        {completedFailedDeployments.length}
                                    </h3>
                                </div>
                            </div>
                        </div>

                    </div>

                    {/* Kanban Board */}
                    <div className="rm-kanban-wrapper">
                        <div className="row flex-nowrap g-3 rm-kanban-board">

                            {/* Pending */}
                            <div className="col-12 col-md-6 col-xl-3 rm-kanban-col">
                                <div className="card border-0 shadow-sm rm-kanban-column">

                                    <div className="card-header bg-white py-3">
                                        <div className="d-flex justify-content-between align-items-center">
                                            <h6 className="fw-bold mb-0">
                                                <i className="bi bi-hourglass-split text-warning me-2"></i>
                                                Pending Requests
                                            </h6>
                                            <span className="badge bg-warning-subtle text-warning">
                                                {pendingCount}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="card-body rm-column-content">
                                        {pendingCount === 0 ? (
                                            <p className="rm-empty-state">
                                                No pending requests
                                            </p>
                                        ) : (
                                            pendingRequests.map((request) =>
                                                renderPendingCard(request)
                                            )
                                        )}
                                    </div>

                                </div>
                            </div>

                            {/* Scheduled */}
                            <div className="col-12 col-md-6 col-xl-3 rm-kanban-col">
                                <div className="card border-0 shadow-sm rm-kanban-column">

                                    <div className="card-header bg-white py-3">
                                        <div className="d-flex justify-content-between align-items-center">
                                            <h6 className="fw-bold mb-0">
                                                <i className="bi bi-calendar-check text-primary me-2"></i>
                                                Scheduled
                                            </h6>
                                            <span className="badge bg-primary-subtle text-primary">
                                                {scheduledDeployments.length}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="card-body rm-column-content">
                                        {scheduledDeployments.length === 0 ? (
                                            <p className="rm-empty-state">
                                                No scheduled deployments
                                            </p>
                                        ) : (
                                            scheduledDeployments.map(renderDeploymentCard)
                                        )}
                                    </div>

                                </div>
                            </div>

                            {/* In Progress */}
                            <div className="col-12 col-md-6 col-xl-3 rm-kanban-col">
                                <div className="card border-0 shadow-sm rm-kanban-column">

                                    <div className="card-header bg-white py-3">
                                        <div className="d-flex justify-content-between align-items-center">
                                            <h6 className="fw-bold mb-0">
                                                <i className="bi bi-arrow-repeat text-info me-2"></i>
                                                In Progress
                                            </h6>
                                            <span className="badge bg-info-subtle text-info">
                                                {inProgressDeployments.length}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="card-body rm-column-content">
                                        {inProgressDeployments.length === 0 ? (
                                            <p className="rm-empty-state">
                                                No active deployments
                                            </p>
                                        ) : (
                                            inProgressDeployments.map(renderDeploymentCard)
                                        )}
                                    </div>

                                </div>
                            </div>

                            {/* Completed / Failed */}
                            <div className="col-12 col-md-6 col-xl-3 rm-kanban-col">
                                <div className="card border-0 shadow-sm rm-kanban-column">

                                    <div className="card-header bg-white py-3">
                                        <div className="d-flex justify-content-between align-items-center">
                                            <h6 className="fw-bold mb-0">
                                                <i className="bi bi-check2-circle text-success me-2"></i>
                                                Completed / Failed
                                            </h6>
                                            <span className="badge bg-success-subtle text-success">
                                                {completedFailedDeployments.length}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="card-body rm-column-content">
                                        {completedFailedDeployments.length === 0 ? (
                                            <p className="rm-empty-state">
                                                No deployment history
                                            </p>
                                        ) : (
                                            completedFailedDeployments.map(renderDeploymentCard)
                                        )}
                                    </div>

                                </div>
                            </div>

                        </div>
                    </div>
                </>
            )}

            {/* --------------------------------------------------
          SCHEDULE DEPLOYMENT MODAL
      -------------------------------------------------- */}
            {modalType === "schedule" && selectedRequest && (
                <div className="rm-modal-backdrop">
                    <div className="modal-dialog modal-dialog-centered rm-modal-dialog">
                        <div className="modal-content border-0 shadow">

                            <form onSubmit={handleScheduleDeployment}>
                                <div className="modal-header">
                                    <h5 className="modal-title fw-bold">
                                        Schedule Deployment
                                    </h5>
                                    <button
                                        type="button"
                                        className="btn-close"
                                        onClick={closeModal}
                                    ></button>
                                </div>

                                <div className="modal-body">

                                    <div className="mb-3">
                                        <label className="form-label fw-semibold">
                                            Change Request
                                        </label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            value={selectedRequest.title || ""}
                                            readOnly
                                        />
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label fw-semibold">
                                            Environment
                                        </label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            value={scheduleForm.environment}
                                            onChange={(e) =>
                                                setScheduleForm({
                                                    ...scheduleForm,
                                                    environment: e.target.value,
                                                })
                                            }
                                            placeholder="Enter environment"
                                            required
                                        />
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label fw-semibold">
                                            Deployment Start Date & Time
                                        </label>
                                        <input
                                            type="datetime-local"
                                            className="form-control"
                                            value={scheduleForm.start_at}
                                            onChange={(e) =>
                                                setScheduleForm({
                                                    ...scheduleForm,
                                                    start_at: e.target.value,
                                                })
                                            }
                                            min={new Date(
                                                Math.ceil(Date.now() / 60000) * 60000 -
                                                new Date().getTimezoneOffset() * 60000
                                            )
                                                .toISOString()
                                                .slice(0, 16)}
                                            required
                                        />
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label fw-semibold">
                                            Notes
                                        </label>
                                        <textarea
                                            className="form-control"
                                            rows="3"
                                            value={scheduleForm.notes}
                                            onChange={(e) =>
                                                setScheduleForm({
                                                    ...scheduleForm,
                                                    notes: e.target.value,
                                                })
                                            }
                                            placeholder="Optional deployment notes"
                                        ></textarea>
                                    </div>

                                </div>

                                <div className="modal-footer">
                                    <button
                                        type="button"
                                        className="btn btn-light"
                                        onClick={closeModal}
                                        disabled={actionLoading}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className="btn btn-primary"
                                        disabled={actionLoading}
                                    >
                                        {actionLoading ? "Scheduling..." : "Schedule Deployment"}
                                    </button>
                                </div>
                            </form>

                        </div>
                    </div>
                </div>
            )}

            {/* --------------------------------------------------
          FAILURE MODAL
      -------------------------------------------------- */}
            {modalType === "fail" && selectedDeployment && (
                <div className="rm-modal-backdrop">
                    <div className="modal-dialog modal-dialog-centered rm-modal-dialog">
                        <div className="modal-content border-0 shadow">

                            <form onSubmit={handleFailDeployment}>
                                <div className="modal-header">
                                    <h5 className="modal-title fw-bold text-danger">
                                        Mark Deployment as Failed
                                    </h5>
                                    <button
                                        type="button"
                                        className="btn-close"
                                        onClick={closeModal}
                                    ></button>
                                </div>

                                <div className="modal-body">

                                    <div className="mb-3">
                                        <label className="form-label fw-semibold">
                                            Failure Reason
                                        </label>
                                        <textarea
                                            className="form-control"
                                            rows="3"
                                            value={failureForm.failure_reason}
                                            onChange={(e) =>
                                                setFailureForm({
                                                    ...failureForm,
                                                    failure_reason: e.target.value,
                                                })
                                            }
                                            placeholder="Enter failure reason"
                                            required
                                        ></textarea>
                                    </div>

                                    <div className="mb-3">
                                        <label className="form-label fw-semibold">
                                            Incident Reference
                                        </label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            value={failureForm.incident_ref}
                                            onChange={(e) =>
                                                setFailureForm({
                                                    ...failureForm,
                                                    incident_ref: e.target.value,
                                                })
                                            }
                                            placeholder="Optional incident reference"
                                        />
                                    </div>

                                </div>

                                <div className="modal-footer">
                                    <button
                                        type="button"
                                        className="btn btn-light"
                                        onClick={closeModal}
                                        disabled={actionLoading}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className="btn btn-danger"
                                        disabled={actionLoading}
                                    >
                                        {actionLoading ? "Submitting..." : "Confirm Failure"}
                                    </button>
                                </div>
                            </form>

                        </div>
                    </div>
                </div>
            )}

            {/* --------------------------------------------------
          ROLLBACK MODAL
      -------------------------------------------------- */}
            {modalType === "rollback" && selectedDeployment && (
                <div className="rm-modal-backdrop">
                    <div className="modal-dialog modal-dialog-centered rm-modal-dialog">
                        <div className="modal-content border-0 shadow">

                            <form onSubmit={handleRollbackDeployment}>
                                <div className="modal-header">
                                    <h5 className="modal-title fw-bold text-danger">
                                        Rollback Deployment
                                    </h5>
                                    <button
                                        type="button"
                                        className="btn-close"
                                        onClick={closeModal}
                                    ></button>
                                </div>

                                <div className="modal-body">
                                    <div className="alert alert-warning small">
                                        This action will mark the completed deployment as rolled back.
                                    </div>

                                    <label className="form-label fw-semibold">
                                        Rollback Reason
                                    </label>

                                    <textarea
                                        className="form-control"
                                        rows="3"
                                        value={rollbackReason}
                                        onChange={(e) => setRollbackReason(e.target.value)}
                                        placeholder="Enter rollback reason"
                                        minLength={3}
                                        required
                                    ></textarea>
                                </div>

                                <div className="modal-footer">
                                    <button
                                        type="button"
                                        className="btn btn-light"
                                        onClick={closeModal}
                                        disabled={actionLoading}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="submit"
                                        className="btn btn-danger"
                                        disabled={actionLoading}
                                    >
                                        {actionLoading ? "Rolling back..." : "Confirm Rollback"}
                                    </button>
                                </div>
                            </form>

                        </div>
                    </div>
                </div>
            )}

            {/* --------------------------------------------------
          DEPLOYMENT LOGS MODAL
      -------------------------------------------------- */}
            {modalType === "logs" && selectedDeployment && (
                <div className="rm-modal-backdrop">
                    <div className="modal-dialog modal-dialog-centered modal-lg rm-modal-dialog">
                        <div className="modal-content border-0 shadow">

                            <div className="modal-header">
                                <div>
                                    <h5 className="modal-title fw-bold">
                                        Deployment Logs
                                    </h5>
                                    <small className="text-muted">
                                        {selectedDeployment.change_request_title}
                                    </small>
                                </div>

                                <button
                                    type="button"
                                    className="btn-close"
                                    onClick={closeModal}
                                ></button>
                            </div>

                            <div className="modal-body">

                                {logsLoading ? (
                                    <div className="text-center py-4">
                                        <div className="spinner-border text-primary"></div>
                                        <p className="text-muted mt-2">
                                            Loading logs...
                                        </p>
                                    </div>
                                ) : deploymentLogs.length === 0 ? (
                                    <p className="text-center text-muted py-4">
                                        No deployment logs available.
                                    </p>
                                ) : (
                                    <div className="rm-logs-list">
                                        {deploymentLogs.map((log) => (
                                            <div className="rm-log-item" key={log.id}>
                                                <div className="d-flex justify-content-between flex-wrap gap-2">
                                                    <strong>{log.step}</strong>
                                                    <small className="text-muted">
                                                        {formatDate(log.created_at)}
                                                    </small>
                                                </div>
                                                <p className="text-muted small mb-0 mt-2">
                                                    {log.message}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                            </div>

                            <div className="modal-footer">
                                <button
                                    className="btn btn-secondary"
                                    onClick={closeModal}
                                >
                                    Close
                                </button>
                            </div>

                        </div>
                    </div>
                </div>
            )}

        </div>
    );
};

export default ReleaseManagerDeployment;
