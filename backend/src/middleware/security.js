const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const { secureCompareStrings } = require('../securityConfig');

const IS_PROD = process.env.NODE_ENV === 'production';

function parseAllowedOrigins() {
  const raw = process.env.CORS_ORIGINS || process.env.ALLOWED_ORIGINS || '';
  const fromEnv = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const frontendUrl = process.env.FRONTEND_URL?.trim();
  if (frontendUrl && !fromEnv.includes(frontendUrl)) {
    fromEnv.push(frontendUrl);
  }

  if (fromEnv.length) return fromEnv;

  if (!IS_PROD) {
    return [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ];
  }

  return [];
}

function isOriginAllowed(origin, allowedList) {
  if (!origin) return true;

  if (allowedList.includes(origin)) return true;

  if (process.env.CORS_ALLOW_VERCEL !== 'false') {
    try {
      const { protocol, hostname } = new URL(origin);
      if (protocol === 'https:' && hostname.endsWith('.vercel.app')) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

function createCorsMiddleware() {
  const allowed = parseAllowedOrigins();

  return cors({
    origin(origin, callback) {
      if (isOriginAllowed(origin, allowed)) {
        return callback(null, true);
      }
      return callback(new Error('Origen no permitido por CORS'));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
    maxAge: 600
  });
}

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_GENERAL_MAX || '200', 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' }
});

const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_WRITE_MAX || '30', 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Límite de operaciones de escritura alcanzado. Espera unos minutos.' }
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_REGISTER_MAX || '10', 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Límite de registros on-chain alcanzado por hora.' }
});

function requireApiKey(req, res, next) {
  const expected = process.env.API_KEY?.trim();
  const allowInsecureDev = process.env.ALLOW_INSECURE_DEV === 'true';

  if (!expected) {
    if (IS_PROD) {
      return res.status(503).json({
        error: 'API no configurada: falta API_KEY en el servidor.'
      });
    }
    if (allowInsecureDev) {
      return next();
    }
    return res.status(503).json({
      error: 'API_KEY no configurada. Añádela a backend/.env o usa ALLOW_INSECURE_DEV=true solo en local.'
    });
  }

  const provided =
    req.get('X-API-Key') ||
    (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();

  if (!provided || !secureCompareStrings(provided, expected)) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  return next();
}

const EXCEL_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/octet-stream'
]);

const maxFileBytes = parseInt(process.env.MAX_UPLOAD_MB || '10', 10) * 1024 * 1024;

function excelFileFilter(_req, file, cb) {
  const name = (file.originalname || '').toLowerCase();
  const okExt = /\.xlsx?$/.test(name);
  const okMime = !file.mimetype || EXCEL_MIMES.has(file.mimetype);

  if (okExt && okMime) return cb(null, true);
  return cb(new Error('Solo se permiten archivos Excel (.xlsx, .xls)'));
}

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileBytes, files: 1 },
  fileFilter: excelFileFilter
});

function handleMulterError(err, req, res, next) {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: `Archivo demasiado grande. Máximo ${process.env.MAX_UPLOAD_MB || '10'} MB.`
    });
  }
  if (err.message?.includes('Excel')) {
    return res.status(400).json({ error: err.message });
  }
  return next(err);
}

function sanitizeErrorMessage(err) {
  if (!IS_PROD) return err?.message || 'Error interno';
  const msg = String(err?.message || '');
  if (/PRIVATE_KEY|PINATA|RPC|LibreOffice|0x[a-fA-F0-9]{40}/i.test(msg)) {
    return 'Error al procesar la solicitud';
  }
  if (msg.length > 200) return 'Error al procesar la solicitud';
  return msg || 'Error interno';
}

function globalErrorHandler(err, req, res, _next) {
  if (err?.message === 'Origen no permitido por CORS') {
    return res.status(403).json({ error: 'Origen no permitido' });
  }
  console.error(`❌ ${req.method} ${req.path}:`, err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: sanitizeErrorMessage(err) });
}

function getMaxExcelRows() {
  return parseInt(process.env.MAX_EXCEL_ROWS || '100', 10);
}

function getMaxJsonRows() {
  return parseInt(process.env.MAX_JSON_ROWS || '100', 10);
}

function assertRowCount(count, max, label = 'filas') {
  if (count > max) {
    const err = new Error(`Máximo ${max} ${label} por solicitud`);
    err.status = 400;
    throw err;
  }
}

module.exports = {
  helmet: helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false
  }),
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
};
