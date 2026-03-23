const XLSX = require('xlsx');

/**
 * Parsea un buffer de Excel y devuelve una lista de filas normalizadas.
 *
 * Formatos soportados (flexibles):
 * - Hoja 1 contiene encabezados con estos campos (case/acentos no importan):
 *   Nombre, Curso, Fecha, Duración, Lugar, Descripción, Firma
 * - Desde la fila 2 en adelante, cada fila es una constancia.
 *
 * @param {Buffer} fileBuffer
 * @returns {Array<{ index:number, nombre:string, curso:string, fecha:string, duracion:string, lugar:string, descripcion:string, firma:string }>}
 */
function parseCertificatesExcel(fileBuffer) {
  let workbook;
  try {
    workbook = XLSX.read(fileBuffer, { type: 'buffer' });
  } catch (e) {
    throw new Error('El archivo no es un Excel válido (.xlsx/.xls)');
  }

  if (!workbook.SheetNames || !workbook.SheetNames.length) {
    return [];
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];

  const rows = XLSX.utils.sheet_to_json(sheet, {
    defval: '',
    raw: false
  });

  if (!rows.length) {
    return [];
  }

  const safe = (value) => (typeof value === 'string' ? value.trim() : String(value || '').trim());
  const normalize = (s) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '');

  const headers = Object.keys(rows[0] || {});
  const headerByNorm = {};
  for (const h of headers) {
    headerByNorm[normalize(h)] = h;
  }

  const findHeader = (predicate) => headers.find((h) => predicate(normalize(h)));

  const hNombre = findHeader((n) => n === 'nombre' || n.includes('nombre'));
  const hCurso = findHeader((n) => n === 'curso' || n.includes('curso'));
  const hFecha = findHeader((n) => n === 'fecha' || n.includes('fecha'));
  const hDuracion = findHeader((n) => n === 'duracion' || n.includes('duracion'));
  const hLugar = findHeader((n) => n === 'lugar' || n.includes('lugar'));
  const hDescripcion = findHeader((n) => n === 'descripcion' || n.includes('descripcion'));
  const hFirma = findHeader((n) => n === 'firma' || n.includes('firma'));

  const missing = [];
  if (!hNombre) missing.push('Nombre');
  if (!hCurso) missing.push('Curso');
  if (!hFecha) missing.push('Fecha');
  if (!hDuracion) missing.push('Duración');
  if (!hLugar) missing.push('Lugar');
  if (!hDescripcion) missing.push('Descripción');
  if (!hFirma) missing.push('Firma');

  if (missing.length) {
    throw new Error(
      `El Excel debe contener columnas para constancias: ${missing.join(', ')}. Encabezados detectados: ${headers.join(
        ', '
      )}`
    );
  }

  return rows
    .map((row, index) => {
      const hasContent =
        safe(row[hNombre]) !== '' ||
        safe(row[hCurso]) !== '' ||
        safe(row[hFecha]) !== '' ||
        safe(row[hDuracion]) !== '' ||
        safe(row[hLugar]) !== '' ||
        safe(row[hDescripcion]) !== '' ||
        safe(row[hFirma]) !== '';
      if (!hasContent) return null;

      return {
        index: index + 1,
        nombre: safe(row[hNombre]),
        curso: safe(row[hCurso]),
        fecha: safe(row[hFecha]),
        duracion: safe(row[hDuracion]),
        lugar: safe(row[hLugar]),
        descripcion: safe(row[hDescripcion]),
        firma: safe(row[hFirma])
      };
    })
    .filter(Boolean);
}

module.exports = {
  parseCertificatesExcel
};

