import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle, Clock, XCircle, Search, ArrowUpDown, ArrowUp, ArrowDown, Layers, UserPlus, Mail } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { RegistrationField, RegistrationSubmission } from '../../types';
import { registrationsApi } from '../../services/api';
import { showToast, useNexusConfirm, ConfirmModal } from '../ui/NexusModal';
import ExportMenu, { downloadHtml } from '../ui/ExportMenu';
import FieldRenderer from './FieldRenderer';

interface SubmissionsTableProps {
  registrationId: string;
  fields: RegistrationField[];
  submissions: RegistrationSubmission[];
  onRefresh: () => void;
  onClose: () => void;
}

const STATUS_CONFIG = {
  registered: { label: 'Зарегистрирован', color: '#00ff88', icon: CheckCircle },
  waitlist: { label: 'Ожидание', color: '#eab308', icon: Clock },
  confirmed: { label: 'Подтверждён', color: '#00d4ff', icon: CheckCircle },
  cancelled: { label: 'Отменено', color: '#6b7280', icon: XCircle },
};

// Hover inset rim per cell — tr box-shadow does not paint under border-collapse
const HOVER_RIM = 'group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200';

type SortDir = 'asc' | 'desc' | null;

function parseUtcDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const hasTz = /[Zz]|[+-]\d{2}:?\d{2}$/.test(s);
  const iso = hasTz ? s : (s.includes('T') ? `${s}Z` : `${s.replace(' ', 'T')}Z`);
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

interface GroupConfig {
  key: string;
  label: string;
  getValue: (sub: RegistrationSubmission, answers: Record<string, string>) => string;
}

