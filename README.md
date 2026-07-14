# Web3 App — Documentación del sistema de constancias

Documento base para elaborar el informe de auditoría con Claude. Incluye mapa funcional, flujos Web2–Web3, inventario de dependencias y brechas respecto a la especificación (Solana, QR).

> **Alcance del código actual:** blockchain **Sepolia (EVM)**, no Solana. **QR no implementado.** Los diagramas adjuntos reflejan el sistema real y la arquitectura objetivo futura.

---

## 1. Estado inicial del sistema

| Aspecto | Estado actual |
|--------|----------------|
| **Versión** | 1.0.0 (monorepo: `backend/`, `frontend/`, `contrato/`) |
| **Frontend** | React 18 + Vite 5 (Vercel con `VITE_BACKEND_URL`) |
| **Backend** | Express 4 + Node ≥18 (Render) |
| **Blockchain** | Sepolia — contrato `PdfRegistry.sol` |
| **Almacenamiento** | IPFS vía Pinata |
| **Flujos** | Contratos PDF; verificación por hash; constancias notariadas desde Excel |
| **QR** | No implementado |
| **Solana** | No implementado |
| **Tests** | Contrato Solidity; backend sin tests automatizados |

---

## 2. Mapa funcional del sistema actual

### 2.1 Módulos de usuario (frontend)

| Pestaña | Componente | Función |
|---------|------------|---------|
| Emitir contrato | `ContractForm.jsx` | PDF legal → hash → IPFS → registro on-chain |
| Verificar contrato | `VerifyPdf.jsx` | Sube archivo, SHA-256, consulta blockchain e IPFS |
| Constancias notariadas | `PptxFromExcel.jsx` | Excel → PPTX + PDF → ZIP o registro masivo |

### 2.2 API REST (backend)

| Método | Ruta | Descripción |
|--------|------|-------------|
| `GET` | `/health` | Salud del servicio |
| `POST` | `/documents` | Emisión contrato PDF |
| `POST` | `/verify` | Verificación por `fileHashHex` |
| `POST` | `/pptx/excel` | Excel → ZIP PPTX |
| `POST` | `/pptx/excel/pdf` | Excel → ZIP PDF |
| `POST` | `/pptx/excel/register` | Excel → registro PPTX + PDF por fila |
| `POST` | `/pptx/rows` | JSON `{ rows }` → ZIP PPTX |
| `POST` | `/pptx/rows/pdf` | JSON `{ rows }` → ZIP PDF |
| `POST` | `/pptx/rows/register` | JSON `{ rows }` → registro masivo |

### 2.3 Servicios internos (backend)

| Archivo | Responsabilidad |
|---------|-----------------|
| `server.js` | Rutas HTTP |
| `pdfService.js` | PDF contratos y plantilla constancia (fallback) |
| `pptxService.js` | Placeholders en `en-blanco.pptx`, ZIP |
| `pptxToPdfService.js` | PPTX → PNG (LibreOffice) → PDF |
| `excelService.js` | Parseo Excel |
| `constanciaRegisterHelper.js` | PPTX + PDF → IPFS → blockchain (×2 por fila) |
| `pinataService.js` | Subida IPFS |
| `web3Service.js` | ethers.js — registro y verificación |

### 2.4 Smart contract

| Artefacto | Ubicación | Funciones |
|-----------|-----------|-----------|
| `PdfRegistry.sol` | `contrato/`, `frontend/contracts/` | `registerDocument`, `revokeDocument`, `getDocumentByHash`, `isValid` |

Estados: Inexistente, Activo, Revocado.

### 2.5 Diagrama — mapa funcional

![Mapa funcional — Web3 App (constancias + contratos)](docs/images/mapa-funcional.png)

*Componentes frontend, backend, servicios externos (Pinata, RPC, LibreOffice), IPFS y contrato en Sepolia. Notas en diagrama: QR no implementado; Solana no presente en código.*

---

## 3. Flujo Web2–Web3

### 3.1 Registro de constancia (implementado)

