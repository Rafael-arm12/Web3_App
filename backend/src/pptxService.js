const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { getConstanciaPdfBuffer } = require('./pptxToPdfService');

const TEMPLATE_PATH = path.join(__dirname, '..', 'assets', 'en-blanco.pptx');

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replacePlaceholderRobust(xml, token, value) {
  // 1) Reemplazo directo (rápido)
  let out = xml.split(token).join(value);

  // 2) Reemplazo robusto: token fragmentado por tags XML (runs de PPT)
  // Ejemplo: {{dura</a:t><a:t>cion}}
  const chars = Array.from(token).map((ch) => escapeRegex(ch));
  const pattern = chars.join('(?:<[^>]+>)*');
  const regex = new RegExp(pattern, 'g');
  out = out.replace(regex, value);

  return out;
}

async function generatePptxBufferFromTemplate(templateBuffer, row, index) {
  const zip = await JSZip.loadAsync(templateBuffer);

  const replacements = [
    ['{{nombre}}', escapeXml(row.nombre)],
    ['{{curso}}', escapeXml(row.curso)],
    ['{{lugar}}', escapeXml(row.lugar)],
    ['{{fecha}}', escapeXml(row.fecha)],
    ['{{duracion}}', escapeXml(row.duracion)],
    ['{{descripcion}}', escapeXml(row.descripcion)],
    ['{{firma}}', escapeXml(row.firma)]
  ];

  const fileNames = Object.keys(zip.files);

  // Como el template tiene 1 solo slide, reemplazamos solo en el (los) XML del slide.
  // Esto reduce riesgo de tocar otras partes del PPT (layout/master).
  for (const fileName of fileNames) {
    if (!fileName.startsWith('ppt/slides/') || !fileName.endsWith('.xml')) continue;

    const entry = zip.files[fileName];
    if (!entry) continue;

    let xml = await entry.async('string');

    for (const [token, value] of replacements) {
      if (!value && value !== '') continue;
      xml = replacePlaceholderRobust(xml, token, value);
    }

    zip.file(fileName, xml);
  }

  const pptxBuffer = await zip.generateAsync({ type: 'nodebuffer' });
  return pptxBuffer;
}

async function generatePptxEntriesFromRows(rows) {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(
      `No encuentro el template PowerPoint en: ${TEMPLATE_PATH}. Copia el archivo en-blanco.pptx dentro de backend/assets.`
    );
  }

  const templateBuffer = fs.readFileSync(TEMPLATE_PATH);

  const entries = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const pptxBuffer = await generatePptxBufferFromTemplate(templateBuffer, row, i + 1);

    const safeNombre = String(row.nombre || '').replace(/[^\w\-]+/g, '_').slice(0, 40) || `fila_${i + 1}`;
    entries.push({
      row: row.index || i + 1,
      fileName: `Constancia_${safeNombre}_${i + 1}.pptx`,
      buffer: pptxBuffer,
      payload: row
    });
  }

  return entries;
}

async function generatePptxZipFromRows(rows) {
  const entries = await generatePptxEntriesFromRows(rows);
  const outZip = new JSZip();
  for (const entry of entries) {
    outZip.file(entry.fileName, entry.buffer);
  }

  const zipBuffer = await outZip.generateAsync({ type: 'nodebuffer' });
  return zipBuffer;
}

/**
 * Mismo origen que generatePptxZipFromRows pero cada fila se exporta a PDF (PPTX → PNG → PDF).
 */
async function generatePdfZipFromRows(rows) {
  const entries = await generatePptxEntriesFromRows(rows);
  const outZip = new JSZip();

  for (const entry of entries) {
    const { buffer: pdfBuffer } = await getConstanciaPdfBuffer(entry.buffer, entry.payload);
    const pdfName = entry.fileName.replace(/\.pptx$/i, '.pdf');
    outZip.file(pdfName, pdfBuffer);
  }

  return outZip.generateAsync({ type: 'nodebuffer' });
}

module.exports = {
  generatePptxZipFromRows,
  generatePptxEntriesFromRows,
  generatePdfZipFromRows
};

