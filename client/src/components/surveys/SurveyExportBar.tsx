import { Link2, BarChart3 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { surveyApi } from '../../services/surveyApi';
import { showToast } from '../ui/NexusModal';
import ExportMenu, { downloadHtml } from '../ui/ExportMenu';

interface Props {
  surveyId: string;
  publicSlug?: string | null;
}

async function fetchAuthed(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${localStorage.getItem('nexus_token') || sessionStorage.getItem('nexus_token') || ''}`,
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** CSV + XLSX + PDF + live HTML stats page */
export default function SurveyExportBar({ surveyId, publicSlug }: Props) {
  const statsUrl = publicSlug ? `${window.location.origin}/opros/${publicSlug}/stats` : null;

  const downloadCsv = async () => {
    try {
      const blob = await surveyApi.downloadCsv(surveyId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `survey_${surveyId}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('CSV сохранён', 'success');
    } catch {
      showToast('Ошибка CSV', 'error');
    }
  };

  const downloadXlsx = async () => {
    try {
      const res = await surveyApi.stats(surveyId);
      if (!res?.success) throw new Error('no data');
      const questions: { id: string; title: string; type: string }[] = res.data.stats || [];
      const responses: any[] = res.data.responses || [];

      const header = ['Дата', 'ФИО', 'Телефон', 'Email', ...questions.map((q) => q.title)];
      const fmtDt = (raw?: string) => {
        if (!raw) return '';
        const iso = /[TzZ]/.test(raw) ? raw : raw.replace(' ', 'T') + 'Z';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return raw;
        return d.toLocaleString('ru-RU', { timeZone: 'Asia/Krasnoyarsk', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      };
      const rows = responses.map((r) => {
        const a = r.answers || {};
        return [
          fmtDt(r.createdAt),
          r.contactName || '',
          r.contactPhone || '',
          r.contactEmail || '',
          ...questions.map((q) => (a[q.id] ?? '')),
        ];
      });

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
      ws['!cols'] = header.map((_, i) => ({ wch: i < 4 ? 18 : 28 }));
      XLSX.utils.book_append_sheet(wb, ws, 'Ответы');

      // summary sheet
      const summary: any[][] = [['Вопрос', 'Вариант/ответ', 'Чел.', '%']];
      for (const q of questions) {
        if (q.type === 'choice') {
          const st = (res.data.stats || []).find((x: any) => x.id === q.id);
          for (const d of st?.distribution || []) {
            summary.push([q.title, d.option, d.count, `${d.percent}%`]);
          }
        } else {
          const st = (res.data.stats || []).find((x: any) => x.id === q.id);
          for (const t of st?.openAnswers || []) summary.push([q.title, t, '', '']);
        }
      }
      const ws2 = XLSX.utils.aoa_to_sheet(summary);
      ws2['!cols'] = [{ wch: 28 }, { wch: 36 }, { wch: 10 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb, ws2, 'Сводка');

      XLSX.writeFile(wb, `survey_${surveyId}.xlsx`);
      showToast('XLSX сохранён', 'success');
    } catch {
      showToast('Ошибка XLSX', 'error');
    }
  };

  const openPdf = async (blur = false) => {
    const w = window.open('', '_blank');
    if (!w) {
      showToast('Разрешите всплывающие окна для печати PDF', 'error');
      return;
    }
    try {
      const html = await fetchAuthed(`${surveyApi.exportPdfUrl(surveyId)}${blur ? '?blur=1' : ''}`);
      w.document.open();
      w.document.write(html);
      w.document.close();
    } catch {
      w.close();
      showToast('Ошибка PDF', 'error');
    }
  };

  const downloadHtmlReport = async () => {
    try {
      const html = await fetchAuthed(`/api/surveys/${surveyId}/export/html`);
      downloadHtml(html, `survey_${surveyId}.html`);
      showToast('HTML сохранён', 'success');
    } catch {
      showToast('Ошибка HTML', 'error');
    }
  };

  const handleExport = (key: string) => {
    if (key === 'pdf') openPdf(false);
    else if (key === 'pdf-blur') openPdf(true);
    else if (key === 'csv') downloadCsv();
    else if (key === 'xlsx') downloadXlsx();
    else if (key === 'html') downloadHtmlReport();
  };

  const openLiveStats = () => {
    if (statsUrl) window.open(statsUrl, '_blank');
    else showToast('Сначала опубликуйте опрос', 'info');
  };

  const copyStatsLink = async () => {
    if (!statsUrl) {
      showToast('Сначала опубликуйте опрос', 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(statsUrl);
      showToast('Ссылка на статистику скопирована', 'success');
    } catch {
      showToast(statsUrl, 'info');
    }
  };

  return (
    <div className="flex gap-2 flex-wrap">
      <button
        onClick={openLiveStats}
        className="btn-primary nx-press flex items-center gap-1.5 px-3 py-2 rounded-lg font-mono text-[11px] font-bold"
        
        title="Живая страница статистики"
      >
        <BarChart3 className="w-3.5 h-3.5" /> HTML СТАТИСТИКА
      </button>
      <button
        onClick={copyStatsLink}
        disabled={!statsUrl}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg font-mono text-[11px] glass hover:bg-white/10 disabled:opacity-40 nx-press"
      >
        <Link2 className="w-3.5 h-3.5" /> ССЫЛКА
      </button>
      <ExportMenu
        items={[
          { key: 'pdf', label: 'PDF', hint: 'отчёт' },
          { key: 'pdf-blur', label: 'PDF · БЛЮР', hint: 'без личных данных' },
          { key: 'csv', label: 'CSV', hint: 'таблица' },
          { key: 'html', label: 'HTML', hint: 'страница' },
          { key: 'xlsx', label: 'EXCEL', hint: 'xlsx' },
        ]}
        onPick={handleExport}
      />
    </div>
  );
}
