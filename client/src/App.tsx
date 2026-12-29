import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { Suspense, ReactNode } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import Layout from './components/layout/Layout';
import ErrorBoundary from './components/common/ErrorBoundary';
import { lazyPage } from './utils/lazyPage';
import { registerRoutePreload } from './utils/routePreload';
import Login from './pages/Login';
import QRConfirm from './pages/QRConfirm';
import { NexusToasts } from './components/ui/NexusModal';
import { LoadingScreen } from './components/ui/LoadingScreen';
import { PageSkeleton } from './components/ui/PageSkeleton';
import MaintenanceOverlay from './components/ui/MaintenanceOverlay';
import SiteEffectsLayer from './components/effects/SiteEffectsLayer';
const ChatWidget = lazyPage(() => import('./components/chat/ChatWidget'));
const CommandPalette = lazyPage(() => import('./components/common/CommandPalette'));
const Onboarding = lazyPage(() => import('./components/common/Onboarding'));
import { Toaster } from 'sonner';

// Lazy loaded pages (heavy bundles)
const Dashboard = lazyPage(() => import('./pages/Dashboard'));
const ContentPlan = lazyPage(() => import('./pages/ContentPlan'));
const Materials = lazyPage(() => import('./pages/Materials'));
const Analytics = lazyPage(() => import('./pages/Analytics'));
const QRGenerator = lazyPage(() => import('./pages/QRGenerator'));
const ImageGenerator = lazyPage(() => import('./pages/ImageGenerator'));
const PingTool = lazyPage(() => import('./pages/PingTool'));
const Randomizer = lazyPage(() => import('./pages/Randomizer'));
const Weather = lazyPage(() => import('./pages/Weather'));
const ImageConverter = lazyPage(() => import('./pages/ImageConverter'));
const DocConverter = lazyPage(() => import('./pages/DocConverter'));
const PhotoCollage = lazyPage(() => import('./pages/PhotoCollage'));
const FrameMaker = lazyPage(() => import('./pages/FrameMaker'));
const LinkShortener = lazyPage(() => import('./pages/LinkShortener'));
const Users = lazyPage(() => import('./pages/Users'));
const IdeaMap = lazyPage(() => import('./pages/IdeaMap'));
const Kanban = lazyPage(() => import('./pages/Kanban'));
const Partners = lazyPage(() => import('./pages/Partners'));
const Vacations = lazyPage(() => import('./pages/Vacations'));
const Inventory = lazyPage(() => import('./pages/Inventory'));
const Events = lazyPage(() => import('./pages/Events'));
const Projects = lazyPage(() => import('./pages/Projects'));
const Knowledge = lazyPage(() => import('./pages/Knowledge'));
const BrandBank = lazyPage(() => import('./pages/BrandBank'));
const Profile = lazyPage(() => import('./pages/Profile'));
const AdminMonitoring = lazyPage(() => import('./pages/AdminMonitoring'));
const AdminActivity = lazyPage(() => import('./pages/AdminActivity'));
const AIChat = lazyPage(() => import('./pages/AIChat'));
const BackgroundRemover = lazyPage(() => import('./pages/BackgroundRemover'));
const AuroraForecast = lazyPage(() => import('./pages/AuroraForecast'));
const Registrations = lazyPage(() => import('./pages/Registrations'));
const PublicRegistration = lazyPage(() => import('./pages/PublicRegistration'));
const CancelRegistration = lazyPage(() => import('./pages/CancelRegistration'));
const CheckinPage = lazyPage(() => import('./pages/CheckinPage'));
const CheckinScanner = lazyPage(() => import('./pages/CheckinScanner'));
const ParticipantsList = lazyPage(() => import('./pages/ParticipantsList'));
const NexusControl = lazyPage(() => import('./pages/NexusControl'));
const Widgets = lazyPage(() => import('./pages/Widgets'));
const PublicWidget = lazyPage(() => import('./pages/PublicWidget'));
const Lists = lazyPage(() => import('./pages/Lists'));
const PublicList = lazyPage(() => import('./pages/PublicList'));
const Surveys = lazyPage(() => import('./pages/Surveys'));
const PublicSurvey = lazyPage(() => import('./pages/PublicSurvey'));
const PublicSurveyStats = lazyPage(() => import('./pages/PublicSurveyStats'));
const PublicPdRequest = lazyPage(() => import('./pages/PublicPdRequest'));
const Quizzes = lazyPage(() => import('./pages/Quizzes'));
const PublicQuiz = lazyPage(() => import('./pages/PublicQuiz'));
const NY2027Results = lazyPage(() => import('./pages/NY2027Results'));

