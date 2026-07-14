const fs = require('fs').promises;
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const PDFDocument = require('pdfkit');

const execFileAsync = promisify(execFile);

const SOFFICE_CANDIDATES = [
  process.env.LIBREOFFICE_PATH,
  '/opt/homebrew/bin/soffice',
  '/usr/local/bin/soffice',
  'soffice',
  '/usr/bin/soffice',
  '/usr/lib/libreoffice/program/soffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice'
].filter(Boolean);

async function findSofficePath() {
  for (const candidate of SOFFICE_CANDIDATES) {
    try {
      await execFileAsync(candidate, ['--version'], { timeout: 8000 });
      return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Une una o más imágenes PNG en un único PDF (una página por imagen).
 * @param {Buffer[]} pngBuffers
 * @returns {Promise<Buffer>}
 */
function buildPdfFromPngBuffers(pngBuffers) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ autoFirstPage: false, margin: 0 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = 595.28;
    const pageH = 841.89;

    for (const buf of pngBuffers) {
      doc.addPage({ size: [pageW, pageH], margin: 0 });
      doc.image(buf, 0, 0, {
        fit: [pageW, pageH],
        align: 'center',
        valign: 'center'
      });
    }

    doc.end();
  });
}

/**
 * Convierte un PPTX en memoria a PDF: exportación headless a PNG vía LibreOffice y armado del PDF con la imagen.
 *
 * Requiere LibreOffice instalado en el servidor, o la variable LIBREOFFICE_PATH apuntando al binario `soffice`.
 */
async function convertPptxBufferToPdfBuffer(pptxBuffer) {
  if (!Buffer.isBuffer(pptxBuffer) || !pptxBuffer.length) {
    throw new Error('Buffer PPTX inválido');
  }

  const soffice = await findSofficePath();
  if (!soffice) {
    throw new Error(
      'LibreOffice no está disponible. Instálalo o define LIBREOFFICE_PATH con la ruta al ejecutable soffice ' +
        '(necesario para exportar PPTX a imagen y generar el PDF).'
    );
  }

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'constancia-pptx-'));
  const baseName = 'constancia';
  const pptxPath = path.join(tmp, `${baseName}.pptx`);

  try {
    await fs.writeFile(pptxPath, pptxBuffer);

    await execFileAsync(
      soffice,
      [
        '--headless',
        '--nologo',
        '--nofirststartwizard',
        '--convert-to',
        'png',
        '--outdir',
        tmp,
        pptxPath
      ],
      {
        timeout: 120000,
        env: { ...process.env, HOME: tmp }
      }
    );

    const files = (await fs.readdir(tmp))
      .filter((f) => f.toLowerCase().endsWith('.png'))
      .sort();

    if (!files.length) {
      throw new Error(
        'LibreOffice no produjo archivos PNG. Verifica la instalación y que el PPTX sea válido.'
      );
    }

    const pngBuffers = await Promise.all(
      files.map((f) => fs.readFile(path.join(tmp, f)))
    );

    return await buildPdfFromPngBuffers(pngBuffers);
  } finally {
    try {
      await fs.rm(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

async function isLibreOfficeAvailable() {
  return Boolean(await findSofficePath());
}

function isLibreOfficeOrExportError(msg) {
  return /LibreOffice|no produjo archivos PNG/i.test(String(msg || ''));
}

/**
 * PDF de constancia: idealmente captura del PPTX (LibreOffice → PNG → PDF).
 * Si LibreOffice no está instalado o falla la exportación, usa la plantilla PDF de texto del proyecto (mismos datos del Excel).
 *
 * @param {Buffer} pptxBuffer
 * @param {object} [payload] - nombre, curso, fecha, duracion, lugar, descripcion, firma
 * @returns {Promise<{ buffer: Buffer, source: 'slide' | 'template' }>}
 */
async function getConstanciaPdfBuffer(pptxBuffer, payload) {
  try {
    const buffer = await convertPptxBufferToPdfBuffer(pptxBuffer);
    return { buffer, source: 'slide' };
  } catch (e) {
    const msg = e.message || e;
    const pdfService = require('./pdfService');
    const p = payload || {};
    const complete =
      p.nombre &&
      p.curso &&
      p.fecha &&
      p.duracion &&
      p.lugar &&
      p.descripcion &&
      p.firma;

    if (!isLibreOfficeOrExportError(msg)) {
      throw e;
    }
    if (!complete) {
      throw new Error(
        'LibreOffice no está disponible y esta fila tiene datos incompletos; no se puede generar el PDF. ' +
          'Completa todas las columnas en el Excel o instala LibreOffice para exportar el PPTX a PDF.'
      );
    }

    console.warn(
      '⚠️ PDF desde diapositiva no disponible (LibreOffice). Generando PDF con plantilla de texto y los mismos datos del Excel.'
    );
    const buffer = await pdfService.generateCertificatePdf({
      nombre: p.nombre,
      curso: p.curso,
      fecha: p.fecha,
      duracion: p.duracion,
      lugar: p.lugar,
      descripcion: p.descripcion,
      firma: p.firma
    });
    return { buffer, source: 'template' };
  }
}

module.exports = {
  convertPptxBufferToPdfBuffer,
  getConstanciaPdfBuffer,
  isLibreOfficeAvailable
};
