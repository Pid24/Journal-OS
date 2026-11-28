import React from 'react';
import { useApp } from '../../state/AppContext';

export const ToastBar: React.FC = () => {
  const { toast, switchView } = useApp();
  if (!toast.visible) return null;

  return (
    <div id="app-toast" className="app-toast" role="status">
      <span className="toast-icon">✓</span>
      <span className="toast-msg">{toast.message}</span>
      {toast.showBankAction && (
        <button
          type="button"
          className="toast-action-btn"
          onClick={() => switchView('bank', { tab: 'archive' })}
        >
          Lihat Bank
        </button>
      )}
    </div>
  );
};
