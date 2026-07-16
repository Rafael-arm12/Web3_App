require('dotenv').config();

const express = require('express');
const crypto = require('crypto');
const pdfService = require('./pdfService');
const pinataService = require('./pinataService');
const web3Service = require('./web3Service');
const { parseCertificatesExcel } = require('./excelService');
const {
  generatePptxZipFromRows,
  generatePptxEntriesFromRows,
  generatePdfZipFromRows
} = require('./pptxService');
const { registerOneConstancia } = require('./constanciaRegisterHelper');
const { validateSecurityConfig } = require('./securityConfig');
const {
  helmet,
  createCorsMiddleware,
  generalLimiter,
  writeLimiter,
  registerLimiter,
  requireApiKey,
  excelUpload,
  handleMulterError,
  globalErrorHandler,
  sanitizeErrorMessage,
  getMaxExcelRows,
  getMaxJsonRows,
  assertRowCount
} = require('./middleware/security');

const app = express();
const PORT = process.env.PORT || 3001;

app.set('trust proxy', 1);

app.use(helmet);
app.use(createCorsMiddleware());
app.use(generalLimiter);
app.use(express.json({ limit: '1mb' }));

const excelSingle = (req, res, next) => {
  excelUpload.single('file')(req, res, (err) => {
    if (err) return handleMulterError(err, req, res, next);
    return next();
  });
};

const FIELD_MAX = 500;

function sanitizeText(value, maxLen = FIELD_MAX) {
  if (value == null) return '';
  return String(value).trim().slice(0, maxLen);
}

function validateDocumentBody(body) {
  const clientName = sanitizeText(body?.clientName, 200);
  const serviceDescription = sanitizeText(body?.serviceDescription, FIELD_MAX);
  const consecutiveNumber = sanitizeText(body?.consecutiveNumber, 64);

  if (!clientName || !serviceDescription || !consecutiveNumber) {
    const err = new Error('Faltan datos requeridos: clientName, serviceDescription, consecutiveNumber');
    err.status = 400;
    throw err;
  }

  if (!/^[\w\-.]+$/.test(consecutiveNumber)) {
    const err = new Error('consecutiveNumber solo puede contener letras, números, guiones y puntos');
    err.status = 400;
    throw err;
  }

  return { clientName, serviceDescription, consecutiveNumber };
}

function normalizeJsonRows(rows) {
  const max = getMaxJsonRows();
  assertRowCount(rows.length, max, 'filas en JSON');

  return rows.map((r, idx) => ({
    index: idx + 1,
    nombre: sanitizeText(r?.nombre, 200),
    curso: sanitizeText(r?.curso, 200),
    fecha: sanitizeText(r?.fecha, 64),
    duracion: sanitizeText(r?.duracion, 64),
    lugar: sanitizeText(r?.lugar, 200),
    descripcion: sanitizeText(r?.descripcion, FIELD_MAX),
    firma: sanitizeText(r?.firma, 200)
  }));
}

function parseExcelUpload(req) {
  if (!req.file?.buffer) {
    const err = new Error('Se requiere un archivo Excel en el campo "file"');
    err.status = 400;
    throw err;
  }
  const rows = parseCertificatesExcel(req.file.buffer);
  assertRowCount(rows.length, getMaxExcelRows());
  if (!rows.length) {
    const err = new Error('El archivo Excel no contiene filas de datos');
    err.status = 400;
    throw err;
  }
  return rows;
}

app.get('/health', (req, res) => {
  const apiKeySet = Boolean(process.env.API_KEY?.trim());
  res.json({
    status: 'OK',
    message: 'Backend Web3 PDF Registry funcionando correctamente',
    security: {
      apiKeyConfigured: apiKeySet,
      apiKeyEnforced: apiKeySet,
      corsRestricted: Boolean(
        process.env.CORS_ORIGINS?.trim() || process.env.FRONTEND_URL?.trim()
      ),
      vercelOriginsAllowed: process.env.CORS_ALLOW_VERCEL !== 'false'
    }
  });
});

