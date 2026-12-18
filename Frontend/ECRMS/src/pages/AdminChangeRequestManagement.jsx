import { useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/AdminChangeRequestManagement.css";

const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "—"
        : date.toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
          });
};

const shortId = (value) => (value ? `${value.slice(0, 8)}…` : "—");

const getRequestId = (log) => {
    if (log.entity_type === "CHANGE_REQUEST") return log.entity_id;
    if (log.entity_type === "DEPLOYMENT") return log.details?.change_request_id;
    return null;
};

const getRequestTitle = (events) => {
    const withTitle = events.find((event) => event.details?.title);
    return withTitle?.details?.title || "Change request";
};

function AdminChangeRequestManagement() {
    const { user } = useAuth();
    const roles = (user?.roles || []).map((role) =>
        String(role).trim().toUpperCase().replace(/[\s-]+/g, "_")
    );
    const isAdmin = roles.includes("ADMIN");

    const [requests, setRequests] = useState([]);
    const [projects, setProjects] = useState([]);
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [actionFilter, setActionFilter] = useState("ALL");
    const [selectedRequestId, setSelectedRequestId] = useState(null);

    useEffect(() => {
        if (!isAdmin) {
            setLoading(false);
            return;
        }

        let mounted = true;

        const loadHistory = async () => {
            setLoading(true);
            setError("");

            try {
                const [auditResult, projectResult, userResult] =
                    await Promise.allSettled([
                        api.get("/change-requests/audit-logs"),
                        api.get("/projects/all"),
                        api.get("/auth/admin/users"),
                    ]);

                if (!mounted) return;

                if (auditResult.status !== "fulfilled") {
                    throw auditResult.reason;
                }

                const auditPayload = auditResult.value.data;
                const auditLogs = Array.isArray(auditPayload)
                    ? auditPayload
                    : auditPayload?.audit_logs || [];

                const projectList =
                    projectResult.status === "fulfilled"
                        ? Array.isArray(projectResult.value.data)
                            ? projectResult.value.data
                            : projectResult.value.data?.projects || []
                        : [];

                const userList =
                    userResult.status === "fulfilled"
                        ? Array.isArray(userResult.value.data)
                            ? userResult.value.data
                            : []
                        : [];

                const grouped = new Map();

                auditLogs.forEach((log) => {
                    const requestId = getRequestId(log);
                    if (!requestId) return;

                    if (!grouped.has(requestId)) grouped.set(requestId, []);
                    grouped.get(requestId).push(log);
                });

                const projectMap = new Map(
                    projectList.map((project) => [
                        String(project.id),
                        project.name,
                    ])
                );
                const userMap = new Map(
                    userList.map((item) => [String(item.id), item.name])
                );

                const rows = Array.from(grouped.entries())
                    .map(([id, events]) => {
                        const sortedEvents = [...events].sort(
                            (a, b) =>
                                new Date(b.created_at) - new Date(a.created_at)
                        );
                        const createEvent = events.find(
                            (event) =>
                                event.entity_type === "CHANGE_REQUEST" &&
                                event.action === "CREATE"
                        );
                        const projectId =
                            createEvent?.details?.project_id ||
                            events.find((event) => event.details?.project_id)
                                ?.details?.project_id;

                        const latestStatusEvent = sortedEvents.find(
                            (event) =>
                                event.details?.new_status ||
                                event.details?.status
                        );

                        return {
                            id,
                            title: getRequestTitle(events),
                            projectId,
                            projectName: projectMap.get(String(projectId)) || "—",
                            status:
                                latestStatusEvent?.details?.new_status ||
                                latestStatusEvent?.details?.status ||
                                createEvent?.details?.status ||
                                "Activity recorded",
                            latestActivity: sortedEvents[0]?.created_at,
                            events: sortedEvents.map((event) => ({
                                ...event,
                                actorName:
                                    userMap.get(String(event.actor_id)) ||
                                    shortId(event.actor_id),
                            })),
                        };
                    })
                    .sort(
                        (a, b) =>
                            new Date(b.latestActivity) -
                            new Date(a.latestActivity)
                    );

                setProjects(projectList);
                setUsers(userList);
                setRequests(rows);
                setSelectedRequestId((current) =>
                    current && rows.some((row) => row.id === current)
                        ? current
                        : rows[0]?.id || null
                );
            } catch (err) {
                if (!mounted) return;
                setError(
                    err.response?.data?.detail ||
                        "Unable to load change request audit history."
                );
            } finally {
                if (mounted) setLoading(false);
            }
        };

        loadHistory();

        return () => {
            mounted = false;
        };
    }, [isAdmin]);

    const filteredRequests = useMemo(() => {
        const term = search.trim().toLowerCase();

        return requests.filter((request) => {
            const matchesSearch =
                !term ||
                request.title.toLowerCase().includes(term) ||
                request.id.toLowerCase().includes(term) ||
                request.projectName.toLowerCase().includes(term) ||
                request.status.toLowerCase().includes(term);

            const matchesAction =
                actionFilter === "ALL" ||
                request.events.some((event) => event.action === actionFilter);

            return matchesSearch && matchesAction;
        });
    }, [requests, search, actionFilter]);

    const selectedRequest = filteredRequests.find(
        (request) => request.id === selectedRequestId
    );

    const actionOptions = useMemo(
        () => [
            "ALL",
            ...new Set(
                requests.flatMap((request) =>
                    request.events.map((event) => event.action)
                )
            ),
        ],
        [requests]
    );

    if (!isAdmin) {
        return (
            <div className="cr-admin-denied">
                <i className="bi bi-shield-lock" />
                <h3>Admin access required</h3>
                <p>You do not have permission to view all change request history.</p>
            </div>
        );
    }

    return (
        <div className="admin-cr-page">
            <div className="admin-cr-heading">
                <div>
                    <span className="admin-cr-eyebrow">ADMINISTRATION</span>
                    <h2>Change Request History</h2>
                    <p>Review change request activity across all projects.</p>
                </div>
                <button
                    className="admin-cr-refresh"
                    type="button"
                    onClick={() => window.location.reload()}
                >
                    <i className="bi bi-arrow-clockwise" />
                    Refresh
                </button>
            </div>

            <div className="admin-cr-summary">
                <div className="admin-cr-summary-card">
                    <span className="admin-cr-summary-icon blue">
                        <i className="bi bi-file-earmark-text" />
                    </span>
                    <div>
                        <small>Requests with history</small>
                        <strong>{requests.length}</strong>
                    </div>
                </div>
                <div className="admin-cr-summary-card">
                    <span className="admin-cr-summary-icon purple">
                        <i className="bi bi-activity" />
                    </span>
                    <div>
                        <small>Recorded activities</small>
                        <strong>
                            {requests.reduce(
                                (total, request) => total + request.events.length,
                                0
                            )}
                        </strong>
                    </div>
                </div>
                <div className="admin-cr-summary-card">
                    <span className="admin-cr-summary-icon green">
                        <i className="bi bi-kanban" />
                    </span>
                    <div>
                        <small>Projects represented</small>
                        <strong>
                            {new Set(
                                requests
                                    .map((request) => request.projectId)
                                    .filter(Boolean)
                            ).size}
                        </strong>
                    </div>
                </div>
            </div>

            <div className="admin-cr-content">
                <section className="admin-cr-list-panel">
                    <div className="admin-cr-panel-heading">
                        <div>
                            <h3>All recorded requests</h3>
                            <span>{filteredRequests.length} results</span>
                        </div>
                    </div>

                    <div className="admin-cr-filters">
                        <div className="admin-cr-search">
                            <i className="bi bi-search" />
                            <input
                                type="text"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search title, project, status or ID"
                            />
                        </div>
                        <select
                            value={actionFilter}
                            onChange={(event) => setActionFilter(event.target.value)}
                            aria-label="Filter by activity"
                        >
                            {actionOptions.map((action) => (
                                <option key={action} value={action}>
                                    {action === "ALL" ? "All activities" : action}
                                </option>
                            ))}
                        </select>
                    </div>

                    {loading ? (
                        <div className="admin-cr-state">
                            <div className="spinner-border text-primary" />
                            <span>Loading change request history...</span>
                        </div>
                    ) : error ? (
                        <div className="admin-cr-error">
                            <i className="bi bi-exclamation-circle" />
                            <span>{error}</span>
                        </div>
                    ) : filteredRequests.length === 0 ? (
                        <div className="admin-cr-empty">
                            <i className="bi bi-inbox" />
                            <strong>No change request history found</strong>
                            <span>
                                Requests appear here after an activity has been recorded.
                            </span>
                        </div>
                    ) : (
                        <div className="admin-cr-request-list">
                            {filteredRequests.map((request) => (
                                <button
                                    type="button"
                                    key={request.id}
                                    className={`admin-cr-request-row ${
                                        selectedRequestId === request.id ? "active" : ""
                                    }`}
                                    onClick={() => setSelectedRequestId(request.id)}
                                >
                                    <span className="admin-cr-request-icon">
                                        <i className="bi bi-file-earmark-text" />
                                    </span>
                                    <span className="admin-cr-request-main">
                                        <strong>{request.title}</strong>
                                        <small>{request.projectName}</small>
                                        <small className="admin-cr-id">
                                            ID: {shortId(request.id)}
                                        </small>
                                    </span>
                                    <span className="admin-cr-request-meta">
                                        <span className="admin-cr-status">
                                            {request.status.replaceAll("_", " ")}
                                        </span>
                                        <small>{formatDate(request.latestActivity)}</small>
                                        <small>
                                            {request.events.length} activities
                                        </small>
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                <section className="admin-cr-detail-panel">
                    {!selectedRequest ? (
                        <div className="admin-cr-empty detail-empty">
                            <i className="bi bi-clock-history" />
                            <strong>Select a request</strong>
                            <span>Choose a request to view its recorded history.</span>
                        </div>
                    ) : (
                        <>
                            <div className="admin-cr-detail-heading">
                                <div>
                                    <span className="admin-cr-eyebrow">REQUEST ACTIVITY</span>
                                    <h3>{selectedRequest.title}</h3>
                                    <p>{selectedRequest.projectName}</p>
                                </div>
                                <span className="admin-cr-status">
                                    {selectedRequest.status.replaceAll("_", " ")}
                                </span>
                            </div>

                            <div className="admin-cr-detail-meta">
                                <div>
                                    <small>Change request ID</small>
                                    <strong title={selectedRequest.id}>
                                        {shortId(selectedRequest.id)}
                                    </strong>
                                </div>
                                <div>
                                    <small>Project ID</small>
                                    <strong title={selectedRequest.projectId}>
                                        {shortId(selectedRequest.projectId)}
                                    </strong>
                                </div>
                                <div>
                                    <small>Total activities</small>
                                    <strong>{selectedRequest.events.length}</strong>
                                </div>
                            </div>

                            <div className="admin-cr-timeline-heading">
                                <h4>Activity timeline</h4>
                                <span>Newest first</span>
                            </div>

                            <div className="admin-cr-timeline">
                                {selectedRequest.events.map((event) => (
                                    <article className="admin-cr-timeline-item" key={event.id}>
                                        <span className="admin-cr-timeline-dot">
                                            <i className="bi bi-check2-circle" />
                                        </span>
                                        <div className="admin-cr-event">
                                            <div className="admin-cr-event-top">
                                                <strong>
                                                    {String(event.action || "ACTIVITY").replaceAll(
                                                        "_",
                                                        " "
                                                    )}
                                                </strong>
                                                <time>{formatDate(event.created_at)}</time>
                                            </div>
                                            <p>
                                                <i className="bi bi-person-circle" />
                                                {event.actorName}
                                            </p>
                                            {event.details &&
                                                Object.entries(event.details).map(
                                                    ([key, value]) => {
                                                        if (
                                                            value === null ||
                                                            value === undefined ||
                                                            typeof value === "object"
                                                        ) {
                                                            return null;
                                                        }
                                                        return (
                                                            <div
                                                                className="admin-cr-event-detail"
                                                                key={key}
                                                            >
                                                                <span>
                                                                    {key.replaceAll("_", " ")}
                                                                </span>
                                                                <strong>{String(value)}</strong>
                                                            </div>
                                                        );
                                                    }
                                                )}
                                            {event.ip_address && (
                                                <div className="admin-cr-event-detail">
                                                    <span>IP address</span>
                                                    <strong>{event.ip_address}</strong>
                                                </div>
                                            )}
                                        </div>
                                    </article>
                                ))}
                            </div>
                        </>
                    )}
                </section>
            </div>

            <div className="admin-cr-note">
                <i className="bi bi-info-circle" />
                <span>
                    This page displays information recorded by the existing audit-log
                    API. Full change request descriptions and version records are not
                    exposed through an Admin read API in the current backend.
                </span>
            </div>
        </div>
    );
}

export default AdminChangeRequestManagement;
