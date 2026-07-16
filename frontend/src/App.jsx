import React, { useState } from 'react';
import './App.css';
import ContractForm from './ContractForm';
import VerifyPdf from './VerifyPdf';
import PptxFromExcel from './PptxFromExcel';
import { getBackendConfigError } from './api';

function App() {
  const [activeTab, setActiveTab] = useState('issue');
  const configError = getBackendConfigError();

  return (
    <div className="App">
      <header className="App-header">
        <h1>🔐 Sistema Web3 - Registro de Contratos PDF</h1>
        <p className="subtitle">IPFS + Pinata + Blockchain (Sepolia)</p>
      </header>

      {configError && (
        <div
          className="alert alert-error"
          style={{ maxWidth: '900px', margin: '0 auto 1rem', padding: '1rem' }}
        >
          <strong>⚙️ Configuración requerida:</strong> {configError}
        </div>
      )}

      <nav className="tabs">