const crypto = require('crypto');

const IS_PROD = process.env.NODE_ENV === 'production';

function secureCompareStrings(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function validateSecurityConfig() {
  const warnings = [];
  const errors = [];

  const apiKey = process.env.API_KEY?.trim();
  const cors = process.env.CORS_ORIGINS?.trim();
  const allowInsecureDev = process.env.ALLOW_INSECURE_DEV === 'true';

  if (!apiKey) {
    if (IS_PROD) {
      errors.push('API_KEY es obligatoria en producción.');
    } else if (!allowInsecureDev) {
      warnings.push(
        'API_KEY no definida. Define API_KEY en backend/.env o ALLOW_INSECURE_DEV=true solo para pruebas locales.'
      );
    }
  } else if (apiKey.length < 32) {
    warnings.push('API_KEY debería tener al menos 32 caracteres.');
  }

  if (IS_PROD && !cors) {
    errors.push('CORS_ORIGINS es obligatorio en producción (URL de Vercel).');
  }

  if (!process.env.PINATA_JWT?.trim()) warnings.push('PINATA_JWT no configurado.');
  if (!process.env.SEPOLIA_RPC_URL?.trim()) warnings.push('SEPOLIA_RPC_URL no configurado.');
  if (!process.env.PRIVATE_KEY?.trim()) warnings.push('PRIVATE_KEY no configurado.');
  if (!process.env.CONTRACT_ADDRESS?.trim()) warnings.push('CONTRACT_ADDRESS no configurado.');

  return { warnings, errors, ok: errors.length === 0 };
}

module.exports = {
  secureCompareStrings,
  validateSecurityConfig
};
