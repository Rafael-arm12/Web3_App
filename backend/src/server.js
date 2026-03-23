require('dotenv').config();

const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const multer = require('multer');
const pdfService = require('./pdfService');
const pinataService = require('./pinataService');
const web3Service = require('./web3Service');
const { parseCertificatesExcel } = require('./excelService');
const { generatePptxZipFromRows, generatePptxEntriesFromRows } = require('./pptxService');

const app = express();
const PORT = process.env.PORT || 3001;
const upload = multer({ storage: multer.memoryStorage() });

// Middleware
app.use(cors());
app.use(express.json());

// Endpoint de salud
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'Backend Web3 PDF Registry funcionando correctamente' });
});

// Endpoint POST /documents - Flujo A: Emisión y resguardo de PDF
app.post('/documents', async (req, res) => {
  try {
    const { clientName, serviceDescription, consecutiveNumber } = req.body;

    // Validación de datos
    if (!clientName || !serviceDescription || !consecutiveNumber) {
      return res.status(400).json({ 
        error: 'Faltan datos requeridos: clientName, serviceDescription, consecutiveNumber' 
      });
    }

    console.log('📄 Generando PDF para:', { clientName, serviceDescription, consecutiveNumber });

    // 1. Generar PDF con plantilla legal
    const pdfBuffer = await pdfService.generateContractPdf({
      clientName,
      serviceDescription,
      consecutiveNumber,
      contractDate: new Date().toISOString().split('T')[0]
    });

    console.log('✅ PDF generado, tamaño:', pdfBuffer.length, 'bytes');

    // 2. Calcular hash SHA-256 del PDF
    const fileHash = crypto.createHash('sha256').update(pdfBuffer).digest();
    const fileHashHex = '0x' + fileHash.toString('hex');

    console.log('🔐 Hash SHA-256 calculado:', fileHashHex);

    // 3. Subir PDF a IPFS vía Pinata
    const ipfsCid = await pinataService.pinFileToIPFS(pdfBuffer, {
      name: `contract-${consecutiveNumber}.pdf`
    });

    console.log('📌 PDF subido a IPFS, CID:', ipfsCid);

    // 4. Registrar en blockchain
    const txHash = await web3Service.registerDocument(fileHash, ipfsCid);
    console.log('⛓️ Transacción enviada:', txHash);

    const ipfsUrl = `https://gateway.pinata.cloud/ipfs/${ipfsCid}`;

    return res.status(201).json({
      fileHashHex,
      ipfsCid,
      ipfsUrl,
      txHash
    });
  } catch (err) {
    console.error('❌ Error en POST /documents:', err);
    return res.status(500).json({ error: err.message || 'Error al procesar el documento' });
  }
});

// Endpoint POST /pptx/excel - Genera N PPTX desde un Excel (1 constancia por fila)
app.post('/pptx/excel', upload.single('file'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Se requiere un archivo Excel en el campo "file"' });
    }

    const rows = parseCertificatesExcel(req.file.buffer);
    if (!rows.length) {
      return res.status(400).json({ error: 'El archivo Excel no contiene filas de datos' });
    }

    const zipBuffer = await generatePptxZipFromRows(rows);

    const fileName = `constancias_pptx_${Date.now()}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(zipBuffer);
  } catch (err) {
    console.error('❌ Error en POST /pptx/excel:', err);
    return res.status(500).json({ error: err.message || 'Error al generar PPTX' });
  }
});

// Endpoint POST /pptx/excel/register - Genera PPTX por fila, sube a IPFS y registra en blockchain
app.post('/pptx/excel/register', upload.single('file'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Se requiere un archivo Excel en el campo "file"' });
    }

    const rows = parseCertificatesExcel(req.file.buffer);
    if (!rows.length) {
      return res.status(400).json({ error: 'El archivo Excel no contiene filas de datos' });
    }

    const entries = await generatePptxEntriesFromRows(rows);
    const results = [];

    for (const entry of entries) {
      const { row, fileName, buffer, payload } = entry;
      const { nombre, curso, fecha, duracion, lugar, descripcion, firma } = payload || {};

      if (!nombre || !curso || !fecha || !duracion || !lugar || !descripcion || !firma) {
        results.push({
          row,
          success: false,
          error: 'Fila incompleta: se requieren nombre, curso, fecha, duracion, lugar, descripcion y firma'
        });
        continue;
      }

      try {
        const pptxBuffer = buffer;
        const pptxFileName = fileName;
        const fileHash = crypto.createHash('sha256').update(pptxBuffer).digest();
        const fileHashHex = '0x' + fileHash.toString('hex');

        const ipfsCid = await pinataService.pinFileToIPFS(pptxBuffer, {
          name: pptxFileName
        });
        const ipfsUrl = `https://gateway.pinata.cloud/ipfs/${ipfsCid}`;
        const ipfsDownloadUrl = `${ipfsUrl}?filename=${encodeURIComponent(pptxFileName)}&download=true`;
        const txHash = await web3Service.registerDocument(fileHash, ipfsCid);

        results.push({
          row,
          success: true,
          data: {
            fileName: pptxFileName,
            nombre,
            curso,
            fileHashHex,
            ipfsCid,
            ipfsUrl,
            ipfsDownloadUrl,
            txHash
          }
        });
      } catch (err) {
        console.error(`❌ Error registrando constancia PPTX en fila ${row}:`, err);
        results.push({
          row,
          success: false,
          error: err.message || 'Error al subir/registrar constancia'
        });
      }
    }

    return res.status(201).json({ results });
  } catch (err) {
    console.error('❌ Error en POST /pptx/excel/register:', err);
    return res.status(500).json({ error: err.message || 'Error al registrar constancias PPTX' });
  }
});

