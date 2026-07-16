/**
 * URL base del backend y utilidades de fetch para Vercel + Render.
 */

export function getBackendBaseUrl() {
  const fromEnv = import.meta.env.VITE_BACKEND_URL;
  if (typeof fromEnv === 'string' && fromEnv.trim()) {
    return fromEnv.trim().replace(/\/+$/, '');
  }
  if (import.meta.env.DEV) {
    return '';
  }
  return '';
}

export function isBackendConfigured() {
  return Boolean(getBackendBaseUrl()) || import.meta.env.DEV;
}

export function getBackendConfigError() {
  if (import.meta.env.DEV) return null;
  if (!import.meta.env.VITE_BACKEND_URL?.trim()) {
    return 'Falta VITE_BACKEND_URL en Vercel (URL HTTPS de tu backend en Render).';
  }
  if (!import.meta.env.VITE_API_KEY?.trim()) {
    return 'Falta VITE_API_KEY en Vercel (debe coincidir con API_KEY del backend en Render).';
  }
  return null;
}

export function buildApiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getBackendBaseUrl();
  if (base) {
    return `${base}${normalizedPath}`;
  }
  if (import.meta.env.DEV) {
    return normalizedPath;
  }
  throw new Error(getBackendConfigError() || 'Backend no configurado.');
}

export function getApiAuthHeaders(extra = {}) {
  const headers = { ...extra };
  const apiKey = import.meta.env.VITE_API_KEY;
  if (apiKey && typeof apiKey === 'string' && apiKey.trim()) {
    headers['X-API-Key'] = apiKey.trim();
  }
  return headers;
}

export function getJsonApiHeaders() {
  return getApiAuthHeaders({ 'Content-Type': 'application/json' });
}

function formatHttpError(status, bodyText) {
  let message = bodyText?.trim();
  try {
    const json = JSON.parse(bodyText);
    if (json?.error) message = json.error;
  } catch {
    /* texto plano o HTML */
  }
  if (status === 401) {
    return message || 'No autorizado: revisa que VITE_API_KEY coincida con API_KEY en Render.';
  }
  if (status === 403) {
    return message || 'Origen bloqueado por CORS: configura CORS_ORIGINS o FRONTEND_URL en Render.';
  }
  if (status === 503) {
    return message || 'Backend no listo: configura API_KEY en Render.';
  }
  return message || `Error del servidor (${status})`;
}

function formatNetworkError(url, err) {
  const hint = getBackendConfigError();
  if (hint) return hint;
  return `No se pudo conectar con el backend (${url}). Verifica que Render esté activo, VITE_BACKEND_URL en Vercel y CORS en Render.`;
}

/**
 * @param {string} path - Ruta API, ej. /documents
 * @param {RequestInit} options
 */
export async function apiFetch(path, options = {}) {
  const url = buildApiUrl(path);
  let response;

  try {
    response = await fetch(url, options);
  } catch (err) {
    throw new Error(formatNetworkError(url, err));
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new Error(formatHttpError(response.status, text.slice(0, 200)));
      }
    }
  }

  if (!response.ok) {
    throw new Error(formatHttpError(response.status, text));
  }

  return data;
}
