import React, { useState } from 'react';
import './App.css';
import './ContractForm.css';
import { buildApiUrl, getApiAuthHeaders } from './api';

function PptxFromExcel() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingPdfZip, setDownloadingPdfZip] = useState(false);
  const [error, setError] = useState(null);
  const [results, setResults] = useState(null);

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (!selected) return;

    const allowedTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel'
    ];

    if (!allowedTypes.includes(selected.type) && !selected.name.match(/\.(xlsx?|XLSX?)$/)) {
      setError('Por favor selecciona un Excel (.xlsx o .xls)');
      setFile(null);
      setResults(null);
      return;
    }

    setFile(selected);
    setError(null);
    setResults(null);
  };

  const handleDownloadZip = async () => {
    if (!file) {
      setError('Selecciona un archivo Excel para generar el ZIP.');
      return;
    }

    setDownloadingZip(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const url = buildApiUrl('/pptx/excel');
      let response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: getApiAuthHeaders(),
          body: formData
        });
      } catch {
        throw new Error(
          'No se pudo conectar con el backend. Revisa VITE_BACKEND_URL en Vercel y CORS en Render.'
        );
      }

      if (!response.ok) {
        const text = await response.text();
        let message = text;
        try {
          message = JSON.parse(text).error || text;
        } catch {
          /* ignore */
        }
        throw new Error(message || 'Error al generar ZIP de constancias PPTX');
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `constancias_pptx_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error('❌ Error al descargar ZIP:', err);
      setError(err.message || 'Error al descargar ZIP');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadPdfZip = async () => {
    if (!file) {
      setError('Selecciona un archivo Excel para generar el ZIP en PDF.');
      return;
    }

    setDownloadingPdfZip(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const url = buildApiUrl('/pptx/excel/pdf');
      let response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: getApiAuthHeaders(),
          body: formData
        });
      } catch {
        throw new Error(
          'No se pudo conectar con el backend. Revisa VITE_BACKEND_URL en Vercel y CORS en Render.'
        );
      }

      if (!response.ok) {
        const text = await response.text();
        let message = text;
        try {
          message = JSON.parse(text).error || text;
        } catch {
          /* ignore */
        }
        throw new Error(message || 'Error al generar ZIP de constancias en PDF');
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `constancias_pdf_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error('❌ Error al descargar ZIP PDF:', err);
      setError(err.message || 'Error al descargar ZIP PDF');
    } finally {
      setDownloadingPdfZip(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Selecciona un archivo Excel con las constancias.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const data = await (async () => {
        const url = buildApiUrl('/pptx/excel/register');
        let response;
        try {
          response = await fetch(url, {
            method: 'POST',
            headers: getApiAuthHeaders(),
            body: formData
          });
        } catch {
          throw new Error(
            'No se pudo conectar con el backend. Revisa VITE_BACKEND_URL en Vercel y CORS en Render.'
          );
        }
        const text = await response.text();
        let parsed = null;
        try {
          parsed = text ? JSON.parse(text) : null;
        } catch {
          if (!response.ok) throw new Error(text.slice(0, 200) || 'Error al registrar constancias');
        }
        if (!response.ok) {
          throw new Error(parsed?.error || text || 'Error al registrar constancias');
        }
        return parsed;
      })();

      setResults(data.results || []);
    } catch (err) {
      console.error('❌ Error al generar/subir constancias PPTX:', err);
      setError(err.message || 'Error al generar/subir constancias PPTX');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tab-content">
      <h2>Emisión de Constancias Notariadas</h2>
      <p className="description">
        Sube un Excel con las columnas: <strong>Nombre, Curso, Fecha, Duración, Lugar, Descripción, Firma</strong>.
        Se generará un PPTX por fila con el template <code>backend/assets/en-blanco.pptx</code>.
        El PDF de cada constancia es la diapositiva exportada a imagen y embebida en PDF (mismos datos).
        Al registrar, PPTX y PDF se suben a IPFS y cada uno queda anclado en blockchain (dos transacciones por fila).
      </p>

      <form onSubmit={handleSubmit} className="contract-form">
        <div className="form-group">
          <label htmlFor="excelFilePptx">📊 Excel para generar PPTX</label>
          <input
            type="file"
            id="excelFilePptx"
            accept=".xlsx,.xls"
            onChange={handleFileChange}
            disabled={loading}
          />
          {file && (
            <p style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
              Archivo seleccionado: <strong>{file.name}</strong>
            </p>
          )}
        </div>

        <button
          type="submit"
          className="submit-button"
          disabled={loading || !file || downloadingZip || downloadingPdfZip}
        >
          {loading ? 'Procesando constancias...' : '🚀 Generar, subir y registrar (PPTX + PDF en IPFS y blockchain)'}
        </button>

        <button
          type="button"
          className="submit-button"
          onClick={handleDownloadZip}
          disabled={!file || loading || downloadingZip || downloadingPdfZip}
        >
          {downloadingZip ? 'Generando ZIP...' : '📦 Descargar ZIP (todas las constancias PPTX)'}
        </button>

        <button
          type="button"
          className="submit-button"
          onClick={handleDownloadPdfZip}
          disabled={!file || loading || downloadingZip || downloadingPdfZip}
        >
          {downloadingPdfZip ? 'Generando PDF...' : '📄 Descargar ZIP (todas las constancias en PDF)'}
        </button>
      </form>

      {error && (
        <div className="alert alert-error">
          <strong>❌ Error:</strong> {error}
        </div>
      )}

      {results && results.length > 0 && (
        <div className="alert alert-success">
          <h3>📄 Resultado de constancias</h3>
          <p style={{ marginBottom: '0.5rem' }}>
            Total filas procesadas: <strong>{results.length}</strong>
          </p>
          <div className="result-section results-table-wrapper">
            <table className="results-table">
              <thead>
                <tr>
                  <th># Fila</th>
                  <th>Archivo</th>
                  <th>Nombre</th>
                  <th>Curso</th>
                  <th>Estado</th>
                  <th>Hash</th>
                  <th>PPTX</th>
                  <th>PDF</th>
                  <th>Tx</th>
                </tr>
              </thead>
              <tbody>
                {results.map((row) => (
                  <tr key={row.row}>
                    <td>{row.row}</td>
                    <td className="cell-file">{row.data?.fileName || '-'}</td>
                    <td className="cell-name">{row.data?.nombre || '-'}</td>
                    <td className="cell-course">{row.data?.curso || '-'}</td>
                    <td style={{ color: row.success ? 'green' : 'red' }}>
                      {row.success ? '✅ OK' : '❌ Error'}
                    </td>
                    <td className="cell-hash">
                      {row.data?.fileHashHex ? (
                        <code title={row.data.pdfFileHashHex ? `PDF: ${row.data.pdfFileHashHex}` : undefined}>
                          {row.data.fileHashHex}
                        </code>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>
                      {row.data?.ipfsDownloadUrl || row.data?.ipfsUrl ? (
                        <a
                          href={row.data?.ipfsDownloadUrl || row.data?.ipfsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={row.data?.fileName || true}
                        >
                          Descargar PPTX
                        </a>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>
                      {row.data?.pdfIpfsDownloadUrl || row.data?.pdfIpfsUrl ? (
                        <a
                          href={row.data?.pdfIpfsDownloadUrl || row.data?.pdfIpfsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={row.data?.pdfFileName || true}
                        >
                          Descargar PDF
                        </a>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>
                      {row.data?.txHash ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <a
                            href={`https://sepolia.etherscan.io/tx/${row.data.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Tx PPTX
                          </a>
                          {row.data?.pdfTxHash ? (
                            <a
                              href={`https://sepolia.etherscan.io/tx/${row.data.pdfTxHash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Tx PDF
                            </a>
                          ) : null}
                        </div>
                      ) : row.error ? (
                        <span title={row.error}>{row.error.slice(0, 24)}…</span>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default PptxFromExcel;

