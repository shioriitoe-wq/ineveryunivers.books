import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import CommentPanel from "../components/CommentPanel";
import VideoPlayer from "../components/VideoPlayer";
import "./CalendarPage.css";

import dayBackground from "../assets/images/calenderday.webp";
import nightBackground from "../assets/images/calendernight.webp";
import calendarLogo from "../assets/images/library-logo.png";
import commentsCalendar from "../assets/images/commentscalender.webp";

import SecretSymbol from "../components/SecretSymbol";
const THEME_STORAGE_KEY = "iu-calendar-theme";
const API_BASE =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD
    ? "https://ineveryunivers-books-api.onrender.com/api"
    : "http://localhost:5000/api");
const MONTHS = [
  "leden", "únor", "březen", "duben", "květen", "červen",
  "červenec", "srpen", "září", "říjen", "listopad", "prosinec",
];
const WEEKDAYS = ["PO", "ÚT", "ST", "ČT", "PÁ", "SO", "NE"];

function automaticTheme(date = new Date()) {
  const hour = date.getHours();
  return hour >= 5 && hour < 17 ? "day" : "night";
}

function nextThemeBoundary(date = new Date()) {
  const next = new Date(date);
  const hour = date.getHours();
  if (hour >= 5 && hour < 17) next.setHours(17, 0, 0, 0);
  else {
    next.setHours(5, 0, 0, 0);
    if (hour >= 17) next.setDate(next.getDate() + 1);
  }
  return next.getTime();
}

function readThemePreference() {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || "null");
    if (saved?.mode && ["day", "night"].includes(saved.mode) && Number(saved.expiresAt) > Date.now()) return saved;
  } catch {
    // If local storage is unavailable, use the automatic theme.
  }
  return { mode: "auto", expiresAt: 0 };
}

function CalendarIcon({ name }) {
  if (name === "sun") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.8"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>;
  }
  if (name === "moon") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.7 8.7 0 1 0 20.5 14.2Z"/></svg>;
  }
  return null;
}

