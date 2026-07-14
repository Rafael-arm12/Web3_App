#!/usr/bin/env node
/**
 * Genera API_KEY en backend/.env y VITE_API_KEY en frontend/.env (mismo valor).
 * Uso: npm run setup:security  (desde backend/)
 */
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const backendEnv = path.join(__dirname, '..', '.env');
const frontendEnv = path.join(__dirname, '..', '..', 'frontend', '.env');

function readEnv(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return fs.readFileSync(filePath, 'utf8');
}

function getVar(content, name) {
  const match = content.match(new RegExp(`^${name}=(.+)$`, 'm'));
  return match ? match[1].trim() : '';
}

function appendVar(filePath, name, value) {
  const line = `\n# Seguridad — generado por npm run setup:security\n${name}=${value}\n`;
  fs.appendFileSync(filePath, line, 'utf8');
}

function main() {
  let backendContent = readEnv(backendEnv);
  let apiKey = getVar(backendContent, 'API_KEY');

  if (!apiKey) {
    apiKey = crypto.randomBytes(32).toString('hex');
    if (!fs.existsSync(backendEnv)) {
      console.error('No existe backend/.env. Copia backend/.env.example primero.');
      process.exit(1);
    }
    appendVar(backendEnv, 'API_KEY', apiKey);
    console.log('✅ API_KEY añadida a backend/.env');
  } else {
    console.log('ℹ️  API_KEY ya existe en backend/.env');
  }

  if (!fs.existsSync(frontendEnv)) {
    console.warn('⚠️  No existe frontend/.env; crea uno desde frontend/.env.example');
    return;
  }

  const frontendContent = readEnv(frontendEnv);
  const viteKey = getVar(frontendContent, 'VITE_API_KEY');

  if (viteKey !== apiKey) {
    appendVar(frontendEnv, 'VITE_API_KEY', apiKey);
    console.log('✅ VITE_API_KEY sincronizada en frontend/.env');
  } else {
    console.log('ℹ️  VITE_API_KEY ya coincide en frontend/.env');
  }

  console.log('\nReinicia backend y frontend. En Render/Vercel usa el mismo valor en API_KEY y VITE_API_KEY.');
}

main();
