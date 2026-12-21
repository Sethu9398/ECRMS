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
        return detail
            .map((item) => item.msg || "Validation error")
            .join(", ");
    }

    return error?.message || "Unable to load approved requests.";
};

// Convert attachment size (bytes) into a readable expression.
const formatFileSize = (bytes) => {
    if (bytes === null || bytes === undefined || bytes === "") {
        return "Size unavailable";
    }

    const size = Number(bytes);

    if (!Number.isFinite(size) || size < 0) {
        return "Size unavailable";
    }

    if (size < 1024) return `${size} Bytes`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(2)} KB`;
    if (size < 1024 * 1024 * 1024) {
        return `${(size / (1024 * 1024)).toFixed(2)} MB`;
    }

    return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const ReviewerApprovedRequests = () => {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [selectedRisk, setSelectedRisk] = useState("ALL");

    const [selectedRequest, setSelectedRequest] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);

    // Fetch approved requests
    const fetchApprovedRequests = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await api.get(
                "/change-requests/review/approved"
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
        fetchApprovedRequests();
    }, [fetchApprovedRequests]);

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

    // View request details
    const handleViewDetails = async (requestId) => {
        try {
            setDetailsLoading(true);
            setError("");

            const response = await api.get(
                `/change-requests/review/${requestId}`
            );

            const requestFromList = requests.find(
                (item) => item.id === requestId
            );

            setSelectedRequest({
                ...response.data,
                project_name: requestFromList?.project_name,
                owner_name: requestFromList?.owner_name,
                // The details endpoint does not include attachments.
                // Reuse attachment data returned by the approved-list API.
                attachments: Array.isArray(requestFromList?.attachments)
                    ? requestFromList.attachments
                    : [],
                total_attachments: requestFromList?.total_attachments || 0,
            });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setDetailsLoading(false);
        }
    };

    const closeDetails = () => {
        setSelectedRequest(null);
    };

    return (
        <div className="rpr-page">

            {/* Header */}
            <div className="rpr-header">
                <div>
                    <h1>Approved Requests</h1>
                    <p>
                        View Change Requests approved by the reviewer
                        for assigned projects.
                    </p>
                </div>

                <button
                    className="rpr-refresh-btn"
                    onClick={fetchApprovedRequests}
                    disabled={loading}
                >
                    {loading ? "Loading..." : "↻ Refresh"}
                </button>
            </div>

            {/* Summary */}
            <div className="rpr-summary">
                <div className="rpr-summary-card">
                    <span>Total Approved Requests</span>
                    <strong>{requests.length}</strong>
                </div>
            </div>

            {/* Search and filters */}
            <div className="rpr-toolbar">
                <input
                    type="text"
                    placeholder="Search by title, project, developer..."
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

            {/* Error message */}
            {error && (
                <div className="rpr-error">
                    <span>{error}</span>

                    <button onClick={fetchApprovedRequests}>
                        Try Again
                    </button>
                </div>
            )}

            {/* Approved request list */}
            {loading ? (
                <div className="rpr-message">
                    Loading approved requests...
                </div>
            ) : !error && filteredRequests.length === 0 ? (
                <div className="rpr-empty">
                    <div className="rpr-empty-icon">✓</div>

                    <h3>
                        {requests.length === 0
                            ? "No Approved Requests"
                            : "No Matching Requests"}
                    </h3>

                    <p>
                        {requests.length === 0
                            ? "There are currently no approved Change Requests in your assigned projects."
                            : "Try changing your search or risk filter."}
                    </p>
                </div>
            ) : (
                !error && (
                    <>
                        <div className="rpr-list-header">
                            <h2>Approved Change Requests</h2>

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
                                                {request.project_name || "—"}
                                            </strong>
                                        </div>

                                        <div>
                                            <span>Created By</span>
                                            <strong>
                                                {request.owner_name || "—"}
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
                                            Project: {request.project_name || "—"}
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

            {/* Details modal */}
            {(detailsLoading || selectedRequest) && (
                <div
                    className="rpr-modal-overlay"
                    onClick={closeDetails}
                >
                    <div
                        className="rpr-modal"
                        onClick={(e) => e.stopPropagation()}
                    >

                        <div className="rpr-modal-header">
                            <div>
                                <h2>Approved Request Details</h2>

                                <p>
                                    Details of the approved Change Request.
                                </p>
                            </div>

                            <button
                                className="rpr-close-btn"
                                onClick={closeDetails}
                            >
                                ×
                            </button>
                        </div>

                        {detailsLoading ? (
                            <div className="rpr-message">
                                Loading request details...
                            </div>
                        ) : selectedRequest && (
                            <div className="rpr-modal-body">

                                <div className="rpr-detail-item">
                                    <span>Title</span>
                                    <strong>{selectedRequest.title}</strong>
                                </div>

                                <div className="rpr-detail-item">
                                    <span>Status</span>
                                    <strong>
                                        {formatLabel(selectedRequest.status)}
                                    </strong>
                                </div>

                                <div className="rpr-detail-item">
                                    <span>Description</span>
                                    <p>
                                        {selectedRequest.description || "—"}
                                    </p>
                                </div>

                                <div className="rpr-detail-item">
                                    <span>Justification</span>
                                    <p>
                                        {selectedRequest.justification || "—"}
                                    </p>
                                </div>

                                <div className="rpr-detail-item">
                                    <span>Implementation Details</span>
                                    <p>
                                        {selectedRequest.implementation_details || "—"}
                                    </p>
                                </div>

                                <div className="rpr-detail-item">
                                    <span>Rollback Plan</span>
                                    <p>
                                        {selectedRequest.rollback_plan || "—"}
                                    </p>
                                </div>

                                <div className="rpr-modal-grid">

                                    <div className="rpr-detail-item">
                                        <span>Project</span>
                                        <strong>
                                            {selectedRequest.project_name || "—"}
                                        </strong>
                                    </div>

                                    <div className="rpr-detail-item">
                                        <span>Created By</span>
                                        <strong>
                                            {selectedRequest.owner_name || "—"}
                                        </strong>
                                    </div>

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
                                        <strong>
                                            {selectedRequest.version}
                                        </strong>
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
                                    <span>Request ID</span>
                                    <strong>{selectedRequest.id}</strong>
                                </div>

                                {/* Attachments */}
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
                                                gap: "10px",
                                                marginTop: "8px",
                                            }}
                                        >
                                            {selectedRequest.attachments.map(
                                                (attachment, index) => (
                                                    <div
                                                        key={
                                                            attachment.attachment_id ||
                                                            attachment.id ||
                                                            index
                                                        }
                                                        style={{
                                                            display: "flex",
                                                            justifyContent: "space-between",
                                                            alignItems: "center",
                                                            gap: "12px",
                                                            flexWrap: "wrap",
                                                            padding: "12px 14px",
                                                            border: "1px solid #e2e8f0",
                                                            borderRadius: "8px",
                                                            background: "#f8fafc",
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                flexDirection: "column",
                                                                gap: "5px",
                                                                minWidth: 0,
                                                                flex: 1,
                                                            }}
                                                        >
                                                            <strong
                                                                style={{
                                                                    color: "#334155",
                                                                    fontSize: "13px",
                                                                    overflowWrap: "anywhere",
                                                                }}
                                                            >
                                                                {attachment.original_name ||
                                                                    "Unnamed attachment"}
                                                            </strong>

                                                            <span
                                                                style={{
                                                                    color: "#64748b",
                                                                    fontSize: "12px",
                                                                }}
                                                            >
                                                                {formatFileSize(
                                                                    attachment.file_size
                                                                )}
                                                            </span>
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
                                                                File URL unavailable
                                                            </span>
                                                        )}
                                                    </div>
                                                )
                                            )}
                                        </div>
                                    )}
                                </div>

                            </div>
                        )}

                        <div className="rpr-modal-actions">
                            <button
                                className="rpr-cancel-btn"
                                onClick={closeDetails}
                            >
                                Close
                            </button>
                        </div>

                    </div>
                </div>
            )}

        </div>
    );
};

export default ReviewerApprovedRequests;