// Endpoint POST /pptx/rows - Genera N PPTX desde JSON (útil para Add-in de Excel)
app.post('/pptx/rows', async (req, res) => {
  try {
    const { rows } = req.body || {};
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ error: 'Se requiere { rows: [...] }' });
    }

    const zipBuffer = await generatePptxZipFromRows(rows);

    const fileName = `constancias_pptx_${Date.now()}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.send(zipBuffer);
  } catch (err) {
    console.error('❌ Error en POST /pptx/rows:', err);
    return res.status(500).json({ error: err.message || 'Error al generar PPTX' });
  }
});

// Endpoint POST /pptx/rows/register - Variante para Add-in: recibe rows JSON y registra
app.post('/pptx/rows/register', async (req, res) => {
  try {
    const { rows } = req.body || {};
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(400).json({ error: 'Se requiere { rows: [...] }' });
    }

    const normalizedRows = rows.map((r, idx) => ({
      index: idx + 1,
      nombre: (r?.nombre || '').toString().trim(),
      curso: (r?.curso || '').toString().trim(),
      fecha: (r?.fecha || '').toString().trim(),
      duracion: (r?.duracion || '').toString().trim(),
      lugar: (r?.lugar || '').toString().trim(),
      descripcion: (r?.descripcion || '').toString().trim(),
      firma: (r?.firma || '').toString().trim()
    }));

    const entries = await generatePptxEntriesFromRows(normalizedRows);
    const results = [];

    for (const entry of entries) {
      const { row, fileName, buffer, payload } = entry;
      const { nombre, curso, fecha, duracion, lugar, descripcion, firma } = payload || {};

      if (!nombre || !curso || !fecha || !duracion || !lugar || !descripcion || !firma) {
        results.push({
          row,
          success: false,
          error: 'Fila incompleta: se requieren nombre, curso, fecha, duracion, lugar, descripcion y firma'
        });
        continue;
      }

      try {
        const pptxBuffer = buffer;
        const pptxFileName = fileName;
        const fileHash = crypto.createHash('sha256').update(pptxBuffer).digest();
        const fileHashHex = '0x' + fileHash.toString('hex');
        const ipfsCid = await pinataService.pinFileToIPFS(pptxBuffer, { name: pptxFileName });
        const ipfsUrl = `https://gateway.pinata.cloud/ipfs/${ipfsCid}`;
        const ipfsDownloadUrl = `${ipfsUrl}?filename=${encodeURIComponent(pptxFileName)}&download=true`;
        const txHash = await web3Service.registerDocument(fileHash, ipfsCid);

        results.push({
          row,
          success: true,
          data: {
            fileName: pptxFileName,
            nombre,
            curso,
            fileHashHex,
            ipfsCid,
            ipfsUrl,
            ipfsDownloadUrl,
            txHash
          }
        });
      } catch (err) {
        console.error(`❌ Error registrando constancia PPTX en fila ${row}:`, err);
        results.push({
          row,
          success: false,
          error: err.message || 'Error al subir/registrar constancia'
        });
      }
    }

    return res.status(201).json({ results });
  } catch (err) {
    console.error('❌ Error en POST /pptx/rows/register:', err);
    return res.status(500).json({ error: err.message || 'Error al registrar constancias PPTX' });
  }
});

// Endpoint POST /verify - Flujo B: Verificación de PDF
app.post('/verify', async (req, res) => {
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
    const ipfsUrl = doc.ipfsCid
      ? `https://gateway.pinata.cloud/ipfs/${doc.ipfsCid}`
      : null;

    const contractAddr = doc._contractAddress || process.env.CONTRACT_ADDRESS || '';
    const contractAddressMasked = contractAddr ? `${contractAddr.slice(0, 10)}...${contractAddr.slice(-8)}` : null;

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
    return res.status(500).json({ error: err.message || 'Error al verificar el documento' });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Servidor backend en http://localhost:${PORT}`);
  const addresses = web3Service.getVerifyContractAddresses();
  if (addresses.length) {
    console.log(`📋 Verificación: ${addresses.length} contrato(s) (actual + anteriores). Los PDFs registrados siempre saldrán como Válidos.`);
  } else {
    console.warn('⚠️  CONTRACT_ADDRESS no configurado en .env; la verificación fallará hasta que lo configures.');
  }
});