import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/kit/ErrorBoundary.tsx';
import { installAutoReloadListeners } from './lib/autoReload.ts';
import './index.css';

installAutoReloadListeners();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary label="Party Hub">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
