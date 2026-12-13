const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const defaultApiBaseUrl = import.meta.env.DEV ? "http://localhost:5000/api" : "/api";

function isLocalhostUrl(value) {
  try {
    const hostname = new URL(value, "https://travelease.invalid").hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "::1" || hostname === "0.0.0.0" || /^127\./.test(hostname);
  } catch {
    return false;
  }
}

const invalidProductionApiUrl = Boolean(import.meta.env.PROD && configuredApiBaseUrl && isLocalhostUrl(configuredApiBaseUrl));
const API_BASE_URL = (invalidProductionApiUrl ? "/api" : configuredApiBaseUrl || defaultApiBaseUrl).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request(path, options = {}) {
  if (invalidProductionApiUrl) {
    throw new ApiError("Production cannot use a localhost API URL. Set VITE_API_BASE_URL to the deployed backend URL.", 0);
  }

  const headers = new Headers(options.headers || {});
  const token = sessionStorage.getItem("travelease_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    throw new ApiError(payload?.message || `Request failed (${response.status})`, response.status);
  }
  return payload;
}

export const api = {
  get: (path) => request(path),
  post: (path, body, options = {}) => request(path, { method: "POST", body, ...options }),
  patch: (path, body) => request(path, { method: "PATCH", body }),
  put: (path, body) => request(path, { method: "PUT", body }),
  delete: (path) => request(path, { method: "DELETE" })
};

export function socketOrigin() {
  const configured = import.meta.env.VITE_SOCKET_URL;
  if (configured && !(import.meta.env.PROD && isLocalhostUrl(configured))) return configured;
  return new URL(API_BASE_URL, window.location.origin).origin;
}