export default function SubmissionsTable({ registrationId, fields, submissions, onRefresh, onClose }: SubmissionsTableProps) {
  const [filter, setFilter] = useState<'all' | 'registered' | 'confirmed' | 'waitlist' | 'cancelled'>('all');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [groupByCols, setGroupByCols] = useState<string[]>([]);

  // Admin submission modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ contactLastName: '', contactFirstName: '', contactPatronymic: '', contactEmail: '', contactPhone: '' });
  const [addAnswers, setAddAnswers] = useState<Record<string, string>>({});
  const [sendEmail, setSendEmail] = useState(true);
  const [adding, setAdding] = useState(false);

  // Detail modal and context menu
  const [detailSub, setDetailSub] = useState<RegistrationSubmission | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; sub: RegistrationSubmission } | null>(null);
  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();

  // Available group columns
  const groupConfigs: GroupConfig[] = useMemo(() => [
    { key: 'status', label: 'СТАТУС', getValue: (sub) => sub.status },
    { key: 'phone', label: 'ТЕЛЕФОН', getValue: (sub) => sub.contactPhone || '—' },
    { key: 'email', label: 'EMAIL', getValue: (sub) => sub.contactEmail || '—' },
    ...fields.filter(f => !['heading', 'paragraph', 'divider', 'page_break', 'signature', 'file', 'multi_file'].includes(f.type)).map(f => ({
      key: `field_${f.id}`, label: f.label,
      getValue: (_: RegistrationSubmission, answers: Record<string, string>) => answers[f.id] || '—',
    })),
  ], [fields]);

  const toggleGroup = (key: string) => {
    setGroupByCols(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };

  const toggleSort = (key: string) => {
    if (sortCol === key) {
      if (sortDir === 'asc') setSortDir('desc');
      else if (sortDir === 'desc') { setSortCol(null); setSortDir(null); }
    } else {
      setSortCol(key);
      setSortDir('asc');
    }
  };

  const filtered = useMemo(() => {
    return submissions.filter(s => {
      if (filter !== 'all' && s.status !== filter) return false;
      if (search) {
        const q = search.toLowerCase();
        return s.contactName.toLowerCase().includes(q) || s.contactEmail.toLowerCase().includes(q) || s.contactPhone.toLowerCase().includes(q);
      }
      return true;
    });
  }, [submissions, filter, search]);

  // Sorted + grouped data
  const { sorted, groups } = useMemo(() => {
    let data = [...filtered];

    // Sort
    if (sortCol && sortDir) {
      if (sortCol === 'date') {
        data.sort((a, b) => {
          const aDate = parseUtcDate(a.createdAt);
          const bDate = parseUtcDate(b.createdAt);
          const aTs = aDate ? aDate.getTime() : null;
          const bTs = bDate ? bDate.getTime() : null;
          const cmp = aTs !== null && bTs !== null
            ? aTs - bTs
            : (a.createdAt || '').localeCompare(b.createdAt || '');
          return sortDir === 'asc' ? cmp : -cmp;
        });
      } else {
        const cfg = groupConfigs.find(g => g.key === sortCol);
        if (cfg) {
          data.sort((a, b) => {
            const aVal = cfg.getValue(a, JSON.parse(a.answers || '{}'));
            const bVal = cfg.getValue(b, JSON.parse(b.answers || '{}'));
            const cmp = aVal.localeCompare(bVal, 'ru');
            return sortDir === 'asc' ? cmp : -cmp;
          });
        }
      }
    }

    // Group — build group boundaries
    const groupMap = new Map<string, number[]>();
    if (groupByCols.length > 0) {
      data.forEach((sub, i) => {
        const answers = JSON.parse(sub.answers || '{}');
        const groupKey = groupByCols.map(col => {
          const cfg = groupConfigs.find(g => g.key === col);
          return cfg ? cfg.getValue(sub, answers) : '';
        }).join('|||');
        if (!groupMap.has(groupKey)) groupMap.set(groupKey, []);
        groupMap.get(groupKey)!.push(i);
      });
    }

    return { sorted: data, groups: groupMap };
  }, [filtered, sortCol, sortDir, groupByCols, groupConfigs]);

  // Find which group a row belongs to
  const getGroupColor = (index: number): string | null => {
    if (groupByCols.length === 0) return null;
    for (const [, indices] of groups) {
      if (indices.includes(index) && indices.length > 1) {
        const hash = indices[0] % 6;
        const colors = ['rgba(0,255,136,0.06)', 'rgba(0,212,255,0.06)', 'rgba(191,0,255,0.06)', 'rgba(234,179,8,0.06)', 'rgba(255,59,48,0.04)', 'rgba(255,140,0,0.06)'];
        return colors[hash];
      }
    }
    return null;
  };

  const getGroupBorder = (index: number): string => {
    if (groupByCols.length === 0) return 'transparent';
    for (const [, indices] of groups) {
      if (indices.includes(index) && indices.length > 1) {
        const hash = indices[0] % 6;
        const colors = ['rgba(0,255,136,0.2)', 'rgba(0,212,255,0.2)', 'rgba(191,0,255,0.2)', 'rgba(234,179,8,0.2)', 'rgba(255,59,48,0.15)', 'rgba(255,140,0,0.2)'];
        return colors[hash];
      }
    }
    return 'transparent';
  };

  const handleCancel = async (subId: string) => {
    try {
      await registrationsApi.cancelSubmission(subId);
      showToast('Заявка отменена', 'success');
      onRefresh();
    } catch { showToast('Ошибка', 'error'); }
  };

  const handleDelete = async (subId: string) => {
    try {
      await registrationsApi.deleteSubmission(subId);
      showToast('Заявка удалена', 'success');
      onRefresh();
    } catch { showToast('Ошибка удаления', 'error'); }
  };

  const handleChangeStatus = async (subId: string, newStatus: string) => {
    if (newStatus === 'cancelled') {
      showConfirm('ОТМЕНИТЬ ЗАЯВКУ?', 'Это действие можно отменить, изменив статус обратно.', async () => {
        try {
          await registrationsApi.updateSubmissionStatus(subId, newStatus);
          showToast('Статус изменён');
          onRefresh();
        } catch { showToast('Ошибка', 'error'); }
      }, 'danger');
    } else {
      try {
        await registrationsApi.updateSubmissionStatus(subId, newStatus);
        showToast('Статус изменён');
        onRefresh();
      } catch { showToast('Ошибка', 'error'); }
    }
    setContextMenu(null);
  };

  const handleExportCSV = () => {
    const fieldLabels = fields.map(f => f.label);
    const headers = ['№', 'ФИО', 'Email', 'Телефон', 'Статус', 'Дата регистрации', ...fieldLabels];

    const rows = filtered.map((sub, i) => {
      const answers = JSON.parse(sub.answers || '{}');
      const createdDt = parseUtcDate(sub.createdAt);
      return [
        i + 1,
        sub.contactName || '',
        sub.contactEmail || '',
        sub.contactPhone || '',
        sub.status,
        createdDt ? createdDt.toLocaleString('ru-RU') : '',
        ...fields.map(f => answers[f.id] || ''),
      ];
    });

    const bom = '\uFEFF';
    const csv = bom + [headers.join(';'), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';'))].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registration-${registrationId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV загружен', 'success');
  };

  const handleExport = async (key: string) => {
    let printWin: Window | null = null;
    if (key === 'pdf' || key === 'pdf-blur') {
      printWin = window.open('', '_blank');
      if (!printWin) {
        showToast('Разрешите всплывающие окна для печати PDF', 'error');
        return;
      }
    }
    try {
      if (key === 'csv') { handleExportCSV(); return; }
      const token = localStorage.getItem('nexus_token') || sessionStorage.getItem('nexus_token');
      const res = await fetch(`/api/registrations/${registrationId}/submissions/export-pdf${key === 'pdf-blur' ? '?blur=1' : ''}`, { headers: { 'Authorization': `Bearer ${token}` } });
      if (!res.ok) {
        if (printWin) printWin.close();
        showToast('Ошибка загрузки PDF', 'error');
        return;
      }
      const html = await res.text();
      if (key === 'html') {
        downloadHtml(html, `registration-${registrationId}.html`);
        showToast('HTML сохранён', 'success');
        return;
      }
      if (printWin) {
        printWin.document.open();
        printWin.document.write(html);
        printWin.document.close();
      }
    } catch {
      if (printWin) printWin.close();
      showToast('Ошибка экспорта', 'error');
    }
  };

  const handleAddSubmit = async () => {
    if (!addForm.contactLastName.trim()) { showToast('Введите фамилию участника', 'error'); return; }
    if (!addForm.contactFirstName.trim()) { showToast('Введите имя участника', 'error'); return; }
    setAdding(true);
    try {
      const res = await registrationsApi.createAdminSubmission(registrationId, {
        contactLastName: addForm.contactLastName.trim(),
        contactFirstName: addForm.contactFirstName.trim(),
        contactPatronymic: addForm.contactPatronymic.trim(),
        contactEmail: addForm.contactEmail.trim() || undefined,
        contactPhone: addForm.contactPhone.trim() || undefined,
        answers: addAnswers,
        sendEmail,
      });
      if (res.success) {
        showToast(sendEmail && addForm.contactEmail ? 'Заявка добавлена, письмо отправлено' : 'Заявка добавлена', 'success');
        setShowAddModal(false);
        setAddForm({ contactLastName: '', contactFirstName: '', contactPatronymic: '', contactEmail: '', contactPhone: '' });
        setAddAnswers({});
        onRefresh();
      } else {
        showToast(res.error || 'Ошибка', 'error');
      }
    } catch (e: any) {
      showToast(e?.response?.data?.error || 'Ошибка добавления', 'error');
    } finally { setAdding(false); }
  };

  const dataFields = fields.filter(f => !['heading', 'paragraph', 'divider', 'page_break'].includes(f.type));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="nx-eyebrow mb-2">РЕЕСТР</div>
          <h2 className="font-mono text-lg font-bold neon-text" style={{ color: 'var(--color-primary)' }}>ЗАЯВКИ ({submissions.length})</h2>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowAddModal(true)} className="btn-primary nx-press flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-mono text-xs font-bold">
            <UserPlus className="w-3.5 h-3.5" /> ДОБАВИТЬ
          </button>
          <ExportMenu
            items={[
              { key: 'pdf', label: 'PDF', hint: 'отчёт' },
              { key: 'pdf-blur', label: 'PDF · БЛЮР', hint: 'без личных данных' },
              { key: 'csv', label: 'CSV', hint: 'таблица' },
              { key: 'html', label: 'HTML', hint: 'страница' },
            ]}
            onPick={handleExport}
          />
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-white/10 nx-press" aria-label="Закрыть"><X className="w-4 h-4 text-gray-400" /></button>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="nx-panel p-3 flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[150px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="ПОИСК..."
            className="w-full pl-9 pr-4 py-2 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
        </div>
        {(['all', 'registered', 'confirmed', 'waitlist', 'cancelled'] as const).map(s => {
          const config = s === 'all' ? null : STATUS_CONFIG[s];
          const count = s === 'all' ? submissions.length : submissions.filter(sub => sub.status === s).length;
          return (
            <button key={s} onClick={() => setFilter(s)}
              className="px-3 py-1.5 rounded-lg font-mono text-[10px] font-bold transition-all flex items-center gap-1.5 nx-press"
              style={filter === s
                ? { background: config?.color || 'var(--color-primary)', color: '#000' }
                : { color: '#6a6a80', background: 'rgba(255,255,255,0.03)' }}>
              {s === 'all' ? 'ВСЕ' : config?.label}
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full text-[9px] font-bold"
                style={filter === s
                  ? { background: 'rgba(0,0,0,0.2)', color: '#000' }
                  : { background: 'rgba(255,255,255,0.08)', color: '#6a6a80' }}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Group by selector */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-mono text-[10px] text-gray-500 flex items-center gap-1"><Layers className="w-3 h-3" />ГРУППИРОВКА:</span>
        {groupConfigs.slice(0, 6).map(cfg => {
          const active = groupByCols.includes(cfg.key);
          return (
            <button key={cfg.key} onClick={() => toggleGroup(cfg.key)}
              className="px-2.5 py-1 rounded-lg text-[10px] font-mono transition-all nx-press"
              style={active
                ? { background: 'var(--color-primary)', color: '#000' }
                : { color: '#5a5a70', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              {cfg.label}
            </button>
          );
        })}
        {groupByCols.length > 0 && (
          <button onClick={() => setGroupByCols([])} className="text-[10px] font-mono text-gray-500 hover:text-gray-300 px-2 py-1 nx-press">СБРОС</button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl nx-panel">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-white/5">
              <th className="px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">№</th>
              <th className="px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ИМЯ</th>
              <SortHeader label="EMAIL" colKey="email" sortCol={sortCol} sortDir={sortDir} onSort={toggleSort} />
              <SortHeader label="ТЕЛЕФОН" colKey="phone" sortCol={sortCol} sortDir={sortDir} onSort={toggleSort} />
              {dataFields.map(f => (
                <SortHeader key={f.id} label={f.label} colKey={`field_${f.id}`} sortCol={sortCol} sortDir={sortDir} onSort={toggleSort} className="max-w-[150px] whitespace-normal break-words" />
              ))}
              <SortHeader label="СТАТУС" colKey="status" sortCol={sortCol} sortDir={sortDir} onSort={toggleSort} />
              <th className="px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500 cursor-pointer hover:text-gray-300" onClick={() => toggleSort('date')}>
                ДАТА {sortCol === 'date' && (sortDir === 'asc' ? '↑' : '↓')}
              </th>
              <th className="px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ДАТА РЕГИСТРАЦИИ</th>
              <th className="px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((sub, i) => {
              const answers = JSON.parse(sub.answers || '{}');
              const statusCfg = STATUS_CONFIG[sub.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.registered;
              const StatusIcon = statusCfg.icon;
              const createdDt = parseUtcDate(sub.createdAt);
              const groupBg = getGroupColor(i);
              const groupBorder = getGroupBorder(i);

              return (
                <tr key={sub.id} className="group border-b border-white/5 transition-colors cursor-pointer hover:bg-white/[0.03]"
                  style={{ background: groupBg || undefined, borderLeft: groupBg ? `3px solid ${groupBorder}` : undefined }}
                  onClick={() => setDetailSub(sub)}
                  onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, sub }); }}>
                  <td className={`px-3 py-2.5 font-mono text-xs text-gray-400 ${HOVER_RIM}`}>{i + 1}</td>
                  <td className={`px-3 py-2.5 font-mono text-xs text-gray-200 ${HOVER_RIM}`}>{sub.contactName || '—'}</td>
                  <td className={`px-3 py-2.5 font-mono text-xs text-gray-300 ${HOVER_RIM}`}>{sub.contactEmail || '—'}</td>
                  <td className={`px-3 py-2.5 font-mono text-xs text-gray-300 ${HOVER_RIM}`}>{sub.contactPhone || '—'}</td>
                  {dataFields.map(f => (
                    <td key={f.id} className={`px-3 py-2.5 font-mono text-xs text-gray-300 max-w-[200px] break-words whitespace-pre-wrap ${HOVER_RIM}`}>{answers[f.id] || '—'}</td>
                  ))}
                  <td className={`px-3 py-2.5 ${HOVER_RIM}`}>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded" style={{ backgroundColor: `${statusCfg.color}20`, color: statusCfg.color }}>
                      <StatusIcon className="w-3 h-3" /> {statusCfg.label}
                    </span>
                  </td>
                  <td className={`px-3 py-2.5 font-mono text-[10px] text-gray-500 ${HOVER_RIM}`}>{createdDt ? createdDt.toLocaleDateString('ru-RU') : '—'}</td>
                  <td className={`px-3 py-2.5 font-mono text-[10px] text-gray-400 ${HOVER_RIM}`}>{createdDt ? createdDt.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                  <td className={`px-3 py-2.5 ${HOVER_RIM}`}>
                    {sub.status !== 'cancelled' ? (
                      <button onClick={() => handleCancel(sub.id)} className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-400 hover:text-red-400 nx-press" title="Отменить" aria-label="Отменить">
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button onClick={() => handleDelete(sub.id)} className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-400 hover:text-red-400 nx-press" title="Удалить" aria-label="Удалить">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <div className="text-center py-8">
            <p className="font-mono text-xs text-gray-500">// НЕТ ЗАЯВОК</p>
          </div>
        )}
      </div>

      {/* Group summary */}
      {groupByCols.length > 0 && groups.size > 0 && (
        <div className="flex flex-wrap gap-2">
          {Array.from(groups.entries()).map(([key, indices]) => {
            if (indices.length < 2) return null;
            const labels = key.split('|||');
            return (
              <div key={key} className="px-3 py-1.5 rounded-lg font-mono text-[10px]" style={{ background: 'rgba(0,255,136,0.06)', border: '1px solid rgba(0,255,136,0.12)' }}>
                <span className="text-gray-400">{labels.join(' + ')}:</span> <span className="font-bold" style={{ color: 'var(--color-primary)' }}>{indices.length} записей</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Admin submission modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
            onClick={() => setShowAddModal(false)}>
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              className="nx-bezel w-full max-w-lg max-h-[85vh] flex flex-col"
              onClick={e => e.stopPropagation()}>
              <div className="nx-core flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Modal header */}
              <div className="flex items-center justify-between px-6 pt-5 pb-4">
                <div>
                  <div className="nx-eyebrow mb-2">УЧАСТНИК</div>
                  <h3 className="font-mono text-sm font-bold" style={{ color: 'var(--color-primary)' }}>
                    ДОБАВИТЬ УЧАСТНИКА
                  </h3>
                </div>
                <button onClick={() => setShowAddModal(false)} className="p-2 rounded-lg hover:bg-white/10 nx-press" aria-label="Закрыть">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>
              <div className="nx-divider" />

              {/* Scrollable body */}
              <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">
                {/* Contact fields */}
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <label className="block">
                      <span className="font-mono text-sm text-gray-300">Фамилия <span className="text-red-400">*</span></span>
                      <input value={addForm.contactLastName} onChange={e => setAddForm({ ...addForm, contactLastName: e.target.value })}
                        placeholder="// ФАМИЛИЯ"
                        className="mt-1 w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
                    </label>
                    <label className="block">
                      <span className="font-mono text-sm text-gray-300">Имя <span className="text-red-400">*</span></span>
                      <input value={addForm.contactFirstName} onChange={e => setAddForm({ ...addForm, contactFirstName: e.target.value })}
                        placeholder="// ИМЯ"
                        className="mt-1 w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
                    </label>
                    <label className="block">
                      <span className="font-mono text-sm text-gray-300">Отчество</span>
                      <input value={addForm.contactPatronymic} onChange={e => setAddForm({ ...addForm, contactPatronymic: e.target.value })}
                        placeholder="// ОТЧЕСТВО"
                        className="mt-1 w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
                    </label>
                  </div>
                  <label className="block">
                    <span className="font-mono text-sm text-gray-300">Email</span>
                    <input type="email" value={addForm.contactEmail} onChange={e => setAddForm({ ...addForm, contactEmail: e.target.value })}
                      placeholder="email@example.com"
                      className="mt-1 w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
                  </label>
                  <label className="block">
                    <span className="font-mono text-sm text-gray-300">Телефон</span>
                    <input type="tel" value={addForm.contactPhone} onChange={e => setAddForm({ ...addForm, contactPhone: e.target.value })}
                      placeholder="+7 (999) 999-99-99"
                      className="mt-1 w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
                  </label>
                </div>

                {/* Dynamic registration fields */}
                {dataFields.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-white/5">
                    <span className="font-mono text-[10px] text-gray-500 tracking-wider">ДОПОЛНИТЕЛЬНЫЕ ПОЛЯ</span>
                    {dataFields.map(field => (
                      <FieldRenderer key={field.id} field={field}
                        value={addAnswers[field.id] || ''}
                        onChange={val => setAddAnswers(prev => ({ ...prev, [field.id]: val }))} />
                    ))}
                  </div>
                )}

                {/* Send email checkbox */}
                <div className="pt-2 border-t border-white/5">
                  <label onClick={() => setSendEmail(!sendEmail)}
                    className="flex items-center gap-3 px-4 py-3 rounded-xl cursor-pointer transition-all hover:bg-white/5 nx-press"
                    style={{ border: sendEmail ? '1px solid rgba(0,255,136,0.3)' : '1px solid rgba(255,255,255,0.06)', background: sendEmail ? 'rgba(0,255,136,0.05)' : 'transparent' }}>
                    <div className="w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0"
                      style={{ borderColor: sendEmail ? 'var(--color-primary)' : '#4a4a60', background: sendEmail ? 'var(--color-primary)' : 'transparent' }}>
                      {sendEmail && <span className="text-black text-xs font-bold">&#10003;</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="font-mono text-sm text-gray-200 block">Отправить письмо с QR-кодом</span>
                        <span className="font-mono text-[10px] text-gray-500 block">Участник получит подтверждение на email</span>
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Modal footer */}
              <div className="nx-divider" />
              <div className="px-6 py-4 flex items-center justify-end gap-3">
                <button onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl font-mono text-sm text-gray-400 hover:bg-white/10 transition-colors nx-press">
                  ОТМЕНА
                </button>
                <button onClick={handleAddSubmit} disabled={adding}
                  className="btn-primary nx-press flex items-center gap-2 px-5 py-2 rounded-xl font-mono text-sm font-bold disabled:opacity-50 transition-all"
                  >
                  <UserPlus className="w-4 h-4" />
                  {adding ? 'ДОБАВЛЕНИЕ...' : 'ДОБАВИТЬ'}
                </button>
              </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Detail Modal */}
      <AnimatePresence>
        {detailSub && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
            onClick={() => setDetailSub(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="nx-bezel w-full max-w-lg"
              onClick={e => e.stopPropagation()}
            >
              <div className="nx-core">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4">
                <div>
                  <div className="nx-eyebrow mb-2">ЗАЯВКА</div>
                  <h3 className="font-mono text-lg font-bold" style={{ color: 'var(--color-primary)' }}>Детали заявки</h3>
                </div>
                <button onClick={() => setDetailSub(null)} className="p-2 rounded-lg hover:bg-white/10 nx-press" aria-label="Закрыть">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>
              <div className="nx-divider" />

              <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                {/* Name */}
                <div>
                  <label className="text-[10px] font-mono text-gray-500">ИМЯ</label>
                  <p className="text-sm font-mono text-gray-200">{detailSub.contactName || '—'}</p>
                </div>
                
                {/* Email */}
                <div>
                  <label className="text-[10px] font-mono text-gray-500">EMAIL</label>
                  <p className="text-sm font-mono text-gray-300">{detailSub.contactEmail || '—'}</p>
                </div>
                
                {/* Phone */}
                <div>
                  <label className="text-[10px] font-mono text-gray-500">ТЕЛЕФОН</label>
                  <p className="text-sm font-mono text-gray-300">{detailSub.contactPhone || '—'}</p>
                </div>
                
                {/* Status */}
                {(() => {
                  const detailStatusCfg = STATUS_CONFIG[detailSub.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.registered;
                  return (
                    <div>
                      <label className="text-[10px] font-mono text-gray-500">СТАТУС</label>
                      <div className="mt-1">
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded" 
                          style={{ backgroundColor: `${detailStatusCfg.color}20`, color: detailStatusCfg.color }}>
                          {detailStatusCfg.label}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                
                {/* Custom fields */}
                {fields.map(f => {
                  const answers = JSON.parse(detailSub.answers || '{}');
                  const val = answers[f.id];
                  if (!val) return null;
                  return (
                    <div key={f.id}>
                      <label className="text-[10px] font-mono text-gray-500">{f.label.toUpperCase()}</label>
                      <p className="text-sm font-mono text-gray-300">{val}</p>
                    </div>
                  );
                })}
                
                {/* QR Code + Confirm Code */}
                {detailSub.checkinToken && (
                  <div className="flex items-start gap-6 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <div>
                      <label className="text-[10px] font-mono text-gray-500 block mb-2">QR-КОД</label>
                      <div className="p-3 rounded-xl" style={{ background: '#fff' }}>
                        <QRCodeSVG value={`${window.location.origin}/reg/checkin/${detailSub.checkinToken}`} size={120} />
                      </div>
                    </div>
                    {detailSub.confirmCode && (
                      <div>
                        <label className="text-[10px] font-mono text-gray-500 block mb-2">КОД ПОДТВЕРЖДЕНИЯ</label>
                        <p className="font-mono text-3xl font-bold tracking-[0.3em]" style={{ color: '#00d4ff' }}>{detailSub.confirmCode}</p>
                      </div>
                    )}
                  </div>
                )}
                
                {/* Timestamps */}
                <div className="pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <label className="text-[10px] font-mono text-gray-500">ДАТА РЕГИСТРАЦИИ</label>
                  <p className="text-xs font-mono text-gray-400">{(() => { const dt = parseUtcDate(detailSub.createdAt); return dt ? dt.toLocaleString('ru-RU') : '—'; })()}</p>
                </div>
              </div>
              
              {/* Actions */}
              <div className="nx-divider" />
              <div className="px-6 py-4 flex gap-2">
                {detailSub.status !== 'confirmed' && (
                  <button onClick={() => { handleChangeStatus(detailSub.id, 'confirmed'); setDetailSub(null); }}
                    className="px-4 py-2 rounded-xl font-mono text-xs font-bold nx-press" style={{ background: 'rgba(0,212,255,0.15)', color: '#00d4ff', border: '1px solid rgba(0,212,255,0.3)' }}>
                    ПОДТВЕРДИТЬ
                  </button>
                )}
                {detailSub.status !== 'registered' && detailSub.status !== 'cancelled' && (
                  <button onClick={() => { handleChangeStatus(detailSub.id, 'registered'); setDetailSub(null); }}
                    className="px-4 py-2 rounded-xl font-mono text-xs font-bold nx-press" style={{ background: 'rgba(0,255,136,0.15)', color: 'var(--color-primary)', border: '1px solid rgba(0,255,136,0.3)' }}>
                    ЗАРЕГИСТРИРОВАН
                  </button>
                )}
                {detailSub.status !== 'cancelled' && (
                  <button onClick={() => { handleChangeStatus(detailSub.id, 'cancelled'); setDetailSub(null); }}
                    className="px-4 py-2 rounded-xl font-mono text-xs nx-press" style={{ background: 'rgba(255,59,48,0.08)', color: '#ff6b6b', border: '1px solid rgba(255,59,48,0.15)' }}>
                    ОТМЕНИТЬ
                  </button>
                )}
              </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Context Menu */}
      {contextMenu && (
        <div className="fixed inset-0 z-[200]" onClick={() => setContextMenu(null)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="absolute rounded-xl overflow-hidden py-1.5"
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 200),
              top: Math.min(contextMenu.y, window.innerHeight - 200),
              background: 'linear-gradient(135deg, rgba(20,20,35,0.95), rgba(15,15,25,0.98))',
              border: '1px solid rgba(255,255,255,0.08)',
              backdropFilter: 'blur(24px)',
              boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
              minWidth: 180,
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="px-3 py-1.5 text-[10px] font-mono text-gray-500">ИЗМЕНИТЬ СТАТУС</div>
            <div className="h-px mx-2 my-1" style={{ background: 'rgba(255,255,255,0.06)' }} />
            {contextMenu.sub.status !== 'registered' && (
              <button onClick={() => handleChangeStatus(contextMenu.sub.id, 'registered')}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-mono hover:bg-white/5 transition-colors nx-press" style={{ color: '#00ff88' }}>
                <CheckCircle className="w-3.5 h-3.5" /> Зарегистрирован
              </button>
            )}
            {contextMenu.sub.status !== 'confirmed' && (
              <button onClick={() => handleChangeStatus(contextMenu.sub.id, 'confirmed')}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-mono hover:bg-white/5 transition-colors nx-press" style={{ color: '#00d4ff' }}>
                <CheckCircle className="w-3.5 h-3.5" /> Подтверждён
              </button>
            )}
            {contextMenu.sub.status !== 'waitlist' && (
              <button onClick={() => handleChangeStatus(contextMenu.sub.id, 'waitlist')}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-mono hover:bg-white/5 transition-colors nx-press" style={{ color: '#eab308' }}>
                <Clock className="w-3.5 h-3.5" /> Ожидание
              </button>
            )}
            <div className="h-px mx-2 my-1" style={{ background: 'rgba(255,255,255,0.06)' }} />
            {contextMenu.sub.status !== 'cancelled' && (
              <button onClick={() => handleChangeStatus(contextMenu.sub.id, 'cancelled')}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-mono hover:bg-white/5 transition-colors nx-press" style={{ color: '#ff6b6b' }}>
                <XCircle className="w-3.5 h-3.5" /> Отменить
              </button>
            )}
          </motion.div>
        </div>
      )}

      <ConfirmModal isOpen={confirmState.isOpen} onConfirm={() => { confirmState.onConfirm(); closeConfirm(); }} onCancel={closeConfirm} title={confirmState.title} message={confirmState.message} type={confirmState.type} />
    </div>
  );
}

// Sortable column header
function SortHeader({ label, colKey, sortCol, sortDir, onSort, className }: {
  label: string; colKey: string; sortCol: string | null; sortDir: SortDir;
  onSort: (key: string) => void; className?: string;
}) {
  const active = sortCol === colKey;
  return (
    <th className={`px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] cursor-pointer transition-colors select-none ${className || ''}`}
      style={{ color: active ? 'var(--color-primary)' : '#5a5a70' }}
      onClick={() => onSort(colKey)}>
      <span className="inline-flex items-center gap-1">
        {label}
        {active ? (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />) : <ArrowUpDown className="w-3 h-3 opacity-30" />}
      </span>
    </th>
  );
}