app.post('/documents', writeLimiter, requireApiKey, async (req, res) => {
  try {
    const { clientName, serviceDescription, consecutiveNumber } = validateDocumentBody(req.body);

    const pdfBuffer = await pdfService.generateContractPdf({
      clientName,
      serviceDescription,
      consecutiveNumber,
      contractDate: new Date().toISOString().split('T')[0]
    });

    const fileHash = crypto.createHash('sha256').update(pdfBuffer).digest();
    const fileHashHex = '0x' + fileHash.toString('hex');

    const ipfsCid = await pinataService.pinFileToIPFS(pdfBuffer, {
      name: `contract-${consecutiveNumber}.pdf`
    });

    const txHash = await web3Service.registerDocument(fileHash, ipfsCid);
    const ipfsUrl = `https://gateway.pinata.cloud/ipfs/${ipfsCid}`;

    return res.status(201).json({
      fileHashHex,
      ipfsCid,
      ipfsUrl,
      txHash
    });
  } catch (err) {
    console.error('❌ Error en POST /documents:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/pptx/excel', writeLimiter, requireApiKey, excelSingle, async (req, res) => {
  try {
    const rows = parseExcelUpload(req);
    const zipBuffer = await generatePptxZipFromRows(rows);
    const fileName = `constancias_pptx_${Date.now()}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(zipBuffer);
  } catch (err) {
    console.error('❌ Error en POST /pptx/excel:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/pptx/excel/pdf', writeLimiter, requireApiKey, excelSingle, async (req, res) => {
  try {
    const rows = parseExcelUpload(req);
    const zipBuffer = await generatePdfZipFromRows(rows);
    const fileName = `constancias_pdf_${Date.now()}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(zipBuffer);
  } catch (err) {
    console.error('❌ Error en POST /pptx/excel/pdf:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/pptx/excel/register', registerLimiter, requireApiKey, excelSingle, async (req, res) => {
  try {
    const rows = parseExcelUpload(req);
    const entries = await generatePptxEntriesFromRows(rows);
    const results = [];

    for (const entry of entries) {
      results.push(await registerOneConstancia(entry));
    }

    return res.status(201).json({ results });
  } catch (err) {
    console.error('❌ Error en POST /pptx/excel/register:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/pptx/rows', writeLimiter, requireApiKey, async (req, res) => {
  try {
    const { rows } = req.body || {};
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ error: 'Se requiere { rows: [...] }' });
    }

    const zipBuffer = await generatePptxZipFromRows(normalizeJsonRows(rows));
    const fileName = `constancias_pptx_${Date.now()}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(zipBuffer);
  } catch (err) {
    console.error('❌ Error en POST /pptx/rows:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/pptx/rows/pdf', writeLimiter, requireApiKey, async (req, res) => {
  try {
    const { rows } = req.body || {};
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ error: 'Se requiere { rows: [...] }' });
    }

    const zipBuffer = await generatePdfZipFromRows(normalizeJsonRows(rows));
    const fileName = `constancias_pdf_${Date.now()}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(zipBuffer);
  } catch (err) {
    console.error('❌ Error en POST /pptx/rows/pdf:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/pptx/rows/register', registerLimiter, requireApiKey, async (req, res) => {
  try {
    const { rows } = req.body || {};
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ error: 'Se requiere { rows: [...] }' });
    }

    const entries = await generatePptxEntriesFromRows(normalizeJsonRows(rows));
    const results = [];

    for (const entry of entries) {
      results.push(await registerOneConstancia(entry));
    }

    return res.status(201).json({ results });
  } catch (err) {
    console.error('❌ Error en POST /pptx/rows/register:', err);
    const status = err.status || 500;
    return res.status(status).json({ error: sanitizeErrorMessage(err) });
  }
});

app.post('/verify', writeLimiter, async (req, res) => {
  try {
    let { fileHashHex } = req.body;
    if (typeof fileHashHex === 'string') fileHashHex = fileHashHex.trim();

    if (!fileHashHex || typeof fileHashHex !== 'string') {
      return res.status(400).json({ error: 'Se requiere fileHashHex en el cuerpo de la petición' });
    }

    const hex = fileHashHex.startsWith('0x') ? fileHashHex.slice(2).trim() : fileHashHex.trim();
    if (hex.length !== 64 || !/^[0-9a-fA-F]+$/.test(hex)) {
      return res.status(400).json({ error: 'fileHashHex debe ser un hash SHA-256 en hexadecimal (64 caracteres)' });
    }

    const fileHash = Buffer.from(hex, 'hex');
    const doc = await web3Service.getDocumentByHashAny(fileHash);

    const statusMap = { 0: 'No registrado', 1: 'Válido', 2: 'Revocado' };
    const statusText = statusMap[doc.status] ?? 'Desconocido';
    const ipfsUrl = doc.ipfsCid ? `https://gateway.pinata.cloud/ipfs/${doc.ipfsCid}` : null;

    const contractAddr = doc._contractAddress || process.env.CONTRACT_ADDRESS || '';
    const contractAddressMasked = contractAddr
      ? `${contractAddr.slice(0, 10)}...${contractAddr.slice(-8)}`
      : null;

    return res.json({
      fileHashHex,
      ipfsCid: doc.ipfsCid || null,
      issuer: doc.issuer,
      timestamp: doc.timestamp ? Number(doc.timestamp) : null,
      status: statusText,
      ipfsUrl,
      isValid: doc.status === 1,
      contractAddressMasked
    });
  } catch (err) {
    console.error('❌ Error en POST /verify:', err);
    return res.status(500).json({ error: sanitizeErrorMessage(err) });
  }
});

app.use(globalErrorHandler);

const { warnings } = validateSecurityConfig();
for (const w of warnings) console.warn(`⚠️  Seguridad: ${w}`);

app.listen(PORT, () => {
  console.log(`🚀 Servidor backend en http://localhost:${PORT}`);
  if (process.env.API_KEY?.trim()) {
    console.log('🔐 API_KEY activa: las rutas de escritura exigen X-API-Key');
  } else {
    console.warn(
      '⚠️  API_KEY no definida en el servidor (Render Environment). ' +
        'Las rutas de escritura están abiertas con CORS + rate limit. ' +
        'Recomendado: añade API_KEY en Render y VITE_API_KEY en Vercel (mismo valor).'
    );
  }
  const addresses = web3Service.getVerifyContractAddresses();
  if (addresses.length) {
    console.log(
      `📋 Verificación: ${addresses.length} contrato(s) (actual + anteriores). Los PDFs registrados siempre saldrán como Válidos.`
    );
  } else {
    console.warn('⚠️  CONTRACT_ADDRESS no configurado en .env; la verificación fallará hasta que lo configures.');
  }
});
