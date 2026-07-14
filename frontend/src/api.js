/**
 * Cabeceras para llamadas al backend (API key opcional en producción).
 */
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