// Register route module preloaders so Sidebar hover/focus & idle warmup work seamlessly
const ROUTE_PRELOADS: Record<string, () => Promise<void>> = {
  '/': Dashboard.preload,
  '/content': ContentPlan.preload,
  '/materials': Materials.preload,
  '/analytics': Analytics.preload,
  '/qr': QRGenerator.preload,
  '/images': ImageGenerator.preload,
  '/ideas': IdeaMap.preload,
  '/kanban': Kanban.preload,
  '/partners': Partners.preload,
  '/vacations': Vacations.preload,
  '/inventory': Inventory.preload,
  '/events': Events.preload,
  '/projects': Projects.preload,
  '/knowledge': Knowledge.preload,
  '/ping': PingTool.preload,
  '/random': Randomizer.preload,
  '/weather': Weather.preload,
  '/image-converter': ImageConverter.preload,
  '/doc-converter': DocConverter.preload,
  '/photo-collage': PhotoCollage.preload,
  '/frames': FrameMaker.preload,
  '/short-links': LinkShortener.preload,
  '/ai-chat': AIChat.preload,
  '/bg-remover': BackgroundRemover.preload,
  '/aurora': AuroraForecast.preload,
  '/brandbank': BrandBank.preload,
  '/registrations': Registrations.preload,
  '/widgets': Widgets.preload,
  '/lists': Lists.preload,
  '/surveys': Surveys.preload,
  '/quizzes': Quizzes.preload,
  '/ny2027': NY2027Results.preload,
  '/checkin-scanner': CheckinScanner.preload,
  '/profile': Profile.preload,
  '/users': Users.preload,
  '/admin/monitoring': AdminMonitoring.preload,
  '/admin/activity': AdminActivity.preload,
};
for (const [routePath, preloadFn] of Object.entries(ROUTE_PRELOADS)) {
  registerRoutePreload(routePath, preloadFn);
}

