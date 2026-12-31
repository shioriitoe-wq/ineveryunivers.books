import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import PrelaunchGate from './PrelaunchGate.jsx'
import './pages/AdminAtmosphere.css'
import './mobile-layout.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <PrelaunchGate />
    </BrowserRouter>
  </StrictMode>,
)
