const crypto = require('crypto');
const pinataService = require('./pinataService');
const web3Service = require('./web3Service');
const { getConstanciaPdfBuffer } = require('./pptxToPdfService');

function isRowComplete(payload) {
  const { nombre, curso, fecha, duracion, lugar, descripcion, firma } = payload || {};
  return Boolean(nombre && curso && fecha && duracion && lugar && descripcion && firma);
}

/**
 * Genera PPTX + PDF (imagen del slide), sube ambos a IPFS y registra ambos hashes en blockchain.
 *
 * @param {object} entry - Salida de generatePptxEntriesFromRows
 * @returns {Promise<{ row: number, success: boolean, error?: string, data?: object }>}
 */
async function registerOneConstancia(entry) {
  const { row, fileName, buffer, payload } = entry;
  const { nombre, curso, fecha, duracion, lugar, descripcion, firma } = payload || {};

  if (!isRowComplete(payload)) {
    return {
      row,
      success: false,
      error:
        'Fila incompleta: se requieren nombre, curso, fecha, duracion, lugar, descripcion y firma'
    };
  }

  try {
    const pptxBuffer = buffer;
    const pptxFileName = fileName;
    const { buffer: pdfBuffer, source: pdfSource } = await getConstanciaPdfBuffer(
      pptxBuffer,
      payload
    );
    const pdfFileName = pptxFileName.replace(/\.pptx$/i, '.pdf');

    const pptxHash = crypto.createHash('sha256').update(pptxBuffer).digest();
    const pptxFileHashHex = '0x' + pptxHash.toString('hex');

    const pdfHash = crypto.createHash('sha256').update(pdfBuffer).digest();
    const pdfFileHashHex = '0x' + pdfHash.toString('hex');

    const pptxCid = await pinataService.pinFileToIPFS(pptxBuffer, { name: pptxFileName });
    const pptxIpfsUrl = `https://gateway.pinata.cloud/ipfs/${pptxCid}`;
    const pptxIpfsDownloadUrl = `${pptxIpfsUrl}?filename=${encodeURIComponent(
      pptxFileName
    )}&download=true`;
    const pptxTxHash = await web3Service.registerDocument(pptxHash, pptxCid);

    const pdfCid = await pinataService.pinFileToIPFS(pdfBuffer, { name: pdfFileName });
    const pdfIpfsUrl = `https://gateway.pinata.cloud/ipfs/${pdfCid}`;
    const pdfIpfsDownloadUrl = `${pdfIpfsUrl}?filename=${encodeURIComponent(
      pdfFileName
    )}&download=true`;
    const pdfTxHash = await web3Service.registerDocument(pdfHash, pdfCid);

    return {
      row,
      success: true,
      data: {
        fileName: pptxFileName,
        nombre,
        curso,
        fileHashHex: pptxFileHashHex,
        ipfsCid: pptxCid,
        ipfsUrl: pptxIpfsUrl,
        ipfsDownloadUrl: pptxIpfsDownloadUrl,
        txHash: pptxTxHash,
        pdfFileName,
        pdfFileHashHex,
        pdfIpfsCid: pdfCid,
        pdfIpfsUrl,
        pdfIpfsDownloadUrl,
        pdfTxHash,
        pdfSource
      }
    };
  } catch (err) {
    console.error(`❌ Error registrando constancia (fila ${row}):`, err);
    return {
      row,
      success: false,
      error: err.message || 'Error al subir/registrar constancia'
    };
  }
}

module.exports = {
  registerOneConstancia,
  isRowComplete
};