Por cada fila del Excel:

1. Generación PPTX desde plantilla `backend/assets/en-blanco.pptx`
2. Conversión a PDF (PPTX → PNG vía LibreOffice → PDF)
3. Cálculo SHA-256 de PPTX y PDF
4. Subida a IPFS (Pinata) — dos CIDs
5. Registro en Sepolia (`registerDocument`) — dos transacciones
6. Respuesta con enlaces IPFS, hashes y tx en Etherscan

![Flujo Web2 → Web3 — Registro de constancia (1 fila)](docs/images/flujo-registro-constancia.png)

### 3.2 Verificación documental (implementado)

1. Usuario sube PDF/PPTX en `VerifyPdf.jsx`
2. Hash SHA-256 en el navegador
3. `POST /verify` → consulta en contrato(s) Sepolia
4. Resultado: Válido / Revocado / No registrado + enlace IPFS

![Flujo de verificación documental](docs/images/flujo-verificacion.png)

*Sin QR: el usuario necesita el archivo o el hash.*

### 3.3 Arquitectura objetivo — Solana + QR (no implementado)

Especificación de producto futura: emisión → hash → IPFS → registro en Solana → QR embebido → verificación por escaneo.

![Flujo objetivo — Solana + QR (NO IMPLEMENTADO)](docs/images/flujo-objetivo-solana-qr.png)

### 3.4 Brecha: especificación vs código

| Paso | Estado |
|------|--------|
| Emisión (Excel / formularios) | ✅ |
| Hash SHA-256 | ✅ |
| IPFS (Pinata) | ✅ |
| Blockchain | ✅ Sepolia (EVM) — ❌ Solana |
| QR | ❌ |
| Verificación | ✅ por hash + IPFS (sin QR) |

---

## 4. Inventario de dependencias y servicios externos

### 4.1 Backend (npm)

| Paquete | Uso |
|---------|-----|
| express, cors | API HTTP |
| multer | Upload Excel |
| pdfkit | PDF |
| xlsx | Excel |
| jszip | ZIP masivos |
| axios, form-data | Pinata |
| ethers | Sepolia |
| dotenv | Configuración |

### 4.2 Frontend (npm)

| Paquete | Uso |
|---------|-----|
| react, react-dom | UI |
| vite, @vitejs/plugin-react | Build |
| hardhat, @nomicfoundation/hardhat-toolbox | Contrato / deploy |

### 4.3 Servicios externos

| Servicio | Rol | Variable / URL |
|----------|-----|----------------|
| Pinata | Pinning IPFS | `PINATA_JWT` |
| IPFS Gateway | Descarga | `gateway.pinata.cloud/ipfs/{cid}` |
| Alchemy / Infura | RPC Sepolia | `SEPOLIA_RPC_URL` |
| Wallet emisora | Firma txs | `PRIVATE_KEY` |
| PdfRegistry | On-chain | `CONTRACT_ADDRESS` |
| Sepolia Etherscan | Explorador | Enlaces en UI |
| LibreOffice | PPTX → PNG | `soffice` / `LIBREOFFICE_PATH` |
| Vercel | Frontend | `VITE_BACKEND_URL` |
| Render | Backend | Env vars |

### 4.4 Variables de entorno críticas

| Variable | Obligatoria |
|----------|-------------|
| `SEPOLIA_RPC_URL` | Sí |
| `PRIVATE_KEY` | Sí |
| `CONTRACT_ADDRESS` | Sí |
| `PINATA_JWT` | Sí |
| `VITE_BACKEND_URL` | Sí (producción) |
| `LIBREOFFICE_PATH` | No |

---

## 5. Áreas sin documentación o cobertura incompleta

| Área | Gap |
|------|-----|
| Solana | No hay programa ni SDK |
| QR | Sin generación ni lectura |
| API | Sin OpenAPI/Swagger |
| Backend | Sin tests de endpoints |
| Render | LibreOffice no documentado en producción |
| Seguridad | Sin guía de claves ni rate limiting |
| Revocación | Contrato sí; UI/API no |
| Observabilidad | Solo logs en consola |

