import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/DeveloperChangeRequests.css";

const EMPTY = {
    project_id: "",
    title: "",
    description: "",
    justification: "",
    implementation_details: "",
    rollback_plan: "",
    change_type: "STANDARD",
    environment: "DEVELOPMENT",
    risk_level: "LOW",
    security_review_required: false,
    required_approvals: 1,
};

const ALL_STATUSES = [
    "DRAFT",
    "SUBMITTED",
    "REVIEW_APPROVED",
    "REVIEW_REJECTED",
    "APPROVED",
    "APPROVAL_REJECTED",
];

const STATUS_LABELS = {
    DRAFT: "Draft",
    SUBMITTED: "Submitted",
    REVIEW_APPROVED: "Reviewer Approved",
    REVIEW_REJECTED: "Reviewer Rejected",
    APPROVED: "Approved",
    APPROVAL_REJECTED: "Approval Rejected",
};

const dateText = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const statusClass = (value) =>
    String(value || "unknown").toLowerCase().replace(/_/g, "-");

const statusLabel = (value) =>
    STATUS_LABELS[value] || String(value || "Unknown").replace(/_/g, " ");

// FastAPI may return `detail` as a string or as a list of validation objects.
// Always convert it to a string so React never tries to render an object.
const errorText = (error, fallback) => {
    const detail = error?.response?.data?.detail;

    if (Array.isArray(detail)) {
        const messages = detail
            .map((item) =>
                typeof item === "string"
                    ? item
                    : [
                          Array.isArray(item?.loc)
                              ? item.loc.filter((part) => part !== "body").join(".")
                              : "",
                          item?.msg,
                      ]
                          .filter(Boolean)
                          .join(": ")
            )
            .filter(Boolean);
        if (messages.length) return messages.join(", ");
    }

    if (typeof detail === "string" && detail) return detail;

    const message = error?.response?.data?.message;
    if (typeof message === "string" && message) return message;

    if (!error?.response && typeof error?.message === "string" && error.message) {
        return error.message;
    }

    return fallback;
};

const withProjectName = (item, projects) => ({
    ...item,
    project_name:
        projects.find(
            (project) => String(project.id) === String(item.project_id)
        )?.name ||
        item.project_name ||
        "",
    attachments: item.attachments || [],
});

