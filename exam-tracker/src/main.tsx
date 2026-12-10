import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthProvider } from './auth/AuthContext'
import { releaseParentServiceWorker } from './lib/releaseParentSw'
import './index.css'
import App from './App.tsx'

void releaseParentServiceWorker()

// Ask mobile Chrome to keep IndexedDB (notes / PDFs) under storage pressure
void (async () => {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist()
  } catch {
    /* ignore */
  }
})()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