---

## 6. Prompts para Claude (documento final)

Adjunta este README y las imágenes de `docs/images/` al chat. Usa los prompts según el entregable que necesites.

### Prompt A — Informe completo de auditoría

```
Redacta un informe técnico en español a partir del README.md del repo Web3_App y las cuatro imágenes en docs/images/:

1. mapa-funcional.png — mapa de componentes
2. flujo-registro-constancia.png — secuencia Web2–Web3 (registro)
3. flujo-verificacion.png — verificación
4. flujo-objetivo-solana-qr.png — arquitectura objetivo (no implementada)

Estructura del informe:
- Resumen ejecutivo
- Estado inicial del sistema
- Mapa funcional (incorpora la imagen 1 con pie de figura)
- Flujo emisión → hash → IPFS → blockchain → verificación (imágenes 2 y 3)
- Brecha vs especificación Solana + QR (imagen 4 como roadmap)
- Inventario de dependencias y servicios externos
- Áreas sin documentación y recomendaciones

No inventes funcionalidades. Sepolia es la cadena actual; Solana y QR están pendientes.
Formato: Markdown listo para exportar a Word/PDF, con tablas y referencias a figuras.
```

### Prompt B — Solo mapa funcional + inventario

```
Con README.md §2 y §4 de Web3_App, genera un documento corto:
- Descripción del mapa funcional (referencia: docs/images/mapa-funcional.png)
- Tabla de endpoints y servicios
- Inventario npm y servicios externos
Máximo 3 páginas, español técnico.
```

### Prompt C — Flujos Web2–Web3 para presentación

```
Elabora una sección "Flujos del sistema" para presentación ejecutiva usando:
- docs/images/flujo-registro-constancia.png
- docs/images/flujo-verificacion.png
- docs/images/flujo-objetivo-solana-qr.png

Para cada figura: 1 párrafo de contexto, pasos numerados y nota de qué está implementado hoy vs futuro.
```

### Prompt D — Matriz de brechas (Solana / QR)

```
A partir de README.md §3.4 y §5, crea una matriz brecha/análisis/impacto/recomendación para:
- Migración o integración Solana
- Implementación QR (generación en PDF + verificación por escaneo)
- Documentación API y tests backend
Prioriza por esfuerzo e impacto.
```

---

## 7. Referencias de código

| Flujo | Archivo |
|-------|---------|
| Registro constancia | `backend/src/constanciaRegisterHelper.js` |
| PPTX / Excel | `backend/src/pptxService.js`, `excelService.js` |
| PPTX → PDF | `backend/src/pptxToPdfService.js` |
| IPFS | `backend/src/pinataService.js` |
| Blockchain | `backend/src/web3Service.js` |
| Seguridad | `backend/src/middleware/security.js`, `docs/SEGURIDAD.md` |
| UI constancias | `frontend/src/PptxFromExcel.jsx` |
| UI verificación | `frontend/src/VerifyPdf.jsx` |
| Contrato | `contrato/PdfRegistry.sol` |

---

## 8. Diagramas (archivos en repositorio)

| Figura | Archivo |
|--------|---------|
| Mapa funcional | `docs/images/mapa-funcional.png` |
| Registro constancia | `docs/images/flujo-registro-constancia.png` |
| Verificación | `docs/images/flujo-verificacion.png` |
| Objetivo Solana + QR | `docs/images/flujo-objetivo-solana-qr.png` |

Para Claude: arrastra las cuatro imágenes junto con este README, o indica las rutas anteriores si Claude tiene acceso al repo.

---

## 9. Seguridad

Medidas activas: **Helmet**, **rate limiting**, **CORS**, **API_KEY**, límites de subida y validación de entrada.

**Local:** `cd backend && npm run setup:security` (sincroniza `API_KEY` y `VITE_API_KEY`).

**Producción:** ver checklist en [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md).
