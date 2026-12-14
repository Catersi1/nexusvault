import './services/pdfjsSetup';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

function showLoadError(message: string, detail?: string) {
  const root = document.getElementById('root');
  if (!root) return;
  root.innerHTML = `
    <div class="h-full flex flex-col items-center justify-center bg-slate-950 text-white p-8 text-center">
      <p class="text-sm font-semibold uppercase tracking-widest text-rose-400 mb-4">${message}</p>
      ${detail ? `<pre class="bg-slate-800 p-4 rounded-lg text-left text-xs text-rose-300 overflow-auto max-w-2xl max-h-48 mb-6">${detail}</pre>` : ''}
      <p class="text-xs text-slate-500 mb-4">Open Developer Tools (F12) → Console for details.</p>
      <p class="text-xs text-slate-500 mb-6">Then run <code class="bg-slate-800 px-2 py-1 rounded">npm run dev</code> and open <code class="bg-slate-800 px-2 py-1 rounded">http://localhost:3000</code></p>
      <button onclick="window.location.reload()" class="px-6 py-2 bg-indigo-600 rounded-lg font-semibold text-sm">Reload</button>
    </div>
  `;
}

(window as unknown as { __nexusBooted?: boolean }).__nexusBooted = true;

let appMounted = false;
const rootElement = document.getElementById('root');
if (!rootElement) {
  document.body.innerHTML = '<div class="p-8 text-center text-rose-400">Could not find #root</div>';
} else {
  try {
    class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
      declare readonly props: Readonly<{ children: React.ReactNode }>;
      state = { error: null as Error | null };
      static getDerivedStateFromError(error: Error) {
        return { error };
      }
      render() {
        if (this.state.error) {
          return (
            <div className="fixed inset-0 bg-slate-950 flex flex-col items-center justify-center p-8 text-center text-white">
              <h1 className="text-xl font-black uppercase tracking-widest mb-4">Something went wrong</h1>
              <pre className="bg-slate-800 p-4 rounded-lg text-left text-sm text-rose-300 overflow-auto max-w-2xl max-h-64 mb-6">
                {this.state.error.message}
              </pre>
              <button
                onClick={() => window.location.reload()}
                className="px-6 py-2 bg-indigo-600 rounded-lg font-semibold text-sm"
              >
                Reload
              </button>
            </div>
          );
        }
        return this.props.children;
      }
    }

    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </React.StrictMode>
    );
    appMounted = true;
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    showLoadError('App failed to start', err.message + (err.stack ? '\n\n' + err.stack : ''));
  }
}

window.addEventListener('error', (ev) => {
  if (!appMounted && document.getElementById('root')?.innerHTML?.includes('Loading DocuMind')) {
    showLoadError('Script error', (ev.message || String(ev)) + (ev.filename ? ' at ' + ev.filename : ''));
  }
});
window.addEventListener('unhandledrejection', (ev) => {
  if (!appMounted && document.getElementById('root')?.innerHTML?.includes('Loading DocuMind')) {
    showLoadError('Unhandled promise rejection', String(ev.reason));
  }
});
