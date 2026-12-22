
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import "../styles/ApproverPendingRequests.css";

const formatLabel = (value) => {
    if (!value) return "—";

    return String(value)
        .replace(/_/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString();
};

const formatFileSize = (bytes) => {
    if (bytes === null || bytes === undefined || bytes === "") return "Size unavailable";

    const size = Number(bytes);
    if (!Number.isFinite(size) || size < 0) return "Size unavailable";
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(2)} KB`;
    if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(2)} MB`;

    return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const getErrorMessage = (error) => {
    const detail = error?.response?.data?.detail;

    if (typeof detail === "string") return detail;

    if (Array.isArray(detail)) {
        return detail.map((item) => item.msg || "Validation error").join(", ");
    }

    return error?.message || "Something went wrong.";
};

const ApproverPendingRequests = () => {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [selectedRisk, setSelectedRisk] = useState("ALL");

    const [selectedRequest, setSelectedRequest] = useState(null);
    const [decision, setDecision] = useState("");
    const [comment, setComment] = useState("");

    const [submitting, setSubmitting] = useState(false);
    const [actionError, setActionError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    const [history, setHistory] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [showHistory, setShowHistory] = useState(false);

    // Fetch pending approval requests
    const fetchPendingRequests = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await api.get(
                "/change-requests/approval/pending"
            );

            const data = response.data;

            setRequests(
                Array.isArray(data?.change_requests)
                    ? data.change_requests
                    : []
            );
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchPendingRequests();
    }, [fetchPendingRequests]);

    // Search and risk filter
    const filteredRequests = useMemo(() => {
        const searchText = search.trim().toLowerCase();

        return requests.filter((request) => {
            const matchesSearch =
                !searchText ||
                [
                    request.title,
                    request.description,
                    request.change_type,
                    request.environment,
                    request.id,
                    request.project_id,
                    request.project_name,
                    request.owner_name,
                    request.reviewer_name,
                ]
                    .filter(Boolean)
                    .some((value) =>
                        String(value).toLowerCase().includes(searchText)
                    );

            const matchesRisk =
                selectedRisk === "ALL" ||
                String(request.risk_level).toUpperCase() === selectedRisk;

            return matchesSearch && matchesRisk;
        });
    }, [requests, search, selectedRisk]);

    // Open request details
    const handleViewDetails = (request) => {
        setSelectedRequest(request);
        setDecision("");
        setComment("");
        setActionError("");
        setHistory([]);
        setShowHistory(false);
    };

    const closeDetails = () => {
        if (submitting) return;

        setSelectedRequest(null);
        setDecision("");
        setComment("");
        setActionError("");
        setHistory([]);
        setShowHistory(false);
    };

    // Submit approval or rejection
    const handleSubmitDecision = async () => {
        if (!selectedRequest || !decision) {
            setActionError("Please select Approve or Reject.");
            return;
        }

        if (decision === "REJECTED" && !comment.trim()) {
            setActionError("Rejection reason is required.");
            return;
        }

        try {
            setSubmitting(true);
            setActionError("");

            const payload = {
                decision,
                comment: comment.trim() || null,
            };

            await api.post(
                `/change-requests/${selectedRequest.id}/approve`,
                payload
            );

            setSuccessMessage(
                `Change Request ${decision === "APPROVED" ? "approved" : "rejected"} successfully.`
            );

            setRequests((previous) =>
                previous.filter(
                    (item) => item.id !== selectedRequest.id
                )
            );

            setSelectedRequest(null);
            setDecision("");
            setComment("");
        } catch (err) {
            setActionError(getErrorMessage(err));
        } finally {
            setSubmitting(false);
        }
    };

    // Fetch approval history
    const handleViewHistory = async () => {
        if (!selectedRequest) return;

        try {
            setHistoryLoading(true);
            setActionError("");

            const response = await api.get(
                `/change-requests/${selectedRequest.id}/approvals`
            );

            setHistory(
                Array.isArray(response.data?.approvals)
                    ? response.data.approvals
                    : []
            );

            setShowHistory(true);
        } catch (err) {
            setActionError(getErrorMessage(err));
        } finally {
            setHistoryLoading(false);
        }
    };

    const highRiskCount = requests.filter((item) =>
        ["HIGH", "CRITICAL"].includes(
            String(item.risk_level).toUpperCase()
        )
    ).length;

    return (
        <div className="apr-page container-fluid">

            {/* Page Header */}
            <div className="apr-header d-flex justify-content-between align-items-center flex-wrap gap-3">
                <div>
                    <h1>Pending Approvals</h1>
                    <p>
                        Review and approve Change Requests assigned to you.
                    </p>
                </div>

                <button
                    className="btn btn-outline-primary"
                    onClick={fetchPendingRequests}
                    disabled={loading || submitting}
                >
                    {loading ? "Loading..." : "↻ Refresh"}
                </button>
            </div>

            {/* Success Message */}
            {successMessage && (
                <div className="alert alert-success alert-dismissible">
                    {successMessage}

                    <button
                        type="button"
                        className="btn-close"
                        onClick={() => setSuccessMessage("")}
                    />
                </div>
            )}

            {/* Summary Cards */}
            <div className="row g-3 apr-summary">
                <div className="col-md-4">
                    <div className="apr-summary-card">
                        <span>Total Pending</span>
                        <h2>{requests.length}</h2>
                    </div>
                </div>

                {/* <div className="col-md-4">
                    <div className="apr-summary-card">
                        <span>High / Critical Risk</span>
                        <h2>{highRiskCount}</h2>
                    </div>
                </div>

                <div className="col-md-4">
                    <div className="apr-summary-card">
                        <span>Filtered Results</span>
                        <h2>{filteredRequests.length}</h2>
                    </div>
                </div> */}
            </div>

            {/* Search and Filter */}
            <div className="apr-toolbar row g-3 align-items-center">
                <div className="col-lg-8">
                    <input
                        type="text"
                        className="form-control"
                        placeholder="Search by title, description or request ID..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                <div className="col-lg-4">
                    <select
                        className="form-select"
                        value={selectedRisk}
                        onChange={(e) => setSelectedRisk(e.target.value)}
                    >
                        <option value="ALL">All Risk Levels</option>
                        <option value="LOW">Low Risk</option>
                        <option value="MEDIUM">Medium Risk</option>
                        <option value="HIGH">High Risk</option>
                        <option value="CRITICAL">Critical Risk</option>
                    </select>
                </div>
            </div>

            {/* Error */}
            {error && (
                <div className="alert alert-danger">
                    <span>{error}</span>
                    <button
                        className="btn btn-sm btn-outline-danger ms-3"
                        onClick={fetchPendingRequests}
                    >
                        Try Again
                    </button>
                </div>
            )}

            {/* Requests Table */}
            <div className="apr-table-section">
                <div className="apr-table-heading">
                    <div>
                        <h2>Change Requests</h2>
                        <p>Requests approved by the Reviewer and awaiting your decision.</p>
                    </div>

                    <span className="apr-result-count">
                        {filteredRequests.length} Request(s)
                    </span>
                </div>

                {loading ? (
                    <div className="apr-message">
                        Loading pending approvals...
                    </div>
                ) : !error && filteredRequests.length === 0 ? (
                    <div className="apr-empty">
                        <div className="apr-empty-icon">✓</div>
                        <h3>
                            {requests.length === 0
                                ? "No Pending Approvals"
                                : "No Matching Requests"}
                        </h3>
                        <p>
                            {requests.length === 0
                                ? "There are currently no Change Requests waiting for your approval."
                                : "Try changing your search or risk filter."}
                        </p>
                    </div>
                ) : (
                    !error && (
                        <div className="table-responsive">
                            <table className="table table-hover align-middle apr-table">
                                <thead>
                                    <tr>
                                        <th>Request</th>
                                        <th>Change Type</th>
                                        <th>Environment</th>
                                        <th>Risk Level</th>
                                        <th>Version</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {filteredRequests.map((request) => (
                                        <tr key={request.id}>
                                            <td>
                                                <strong className="apr-request-title">
                                                    {request.title}
                                                </strong>
                                                <small className="apr-request-id">
                                                    ID: {request.id}
                                                </small>
                                            </td>

                                            <td>
                                                {formatLabel(request.change_type)}
                                            </td>

                                            <td>
                                                {formatLabel(request.environment)}
                                            </td>

                                            <td>
                                                <span
                                                    className={`apr-risk-badge apr-risk-${String(
                                                        request.risk_level || "unknown"
                                                    ).toLowerCase()}`}
                                                >
                                                    {formatLabel(request.risk_level)}
                                                </span>
                                            </td>

                                            <td>{request.version ?? "—"}</td>

                                            <td>
                                                <span className="apr-status-badge">
                                                    {formatLabel(request.status)}
                                                </span>
                                            </td>

                                            <td>
                                                <button
                                                    className="btn btn-sm btn-primary apr-view-btn"
                                                    onClick={() =>
                                                        handleViewDetails(request)
                                                    }
                                                >
                                                    View Details
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )
                )}
            </div>

            {/* Details Modal */}
            {selectedRequest && (
                <div className="apr-modal-overlay">
                    <div className="apr-modal">

                        <div className="apr-modal-header">
                            <div>
                                <h2>Change Request Details</h2>
                                <p>Review the request before making a decision.</p>
                            </div>

                            <button
                                className="apr-close-btn"
                                onClick={closeDetails}
                                disabled={submitting}
                            >
                                ×
                            </button>
                        </div>

                        <div className="apr-modal-body">

                            <div className="apr-detail-item">
                                <span>Request Title</span>
                                <strong>{selectedRequest.title}</strong>
                            </div>

                            <div className="apr-detail-item">
                                <span>Description</span>
                                <p>{selectedRequest.description || "—"}</p>
                            </div>

                            <div className="apr-detail-grid">
                                <div className="apr-detail-item">
                                    <span>Project Name</span>
                                    <strong>{selectedRequest.project_name || "—"}</strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Developer</span>
                                    <strong>{selectedRequest.owner_name || "—"}</strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Reviewer (Approved By)</span>
                                    <strong>{selectedRequest.reviewer_name || "Reviewer name unavailable"}</strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Requested Date</span>
                                    <strong>{formatDate(selectedRequest.requested_date)}</strong>
                                </div>
                            </div>

                            {selectedRequest.justification && (
                                <div className="apr-detail-item">
                                    <span>Justification</span>
                                    <p>{selectedRequest.justification}</p>
                                </div>
                            )}

                            {selectedRequest.implementation_details && (
                                <div className="apr-detail-item">
                                    <span>Implementation Details</span>
                                    <p>{selectedRequest.implementation_details}</p>
                                </div>
                            )}

                            {selectedRequest.rollback_plan && (
                                <div className="apr-detail-item">
                                    <span>Rollback Plan</span>
                                    <p>{selectedRequest.rollback_plan}</p>
                                </div>
                            )}

                            <div className="apr-detail-grid">
                                <div className="apr-detail-item">
                                    <span>Change Type</span>
                                    <strong>
                                        {formatLabel(selectedRequest.change_type)}
                                    </strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Environment</span>
                                    <strong>
                                        {formatLabel(selectedRequest.environment)}
                                    </strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Risk Level</span>
                                    <strong>
                                        {formatLabel(selectedRequest.risk_level)}
                                    </strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Version</span>
                                    <strong>{selectedRequest.version ?? "—"}</strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Required Approvals</span>
                                    <strong>
                                        {selectedRequest.required_approvals ?? "—"}
                                    </strong>
                                </div>

                                <div className="apr-detail-item">
                                    <span>Status</span>
                                    <strong>
                                        {formatLabel(selectedRequest.status)}
                                    </strong>
                                </div>
                            </div>

                            <div className="apr-detail-item">
                                <span>Project</span>
                                <strong>{selectedRequest.project_name || "—"}</strong>
                                <small className="apr-request-id">
                                    Project ID: {selectedRequest.project_id || "—"}
                                </small>
                            </div>

                            {/* Attachments */}
                            <div className="apr-attachments-section">
                                <h3>
                                    Attachments ({selectedRequest.total_attachments ?? selectedRequest.attachments?.length ?? 0})
                                </h3>

                                {Array.isArray(selectedRequest.attachments) &&
                                selectedRequest.attachments.length > 0 ? (
                                    <div className="list-group">
                                        {selectedRequest.attachments.map((attachment) => (
                                            <div
                                                className="list-group-item d-flex justify-content-between align-items-center flex-wrap gap-2"
                                                key={attachment.attachment_id}
                                            >
                                                <div className="me-2">
                                                    <strong className="d-block">
                                                        {attachment.original_name || attachment.stored_name || "Unnamed attachment"}
                                                    </strong>
                                                    <small className="text-muted">
                                                        {formatFileSize(attachment.file_size)}
                                                        {attachment.content_type
                                                            ? ` • ${attachment.content_type}`
                                                            : ""}
                                                    </small>
                                                </div>

                                                <div className="d-flex gap-2">
                                                    {attachment.file_url ? (
                                                        <>
                                                            <a
                                                                className="btn btn-sm btn-outline-primary"
                                                                href={attachment.file_url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                            >
                                                                Open
                                                            </a>
                                                        </>
                                                    ) : (
                                                        <span className="text-muted small">
                                                            File link unavailable
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-muted mb-0">
                                        No attachments uploaded for this request.
                                    </p>
                                )}
                            </div>

                            {/* Approval History */}
                            {/* <div className="apr-history-section">
                                <button
                                    className="btn btn-outline-secondary btn-sm"
                                    onClick={handleViewHistory}
                                    disabled={historyLoading}
                                >
                                    {historyLoading
                                        ? "Loading History..."
                                        : "View Approval History"}
                                </button>

                                {showHistory && (
                                    <div className="apr-history-list">
                                        <h3>Approval History</h3>

                                        {history.length === 0 ? (
                                            <p>No previous approval records found.</p>
                                        ) : (
                                            history.map((item) => (
                                                <div
                                                    className="apr-history-item"
                                                    key={item.approval_id}
                                                >
                                                    <div>
                                                        <strong>
                                                            Round {item.approval_round}
                                                        </strong>
                                                        <span>
                                                            {formatLabel(item.decision)}
                                                        </span>
                                                    </div>

                                                    <p>
                                                        {item.comment || "No comment"}
                                                    </p>

                                                    <small>
                                                        {formatDate(item.created_at)}
                                                    </small>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                )}
                            </div> */}

                            {/* Decision Form */}
                            <div className="apr-decision-section">
                                <h3>Approver Decision</h3>

                                <label htmlFor="approvalComment">
                                    Comment / Rejection Reason
                                </label>

                                <textarea
                                    id="approvalComment"
                                    className="form-control"
                                    rows="4"
                                    placeholder="Enter your comment or rejection reason..."
                                    value={comment}
                                    onChange={(e) => setComment(e.target.value)}
                                />

                                <small>
                                    Rejection requires a reason.
                                </small>
                            </div>

                            {actionError && (
                                <div className="alert alert-danger mt-3">
                                    {actionError}
                                </div>
                            )}
                        </div>

                        <div className="apr-modal-footer">
                            <button
                                className="btn btn-secondary"
                                onClick={closeDetails}
                                disabled={submitting}
                            >
                                Cancel
                            </button>

                            <button
                                className="btn btn-danger"
                                onClick={() => {
                                    setDecision("REJECTED");
                                    setActionError("");
                                }}
                                disabled={submitting}
                            >
                                Reject
                            </button>

                            <button
                                className="btn btn-success"
                                onClick={() => {
                                    setDecision("APPROVED");
                                    setActionError("");
                                }}
                                disabled={submitting}
                            >
                                Approve
                            </button>
                        </div>

                        {decision && (
                            <div className="apr-confirm-area">
                                <p>
                                    Confirm{" "}
                                    <strong>
                                        {decision === "APPROVED"
                                            ? "Approve"
                                            : "Reject"}
                                    </strong>{" "}
                                    this Change Request?
                                </p>

                                <button
                                    className="btn btn-primary"
                                    onClick={handleSubmitDecision}
                                    disabled={submitting}
                                >
                                    {submitting
                                        ? "Submitting..."
                                        : "Confirm Decision"}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ApproverPendingRequests;
