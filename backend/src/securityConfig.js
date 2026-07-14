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

  const apiKey = process.env.API_KEY?.trim();
  const cors = process.env.CORS_ORIGINS?.trim() || process.env.FRONTEND_URL?.trim();
  const allowInsecureDev = process.env.ALLOW_INSECURE_DEV === 'true';

  if (!apiKey) {
    if (IS_PROD) {
      warnings.push(
        'API_KEY no definida: el servicio arranca, pero emitir/registrar responderá 503 hasta configurarla en Render.'
      );
    } else if (!allowInsecureDev) {
      warnings.push(
        'API_KEY no definida. Ejecuta npm run setup:security o define ALLOW_INSECURE_DEV=true solo en local.'
      );
    }
  } else if (apiKey.length < 32) {
    warnings.push('API_KEY debería tener al menos 32 caracteres.');
  }

  if (IS_PROD && !cors) {
    warnings.push(
      'CORS_ORIGINS o FRONTEND_URL no definidos: configura la URL de Vercel en Render para que el frontend pueda conectar.'
    );
  }

  if (!process.env.PINATA_JWT?.trim()) warnings.push('PINATA_JWT no configurado.');
  if (!process.env.SEPOLIA_RPC_URL?.trim()) warnings.push('SEPOLIA_RPC_URL no configurado.');
  if (!process.env.PRIVATE_KEY?.trim()) warnings.push('PRIVATE_KEY no configurado.');
  if (!process.env.CONTRACT_ADDRESS?.trim()) warnings.push('CONTRACT_ADDRESS no configurado.');

  return { warnings };
}

module.exports = {
  secureCompareStrings,
  validateSecurityConfig
};