function buildMonthDays(year, month) {
  const firstDay = new Date(year, month, 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
  return Array.from({ length: totalCells }, (_, index) => {
    const day = index - mondayOffset + 1;
    return day >= 1 && day <= daysInMonth ? day : null;
  });
}

function rubricClassName(name = "") {
  const normalized = String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (normalized.includes("novink")) return "novinka";
  if (normalized.includes("knih")) return "kniha";
  if (normalized.includes("kapitol")) return "kapitola";
  if (normalized.includes("vide")) return "video";
  if (normalized.includes("pisnick")) return "pisnicka";
  if (normalized.includes("temat") || normalized.includes("tema")) return "tema";
  if (normalized.includes("rubrik")) return "rubrika";
  return "rubrika";
}

function RubricSymbol({ value, className = "" }) {
  const isImage = typeof value === "string" && (value.startsWith("/") || /^https?:\/\//i.test(value));
  return isImage
    ? <img className={`calendar-rubric-symbol ${className}`} src={value} alt="" />
    : <span className={`calendar-rubric-emoji ${className}`} aria-hidden="true">{value || "✨"}</span>;
}

function CalendarPage() {
  const [clock, setClock] = useState(() => new Date());
  const [preference, setPreference] = useState(readThemePreference);
  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState("");
  const [expandedGroup, setExpandedGroup] = useState(null);
  const [reminderEventIds, setReminderEventIds] = useState([]);
  const [reminderSaving, setReminderSaving] = useState(false);
  const [reminderNotice, setReminderNotice] = useState("");
  const [showConstellationMessage, setShowConstellationMessage] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  useEffect(() => {
    if (!showConstellationMessage) return undefined;
    const closeOnEscape = (event) => { if (event.key === "Escape") setShowConstellationMessage(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showConstellationMessage]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const month = `${visibleMonth.year}-${String(visibleMonth.month + 1).padStart(2, "0")}`;
    setEventsLoading(true);
    setEventsError("");
    setExpandedGroup(null);
    fetch(`${API_BASE}/community/calendar/events?month=${month}`)
      .then((response) => {
        if (!response.ok) throw new Error("Události kalendáře se nepodařilo načíst.");
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setEvents(Array.isArray(data.events) ? data.events : []);
      })
      .catch((error) => {
        if (!cancelled) {
          setEvents([]);
          setEventsError(error.message || "Události kalendáře se nepodařilo načíst.");
        }
      })
      .finally(() => {
        if (!cancelled) setEventsLoading(false);
      });
    return () => { cancelled = true; };
  }, [visibleMonth]);

  useEffect(() => {
    if (preference.mode !== "auto" && preference.expiresAt <= clock.getTime()) {
      const automatic = { mode: "auto", expiresAt: 0 };
      setPreference(automatic);
      try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(automatic)); } catch { /* Optional storage. */ }
    }
  }, [clock, preference]);

  const theme = preference.mode === "auto" ? automaticTheme(clock) : preference.mode;
  const background = theme === "day" ? dayBackground : nightBackground;
  const days = useMemo(() => buildMonthDays(visibleMonth.year, visibleMonth.month), [visibleMonth]);
  const today = new Date(clock.getFullYear(), clock.getMonth(), clock.getDate());
  const isCurrentMonth = visibleMonth.year === today.getFullYear() && visibleMonth.month === today.getMonth();

  const eventsByDay = useMemo(() => {
    const grouped = {};
    events.forEach((event) => {
      const date = String(event.event_date || "").slice(0, 10);
      const day = Number(date.slice(8, 10));
      if (!day) return;
      const categoryKey = event.category_id == null ? "uncategorized" : String(event.category_id);
      const key = `${date}:${categoryKey}`;
      if (!grouped[day]) grouped[day] = {};
      if (!grouped[day][key]) {
        grouped[day][key] = {
          key,
          categoryName: event.category_name || "Ostatní",
          times: [],
          categoryClass: rubricClassName(event.category_name || ""),
          icon: event.category_icon || "✨",
          events: [],
        };
      }
      grouped[day][key].events.push(event);
      const eventTime = String(event.event_time || "").slice(0, 5);
      if (eventTime && !grouped[day][key].times.includes(eventTime)) grouped[day][key].times.push(eventTime);
    });
    return grouped;
  }, [events]);

  const selectedGroup = expandedGroup
    ? (eventsByDay[expandedGroup.day] || {})[expandedGroup.key] || null
    : null;

  const selectedEventIds = selectedGroup
    ? selectedGroup.events.map((event) => Number(event.id)).filter(Boolean)
    : [];
  const selectedEventIdsKey = selectedEventIds.join(",");

  useEffect(() => {
    let cancelled = false;
    const token = sessionStorage.getItem("userToken");
    setReminderNotice("");
    if (!selectedEventIdsKey || !token) {
      setReminderEventIds([]);
      return () => { cancelled = true; };
    }
    fetch(`${API_BASE}/notifications/calendar-reminders?event_ids=${encodeURIComponent(selectedEventIdsKey)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => {
        if (!response.ok) throw new Error("Nepodařilo se načíst stav připomínky.");
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setReminderEventIds(Array.isArray(data.event_ids) ? data.event_ids.map(Number) : []);
      })
      .catch(() => {
        if (!cancelled) setReminderEventIds([]);
      });
    return () => { cancelled = true; };
  }, [selectedEventIdsKey]);

  async function toggleCalendarReminder() {
    const token = sessionStorage.getItem("userToken");
    if (!token) {
      setReminderNotice("Nejdřív se přihlas, ať víme, komu máme připomínku poslat.");
      return;
    }
    if (!selectedEventIds.length) return;
    const enabled = !selectedEventIds.every((id) => reminderEventIds.includes(id));
    setReminderSaving(true);
    setReminderNotice("");
    try {
      const response = await fetch(`${API_BASE}/notifications/calendar-reminders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ event_ids: selectedEventIds, enabled }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Připomínku se nepodařilo uložit.");
      setReminderEventIds(enabled ? data.event_ids.map(Number) : []);
      setReminderNotice(enabled
        ? "Malá připomínka na cestě… Připomeneme ti to den předem. Slibujeme, že nebudeme spamovat tvé nebohé mozkové buňky!"
        : "Připomínání je vypnuté.");
    } catch (error) {
      setReminderNotice(error.message || "Připomínku se nepodařilo uložit.");
    } finally {
      setReminderSaving(false);
    }
  }

  function changeMonth(amount) {
    setVisibleMonth((current) => {
      const date = new Date(current.year, current.month + amount, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  }

  function selectTheme(mode) {
    const next = mode === "auto"
      ? { mode: "auto", expiresAt: 0 }
      : { mode, expiresAt: nextThemeBoundary(new Date()) };
    setPreference(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next)); } catch { /* Optional storage. */ }
  }

  return (
    <main className={`calendar-page calendar-theme-${theme}`} style={{ "--calendar-background": `url("${background}")` }}>
      <div className="calendar-background" aria-hidden="true" />
      <div className="calendar-stars" aria-hidden="true" />
      <div className="calendar-content">
        <header className="calendar-topbar">
          <Link to="/community" className="calendar-back"><span aria-hidden="true">‹</span> ZPĚT DO KOMUNITY</Link>
          <img className="calendar-brand-logo" src={calendarLogo} alt="InEveryUniverse" />
          <div className="calendar-theme-switch" role="group" aria-label="Vzhled kalendáře">
            <button type="button" className={preference.mode === "auto" ? "is-active" : ""} onClick={() => selectTheme("auto")} title="Automaticky podle místního času" aria-label="Automatický režim">A</button>
            <button type="button" className={preference.mode === "day" ? "is-active" : ""} onClick={() => selectTheme("day")} title="Denní režim" aria-label="Denní režim"><CalendarIcon name="sun"/></button>
            <button type="button" className={preference.mode === "night" ? "is-active" : ""} onClick={() => selectTheme("night")} title="Noční režim" aria-label="Noční režim"><CalendarIcon name="moon"/></button>
          </div>
        </header>

        <section className="calendar-main" aria-label="Měsíční kalendář">
          <div className="calendar-month-nav">
            <button type="button" onClick={() => changeMonth(-1)} aria-label="Předchozí měsíc">‹</button>
            <h2>{MONTHS[visibleMonth.month]} {visibleMonth.year}</h2>
            <button type="button" onClick={() => changeMonth(1)} aria-label="Následující měsíc">›</button>
            {theme === "night" && <SecretSymbol eggKey="calendar_constellation" image="/odznaky/Interakce/souhvezdi.webp" alt="Souhvězdí Nadrženého Thea – otevřít tajnou zprávu" className="iu-secret-symbol-constellation" onActivate={() => setShowConstellationMessage(true)} />}
          </div>

          <div className="calendar-grid" role="grid" aria-label={`${MONTHS[visibleMonth.month]} ${visibleMonth.year}`} style={{ "--calendar-week-count": days.length / 7 }}>
            {WEEKDAYS.map((weekday) => <div className="calendar-weekday" role="columnheader" key={weekday}>{weekday}</div>)}
            {days.map((day, index) => {
              const isToday = Boolean(day && isCurrentMonth && day === today.getDate());
              return (
                <div
                  className={`calendar-day${day ? " has-date" : " is-empty"}${isToday ? " is-today" : ""}`}
                  role="gridcell"
                  aria-label={day ? `${day}. ${MONTHS[visibleMonth.month]} ${visibleMonth.year}${isToday ? ", dnes" : ""}` : undefined}
                  aria-current={isToday ? "date" : undefined}
                  key={`${visibleMonth.year}-${visibleMonth.month}-${index}`}
                >
                  {day && <span className="calendar-day-number">{day}</span>}
                  {day && eventsByDay[day] && (
                    <div className="calendar-day-rubrics">
                      {Object.values(eventsByDay[day]).map((group) => (
                        <button
                          type="button"
                          className={`calendar-rubric-trigger rubric-${group.categoryClass}`}
                          key={group.key}
                          onClick={() => setExpandedGroup({ day, key: group.key })}
                          title={`Zobrazit: ${group.categoryName}`}
                          aria-label={`Otevřít rubriku ${group.categoryName}, ${group.events.length} ${group.events.length === 1 ? "událost" : "událostí"}`}
                        >
                          <RubricSymbol value={group.icon} />
                          <span className="calendar-rubric-name">{group.categoryName}</span>
                          {group.times.length > 0 && <span className="calendar-rubric-time">{group.times.join(" · ")}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {isToday && <span className="calendar-today-label">DNES</span>}
                </div>
              );
            })}
          </div>
          {eventsLoading && <div className="calendar-events-status">Načítám události…</div>}
          {!eventsLoading && eventsError && <div className="calendar-events-status is-error">{eventsError}</div>}
        </section>
      </div>

      {showConstellationMessage && (
        <div className="calendar-constellation-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowConstellationMessage(false);
        }}>
          <section className="calendar-constellation-modal" role="dialog" aria-modal="true" aria-labelledby="calendar-constellation-title">
            <button type="button" className="calendar-constellation-close" onClick={() => setShowConstellationMessage(false)} aria-label="Zavřít">×</button>
            <div className="calendar-constellation-eyebrow">✦ ASTRONOMICKÝ OBJEV ✦</div>
            <h2 id="calendar-constellation-title">Souhvězdí Nadrženého Thea</h2>
            <p><strong>Gratulujeme, astronome!</strong></p>
            <p>Právě se ti podařilo objevit jedno z nejvzácnějších souhvězdí známého vesmíru.</p>
            <p>Představuje významný milník: Thea na kolenou a s pusou plnou… keců. :)</p>
            <p className="calendar-constellation-signature">Vesmírná observatoř InEveryUniverse</p>
          </section>
        </div>
      )}

      {selectedGroup && (
        <div className="calendar-detail-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setExpandedGroup(null);
        }}>
          <section className="calendar-detail-panel" role="dialog" aria-modal="true" aria-label={`Rubrika ${selectedGroup.categoryName}`}>
            <div className="calendar-detail-actions">
              <button
                type="button"
                className={`calendar-detail-reminder${selectedEventIds.length && selectedEventIds.every((id) => reminderEventIds.includes(id)) ? " is-active" : ""}`}
                onClick={toggleCalendarReminder}
                disabled={reminderSaving}
                aria-label={selectedEventIds.length && selectedEventIds.every((id) => reminderEventIds.includes(id)) ? "Vypnout připomínku" : "Zapnout připomínku"}
                title={selectedEventIds.length && selectedEventIds.every((id) => reminderEventIds.includes(id)) ? "Vypnout připomínku" : "Zapnout připomínku"}
              >
                <img src="/symboly/79.webp" alt="" />
              </button>
              <button type="button" className="calendar-detail-close" onClick={() => setExpandedGroup(null)} aria-label="Zavřít">×</button>
            </div>
            <div className="calendar-detail-heading">
              <RubricSymbol value={selectedGroup.icon} className="calendar-detail-icon" />
              <div>
                <span className="calendar-detail-kicker">{Number(expandedGroup.day)}. {MONTHS[visibleMonth.month]} {visibleMonth.year}</span>
                <h2>{selectedGroup.categoryName}</h2>
              </div>
            </div>
            {reminderNotice && (
              <div className={`calendar-reminder-notice${reminderEventIds.length ? " is-active" : ""}`} role="status">
                <img src="/symboly/79.webp" alt="" />
                <span>{reminderNotice}</span>
              </div>
            )}
            <div className="calendar-detail-events">
              {selectedGroup.events.map((event) => (
                <article className={`calendar-detail-event rubric-${selectedGroup.categoryClass}`} key={event.id}>
                  <h3>{event.title}{event.event_time && <time className="calendar-detail-event-time">{String(event.event_time).slice(0, 5)}</time>}</h3>
                  {event.image_url && <img className="calendar-detail-image" src={event.image_url} alt={event.title} loading="lazy" />}
                  {event.body_html && <div className="calendar-detail-body" dangerouslySetInnerHTML={{ __html: event.body_html }} />}
                  {event.video_url && (
                    <div className="calendar-detail-media">
                      <VideoPlayer src={event.video_url} title={event.title || "Video z kalendáře"} />
                    </div>
                  )}
                  {event.audio_url && (
                    <div className="calendar-detail-media">
                      <audio controls preload="none" src={event.audio_url}>Váš prohlížeč nepodporuje přehrávání audia.</audio>
                    </div>
                  )}
                  {event.link_url && (
                    <a className="calendar-detail-link" href={event.link_url} target={event.link_url.startsWith("http") ? "_blank" : undefined} rel={event.link_url.startsWith("http") ? "noopener noreferrer" : undefined}>
                      Otevřít související stránku <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {event.comments_enabled && (
                    <div className="calendar-detail-comment-row">
                      <CommentPanel
                        targetType="calendar_event"
                        targetId={event.id}
                        title={event.title}
                        theme={theme === "day" ? "calendar-day" : "calendar-night"}
                        triggerClassName="calendar-detail-comment-trigger"
                        drawerClassName="calendar-comment-drawer"
                        triggerContent={<img className="calendar-comment-symbol" src={commentsCalendar} alt="" /> }
                      />
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default CalendarPage;
