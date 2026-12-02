const rawBackendUrl = (process.env.EXPO_PUBLIC_BACKEND_URL ?? "").trim();

/**
 * Native and web API calls must use an explicitly configured HTTPS/HTTP origin.
 * There is intentionally no relative-URL fallback: an unset production backend
 * must be visible as a configuration error, not a misleading local request.
 */
export const sameOriginApi = process.env.EXPO_PUBLIC_SAME_ORIGIN_API === "1" && typeof window !== "undefined";

export function backendUrl(path = ""): string {
  if (sameOriginApi && path.startsWith("/api/")) return window.location.origin + path;
  if (!rawBackendUrl) throw new Error("EXPO_PUBLIC_BACKEND_URL is required for Guardian backend access");
  if (!/^https?:\/\//i.test(rawBackendUrl)) throw new Error("EXPO_PUBLIC_BACKEND_URL must be an absolute HTTP(S) URL");
  return `${rawBackendUrl.replace(/\/$/, "")}${path}`;
}

export const hasConfiguredBackend = Boolean(rawBackendUrl);

// Same-origin web sessions exchange their grants through the production gateway.
// Fail closed if a web bundle is configured to mint grants in another environment.
export const PRODUCTION_IDENTITY_ORIGIN = "https://staarwardd-guardian-production.onrender.com";
export function identityBackend(): string {
  const origin = rawBackendUrl.replace(/\/$/, "");
  if (sameOriginApi && origin !== PRODUCTION_IDENTITY_ORIGIN) {
    throw new Error("Web identity and production gateway origins must match");
  }
  return origin;
}
