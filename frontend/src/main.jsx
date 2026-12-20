import './adminAuthFetch.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import './pages/AdminAtmosphere.css'
import { MusicPlayerProvider } from './context/MusicPlayerContext.jsx'
import GlobalMusicPlayer from './components/GlobalMusicPlayer.jsx'
import OrientationGuard from './components/OrientationGuard.jsx'
import './mobile-layout.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <MusicPlayerProvider>
        <App />
        <GlobalMusicPlayer />
        <OrientationGuard />
      </MusicPlayerProvider>
    </BrowserRouter>
  </StrictMode>,
)
