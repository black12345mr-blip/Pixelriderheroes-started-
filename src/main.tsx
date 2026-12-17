import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__pixelRiderDeferredInstallPrompt = e as unknown as NonNullable<
      Window['__pixelRiderDeferredInstallPrompt']
    >;
  });
  try {
    if ('serviceWorker' in navigator) {
      registerSW({
        immediate: true,
        onRegisterError: () => {
          // Ignore service worker registration errors in restricted iframes
        },
      });
    }
  } catch {
    // Ignore restricted navigator.serviceWorker access
  }
}

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-[#090B10] text-[#F1EDE4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#121522] border-2 border-amber-500 p-5 space-y-3">
            <h1 className="text-base font-bold text-amber-300">เกิดข้อผิดพลาดในการโหลดเกม</h1>
            <p className="text-xs font-mono text-rose-300 break-words">{this.state.error.message}</p>
            <button
              onClick={() => {
                try {
                  window.localStorage.removeItem('pixel_rider_save_v0_2');
                } catch {
                  // Ignore storage access errors
                }
                window.location.reload();
              }}
              className="px-4 py-2 bg-amber-500 text-[#090B10] font-bold text-xs cursor-pointer"
            >
              รีเซ็ตเซฟและโหลดใหม่
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root')!;
rootEl.setAttribute('data-mounted', '1');
const bootFallbackEl = document.getElementById('boot-fallback');
if (bootFallbackEl) {
  bootFallbackEl.style.display = 'none';
}
createRoot(rootEl).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
