
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import "../styles/ReviewerPendingReviews.css";

const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString();
};

const formatLabel = (value) => {
    if (!value) return "—";

    return String(value)
        .replace(/_/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (char) => char.toUpperCase());
};

const getErrorMessage = (error) => {
    const detail = error?.response?.data?.detail;

    if (typeof detail === "string") return detail;

    if (Array.isArray(detail)) {
        return detail.map((item) => item.msg || "Validation error").join(", ");
    }

    return error?.message || "Something went wrong.";
};

// Convert file size into readable format
const formatFileSize = (bytes) => {
    if (bytes === null || bytes === undefined || bytes === "") {
        return "Size unavailable";
    }

    const size = Number(bytes);

    if (!Number.isFinite(size) || size < 0) {
        return "Size unavailable";
    }

    if (size < 1024) return `${size} Bytes`;

    if (size < 1024 * 1024) {
        return `${(size / 1024).toFixed(2)} KB`;
    }

    if (size < 1024 * 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(2)} MB`;
    }

    return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const ReviewerPendingReviews = () => {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [selectedRisk, setSelectedRisk] = useState("ALL");

    const [selectedRequest, setSelectedRequest] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);

    const [reviewComment, setReviewComment] = useState("");
    const [reviewType, setReviewType] = useState("GENERAL");
    const [reviewDecision, setReviewDecision] = useState("");
    const [submittingReview, setSubmittingReview] = useState(false);
    const [reviewError, setReviewError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    // Fetch pending requests
    const fetchPendingRequests = useCallback(async () => {
        try {
            setLoading(true);
            setError("");
            setSuccessMessage("");

            const response = await api.get(
                "/change-requests/review/pending"
            );

            const data = response.data;

            const pendingRequests = Array.isArray(data?.change_requests)
                ? data.change_requests
                : [];

            // Attachment information is already returned by this API.
            setRequests(pendingRequests);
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
                    request.justification,
                    request.change_type,
                    request.environment,
                    request.project_name,
                    request.owner_name,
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

    // Open full request details
    const handleViewDetails = async (requestId) => {
        try {
            setDetailsLoading(true);
            setReviewError("");
            setReviewComment("");
            setReviewType("GENERAL");
            setReviewDecision("");
            setSelectedRequest(null);

            const response = await api.get(
                `/change-requests/review/${requestId}`
            );

            // Get the matching request from pending-list API.
            const pendingRequest = requests.find(
                (item) => item.id === requestId
            );

            // Details API does not return attachments.
            // Therefore, use attachments from pending-list API.
            setSelectedRequest({
                ...response.data,
                project_name:
                    pendingRequest?.project_name || "Project name unavailable",
                owner_name:
                    pendingRequest?.owner_name || "Developer name unavailable",
                attachments: Array.isArray(pendingRequest?.attachments)
                    ? pendingRequest.attachments
                    : [],
                total_attachments:
                    pendingRequest?.total_attachments || 0,
            });
        } catch (err) {
            setReviewError(getErrorMessage(err));
        } finally {
            setDetailsLoading(false);
        }
    };

    const closeDetails = () => {
        if (submittingReview) return;

        setSelectedRequest(null);
        setReviewError("");
        setReviewComment("");
        setReviewDecision("");
    };

    // Submit reviewer decision
    const handleSubmitReview = async () => {
        if (!selectedRequest || !reviewDecision) {
            setReviewError("Please select Approve or Reject.");
            return;
        }

        if (reviewDecision === "REJECTED" && !reviewComment.trim()) {
            setReviewError("Rejection reason is required.");
            return;
        }

        try {
            setSubmittingReview(true);
            setReviewError("");

            const payload = {
                type: reviewType,
                decision: reviewDecision,
                comment: reviewComment.trim() || null,
                secrets: false,
                dependencies: false,
                data_exposure: false,
            };

            await api.post(
                `/change-requests/${selectedRequest.id}/review`,
                payload
            );

            const decisionText =
                reviewDecision === "APPROVED"
                    ? "approved"
                    : "rejected";

            setSuccessMessage(
                `Change Request ${decisionText} successfully.`
            );

            setRequests((previous) =>
                previous.filter(
                    (item) => item.id !== selectedRequest.id
                )
            );

            setSelectedRequest(null);
            setReviewComment("");
            setReviewDecision("");
        } catch (err) {
            setReviewError(getErrorMessage(err));
        } finally {
            setSubmittingReview(false);
        }
    };

    const highRiskCount = requests.filter(
        (item) =>
            String(item.risk_level).toUpperCase() === "HIGH"
    ).length;

    return (
        <div className="rpr-page">

            {/* Header */}
            <div className="rpr-header">
                <div>
                    <h1>Pending Reviews</h1>
                    <p>
                        Review Change Requests submitted by Developers
                        for your assigned projects.
                    </p>
                </div>

                <button
                    className="rpr-refresh-btn"
                    onClick={fetchPendingRequests}
                    disabled={loading || submittingReview}
                >
                    {loading ? "Loading..." : "↻ Refresh"}
                </button>
            </div>

            {/* Success message */}
            {successMessage && (
                <div className="rpr-success">
                    <span>{successMessage}</span>
                    <button onClick={() => setSuccessMessage("")}>
                        ×
                    </button>
                </div>
            )}

            {/* Summary */}
            <div className="rpr-summary">
                <div className="rpr-summary-card">
                    <span>Total Pending Requests</span>
                    <strong>{requests.length}</strong>
                </div>

                <div className="rpr-summary-card">
                    <span>High Risk Requests</span>
                    <strong>{highRiskCount}</strong>
                </div>

                <div className="rpr-summary-card">
                    <span>Submitted Requests</span>
                    <strong>
                        {
                            requests.filter(
                                (item) => item.status === "SUBMITTED"
                            ).length
                        }
                    </strong>
                    </div>
            </div>

            {/* Search and filter */}
            <div className="rpr-toolbar">
                <input
                    type="text"
                    placeholder="Search by title, description, project, developer..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />

                <select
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

            {error && (
                <div className="rpr-error">
                    <span>{error}</span>
                    <button onClick={fetchPendingRequests}>
                        Try Again
                    </button>
                </div>
            )}

            {/* Request list */}
            {loading ? (
                <div className="rpr-message">
                    Loading pending requests...
                </div>
            ) : !error && filteredRequests.length === 0 ? (
                <div className="rpr-empty">
                    <div className="rpr-empty-icon">✓</div>
                    <h3>
                        {requests.length === 0
                            ? "No Pending Reviews"
                            : "No Matching Requests"}
                    </h3>
                    <p>
                        {requests.length === 0
                            ? "There are currently no submitted Change Requests assigned to you."
                            : "Try changing your search or risk filter."}
                    </p>
                </div>
            ) : (
                !error && (
                    <>
                        <div className="rpr-list-header">
                            <h2>Change Requests</h2>
                            <span>
                                {filteredRequests.length} request(s)
                            </span>
                        </div>

                        <div className="rpr-request-list">
                            {filteredRequests.map((request) => (
                                <div
                                    className="rpr-request-card"
                                    key={request.id}
                                >
                                    <div className="rpr-card-top">
                                        <div>
                                            <h3>{request.title}</h3>
                                            <span className="rpr-request-id">
                                                ID: {request.id}
                                            </span>
                                        </div>

                                        <span className="rpr-status">
                                            {formatLabel(request.status)}
                                        </span>
                                    </div>

                                    <p className="rpr-description">
                                        {request.description ||
                                            "No description provided."}
                                    </p>

                                    <div className="rpr-details-grid">
                                        <div>
                                            <span>Project</span>
                                            <strong>
                                                {request.project_name ||
                                                    "Project name unavailable"}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Created By</span>
                                            <strong>
                                                {request.owner_name ||
                                                    "Developer name unavailable"}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Change Type</span>
                                            <strong>
                                                {formatLabel(request.change_type)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Environment</span>
                                            <strong>
                                                {formatLabel(request.environment)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Risk Level</span>
                                            <strong
                                                className={`rpr-risk rpr-risk-${String(
                                                    request.risk_level || "unknown"
                                                ).toLowerCase()}`}
                                            >
                                                {formatLabel(request.risk_level)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Requested Date</span>
                                            <strong>
                                                {formatDate(request.requested_date)}
                                            </strong>
                                        </div>
                                    </div>

                                    <div className="rpr-card-footer">
                                        <span>
                                            Project:{" "}
                                            {request.project_name ||
                                                "Project name unavailable"}
                                        </span>

                                        <button
                                            className="rpr-details-btn"
                                            onClick={() =>
                                                handleViewDetails(request.id)
                                            }
                                        >
                                            View Details
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </>
                )
            )}

            {/* Details Modal */}
            {(detailsLoading || selectedRequest) && (
                <div className="rpr-modal-overlay">
                    <div className="rpr-modal">

                        <div className="rpr-modal-header">
                            <div>
                                <h2>Change Request Details</h2>
                                <p>
                                    Review the submitted request carefully.
                                </p>
                            </div>

                            <button
                                className="rpr-close-btn"
                                onClick={closeDetails}
                                disabled={submittingReview}
                            >
                                ×
                            </button>
                        </div>

                        {detailsLoading ? (
                            <div className="rpr-message">
                                Loading request details...
                            </div>
                        ) : selectedRequest && (
                            <>
                                <div className="rpr-modal-body">

                                    <div className="rpr-detail-item">
                                        <span>Title</span>
                                        <strong>{selectedRequest.title}</strong>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Description</span>
                                        <p>{selectedRequest.description || "—"}</p>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Justification</span>
                                        <p>{selectedRequest.justification || "—"}</p>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Implementation Details</span>
                                        <p>
                                            {selectedRequest.implementation_details || "—"}
                                        </p>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Rollback Plan</span>
                                        <p>{selectedRequest.rollback_plan || "—"}</p>
                                    </div>

                                    <div className="rpr-modal-grid">
                                        <div className="rpr-detail-item">
                                            <span>Change Type</span>
                                            <strong>
                                                {formatLabel(selectedRequest.change_type)}
                                            </strong>
                                        </div>

                                        <div className="rpr-detail-item">
                                            <span>Environment</span>
                                            <strong>
                                                {formatLabel(selectedRequest.environment)}
                                            </strong>
                                        </div>

                                        <div className="rpr-detail-item">
                                            <span>Risk Level</span>
                                            <strong>
                                                {formatLabel(selectedRequest.risk_level)}
                                            </strong>
                                        </div>

                                        <div className="rpr-detail-item">
                                            <span>Version</span>
                                            <strong>{selectedRequest.version}</strong>
                                        </div>

                                        <div className="rpr-detail-item">
                                            <span>Security Review Required</span>
                                            <strong>
                                                {selectedRequest.security_review_required
                                                    ? "Yes"
                                                    : "No"}
                                            </strong>
                                        </div>

                                        <div className="rpr-detail-item">
                                            <span>Required Approvals</span>
                                            <strong>
                                                {selectedRequest.required_approvals}
                                            </strong>
                                        </div>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Requested Date</span>
                                        <strong>
                                            {formatDate(selectedRequest.requested_date)}
                                        </strong>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Project</span>
                                        <strong>
                                            {selectedRequest.project_name ||
                                                "Project name unavailable"}
                                        </strong>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Created By</span>
                                        <strong>
                                            {selectedRequest.owner_name ||
                                                "Developer name unavailable"}
                                        </strong>
                                    </div>

                                    {/* Attachments Section */}
                                    <div className="rpr-detail-item">
                                        <span>
                                            Attachments (
                                            {selectedRequest.attachments?.length || 0}
                                            )
                                        </span>

                                        {!selectedRequest.attachments ||
                                        selectedRequest.attachments.length === 0 ? (
                                            <p>No attachments available for this request.</p>
                                        ) : (
                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: "14px",
                                                    marginTop: "8px",
                                                }}
                                            >
                                                {selectedRequest.attachments.map(
                                                    (attachment) => (
                                                        <div
                                                            key={attachment.attachment_id}
                                                            style={{
                                                                display: "flex",
                                                                justifyContent: "space-between",
                                                                alignItems: "center",
                                                                gap: "12px",
                                                                flexWrap: "wrap",
                                                                border: "1px solid #e2e8f0",
                                                                borderRadius: "8px",
                                                                padding: "14px",
                                                                background: "#f8fafc",
                                                            }}
                                                        >
                                                            <div
                                                                style={{
                                                                    minWidth: 0,
                                                                    flex: 1,
                                                                }}
                                                            >
                                                                <strong
                                                                    style={{
                                                                        display: "block",
                                                                        overflowWrap: "anywhere",
                                                                        color: "#334155",
                                                                    }}
                                                                >
                                                                    {attachment.original_name ||
                                                                        "Unnamed attachment"}
                                                                </strong>

                                                                <small
                                                                    style={{
                                                                        display: "block",
                                                                        color: "#64748b",
                                                                        marginTop: "5px",
                                                                    }}
                                                                >
                                                                    {formatFileSize(
                                                                        attachment.file_size
                                                                    )}
                                                                </small>
                                                            </div>

                                                            {attachment.file_url ? (
                                                                <a
                                                                    href={attachment.file_url}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    style={{
                                                                        display: "inline-block",
                                                                        padding: "8px 12px",
                                                                        borderRadius: "6px",
                                                                        background: "#2563eb",
                                                                        color: "#ffffff",
                                                                        textDecoration: "none",
                                                                        fontSize: "12px",
                                                                        fontWeight: 600,
                                                                        whiteSpace: "nowrap",
                                                                    }}
                                                                >
                                                                    Open / Download
                                                                </a>
                                                            ) : (
                                                                <span
                                                                    style={{
                                                                        color: "#64748b",
                                                                        fontSize: "12px",
                                                                    }}
                                                                >
                                                                    File link unavailable
                                                                </span>
                                                            )}
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="rpr-review-form">
                                        <h3>Reviewer Decision</h3>

                                        <label>Review Type</label>
                                        <select
                                            value={reviewType}
                                            onChange={(e) =>
                                                setReviewType(e.target.value)
                                            }
                                        >
                                            <option value="GENERAL">General</option>
                                            <option value="TECHNICAL">Technical</option>
                                            <option value="SECURITY">Security</option>
                                        </select>

                                        <label>Review Comment</label>
                                        <textarea
                                            rows="4"
                                            placeholder="Enter review comments or rejection reason..."
                                            value={reviewComment}
                                            onChange={(e) =>
                                                setReviewComment(e.target.value)
                                            }
                                        />

                                        <p className="rpr-review-hint">
                                            Rejection requires a reason.
                                        </p>
                                    </div>

                                    {reviewError && (
                                        <div className="rpr-error">
                                            {reviewError}
                                        </div>
                                    )}
                                </div>

                                <div className="rpr-modal-actions">
                                    <button
                                        className="rpr-cancel-btn"
                                        onClick={closeDetails}
                                        disabled={submittingReview}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        className="rpr-reject-btn"
                                        onClick={() => {
                                            setReviewDecision("REJECTED");
                                            setReviewError("");
                                        }}
                                        disabled={submittingReview}
                                    >
                                        Reject
                                    </button>

                                    <button
                                        className="rpr-approve-btn"
                                        onClick={() => {
                                            setReviewDecision("APPROVED");
                                            setReviewError("");
                                        }}
                                        disabled={submittingReview}
                                    >
                                        Approve
                                    </button>
                                </div>

                                {reviewDecision && (
                                    <div className="rpr-confirm-area">
                                        <p>
                                            Confirm{" "}
                                            <strong>
                                                {reviewDecision === "APPROVED"
                                                    ? "Approve"
                                                    : "Reject"}
                                            </strong>{" "}
                                            this Change Request?
                                        </p>

                                        <button
                                            className="rpr-confirm-btn"
                                            onClick={handleSubmitReview}
                                            disabled={submittingReview}
                                        >
                                            {submittingReview
                                                ? "Submitting..."
                                                : "Confirm Decision"}
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ReviewerPendingReviews;
