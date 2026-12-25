import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import Breadcrumbs from './Breadcrumbs';
import PresenceToasts from '../common/PresenceToasts';
import { preloadCoreRoutes } from '../../utils/routePreload';

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);

  // Прогреваем чанки основных страниц в простое браузера после первого кадра
  useEffect(() => {
    preloadCoreRoutes();
  }, []);

  // Тонкая неоновая полоска сверху контента — только если чанк реально грузится
  useEffect(() => {
    const onLoading = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      setRouteLoading(Boolean(detail?.active));
    };
    window.addEventListener('nexus:route-loading', onLoading as EventListener);
    return () => window.removeEventListener('nexus:route-loading', onLoading as EventListener);
  }, []);

  // переход между страницами — всегда сверху, без «прыжка» на старом скролле
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
    setRouteLoading(false);
  }, [location.pathname]);

  return (
    <div className="flex h-dvh overflow-hidden">
      <PresenceToasts />
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 nx-stage">
        <div className="flex-shrink-0" style={{ height: 'env(safe-area-inset-top, 0px)' }} />
        <Header onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />
        <main ref={mainRef} className="flex-1 overflow-y-auto px-3 md:px-6 relative">
        {routeLoading && (
          <div className="nx-route-track" aria-hidden="true">
            <div className="nx-route-bar" />
          </div>
        )}
        <div className="max-w-[1600px] mx-auto py-6 md:py-8">
          <Breadcrumbs />
          {/* мягкий вход новой страницы без пустого кадра между роутами */}
          <div key={location.pathname} className="nx-page-enter">
            <Outlet />
          </div>
        </div>
      </main>
      </div>
    </div>
  );
}
