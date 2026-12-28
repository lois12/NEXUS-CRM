import { useCallback, useEffect, useState } from 'react';
import SurveyList from '../components/surveys/SurveyList';
import SurveyBuilder from '../components/surveys/SurveyBuilder';
import SurveyStats from '../components/surveys/SurveyStats';
import FormEmbedModal from '../components/ui/FormEmbedModal';
import { surveyApi, type Survey, type SurveyQuestion, type SurveyStatus } from '../services/surveyApi';
import { showToast } from '../components/ui/NexusModal';
import { useCachedState } from '../hooks/useCachedState';

type View = 'list' | 'builder' | 'stats';

/** Thin orchestrator — UI lives in components/surveys/* (builder untouched) */
export default function Surveys() {
  const [view, setView] = useState<View>('list');
  const [surveys, setSurveys] = useCachedState<Survey[]>('surveys:list', []);
  const [current, setCurrent] = useState<Survey | null>(null);
  const [embedTarget, setEmbedTarget] = useState<Survey | null>(null);

  const refresh = async () => {
    try {
      const res = await surveyApi.getAll();
      if (res?.success) setSurveys(res.data || []);
    } catch {
      showToast('Ошибка загрузки опросов', 'error');
    }
  };

  useEffect(() => { refresh(); }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1') {
      params.delete('new');
      const qs = params.toString();
      window.history.replaceState({}, '', qs ? `?${qs}` : window.location.pathname);
      createSurvey();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createSurvey = async () => {
    try {
      const res = await surveyApi.create({ name: 'Новый опрос', description: '', isAnonymous: false });
      if (res?.success && res.data) {
        setCurrent({ ...res.data, questions: [] as SurveyQuestion[] });
        setView('builder');
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка создания', 'error');
    }
  };

  const openEdit = async (s: Survey) => {
    try {
      const res = await surveyApi.getOne(s.id);
      if (res?.success) {
        setCurrent(res.data);
        setView('builder');
      }
    } catch {
      showToast('Ошибка открытия', 'error');
    }
  };

  const openStats = (s: Survey) => {
    setCurrent(s);
    setView('stats');
  };

  const ensureSlugFor = useCallback(async (s: Survey): Promise<string | null> => {
    if (s.publicSlug) return s.publicSlug;
    try {
      const res = await surveyApi.ensureSlug(s.id);
      if (res?.success && res.data?.publicSlug) {
        const slug = res.data.publicSlug;
        setSurveys((prev) => prev.map((x) => (x.id === s.id ? { ...x, publicSlug: slug } : x)));
        setEmbedTarget((prev) => (prev && prev.id === s.id ? { ...prev, publicSlug: slug } : prev));
        return slug;
      }
      showToast(res?.error || 'Не удалось получить адрес опроса', 'error');
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Не удалось получить адрес опроса', 'error');
    }
    return null;
  }, [setSurveys]);

  const openPublic = async (s: Survey) => {
    const slug = s.publicSlug || (await ensureSlugFor(s));
    if (slug) {
      window.open(`/opros/${slug}`, '_blank', 'noopener');
    }
  };

  const setStatus = async (s: Survey, status: SurveyStatus, opensAt?: string) => {
    try {
      const res = await surveyApi.setStatus(s.id, status, opensAt);
      if (res?.success) {
        const labels: Record<SurveyStatus, string> = {
          draft: 'Черновик', scheduled: 'Запланирован', published: 'Активен', completed: 'Архив',
        };
        showToast(labels[status], 'success');
        refresh();
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка статуса', 'error');
    }
  };

  const duplicate = async (s: Survey) => {
    try {
      const res = await surveyApi.duplicate(s.id);
      if (res?.success) {
        showToast('Опрос скопирован', 'success');
        refresh();
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка копирования', 'error');
    }
  };

  const remove = async (s: Survey) => {
    try {
      await surveyApi.remove(s.id);
      showToast('Удалено', 'success');
      refresh();
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка удаления', 'error');
    }
  };

  const copyLink = async (s: Survey) => {
    const slug = await ensureSlugFor(s);
    if (!slug) return;
    const url = `${window.location.origin}/opros/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Ссылка скопирована', 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('Ссылка скопирована', 'success');
    }
  };

  const handleEnsureEmbedSlug = useCallback(async (): Promise<string | null> => {
    if (!embedTarget) return null;
    return ensureSlugFor(embedTarget);
  }, [embedTarget, ensureSlugFor]);

  if (view === 'stats' && current) {
    return <SurveyStats surveyId={current.id} onBack={() => { setView('list'); refresh(); }} />;
  }

  return (
    <>
      <SurveyList
        surveys={surveys}
        onCreate={createSurvey}
        onEdit={openEdit}
        onStats={openStats}
        onOpenPublic={openPublic}
        onSetStatus={setStatus}
        onDuplicate={duplicate}
        onDelete={remove}
        onCopyLink={copyLink}
        onEmbed={(s) => setEmbedTarget(s)}
      />
      {view === 'builder' && current && (
        <SurveyBuilder
          survey={current}
          onBack={() => { setView('list'); refresh(); }}
          onSaved={async () => {
            const res = await surveyApi.getOne(current.id);
            if (res?.success) setCurrent(res.data);
            refresh();
          }}
        />
      )}
      <FormEmbedModal
        open={Boolean(embedTarget)}
        onClose={() => setEmbedTarget(null)}
        title={embedTarget?.name || ''}
        publicPath="/opros"
        slug={embedTarget?.publicSlug}
        eventType="nexus-survey-resize"
        badgeLabel="Встраивание опроса"
        heading="Опрос на вашем сайте"
        description="Скопируйте код и вставьте в HTML-разметку сайта (Tilda, WordPress, конструктор) — опрос откроется прямо в блоке страницы."
        onEnsureSlug={handleEnsureEmbedSlug}
      />
    </>
  );
}
