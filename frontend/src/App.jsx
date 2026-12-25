import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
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

function App() {
  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />

          <Route path="/sprahnikone141614" element={<AdminPage />} />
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

export default App;
