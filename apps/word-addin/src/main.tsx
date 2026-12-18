import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'

interface WindowWithOffice extends Window {
  Office?: {
    onReady?: (callback: () => void) => Promise<void> | void
  }
}

function mount() {
  const container = document.getElementById('root')
  if (!container) return
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// SAFETY: window.Office is provided at runtime by Microsoft's hosted office.js script or our mocked E2E harness.
const office = (window as WindowWithOffice).Office
if (office?.onReady) {
  void office.onReady(mount)
} else {
  mount()
}
