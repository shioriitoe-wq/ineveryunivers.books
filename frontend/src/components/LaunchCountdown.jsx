import { useEffect, useMemo, useState } from "react";
import "./LaunchCountdown.css";

function getParts(target, now) {
  const remaining = Math.max(0, target - now);
  const totalSeconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export default function LaunchCountdown({ title, message, targetAt }) {
  const target = useMemo(() => new Date(targetAt).getTime(), [targetAt]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parts = getParts(target, now);
  const units = [
    [parts.days, "dnů"],
    [parts.hours, "hodin"],
    [parts.minutes, "minut"],
    [parts.seconds, "sekund"],
  ];

  return (
    <section className="launch-countdown" aria-label="Odpočet do spuštění webu">
      <div className="launch-countdown-panel">
        <h1>{title || "Brány vesmíru se brzy otevřou"}</h1>
        {message && <p className="launch-countdown-message">{message}</p>}
        <div className="launch-countdown-units">
          {units.map(([value, label]) => (
            <div className="launch-countdown-unit" key={label}>
              <strong>{String(value).padStart(2, "0")}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