const formatSize = (bytes) => {
    const size = Number(bytes || 0);
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

function AttachmentList({ attachments = [] }) {
    if (!attachments.length) {
        return <div className="dcr-empty compact">No files attached to this request.</div>;
    }

    return (
        <div className="dcr-attachment-list">
            {attachments.map((file) => (
                <div className="dcr-attachment-item" key={file.attachment_id}>
                    <div className="dcr-attachment-icon">
                        <i className="bi bi-file-earmark" />
                    </div>
                    <div className="dcr-attachment-info">
                        <strong title={file.original_name}>{file.original_name}</strong>
                        <small>
                            {formatSize(file.file_size)} · {file.purpose || "Attachment"} ·{" "}
                            {dateText(file.created_at)}
                        </small>
                    </div>
                    {file.file_url ? (
                        <a
                            className="dcr-file-open"
                            href={file.file_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Open or download file"
                        >
                            <i className="bi bi-box-arrow-up-right" />
                        </a>
                    ) : (
                        <span className="dcr-file-unavailable">Link unavailable</span>
                    )}
                </div>
            ))}
        </div>
    );
}

export default function DeveloperChangeRequests() {
    const { user } = useAuth();

    const [projects, setProjects] = useState([]);
    const [requests, setRequests] = useState([]);
    const [form, setForm] = useState(EMPTY);
    const [selectedFiles, setSelectedFiles] = useState([]);
    // Changing the key remounts the native file input so its displayed
    // file names stay in sync with the selected files state.
    const [fileInputKey, setFileInputKey] = useState(0);
    const [uploadInputKey, setUploadInputKey] = useState(0);
    const [editing, setEditing] = useState(null);
    const [tab, setTab] = useState("requests");

    const [projectsLoading, setProjectsLoading] = useState(true);
    const [requestsLoading, setRequestsLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState("");

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("ALL");

    const [panel, setPanel] = useState(null);
    const [panelData, setPanelData] = useState(null);
    const [panelLoading, setPanelLoading] = useState(false);

    const [uploadFiles, setUploadFiles] = useState([]);
    const [uploadPurpose, setUploadPurpose] = useState("SUPPORTING_DOCUMENT");
    const [uploading, setUploading] = useState(false);

    const isDeveloper = (user?.roles || []).some(
        (role) =>
            String(role).trim().toUpperCase().replace(/[\s-]+/g, "_") ===
            "DEVELOPER"
    );

    const loadProjects = useCallback(async () => {
        setProjectsLoading(true);
        try {
            const { data } = await api.get("/projects/my-projects");
            const assigned = (Array.isArray(data) ? data : []).filter(
                (project) =>
                    project.is_active &&
                    (project.developer_ids || []).some(
                        (id) => String(id) === String(user?.id)
                    )
            );
            setProjects(assigned);
            setForm((current) => ({
                ...current,
                project_id: current.project_id || assigned[0]?.id || "",
            }));
        } catch (requestError) {
            setError(
                errorText(
                    requestError,
                    "Unable to load your assigned projects."
                )
            );
        } finally {
            setProjectsLoading(false);
        }
    }, [user?.id]);

    // This endpoint returns request details and their attachment URLs.
    // Returns the refreshed rows (or null on failure) so callers can reuse them.
    const loadRequests = useCallback(async () => {
        setRequestsLoading(true);
        try {
            const { data } = await api.get("/change-requests/my-requests");
            const rows = Array.isArray(data)
                ? data
                : data?.change_requests || [];

            const mapped = rows.map((item) => withProjectName(item, projects));
            setRequests(mapped);
            return mapped;
        } catch (requestError) {
            setError(
                errorText(
                    requestError,
                    "Unable to load your Change Requests."
                )
            );
            return null;
        } finally {
            setRequestsLoading(false);
        }
    }, [projects]);

    useEffect(() => {
        if (!isDeveloper) {
            setProjectsLoading(false);
            setRequestsLoading(false);
            return;
        }
        loadProjects();
    }, [isDeveloper, loadProjects]);

    useEffect(() => {
        if (isDeveloper) loadRequests();
        else setRequestsLoading(false);
    }, [isDeveloper, loadRequests]);

    const changeField = (event) => {
        const { name, value, type, checked } = event.target;
        setForm((current) => ({
            ...current,
            [name]: type === "checkbox" ? checked : value,
        }));
    };

    const resetForm = () => {
        setForm({
            ...EMPTY,
            project_id: projects[0]?.id || "",
        });
        setSelectedFiles([]);
        setFileInputKey((key) => key + 1);
        setEditing(null);
    };

    const uploadAttachments = async (changeRequestId, files, purpose) => {
        if (!files?.length) return null;

        const formData = new FormData();
        formData.append("change_request_id", String(changeRequestId));
        formData.append("purpose", purpose || "SUPPORTING_DOCUMENT");
        files.forEach((file) => formData.append("files", file, file.name));

        // The shared api instance defaults to "application/json", which makes
        // Axios serialize FormData to JSON and drop the files. Overriding it
        // with multipart lets Axios send FormData as-is; the browser then
        // adds the correct multipart boundary.
        const { data } = await api.post("/attachments/upload", formData, {
            headers: { "Content-Type": "multipart/form-data" },
        });
        return data;
    };

    // After a successful create/update: go back to the list with fresh data.
    const finishSave = async ({ successMessage, uploadError, uploadFailedMessage }) => {
        resetForm();
        setSearch("");
        setFilter("ALL");
        setTab("requests");
        await loadRequests();

        if (uploadError) {
            setError(`${uploadFailedMessage} ${uploadError}`);
        } else {
            setSuccess(successMessage);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const createRequest = async (event) => {
        event.preventDefault();
        if (saving) return;

        setSaving(true);
        setError("");
        setSuccess("");

        const filesToUpload = [...selectedFiles];

        try {
            let newRequestId;
            try {
                const payload = {
                    ...form,
                    required_approvals: Number(form.required_approvals),
                };
                const { data } = await api.post("/change-requests/", payload);
                newRequestId = data?.id;
            } catch (requestError) {
                // Nothing was created; keep the form so the user can fix it.
                setError(
                    errorText(
                        requestError,
                        "Unable to create the Change Request."
                    )
                );
                return;
            }

            // The request now exists. A failed upload must not keep the user
            // on the form, otherwise saving again would create a duplicate.
            let uploadError = "";
            if (filesToUpload.length) {
                if (!newRequestId) {
                    uploadError = "The API did not return the new request ID.";
                } else {
                    try {
                        await uploadAttachments(
                            newRequestId,
                            filesToUpload,
                            "SUPPORTING_DOCUMENT"
                        );
                    } catch (uploadErr) {
                        uploadError = errorText(
                            uploadErr,
                            "File upload failed."
                        );
                    }
                }
            }

            await finishSave({
                successMessage: filesToUpload.length
                    ? "Change Request created and files uploaded successfully."
                    : "Change Request created successfully as a draft.",
                uploadError,
                uploadFailedMessage:
                    "Change Request was created as a draft, but its files could not be uploaded. Open the request details to upload them again.",
            });
        } finally {
            setSaving(false);
        }
    };

    const submitRequest = async (item) => {
        setBusyId(item.id);
        setError("");
        setSuccess("");

        try {
            await api.post(`/change-requests/${item.id}/submit`);
            await loadRequests();
            setSuccess("Change Request submitted successfully.");
        } catch (requestError) {
            setError(
                errorText(
                    requestError,
                    "Unable to submit the Change Request."
                )
            );
        } finally {
            setBusyId("");
        }
    };

    const startEdit = (item) => {
        setEditing(item);
        setSelectedFiles([]);
        setFileInputKey((key) => key + 1);
        setForm({
            project_id: item.project_id || "",
            title: item.title || "",
            description: item.description || "",
            justification: item.justification || "",
            implementation_details: item.implementation_details || "",
            rollback_plan: item.rollback_plan || "",
            change_type: item.change_type || "STANDARD",
            environment: item.environment || "DEVELOPMENT",
            risk_level: item.risk_level || "LOW",
            security_review_required: Boolean(
                item.security_review_required
            ),
            required_approvals: item.required_approvals ?? 1,
        });
        setTab("create");
        setError("");
        setSuccess("");
    };

    const updateRequest = async (event) => {
        event.preventDefault();
        if (!editing || saving) return;

        setSaving(true);
        setError("");
        setSuccess("");

        const requestId = editing.id;
        const filesToUpload = [...selectedFiles];

        try {
            try {
                const payload = {
                    title: form.title,
                    description: form.description,
                    justification: form.justification,
                    implementation_details: form.implementation_details,
                    rollback_plan: form.rollback_plan,
                    change_type: form.change_type,
                    environment: form.environment,
                    risk_level: form.risk_level,
                    security_review_required: form.security_review_required,
                    required_approvals: Number(form.required_approvals),
                };

                await api.put(`/change-requests/${requestId}/edit`, payload);
            } catch (requestError) {
                // Update failed; keep the user on the form with their edits.
                setError(
                    errorText(
                        requestError,
                        "Unable to update the rejected Change Request."
                    )
                );
                return;
            }

            let uploadError = "";
            if (filesToUpload.length) {
                try {
                    await uploadAttachments(
                        requestId,
                        filesToUpload,
                        "UPDATED_REQUEST_DOCUMENT"
                    );
                } catch (uploadErr) {
                    uploadError = errorText(uploadErr, "File upload failed.");
                }
            }

            await finishSave({
                successMessage: filesToUpload.length
                    ? "Change Request updated and additional files uploaded. Submit it again when ready."
                    : "Change Request updated. Submit it again when ready.",
                uploadError,
                uploadFailedMessage:
                    "Change Request was updated, but its files could not be uploaded. Open the request details to upload them again.",
            });
        } finally {
            setSaving(false);
        }
    };

    const openPanel = async (item, type) => {
        setPanel({ item, type });
        setPanelData(null);
        setPanelLoading(true);
        setError("");

        try {
            if (type === "details") {
                // The my-requests response already includes file URLs and details.
                setPanelData(item);
            } else {
                const endpoint =
                    type === "feedback"
                        ? `/change-requests/${item.id}/feedback`
                        : `/change-requests/${item.id}/versions`;
                const { data } = await api.get(endpoint);
                setPanelData(data);
            }
        } catch (requestError) {
            setError(
                errorText(
                    requestError,
                    `Unable to load ${type}.`
                )
            );
        } finally {
            setPanelLoading(false);
        }
    };

    const uploadToExistingRequest = async (event) => {
        event.preventDefault();
        if (!panel?.item?.id || !uploadFiles.length) return;

        setUploading(true);
        setError("");
        setSuccess("");

        try {
            await uploadAttachments(
                panel.item.id,
                uploadFiles,
                uploadPurpose
            );
            setUploadFiles([]);
            setUploadInputKey((key) => key + 1);

            // Refresh the list and the open details panel with the same data.
            const rows = await loadRequests();
            const refreshed = rows?.find(
                (request) => String(request.id) === String(panel.item.id)
            );
            if (refreshed) {
                setPanel({ item: refreshed, type: "details" });
                setPanelData(refreshed);
            }

            setSuccess("Files uploaded successfully to the Change Request.");
        } catch (requestError) {
            setError(
                errorText(
                    requestError,
                    "Unable to upload files to this Change Request."
                )
            );
        } finally {
            setUploading(false);
        }
    };

    const visibleRequests = useMemo(() => {
        const query = search.trim().toLowerCase();

        return requests.filter((item) => {
            const matchesStatus =
                filter === "ALL" || item.status === filter;
            const matchesSearch =
                !query ||
                [
                    item.title,
                    item.project_name,
                    item.status,
                    item.id,
                ].some((value) =>
                    String(value || "").toLowerCase().includes(query)
                );

            return matchesStatus && matchesSearch;
        });
    }, [requests, search, filter]);

    const count = (status) =>
        requests.filter((item) => item.status === status).length;

    if (!isDeveloper) {
        return (
            <main className="dcr-page">
                <div className="dcr-alert error">
                    This page is available to Developer role users only.
                </div>
            </main>
        );
    }

    return (
        <main className="dcr-page">
            <header className="dcr-header">
                <div>
                    <span className="dcr-eyebrow">CHANGE MANAGEMENT</span>
                    <h1>Change Requests</h1>
                    <p>
                        Create, track, attach files and manage your project
                        change requests.
                    </p>
                </div>
                <button
                    className="dcr-primary"
                    onClick={() => {
                        resetForm();
                        setError("");
                        setSuccess("");
                        setTab("create");
                    }}
                >
                    <i className="bi bi-plus-lg" /> Create Request
                </button>
            </header>

            {error && (
                <div className="dcr-alert error">
                    <i className="bi bi-exclamation-circle" />
                    {error}
                    <button onClick={() => setError("")}>×</button>
                </div>
            )}
            {success && (
                <div className="dcr-alert success">
                    <i className="bi bi-check-circle" />
                    {success}
                    <button onClick={() => setSuccess("")}>×</button>
                </div>
            )}

            <section className="dcr-summary">
                {[
                    ["Total Requests", requests.length],
                    ["Draft", count("DRAFT")],
                    ["Submitted", count("SUBMITTED")],
                    ["Reviewer Rejected", count("REVIEW_REJECTED")],
                ].map(([label, value]) => (
                    <div className="dcr-stat" key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                    </div>
                ))}
            </section>

            <nav className="dcr-tabs">
                <button
                    className={tab === "requests" ? "active" : ""}
                    onClick={() => setTab("requests")}
                >
                    My Requests
                </button>
                <button
                    className={tab === "create" ? "active" : ""}
                    onClick={() => {
                        if (!editing) resetForm();
                        setTab("create");
                    }}
                >
                    {editing ? "Edit Request" : "Create Request"}
                </button>
            </nav>

            {tab === "create" && (
                <section className="dcr-panel">
                    <div className="dcr-panel-heading">
                        <div>
                            <h2>
                                {editing
                                    ? "Update rejected request"
                                    : "New Change Request"}
                            </h2>
                            <p>
                                Provide the details required for review and
                                attach supporting files if needed.
                            </p>
                        </div>
                        {editing && (
                            <button
                                className="dcr-light-button"
                                onClick={() => {
                                    resetForm();
                                    setTab("requests");
                                }}
                            >
                                Cancel edit
                            </button>
                        )}
                    </div>

                    {projectsLoading ? (
                        <div className="dcr-loading">
                            Loading assigned projects…
                        </div>
                    ) : (
                        <form
                            onSubmit={
                                editing ? updateRequest : createRequest
                            }
                        >
                            {!editing && (
                                <label className="dcr-field">
                                    <span>
                                        Project <b>*</b>
                                    </span>
                                    <select
                                        name="project_id"
                                        value={form.project_id}
                                        onChange={changeField}
                                        required
                                    >
                                        <option value="">
                                            Select an assigned active project
                                        </option>
                                        {projects.map((project) => (
                                            <option
                                                key={project.id}
                                                value={project.id}
                                            >
                                                {project.name}
                                            </option>
                                        ))}
                                    </select>
                                    {!projects.length && (
                                        <small>
                                            No active projects are assigned to
                                            you as a Developer.
                                        </small>
                                    )}
                                </label>
                            )}

                            <div className="dcr-form-grid">
                                <label className="dcr-field dcr-full">
                                    <span>
                                        Change Request Title <b>*</b>
                                    </span>
                                    <input
                                        name="title"
                                        value={form.title}
                                        onChange={changeField}
                                        required
                                        placeholder="Enter a clear request title"
                                    />
                                </label>
                                <label className="dcr-field dcr-full">
                                    <span>
                                        Description <b>*</b>
                                    </span>
                                    <textarea
                                        name="description"
                                        value={form.description}
                                        onChange={changeField}
                                        required
                                        rows="3"
                                        placeholder="Describe the requested change"
                                    />
                                </label>
                                <label className="dcr-field dcr-full">
                                    <span>
                                        Justification <b>*</b>
                                    </span>
                                    <textarea
                                        name="justification"
                                        value={form.justification}
                                        onChange={changeField}
                                        required
                                        rows="3"
                                        placeholder="Why is this change required?"
                                    />
                                </label>
                                <label className="dcr-field dcr-full">
                                    <span>
                                        Implementation Details <b>*</b>
                                    </span>
                                    <textarea
                                        name="implementation_details"
                                        value={form.implementation_details}
                                        onChange={changeField}
                                        required
                                        rows="3"
                                        placeholder="Explain how the change will be implemented"
                                    />
                                </label>
                                <label className="dcr-field dcr-full">
                                    <span>
                                        Rollback Plan <b>*</b>
                                    </span>
                                    <textarea
                                        name="rollback_plan"
                                        value={form.rollback_plan}
                                        onChange={changeField}
                                        required
                                        rows="3"
                                        placeholder="Explain how to roll back if the change fails"
                                    />
                                </label>
                                <label className="dcr-field">
                                    <span>
                                        Change Type <b>*</b>
                                    </span>
                                    <select
                                        name="change_type"
                                        value={form.change_type}
                                        onChange={changeField}
                                    >
                                        <option value="STANDARD">Standard</option>
                                        <option value="NORMAL">Normal</option>
                                        <option value="EMERGENCY">Emergency</option>
                                    </select>
                                </label>
                                <label className="dcr-field">
                                    <span>
                                        Environment <b>*</b>
                                    </span>
                                    <select
                                        name="environment"
                                        value={form.environment}
                                        onChange={changeField}
                                    >
                                        <option value="DEVELOPMENT">Development</option>
                                        <option value="TESTING">Testing</option>
                                        <option value="STAGING">Staging</option>
                                        <option value="PRODUCTION">Production</option>
                                    </select>
                                </label>
                                <label className="dcr-field">
                                    <span>
                                        Risk Level <b>*</b>
                                    </span>
                                    <select
                                        name="risk_level"
                                        value={form.risk_level}
                                        onChange={changeField}
                                    >
                                        <option value="LOW">Low</option>
                                        <option value="MEDIUM">Medium</option>
                                        <option value="HIGH">High</option>
                                        <option value="CRITICAL">Critical</option>
                                    </select>
                                </label>
                                <label className="dcr-field">
                                    <span>
                                        Required Approvals <b>*</b>
                                    </span>
                                    <input
                                        type="number"
                                        min="1"
                                        name="required_approvals"
                                        value={form.required_approvals}
                                        onChange={changeField}
                                        required
                                    />
                                </label>
                                <label className="dcr-check dcr-full">
                                    <input
                                        type="checkbox"
                                        name="security_review_required"
                                        checked={form.security_review_required}
                                        onChange={changeField}
                                    />
                                    Security review required
                                </label>
                            </div>

                            <div className="dcr-file-picker">
                                <div>
                                    <strong>
                                        <i className="bi bi-paperclip" /> Attach
                                        files
                                    </strong>
                                    <p>
                                        Select multiple files from your device.
                                        Files are uploaded after the request is
                                        created or updated.
                                    </p>
                                </div>
                                <input
                                    key={fileInputKey}
                                    type="file"
                                    multiple
                                    onChange={(event) =>
                                        setSelectedFiles(
                                            Array.from(event.target.files || [])
                                        )
                                    }
                                />
                                {selectedFiles.length > 0 && (
                                    <div className="dcr-selected-files">
                                        {selectedFiles.map((file, index) => (
                                            <div
                                                className="dcr-selected-file"
                                                key={`${file.name}-${file.lastModified}-${index}`}
                                            >
                                                <i className="bi bi-file-earmark" />
                                                <span>{file.name}</span>
                                                <small>{formatSize(file.size)}</small>
                                                <button
                                                    type="button"
                                                    title="Remove file"
                                                    onClick={() =>
                                                        setSelectedFiles((current) =>
                                                            current.filter(
                                                                (_, i) => i !== index
                                                            )
                                                        )
                                                    }
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="dcr-form-actions">
                                <button
                                    type="button"
                                    className="dcr-light-button"
                                    onClick={resetForm}
                                >
                                    Clear
                                </button>
                                <button
                                    className="dcr-primary"
                                    type="submit"
                                    disabled={
                                        saving ||
                                        (!editing && !projects.length)
                                    }
                                >
                                    {saving
                                        ? "Saving…"
                                        : editing
                                        ? "Update Request"
                                        : "Save as Draft"}
                                </button>
                            </div>
                        </form>
                    )}
                </section>
            )}

            {tab === "requests" && (
                <section className="dcr-panel">
                    <div className="dcr-list-heading">
                        <div>
                            <h2>My Change Requests</h2>
                            <p>
                                All Change Requests created by your Developer
                                account.
                            </p>
                        </div>
                        <button
                            className="dcr-light-button"
                            onClick={() => {
                                loadProjects();
                                loadRequests();
                            }}
                            disabled={requestsLoading}
                        >
                            <i className="bi bi-arrow-clockwise" /> Refresh
                        </button>
                    </div>

                    <div className="dcr-toolbar">
                        <div className="dcr-search">
                            <i className="bi bi-search" />
                            <input
                                value={search}
                                onChange={(event) =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search requests…"
                            />
                        </div>
                        <select
                            value={filter}
                            onChange={(event) => setFilter(event.target.value)}
                        >
                            <option value="ALL">All statuses</option>
                            {ALL_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                    {statusLabel(status)}
                                </option>
                            ))}
                        </select>
                    </div>

                    {requestsLoading ? (
                        <div className="dcr-loading">
                            Loading your Change Requests…
                        </div>
                    ) : !requests.length ? (
                        <div className="dcr-empty">
                            <div className="dcr-empty-icon">
                                <i className="bi bi-inbox" />
                            </div>
                            <h3>No requests to display</h3>
                            <p>
                                You have not created any Change Requests yet.
                                Create a request to get started.
                            </p>
                            <button
                                className="dcr-primary"
                                onClick={() => {
                                    resetForm();
                                    setTab("create");
                                }}
                            >
                                Create your first request
                            </button>
                        </div>
                    ) : !visibleRequests.length ? (
                        <div className="dcr-empty compact">
                            No requests match your search or status filter.
                        </div>
                    ) : (
                        <div className="dcr-table-wrap">
                            <table className="dcr-table">
                                <thead>
                                    <tr>
                                        <th>Change Request</th>
                                        <th>Project</th>
                                        <th>Version</th>
                                        <th>Status</th>
                                        <th>Attachments</th>
                                        <th>Requested</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleRequests.map((item) => {
                                        const canSubmit = [
                                            "DRAFT",
                                            "REVIEW_REJECTED",
                                        ].includes(item.status);

                                        return (
                                            <tr key={item.id}>
                                                <td>
                                                    <strong>{item.title}</strong>
                                                    <small className="dcr-id">
                                                        {item.id}
                                                    </small>
                                                </td>
                                                <td>
                                                    {item.project_name ||
                                                        projects.find(
                                                            (project) =>
                                                                String(project.id) ===
                                                                String(item.project_id)
                                                        )?.name ||
                                                        "—"}
                                                </td>
                                                <td>v{item.version || 1}</td>
                                                <td>
                                                    <span
                                                        className={`dcr-status ${statusClass(item.status)}`}
                                                    >
                                                        {statusLabel(item.status)}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className="dcr-attachment-count">
                                                        <i className="bi bi-paperclip" />{" "}
                                                        {item.total_attachments ??
                                                            item.attachments?.length ??
                                                            0}
                                                    </span>
                                                </td>
                                                <td>{dateText(item.requested_date)}</td>
                                                <td>
                                                    <div className="dcr-actions">
                                                        <button
                                                            title="Request details and attachments"
                                                            onClick={() =>
                                                                openPanel(item, "details")
                                                            }
                                                        >
                                                            <i className="bi bi-eye" />
                                                        </button>
                                                        {canSubmit && (
                                                            <button
                                                                title="Submit"
                                                                disabled={busyId === item.id}
                                                                onClick={() =>
                                                                    submitRequest(item)
                                                                }
                                                            >
                                                                <i className="bi bi-send" />
                                                            </button>
                                                        )}
                                                        {item.status === "REVIEW_REJECTED" && (
                                                            <button
                                                                title="Edit rejected request"
                                                                onClick={() => startEdit(item)}
                                                            >
                                                                <i className="bi bi-pencil" />
                                                            </button>
                                                        )}
                                                        <button
                                                            title="Reviewer feedback"
                                                            onClick={() =>
                                                                openPanel(item, "feedback")
                                                            }
                                                        >
                                                            <i className="bi bi-chat-left-text" />
                                                        </button>
                                                        <button
                                                            title="Version history"
                                                            onClick={() =>
                                                                openPanel(item, "versions")
                                                            }
                                                        >
                                                            <i className="bi bi-clock-history" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}

            {panel && (
                <div
                    className="dcr-modal-backdrop"
                    onClick={() => {
                        setPanel(null);
                        setPanelData(null);
                        setUploadFiles([]);
                        setUploadInputKey((key) => key + 1);
                    }}
                >
                    <section
                        className="dcr-modal dcr-modal-wide"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="dcr-modal-head">
                            <div>
                                <span className="dcr-eyebrow">
                                    {panel.type === "feedback"
                                        ? "REVIEWER FEEDBACK"
                                        : panel.type === "versions"
                                        ? "VERSION HISTORY"
                                        : "REQUEST DETAILS"}
                                </span>
                                <h2>{panel.item.title}</h2>
                            </div>
                            <button
                                onClick={() => {
                                    setPanel(null);
                                    setPanelData(null);
                                    setUploadFiles([]);
                                    setUploadInputKey((key) => key + 1);
                                }}
                            >
                                ×
                            </button>
                        </div>

                        {panelLoading ? (
                            <div className="dcr-loading">Loading details…</div>
                        ) : panel.type === "details" ? (
                            <div className="dcr-modal-body">
                                <div className="dcr-detail-strip dcr-detail-wrap">
                                    <span>
                                        Status
                                        <b>
                                            <span
                                                className={`dcr-status ${statusClass(panelData?.status)}`}
                                            >
                                                {statusLabel(panelData?.status)}
                                            </span>
                                        </b>
                                    </span>
                                    <span>
                                        Version
                                        <b>v{panelData?.version || 1}</b>
                                    </span>
                                    <span>
                                        Project ID
                                        <b>{panelData?.project_id || "—"}</b>
                                    </span>
                                    <span>
                                        Requested
                                        <b>{dateText(panelData?.requested_date)}</b>
                                    </span>
                                </div>

                                <div className="dcr-request-detail-grid">
                                    {[
                                        ["Description", panelData?.description],
                                        ["Justification", panelData?.justification],
                                        ["Implementation Details", panelData?.implementation_details],
                                        ["Rollback Plan", panelData?.rollback_plan],
                                        ["Change Type", panelData?.change_type],
                                        ["Environment", panelData?.environment],
                                        ["Risk Level", panelData?.risk_level],
                                        ["Required Approvals", panelData?.required_approvals],
                                        [
                                            "Security Review",
                                            panelData?.security_review_required
                                                ? "Required"
                                                : "Not required",
                                        ],
                                    ].map(([label, value]) => (
                                        <div className="dcr-request-detail" key={label}>
                                            <span>{label}</span>
                                            <p>{value === null || value === undefined || value === "" ? "—" : String(value)}</p>
                                        </div>
                                    ))}
                                </div>

                                <div className="dcr-attachments-section">
                                    <div className="dcr-section-title">
                                        <div>
                                            <h3>
                                                <i className="bi bi-paperclip" /> Attached Files
                                            </h3>
                                            <p>
                                                {panelData?.attachments?.length || 0} file(s)
                                                attached to this request.
                                            </p>
                                        </div>
                                    </div>
                                    <AttachmentList
                                        attachments={panelData?.attachments || []}
                                    />

                                    <form
                                        className="dcr-existing-upload"
                                        onSubmit={uploadToExistingRequest}
                                    >
                                        <div>
                                            <strong>Add files to this request</strong>
                                            <p>
                                                Upload supporting files or additional
                                                documents to an existing request.
                                            </p>
                                        </div>
                                        <label className="dcr-field">
                                            <span>File purpose</span>
                                            <select
                                                value={uploadPurpose}
                                                onChange={(event) =>
                                                    setUploadPurpose(event.target.value)
                                                }
                                            >
                                                <option value="SUPPORTING_DOCUMENT">
                                                    Supporting document
                                                </option>
                                                <option value="UPDATED_REQUEST_DOCUMENT">
                                                    Updated request document
                                                </option>
                                                <option value="REVIEW_RESPONSE">
                                                    Review response attachment
                                                </option>
                                                <option value="OTHER">Other</option>
                                            </select>
                                        </label>
                                        <input
                                            key={uploadInputKey}
                                            type="file"
                                            multiple
                                            onChange={(event) =>
                                                setUploadFiles(
                                                    Array.from(event.target.files || [])
                                                )
                                            }
                                        />
                                        {uploadFiles.length > 0 && (
                                            <div className="dcr-selected-files">
                                                {uploadFiles.map((file, index) => (
                                                    <div
                                                        className="dcr-selected-file"
                                                        key={`${file.name}-${file.lastModified}-${index}`}
                                                    >
                                                        <i className="bi bi-file-earmark" />
                                                        <span>{file.name}</span>
                                                        <small>{formatSize(file.size)}</small>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        <button
                                            className="dcr-primary"
                                            type="submit"
                                            disabled={uploading || !uploadFiles.length}
                                        >
                                            {uploading ? "Uploading…" : "Upload Files"}
                                        </button>
                                    </form>
                                </div>
                            </div>
                        ) : panel.type === "feedback" ? (
                            <div className="dcr-modal-body">
                                <div className="dcr-detail-strip">
                                    <span>
                                        Status
                                        <b>{statusLabel(panelData?.status)}</b>
                                    </span>
                                    <span>
                                        Total reviews
                                        <b>
                                            {panelData?.total_reviews ??
                                                panelData?.reviews?.length ??
                                                0}
                                        </b>
                                    </span>
                                </div>

                                {!panelData?.reviews?.length ? (
                                    <div className="dcr-empty compact">
                                        No Reviewer feedback is available yet.
                                    </div>
                                ) : (
                                    panelData.reviews.map((review) => (
                                        <article
                                            className="dcr-feedback-card"
                                            key={review.review_id}
                                        >
                                            <div className="dcr-feedback-top">
                                                <span
                                                    className={`dcr-status ${statusClass(review.decision)}`}
                                                >
                                                    {review.decision}
                                                </span>
                                                <small>
                                                    {dateText(review.created_at)}
                                                </small>
                                            </div>
                                            <p>
                                                {review.comment ||
                                                    "No comment provided."}
                                            </p>
                                            <div className="dcr-feedback-flags">
                                                <span>Type: {review.type || "—"}</span>
                                                <span>
                                                    Secrets: {String(review.secrets ?? "—")}
                                                </span>
                                                <span>
                                                    Dependencies:{" "}
                                                    {String(review.dependencies ?? "—")}
                                                </span>
                                                <span>
                                                    Data exposure:{" "}
                                                    {String(review.data_exposure ?? "—")}
                                                </span>
                                            </div>
                                        </article>
                                    ))
                                )}
                            </div>
                        ) : (
                            <div className="dcr-modal-body">
                                <div className="dcr-detail-strip">
                                    <span>
                                        Current version
                                        <b>v{panelData?.current_version ?? "—"}</b>
                                    </span>
                                    <span>
                                        Previous versions
                                        <b>
                                            {panelData?.total_versions ??
                                                panelData?.versions?.length ??
                                                0}
                                        </b>
                                    </span>
                                </div>
                                {!panelData?.versions?.length ? (
                                    <div className="dcr-empty compact">
                                        No previous versions are available.
                                    </div>
                                ) : (
                                    <div className="dcr-version-list">
                                        {panelData.versions.map((version) => (
                                            <article key={version.version_id}>
                                                <div className="dcr-version-dot" />
                                                <div>
                                                    <strong>
                                                        Version {version.version_number}
                                                    </strong>
                                                    <small>
                                                        {dateText(version.created_at)}
                                                    </small>
                                                    <p>
                                                        {version.change_reason ||
                                                            "No change reason provided."}
                                                    </p>
                                                </div>
                                            </article>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                </div>
            )}
        </main>
    );
}
