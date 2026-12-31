import '../pages/HomePage.css'
import './PrelaunchScreen.css'
import Stars from './Stars.jsx'
import Clouds from './Clouds.jsx'
import Dragonfly from './Dragonfly.jsx'
import Logo from './Logo.jsx'
import LaunchCountdown from './LaunchCountdown.jsx'
import background from '../assets/images/background-gradient.png'

export default function PrelaunchScreen({ site }) {
  return (
    <main className="home iu-prelaunch-screen">
      <img src={background} alt="" className="background" />
      <Stars />
      <Dragonfly />
      <Clouds />
      <Logo />
      <LaunchCountdown
        title={site?.countdown_title}
        message={site?.countdown_message}
        targetAt={site?.countdown_target_at}
      />
    </main>
  )
}
