import './config/appBrand.js';
import './lib/demoMaSocieteRepair.js';
import './lib/demoDataPurge.js';
import './lib/demoSeedLocalMode.js';
/** Bus session société — même logique que sous `dashboard.html` ; chargé une fois avec le shell React. */
import '../js/core/EspaceSessionBus.js';
import {
  isFinaxisApiCircuitOpen,
  openFinaxisApiCircuit,
  closeFinaxisApiCircuit,
  registerFinaxisCircuitFailure,
  registerFinaxisCircuitSuccess,
} from './lib/finaxisApiCircuit.js';
import {
  purgeLocalStorageIfOriginChanged,
  startFinaxisClient,
} from './bootstrap/shellRuntime.js';

if (typeof window !== 'undefined') {
  window.FinaxisApiCircuit = {
    isOpen: () => isFinaxisApiCircuitOpen(),
    open: (ms) => openFinaxisApiCircuit(ms),
    close: () => closeFinaxisApiCircuit(),
    registerFailure: (err) => registerFinaxisCircuitFailure(err),
    registerSuccess: () => registerFinaxisCircuitSuccess(),
  };
}

purgeLocalStorageIfOriginChanged();

import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import HubToastContainer from './components/HubToastContainer';
import HubDialogProvider from './components/HubDialogProvider.jsx';
import '../css/styles.css';
import '../css/theme-modern.css';
import '../css/native-views.css';

if (typeof document !== 'undefined') {
  document.body.classList.add('theme-modern');
  document.body.classList.add('theme-modern-v20');
}

function render() {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <HubDialogProvider>
            <App />
            <HubToastContainer />
          </HubDialogProvider>
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
}

async function bootFinaxisClient() {
  if (typeof window !== 'undefined') {
    try {
      const { warmFinaxisAppRegistry } = await import('./lib/storage/storagePlatformWorkspaces.js');
      await warmFinaxisAppRegistry();
    } catch (e) {
      console.warn('FinaxisAppRegistry (workspaces warm)', e);
    }
    try {
      const { warmNavigationRegistry } = await import('./lib/finaxisRegistryNavigation.js');
      await warmNavigationRegistry();
    } catch (e) {
      console.warn('FinaxisAppRegistry (navigation warm)', e);
    }
    try {
      const { hydrateHubPrimaryStorageFromIndexedDb } = await import('./lib/storage/finaxisHubPrimaryStorage.js');
      await hydrateHubPrimaryStorageFromIndexedDb();
    } catch (e) {
      console.warn('FinaxisAppRegistry (hub + session hydrate)', e);
    }
  }
  startFinaxisClient({
    apiUrl: import.meta.env.VITE_API_URL,
    render,
  });
}

bootFinaxisClient();
