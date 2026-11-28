import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/theme.css';
import './styles/react-overrides.css';
import { AppProvider } from './state/AppContext';
import { App } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </React.StrictMode>
);
