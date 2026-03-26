import React, { useState } from 'react';
import './App.css';
import './ContractForm.css';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ?? (import.meta.env.DEV ? '' : 'http://localhost:3001');
const BACKEND_URL_SAFE =
  typeof BACKEND_URL === 'string' ? BACKEND_URL.trim().replace(/\/+$/, '') : '';

function PptxFromExcel() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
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

      const url = BACKEND_URL_SAFE ? `${BACKEND_URL_SAFE}/pptx/excel` : '/pptx/excel';
      const response = await fetch(url, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || 'Error al generar ZIP de constancias PPTX');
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

      const url = BACKEND_URL_SAFE ? `${BACKEND_URL_SAFE}/pptx/excel/register` : '/pptx/excel/register';

      const response = await fetch(url, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || 'Error al generar/subir constancias PPTX');
      }

      const data = await response.json();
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
        Se generará un PPTX por fila usando el template en <code>backend/assets/en-blanco.pptx</code>,
        se subirá a IPFS y se registrará en blockchain.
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

        <button type="submit" className="submit-button" disabled={loading || !file || downloadingZip}>
          {loading ? 'Procesando constancias PPTX...' : '🚀 Generar, subir y registrar constancias PPTX'}
        </button>

        <button
          type="button"
          className="submit-button"
          onClick={handleDownloadZip}
          disabled={!file || loading || downloadingZip}
        >
          {downloadingZip ? 'Generando ZIP...' : '📦 Descargar ZIP con todas las constancias'}
        </button>
      </form>

      {error && (
        <div className="alert alert-error">
          <strong>❌ Error:</strong> {error}
        </div>
      )}

      {results && results.length > 0 && (
        <div className="alert alert-success">
          <h3>📄 Resultado de constancias PPTX</h3>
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
                    <td className="cell-hash">{row.data?.fileHashHex ? <code>{row.data.fileHashHex}</code> : '-'}</td>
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
                      {row.data?.txHash ? (
                        <a
                          href={`https://sepolia.etherscan.io/tx/${row.data.txHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Ver Tx
                        </a>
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

