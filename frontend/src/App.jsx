import { lazy, Suspense, useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import AccountDragonfly from "./components/AccountDragonfly";
import BadgeAwardToast from "./components/BadgeAwardToast";
import DragonflyLoader from "./components/DragonflyLoader";
import "./App.css";

// Route-level code splitting: nĂˇvĹˇtÄ›vnĂ­k stĂˇhne pouze strĂˇnku, kterou otevĹ™e.
const HomePage = lazy(() => import("./pages/HomePage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const BetaCenterPage = lazy(() => import("./pages/BetaCenterPage"));
const AccountPage = lazy(() => import("./pages/AccountPage"));
const BooksPage = lazy(() => import("./pages/BooksPage"));
const ProjectPage = lazy(() => import("./pages/ProjectPage"));
const CommunityPage = lazy(() => import("./pages/CommunityPage"));
const NewsletterPage = lazy(() => import("./pages/NewsletterPage"));
const PublicSurveysPage = lazy(() => import("./pages/PublicSurveysPage"));
const CommunityFansPage = lazy(() => import("./pages/CommunityFansPage"));
const HvezdnySumPage = lazy(() => import("./pages/HvezdnySumPage"));
const CalendarPage = lazy(() => import("./pages/CalendarPage"));
const UsersAdminPage = lazy(() => import("./pages/UsersAdminPage"));

// AEIL
const AEILPage = lazy(() => import("./pages/AEILPage"));
const AEILcharacterpage = lazy(() => import("./pages/AEILcharacterpage"));
const AEILcharactersPage = lazy(() => import("./pages/AEILcharactersPage"));
const AEILChaptersPage = lazy(() => import("./pages/AEILChaptersPage"));
const AEILChapterPage = lazy(() => import("./pages/AEILChapterPage"));
const AEILMap = lazy(() => import("./pages/AEILMap"));
const AEILRacesPage = lazy(() => import("./pages/AEILRacesPage"));
const AEILWord = lazy(() => import("./pages/AEILWord"));

// Vespera
const VesperaPage = lazy(() => import("./pages/VesperaPage"));
const VesperaDocuments = lazy(() => import("./pages/VesperaDocuments"));
const VesperaMap = lazy(() => import("./pages/VesperaMap"));
const VesperaDictionary = lazy(() => import("./pages/VesperaDictionary"));
const VesperaCharactersPage = lazy(() => import("./pages/VesperaCharactersPage"));
const VesperaCharacterPage = lazy(() => import("./pages/VesperaCharacterPage"));
const VesperaCharacterGalleryPage = lazy(() => import("./pages/VesperaCharacterGalleryPage"));

// (Ne)zaÄŤalo to lĂ©tem
const NezacaloToLetemPage = lazy(() => import("./pages/nezacalo-to-letem-page"));
const BooksSeriesPage = lazy(() => import("./pages/BooksSeriesPage"));
const ChaptersPage = lazy(() => import("./pages/ChaptersPage"));
const ChapterPageNezacaloletem = lazy(() => import("./pages/ChapterPageNezacaloletem"));
const CharactersPage = lazy(() => import("./pages/CharactersPage"));
const CharacterPage = lazy(() => import("./pages/CharacterPage"));
const CharacterGalleryPage = lazy(() => import("./pages/CharacterGalleryPage"));
const NezacaloVolume2Page = lazy(() => import("./pages/NezacaloVolume2Page"));
const NezacaloVolume3Page = lazy(() => import("./pages/NezacaloVolume3Page"));
const NezacaloVolume4Page = lazy(() => import("./pages/NezacaloVolume4Page"));
const NezacaloVolume5Page = lazy(() => import("./pages/NezacaloVolume5Page"));

// Video a soundtracky
const VideosPage = lazy(() => import("./pages/VideosPage"));
const VideoLibraryAdminPage = lazy(() => import("./pages/VideoLibraryAdminPage"));
const SoundtracksPage = lazy(() => import("./pages/SoundtracksPage"));

function RouteFallback() {
  // Jednotný loader při načítání stránky (React.lazy / Suspense).
  return <DragonflyLoader variant="fullscreen" />;
}

const API_BASE =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:5000/api"
    : "https://ineveryunivers-books-api.onrender.com/api";

function LaunchModeGate({ children }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [now, setNow] = useState(Date.now());
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    async function loadLaunchState() {
      try {
        const response = await fetch(`${API_BASE}/site-settings/public`, { cache: "no-store" });
        if (!response.ok) throw new Error("Nastavení dostupnosti se nepodařilo načíst.");
        const data = await response.json();
        const site = data.site || {};
        let admin = false;
        const token = sessionStorage.getItem("userToken");
        if (token) {
          try {
            const meResponse = await fetch(`${API_BASE}/auth/me`, {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
            });
            if (meResponse.ok) {
              const meData = await meResponse.json();
              const roles = meData.user?.roles || [];
              admin = roles.includes("owner") || roles.includes("admin");
            }
          } catch {
            admin = false;
          }
        }
        if (!cancelled) {
          setSettings(site);
          setIsAdmin(admin);
        }
      } catch {
        // If the status endpoint is temporarily unavailable, do not strand the whole site.
        if (!cancelled) setSettings({ countdown_enabled: false });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadLaunchState();
    return () => { cancelled = true; };
  }, [location.pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const target = settings?.countdown_target_at ? new Date(settings.countdown_target_at).getTime() : NaN;
  const launchActive = Boolean(settings?.countdown_enabled && Number.isFinite(target) && now < target);
  const isAdminEntry = location.pathname === "/account" || location.pathname.startsWith("/sprahnikone141614") || location.pathname.startsWith("/sprahnikone/recovery");

  useEffect(() => {
    if (launchActive && !isAdmin && !isAdminEntry && location.pathname !== "/") {
      navigate("/", { replace: true });
    }
  }, [launchActive, isAdmin, isAdminEntry, location.pathname, navigate]);

  if (loading) return <RouteFallback />;
  if (launchActive && !isAdmin && !isAdminEntry) {
    return <Suspense fallback={<RouteFallback />}><HomePage launchMode={settings} /></Suspense>;
  }
  return children;
}

function AppContent() {
  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />

          <Route path="/sprahnikone141614" element={<AdminPage />} />
          {/* Emergency entry remains outside the launch countdown gate. */}
          <Route path="/sprahnikone141614/recovery" element={<AdminPage />} />
          <Route path="/sprahnikone/recovery" element={<AdminPage />} />
          <Route path="/sprahnikone141614/videos" element={<VideoLibraryAdminPage />} />
          <Route path="/sprahnikone141614/users" element={<UsersAdminPage />} />
          <Route path="/sprahnikone141614/beta" element={<BetaCenterPage />} />
          <Route path="/admin/*" element={<Navigate to="/" replace />} />
          <Route path="/account" element={<AccountPage />} />
          
          

          <Route path="/books" element={<BooksPage />} />

          <Route path="/books/aeil" element={<AEILPage />} />
          <Route path="/books/aeil/characters" element={<AEILcharactersPage />} />
          <Route path="/books/aeil/chapters" element={<AEILChaptersPage />} />
          <Route path="/books/aeil/chapters/:chapterId" element={<AEILChapterPage />} />
          <Route path="/books/aeil/map" element={<AEILMap />} />
          <Route path="/books/aeil/races" element={<AEILRacesPage />} />
          <Route path="/books/aeil/word" element={<AEILWord />} />

          <Route path="/books/vespera" element={<VesperaPage />} />
          <Route path="/books/vespera/characters/:id" element={<VesperaCharacterPage />} />
          <Route path="/books/vespera/characters/:id/gallery" element={<VesperaCharacterGalleryPage />} />
          <Route path="/books/vespera/characters" element={<VesperaCharactersPage />} />
          <Route path="/books/vespera/documents" element={<VesperaDocuments />} />
          <Route path="/books/vespera/map" element={<VesperaMap />} />
          <Route path="/books/vespera/word" element={<VesperaDictionary />} />

          <Route path="/books/nezacalo" element={<NezacaloToLetemPage />} />
          <Route path="/books/nezacalo/volume/2" element={<NezacaloVolume2Page />} />
          <Route path="/books/nezacalo/volume/3" element={<NezacaloVolume3Page />} />
          <Route path="/books/nezacalo/volume/4" element={<NezacaloVolume4Page />} />
          <Route path="/books/nezacalo/volume/5" element={<NezacaloVolume5Page />} />
          <Route path="/books/nezacalo-series" element={<BooksSeriesPage />} />
          <Route path="/books/nezacalo/chapters" element={<ChaptersPage />} />
          <Route path="/books/nezacalo/chapters/:chapterId" element={<ChapterPageNezacaloletem />} />

          <Route path="/project/:id" element={<ProjectPage />} />
          <Route path="/project/:bookId/volume/:volumeId/characters" element={<CharactersPage />} />
          <Route path="/project/2/characters/:characterId" element={<AEILcharacterpage />} />
          <Route path="/project/:bookId/characters/:characterId" element={<CharacterPage />} />
          <Route path="/project/:bookId/characters/:characterId/gallery" element={<CharacterGalleryPage />} />

          <Route path="/videos" element={<VideosPage />} />

          <Route path="/soundtracks" element={<SoundtracksPage />} />
          <Route path="/soundtracks/*" element={<SoundtracksPage />} />
          <Route path="/soundtracks/all" element={<SoundtracksPage />} />
          <Route path="/soundtracks/books" element={<SoundtracksPage />} />
          <Route path="/soundtracks/surprise" element={<SoundtracksPage />} />
          <Route path="/soundtracks/track/:slug" element={<SoundtracksPage />} />

          <Route path="/community" element={<CommunityPage />} />
          <Route path="/community/surveys" element={<PublicSurveysPage />} />
          <Route path="/community/newsletter" element={<NewsletterPage />} />
          <Route path="/community/newsletter/:slug" element={<NewsletterPage />} />
          <Route path="/community/fans" element={<CommunityFansPage />} />
          <Route path="/community/hvezdny-sum" element={<HvezdnySumPage />} />
          <Route path="/community/calendar" element={<CalendarPage />} />
        </Routes>
      </Suspense>

      {/* GlobĂˇlnĂ­ vstup do ĂşÄŤtu zĹŻstĂˇvĂˇ dostupnĂ˝ na vĹˇech strĂˇnkĂˇch. */}
      <AccountDragonfly />
      <BadgeAwardToast />
    </>
  );
}

function App() {
  return (
    <LaunchModeGate>
      <AppContent />
    </LaunchModeGate>
  );
}

export default App;
