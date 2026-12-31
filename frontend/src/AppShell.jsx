import './adminAuthFetch.js'
import { MusicPlayerProvider } from './context/MusicPlayerContext.jsx'
import GlobalMusicPlayer from './components/GlobalMusicPlayer.jsx'
import OrientationGuard from './components/OrientationGuard.jsx'
import App from './App.jsx'

export default function AppShell() {
  return (
    <MusicPlayerProvider>
      <App />
      <GlobalMusicPlayer />
      <OrientationGuard />
    </MusicPlayerProvider>
  )
}
