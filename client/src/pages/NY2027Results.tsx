import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Globe, ExternalLink, LayoutGrid, Trophy } from 'lucide-react';
import { ny2027Api } from '../services/api';
import { showToast } from '../components/ui/NexusModal';
import { getCached, hasCached, setCached } from '../utils/pageCache';
import MandarinsActivityCard from '../components/activities/MandarinsActivityCard';
import MandarinsResultsView, {
  type Ny2027Result,
  type Ny2027Settings,
} from '../components/activities/MandarinsResultsView';

type ActivitiesTab = 'activities' | 'mandarins';

/** Раздел «Активности на visit-norilsk» — каталог активностей + результаты «Мандариновая бойня» (NY2027) */
export default function NY2027Results() {
  const location = useLocation();
  const navigate = useNavigate();

  const activeTab: ActivitiesTab = useMemo(() => {
    const p = location.pathname.toLowerCase();
    if (p.endsWith('/mandarins')) return 'mandarins';
    return 'activities';
  }, [location.pathname]);

  const cachedResults = getCached<Ny2027Result[]>('ny2027:results');
  const cachedSettings = getCached<Ny2027Settings>('ny2027:settings');

  const [results, setResults] = useState<Ny2027Result[]>(() => cachedResults ?? []);
  const [isLoading, setIsLoading] = useState(() => !hasCached('ny2027:results'));
  const [settings, setSettings] = useState<Ny2027Settings | null>(() => cachedSettings ?? null);

  const refresh = useCallback(async () => {
    try {
      const [resResults, resSettings] = await Promise.all([
        ny2027Api.getResults(),
        ny2027Api.getSettings(),
      ]);
      if (resResults?.success) {
        const rows = resResults.data || [];
        setResults(rows);
        setCached('ny2027:results', rows);
      }
      if (resSettings?.success && resSettings.data) {
        setSettings(resSettings.data);
        setCached('ny2027:settings', resSettings.data);
      }
    } catch {
      showToast('Ошибка загрузки активностей', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const openActivitiesTab = () => {
    navigate('/ny2027');
  };

  const openMandarinsTab = () => {
    navigate('/ny2027/mandarins');
  };

  if (isLoading) {
    return (
      <div className="reg-scope space-y-6">
        <div className="reg-shell animate-pulse">
          <div className="reg-core p-6 space-y-4">
            <div className="h-5 w-44 rounded-lg bg-[color-mix(in_srgb,var(--color-text-primary)_7%,transparent)]" />
            <div className="h-9 w-72 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)]" />
            <div className="h-10 w-64 rounded-xl bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)]" />
          </div>
        </div>
        <div className="reg-shell animate-pulse">
          <div className="reg-core h-64 p-8" />
        </div>
      </div>
    );
  }

  return (
    <div className="reg-scope space-y-5 md:space-y-6">
      {/* Section header + Tabs («Активности» / «Мандариновая бойня») */}
      <div className="reg-shell reg-fade-up">
        <div className="reg-core p-4 sm:p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="reg-badge reg-cut-sm">
                  <Globe className="w-3 h-3" />
                  visit-norilsk.ru
                </span>
                <span className="text-xs text-[var(--reg-text-muted)]">
                  интерактивные активности сайта
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[var(--color-text-primary)]">
                Активности на visit-norilsk
              </h1>
            </div>

            <a
              href="https://visit-norilsk.ru"
              target="_blank"
              rel="noopener noreferrer"
              className="reg-btn-outline min-h-[40px] px-4 text-xs self-start sm:self-center no-underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Открыть сайт</span>
            </a>
          </div>

          {/* Tabs switcher */}
          <div className="flex items-center gap-1.5 p-1 rounded-2xl reg-inset w-fit max-w-full overflow-x-auto">
            <button
              type="button"
              onClick={openActivitiesTab}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap reg-cut-xs"
              style={
                activeTab === 'activities'
                  ? {
                      background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                      color: 'var(--color-primary)',
                      border: '1px solid color-mix(in srgb, var(--color-primary) 34%, transparent)',
                    }
                  : {
                      color: 'var(--reg-text-muted)',
                      border: '1px solid transparent',
                    }
              }
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Активности</span>
              <span
                className="font-mono text-[10px] px-1.5 py-0.5 rounded-md"
                style={{
                  background:
                    activeTab === 'activities'
                      ? 'color-mix(in srgb, var(--color-primary) 18%, transparent)'
                      : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                }}
              >
                1
              </span>
            </button>

            <button
              type="button"
              onClick={openMandarinsTab}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap reg-cut-xs"
              style={
                activeTab === 'mandarins'
                  ? {
                      background: 'rgba(249, 115, 22, 0.16)',
                      color: '#fb923c',
                      border: '1px solid rgba(249, 115, 22, 0.36)',
                    }
                  : {
                      color: 'var(--reg-text-muted)',
                      border: '1px solid transparent',
                    }
              }
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Мандариновая бойня</span>
              <span
                className="font-mono text-[10px] px-1.5 py-0.5 rounded-md"
                style={{
                  background:
                    activeTab === 'mandarins'
                      ? 'rgba(249, 115, 22, 0.2)'
                      : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                }}
              >
                {results.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Tab content */}
      {activeTab === 'activities' ? (
        <MandarinsActivityCard
          results={results}
          settings={settings}
          onOpen={openMandarinsTab}
        />
      ) : (
        <MandarinsResultsView
          results={results}
          settings={settings}
          onResultsChange={setResults}
          onSettingsChange={setSettings}
          onRefresh={refresh}
          onBackToActivities={openActivitiesTab}
        />
      )}
    </div>
  );
}