function PageWrapper({ children, inLayout = false }: { children: ReactNode; inLayout?: boolean }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={inLayout ? <PageSkeleton /> : <LoadingScreen />}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

function ProtectedRoute({ children, allowedRoles }: { children: ReactNode; allowedRoles?: string[] }) {
  const { isAuthenticated, isLoading, hasRole } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !hasRole(allowedRoles)) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="text-6xl mb-4">🔒</div>
          <h2 className="font-mono text-xl font-bold mb-2" style={{ color: 'var(--color-text-primary)' }}>Нет доступа</h2>
          <p className="font-mono text-sm mb-4" style={{ color: 'var(--color-text-secondary)' }}>
            У вас нет прав доступа к этому ресурсу
          </p>
          <Link to="/" className="inline-block px-5 py-2.5 rounded-xl font-mono text-sm font-bold transition-all"
            style={{ backgroundColor: 'rgba(0,255,136,0.15)', color: 'var(--color-primary)', border: '1px solid rgba(0,255,136,0.3)' }}>
            НА ГЛАВНУЮ
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function getSafeReturnTo(search: string): string {
  const raw = new URLSearchParams(search).get('returnTo');
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/';
}

function AppRoutes() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to={getSafeReturnTo(window.location.search)} replace /> : <PageWrapper><Login /></PageWrapper>} />
      <Route path="/qr-confirm" element={<PageWrapper><QRConfirm /></PageWrapper>} />
      <Route path="/reg/:slug" element={<PageWrapper><PublicRegistration /></PageWrapper>} />
      <Route path="/embed/reg/:slug" element={<PageWrapper><PublicRegistration /></PageWrapper>} />
      <Route path="/reg/cancel/:token" element={<PageWrapper><CancelRegistration /></PageWrapper>} />
      <Route path="/reg/checkin/:token" element={<PageWrapper><CheckinPage /></PageWrapper>} />
      <Route path="/control" element={<PageWrapper><NexusControl /></PageWrapper>} />
      <Route path="/w/:slug" element={<PageWrapper><PublicWidget /></PageWrapper>} />
      <Route path="/lists/public/:slug" element={<PageWrapper><PublicList /></PageWrapper>} />
      <Route path="/survey/:slug" element={<PageWrapper><PublicSurvey /></PageWrapper>} />
      <Route path="/opros/:slug" element={<PageWrapper><PublicSurvey /></PageWrapper>} />
      <Route path="/embed/opros/:slug" element={<PageWrapper><PublicSurvey /></PageWrapper>} />
      <Route path="/survey/:slug/stats" element={<PageWrapper><PublicSurveyStats /></PageWrapper>} />
      <Route path="/opros/:slug/stats" element={<PageWrapper><PublicSurveyStats /></PageWrapper>} />
      <Route path="/pd-request" element={<PageWrapper><PublicPdRequest /></PageWrapper>} />
      <Route path="/quiz/:slug" element={<PageWrapper><PublicQuiz /></PageWrapper>} />
      <Route path="/embed/quiz/:slug" element={<PageWrapper><PublicQuiz /></PageWrapper>} />
      <Route path="/kviz/:slug" element={<PageWrapper><PublicQuiz /></PageWrapper>} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<PageWrapper inLayout><Dashboard /></PageWrapper>} />
        <Route path="content" element={<PageWrapper inLayout><ContentPlan /></PageWrapper>} />
        <Route path="materials" element={<PageWrapper inLayout><Materials /></PageWrapper>} />
        <Route path="analytics" element={<PageWrapper inLayout><Analytics /></PageWrapper>} />
        <Route path="qr" element={<PageWrapper inLayout><QRGenerator /></PageWrapper>} />
        <Route path="images" element={<PageWrapper inLayout><ImageGenerator /></PageWrapper>} />
        <Route path="ideas" element={<PageWrapper inLayout><IdeaMap /></PageWrapper>} />
        <Route path="kanban" element={<PageWrapper inLayout><Kanban /></PageWrapper>} />
        <Route path="partners" element={<PageWrapper inLayout><Partners /></PageWrapper>} />
        <Route path="vacations" element={<PageWrapper inLayout><Vacations /></PageWrapper>} />
        <Route path="inventory" element={
          <ProtectedRoute allowedRoles={['super_admin', 'руководитель', 'туризм', 'мол']}>
            <PageWrapper inLayout><Inventory /></PageWrapper>
          </ProtectedRoute>
        } />
        <Route path="events" element={<PageWrapper inLayout><Events /></PageWrapper>} />
        <Route path="projects" element={<PageWrapper inLayout><Projects /></PageWrapper>} />
        <Route path="knowledge" element={<PageWrapper inLayout><Knowledge /></PageWrapper>} />
        <Route path="ping" element={<PageWrapper inLayout><PingTool /></PageWrapper>} />
        <Route path="random" element={<PageWrapper inLayout><Randomizer /></PageWrapper>} />
        <Route path="weather" element={<PageWrapper inLayout><Weather /></PageWrapper>} />
        <Route path="image-converter" element={<PageWrapper inLayout><ImageConverter /></PageWrapper>} />
        <Route path="doc-converter" element={<PageWrapper inLayout><DocConverter /></PageWrapper>} />
        <Route path="doc-converter/:tool" element={<PageWrapper inLayout><DocConverter /></PageWrapper>} />
        <Route path="photo-collage" element={<PageWrapper inLayout><PhotoCollage /></PageWrapper>} />
        <Route path="frames" element={<PageWrapper inLayout><FrameMaker /></PageWrapper>} />
        <Route path="short-links" element={<PageWrapper inLayout><LinkShortener /></PageWrapper>} />
        <Route path="ai-chat" element={<PageWrapper inLayout><AIChat /></PageWrapper>} />
        <Route path="bg-remover" element={<PageWrapper inLayout><BackgroundRemover /></PageWrapper>} />
        <Route path="aurora" element={<PageWrapper inLayout><AuroraForecast /></PageWrapper>} />
        <Route path="brandbank" element={<PageWrapper inLayout><BrandBank /></PageWrapper>} />
        <Route path="registrations" element={<PageWrapper inLayout><Registrations /></PageWrapper>} />
        <Route path="widgets" element={<PageWrapper inLayout><Widgets /></PageWrapper>} />
        <Route path="lists" element={<PageWrapper inLayout><Lists /></PageWrapper>} />
        <Route path="surveys" element={<PageWrapper inLayout><Surveys /></PageWrapper>} />
        <Route path="quizzes" element={<PageWrapper inLayout><Quizzes /></PageWrapper>} />
        <Route path="ny2027" element={<PageWrapper inLayout><NY2027Results /></PageWrapper>} />
        <Route path="ny2027/mandarins" element={<PageWrapper inLayout><NY2027Results /></PageWrapper>} />
        <Route path="visit-norilsk" element={<Navigate to="/ny2027" replace />} />
        <Route path="visit-norilsk/mandarins" element={<Navigate to="/ny2027/mandarins" replace />} />
        <Route path="checkin-scanner" element={<PageWrapper inLayout><CheckinScanner /></PageWrapper>} />
        <Route path="registrations/:id/participants" element={<PageWrapper inLayout><ParticipantsList /></PageWrapper>} />
        <Route path="profile" element={<PageWrapper inLayout><Profile /></PageWrapper>} />
        <Route
          path="users"
          element={
            <ProtectedRoute allowedRoles={['super_admin', 'руководитель']}>
              <PageWrapper inLayout><Users /></PageWrapper>
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/monitoring"
          element={
            <ProtectedRoute allowedRoles={['super_admin']}>
              <PageWrapper inLayout><AdminMonitoring /></PageWrapper>
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/activity"
          element={
            <ProtectedRoute allowedRoles={['super_admin']}>
              <PageWrapper inLayout><AdminActivity /></PageWrapper>
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/sessions"
          element={
            <ProtectedRoute allowedRoles={['super_admin']}>
              <Navigate to="/admin/activity?tab=sessions" replace />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function ChatWidgetWrapper() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  if (!isAuthenticated) return null;
  if (isPublicPath(pathname)) return null;
  // в опросах / регистрации / квизах на мобиле виджет перекрывает контент — прячем
  const hideOnMobile =
    pathname.startsWith('/surveys') ||
    pathname.startsWith('/registrations') ||
    pathname.startsWith('/quizzes');
  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        <div className={hideOnMobile ? 'hidden md:block' : undefined}>
          <ChatWidget />
        </div>
      </Suspense>
    </ErrorBoundary>
  );
}

function isPublicPath(pathname: string): boolean {
  return (
    pathname.startsWith('/login') ||
    pathname.startsWith('/reg/') ||
    pathname === '/reg' ||
    pathname.startsWith('/embed/') ||
    pathname.startsWith('/control') ||
    pathname.startsWith('/w/') ||
    pathname.startsWith('/opros/') ||
    pathname.startsWith('/survey/') ||
    pathname.startsWith('/quiz/') ||
    pathname.startsWith('/kviz/') ||
    pathname.startsWith('/pd-request') ||
    pathname.startsWith('/lists/public/') ||
    pathname.startsWith('/qr-confirm')
  );
}

function OnboardingWrapper() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  if (!isAuthenticated) return null;
  if (isPublicPath(pathname)) return null;
  return <Suspense fallback={null}><Onboarding /></Suspense>;
}

function CommandPaletteWrapper() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  if (!isAuthenticated || isPublicPath(pathname)) return null;
  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        <CommandPalette />
      </Suspense>
    </ErrorBoundary>
  );
}

function App() {
  return (
    <Router>
      <ThemeProvider>
        <AuthProvider>
          <div className="min-h-screen" style={{ backgroundColor: 'var(--color-bg)' }}>
            <AppRoutes />
          </div>
          <ChatWidgetWrapper />
          <CommandPaletteWrapper />
          <OnboardingWrapper />
          <MaintenanceOverlay />
          <SiteEffectsLayer />
          <NexusToasts />
          <Toaster
            position="top-right"
            richColors
            toastOptions={{
              style: {
                background: 'rgba(15, 15, 25, 0.95)',
                border: '1px solid rgba(0, 255, 136, 0.15)',
                color: '#e8e8ec',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '13px',
                backdropFilter: 'blur(16px)',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5), 0 0 12px rgba(0, 255, 136, 0.08)',
                borderRadius: '12px',
              },
            }}
          />
        </AuthProvider>
      </ThemeProvider>
    </Router>
  );
}

export default App;
