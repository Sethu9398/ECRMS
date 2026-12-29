
import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    withCredentials: true,
    headers: {
        "Content-Type": "application/json",
    },
});

// Separate Axios instance for refresh requests.
// It does not use the response interceptor.
const refreshApi = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL,
    withCredentials: true,
    headers: {
        "Content-Type": "application/json",
    }
});

// Pages that must never be force-redirected to /login
const PUBLIC_PATHS = ["/login", "/register"];

// Prevent multiple simultaneous refresh requests
let refreshPromise = null;

api.interceptors.response.use(
    (response) => response,

    async (error) => {
        const originalRequest = error.config;

        if (!originalRequest || error.response?.status !== 401) {
            return Promise.reject(error);
        }

        const requestUrl = originalRequest.url || "";

        // Never refresh authentication endpoints
        const excludedEndpoints = [
            "/auth/login",
            "/auth/register",
            "/auth/refresh",
            "/auth/logout",
        ];

        if (
            originalRequest._retry ||
            excludedEndpoints.some((endpoint) =>
                requestUrl.includes(endpoint)
            )
        ) {
            return Promise.reject(error);
        }

        originalRequest._retry = true;

        try {
            // Only one refresh request for concurrent 401 responses
            if (!refreshPromise) {
                refreshPromise = refreshApi
                    .post("/auth/refresh", {})
                    .finally(() => {
                        refreshPromise = null;
                    });
            }

            // Wait for the refresh operation
            await refreshPromise;

            // Retry the original API request
            return api(originalRequest);

        } catch (refreshError) {
            // Refresh token is invalid, expired, or revoked.
            // Redirect only from protected pages; reloading a public page
            // (e.g. /login) would re-trigger /auth/me and loop forever.
            const isOnPublicPage = PUBLIC_PATHS.some((path) =>
                window.location.pathname.startsWith(path)
            );

            if (!isOnPublicPage) {
                window.location.replace("/login");
            }

            return Promise.reject(refreshError);
        }
    }
);

export default api;


