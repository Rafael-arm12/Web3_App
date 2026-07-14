# Seguridad — Web3 App

## Resumen de mejoras implementadas

| Capa | Herramienta / medida | Qué protege |
|------|----------------------|-------------|
| Cabeceras HTTP | **Helmet** | XSS, clickjacking, cabeceras inseguras |
| Abuso de API | **express-rate-limit** | Fuerza bruta, spam de registros on-chain |
| Origen | **CORS restringido** | Solo dominios autorizados (Vercel, localhost) |
| Escritura | **API_KEY** (`X-API-Key`) | Emisión, ZIP y registro on-chain |
| Subidas | **Multer** (tamaño + MIME + extensión) | Archivos maliciosos o enormes |
| Entrada | Validación y truncado de campos | Inyección / payloads enormes |
| Errores | Sanitización en producción | Fuga de RPC, claves, detalles internos |
| Proxy | `trust proxy` | Rate limit correcto detrás de Render |

## Configuración en producción (Render + Vercel)

### Checklist obligatorio

| Paso | Render (backend) | Vercel (frontend) |
|------|------------------|-------------------|
| 1 | `NODE_ENV=production` | — |
| 2 | `API_KEY=<secreto 64 hex>` | `VITE_API_KEY=<mismo valor>` |
| 3 | `CORS_ORIGINS=https://tu-app.vercel.app` **o** `FRONTEND_URL=https://tu-app.vercel.app` | — |
| 4 | Redeploy ambos servicios | Redeploy tras cambiar env |

Generar clave:

```bash
openssl rand -hex 32
```

### Backend (Render)

```env
NODE_ENV=production
API_KEY=genera_un_secreto_largo_aleatorio_min_32_chars
CORS_ORIGINS=https://tu-app.vercel.app,https://www.tu-dominio.com
SEPOLIA_RPC_URL=...
PRIVATE_KEY=...
CONTRACT_ADDRESS=...
PINATA_JWT=...
MAX_UPLOAD_MB=10
MAX_EXCEL_ROWS=100
RATE_LIMIT_REGISTER_MAX=10
```

Generar `API_KEY` (ejemplo):

```bash
openssl rand -hex 32
```

### Frontend (Vercel)

```env
VITE_BACKEND_URL=https://tu-backend.onrender.com
VITE_API_KEY=mismo_valor_que_API_KEY_del_backend
```

> **Nota:** `VITE_API_KEY` queda visible en el bundle del navegador. Protege contra uso casual y bots simples; combínala con CORS estricto y rate limiting. Para secreto real del lado servidor, usar un BFF o autenticación con proveedor (Auth0, Clerk, etc.).

## Rutas y políticas

| Ruta | API_KEY | Rate limit |
|------|---------|------------|
| `GET /health` | No | General |
| `POST /verify` | No | Escritura (moderado) |
| `POST /documents` | **Sí** (prod) | Escritura |
| `POST /pptx/excel*` | **Sí** (prod) | Escritura / Registro |
| `POST /pptx/*/register` | **Sí** (prod) | Registro (estricto) |

En **desarrollo** sin `API_KEY`, el servidor arranca pero las rutas de escritura responden **503** salvo que definas `ALLOW_INSECURE_DEV=true` (solo pruebas locales, nunca en producción).

En **local** ya puedes usar `API_KEY` + `VITE_API_KEY` sincronizadas en `backend/.env` y `frontend/.env`.

## Recomendaciones adicionales (no implementadas aún)

1. **Wallet dedicada** con poco ETH en Sepolia; rotar `PRIVATE_KEY` si se expone.
2. **Rotar** `PINATA_JWT` y API keys de Alchemy/Infura periódicamente.
3. **Cloudflare** delante de Render (WAF, bot fight).
4. **Monitoreo**: Sentry o Logtail para errores sin loguear secretos.
5. **Autenticación de usuarios** (OAuth) si más de un emisor usará la app.
6. **Multisig / HSM** para firma on-chain en producción real.
7. **`npm audit`** periódico en backend y frontend.

## Archivos modificados

- `backend/src/middleware/security.js` — middleware central
- `backend/src/server.js` — aplicación de políticas
- `backend/src/pinataService.js` — menos datos en logs
- `frontend/src/api.js` — cabecera `X-API-Key`
- `frontend/src/ContractForm.jsx`, `PptxFromExcel.jsx`, `VerifyPdf.jsx`
