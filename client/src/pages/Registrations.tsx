import { useState, useEffect, useCallback, useMemo } from 'react';
import SmartImage from '../components/ui/SmartImage';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, Edit3, Trash2, X, ClipboardList, Eye, QrCode, Copy, Calendar, Users, MapPin, ArrowLeft, Clock, Upload, Camera, ExternalLink, BarChart3, Phone, CheckCircle, Save, Code2, Link2, Check } from 'lucide-react';
import { Registration, RegistrationField, RegistrationSubmission, FieldType, FIELD_TYPE_CONFIG } from '../types';
import { registrationsApi } from '../services/api';
import { showToast, useNexusConfirm, ConfirmModal } from '../components/ui/NexusModal';
import FieldBuilder from '../components/registrations/FieldBuilder';
import MapField from '../components/registrations/MapField';
import SubmissionsTable from '../components/registrations/SubmissionsTable';
import RegistrationEmbedModal, { EmbedTargetReg } from '../components/registrations/RegistrationEmbedModal';
import RichEditor from '../components/ui/RichEditor';
import ActionTooltip from '../components/ui/ActionTooltip';
import { QRCodeSVG } from 'qrcode.react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { SkeletonGrid, SkeletonHeader } from '../components/ui/Skeleton';
import { shareToMax } from '../utils/shareToMax';

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: 'Черновик', color: '#6b7280' },
  active: { label: 'Активна', color: '#00ff88' },
  closed: { label: 'Закрыта', color: '#ff3b30' },
  archived: { label: 'Архив', color: '#4a4a60' },
};

import { useCachedState } from '../hooks/useCachedState';
import { hasCached } from '../utils/pageCache';
import { CRUMB_RESET_EVENT, emitCrumbDetail } from '../utils/breadcrumbs';

export default function Registrations() {
  const REG_THEMES = [
    { id: 'cyberpunk', label: 'Киберпанк', preview: { bg: '#0a0a0f', primary: '#00ff88', text: '#e8e8ec', card: 'rgba(15,15,25,0.9)', border: 'rgba(0,255,136,0.15)' } },
    { id: 'synthwave', label: 'Синтвейв', preview: { bg: '#1a0a2e', primary: '#ff00ff', text: '#f0e0ff', card: 'rgba(30,10,50,0.9)', border: 'rgba(255,0,255,0.2)' } },
    { id: 'minimal', label: 'Минимализм', preview: { bg: '#ffffff', primary: '#111827', text: '#374151', card: '#f9fafb', border: '#e5e7eb' } },
    { id: 'corporate', label: 'Корпоратив', preview: { bg: '#f0f4f8', primary: '#2563eb', text: '#1e293b', card: '#ffffff', border: '#cbd5e1' } },
    { id: 'nature', label: 'Природа', preview: { bg: '#0f1f0f', primary: '#4ade80', text: '#dcfce7', card: 'rgba(20,40,20,0.9)', border: 'rgba(74,222,128,0.2)' } },
    { id: 'sunset', label: 'Закат', preview: { bg: '#1a0a0a', primary: '#f97316', text: '#fed7aa', card: 'rgba(30,15,10,0.9)', border: 'rgba(249,115,22,0.2)' } },
    { id: 'ocean', label: 'Океан', preview: { bg: '#0a1628', primary: '#06b6d4', text: '#cffafe', card: 'rgba(10,25,45,0.9)', border: 'rgba(6,182,212,0.2)' } },
    { id: 'elegant', label: 'Элегант', preview: { bg: '#0f0f0f', primary: '#d4a574', text: '#f5e6d3', card: 'rgba(20,20,20,0.95)', border: 'rgba(212,165,116,0.2)' } },
  ];
  const [registrations, setRegistrations] = useCachedState<Registration[]>('registrations:list', []);
  const [isLoading, setIsLoading] = useState(() => !hasCached('registrations:list'));
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'planned' | 'archive'>('active');
  const [embedTarget, setEmbedTarget] = useState<EmbedTargetReg | null>(null);
  const [qrTarget, setQrTarget] = useState<Registration | null>(null);
  const [copiedRegId, setCopiedRegId] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'constructor' | 'submissions'>('list');
  const [editing, setEditing] = useState<Registration | null>(null);
  const [form, setForm] = useState({ title: '', description: '', eventDate: '', eventTime: '', location: '', videoUrl: '', maxParticipants: '', status: 'draft' as string, registrationStart: '', registrationEnd: '', closedMessage: '', mapCoords: '', showLimit: 1, showTimer: 1, organizer: '', color: '', theme: 'cyberpunk', waitlistEnabled: 1, maxWaitlist: '', checkinEnabled: 1, showMap: 1 });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSysBlocks, setShowSysBlocks] = useState(false);
  const [showUserBlocks, setShowUserBlocks] = useState(true);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [showPreview, setShowPreview] = useState(false);
  /** убираем HTML-теги из описания (RichEditor хранит html) */
  const stripHtml = (html: string) =>
    (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const [regFields, setRegFields] = useState<RegistrationField[]>([]);
  const [submissions, setSubmissions] = useState<RegistrationSubmission[]>([]);
  const [showQR, setShowQR] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [mediaItems, setMediaItems] = useState<any[]>([]);
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  // превью-URL создаём один раз на файл; createObjectURL прямо в рендере = утечка и лаги
  const [imagePreview, setImagePreview] = useState('');
  const [videoPreview, setVideoPreview] = useState('');
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  useEffect(() => {
    const imgUrl = imageFiles[0] ? URL.createObjectURL(imageFiles[0]) : '';
    const vidUrl = videoFile ? URL.createObjectURL(videoFile) : '';
    const mUrls = mediaFiles.map((f: File) => URL.createObjectURL(f));
    setImagePreview(imgUrl);
    setVideoPreview(vidUrl);
    setMediaPreviews(mUrls);
    return () => {
      if (imgUrl) URL.revokeObjectURL(imgUrl);
      if (vidUrl) URL.revokeObjectURL(vidUrl);
      mUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [imageFiles, videoFile, mediaFiles]);
  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();
  const [listRef] = useAutoAnimate({ duration: 200 });
  const [stats, setStats] = useState<any>(null);
  const [showContacts, setShowContacts] = useState(false);
  const [contacts, setContacts] = useState<any[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [contactsLoading, setContactsLoading] = useState(false);
  const [selectedContact, setSelectedContact] = useState<any | null>(null);

  const fetchStats = async (regId: string) => {
    try {
      const res = await registrationsApi.getStats(regId);
      if (res.success) setStats(res.data);
    } catch {}
  };

  const fetchContacts = async () => {
    setContactsLoading(true);
    try {
      const res = await registrationsApi.getAllContacts();
      if (res.success && res.data) setContacts(res.data);
    } catch { showToast('Ошибка загрузки контактов', 'error'); }
    finally { setContactsLoading(false); }
  };

  const fetchData = useCallback(async () => {
    try {
      const res = await registrationsApi.getAll();
      if (res.success && res.data) setRegistrations(res.data);
    } catch (e) { console.error(e); }
    finally { setIsLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const onReset = () => {
      setView('list');
      setEditing(null);
      setShowContacts(false);
      setEmbedTarget(null);
      setQrTarget(null);
    };
    window.addEventListener(CRUMB_RESET_EVENT, onReset);
    return () => window.removeEventListener(CRUMB_RESET_EVENT, onReset);
  }, []);

  useEffect(() => {
    const label = view === 'list'
      ? null
      : editing?.title
        ? `${editing.title}${view === 'submissions' ? ' — заявки' : ' (ред.)'}`
        : (view === 'submissions' ? 'Заявки' : 'Конструктор');
    emitCrumbDetail('/registrations', label);
    return () => emitCrumbDetail('/registrations', null);
  }, [view, editing?.title]);

  const filtered = useMemo(() => registrations.filter(r => {
    if (activeTab === 'active' && r.status !== 'active') return false;
    if (activeTab === 'planned' && r.status !== 'draft') return false;
    if (activeTab === 'archive' && r.status !== 'archived' && r.status !== 'closed') return false;
    if (search && !r.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [registrations, activeTab, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({ title: '', description: '', eventDate: '', eventTime: '', location: '', videoUrl: '', maxParticipants: '', status: 'draft', registrationStart: '', registrationEnd: '', closedMessage: '', mapCoords: '', showLimit: 1, showTimer: 1, organizer: '', color: '', theme: 'cyberpunk', waitlistEnabled: 1, maxWaitlist: '', checkinEnabled: 1, showMap: 1 });
    setRegFields([]);
    setImageUrl('');
    setImageFiles([]);
    setVideoUrl('');
    setVideoFile(null);
    setMediaItems([]);
    setMediaFiles([]);
    setStep(1);
    setView('constructor');
  };

  const safeParseOptions = (val: any): any[] => {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string' && val.length > 0 && val[0] === '[') {
      try { const p = JSON.parse(val); return Array.isArray(p) ? p : []; } catch { return []; }
    }
    return [];
  };

  const safeParseSettings = (val: any): Record<string, any> => {
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) return val;
    if (typeof val === 'string' && val.length > 0 && val[0] === '{') {
      try { const p = JSON.parse(val); return (typeof p === 'object' && p !== null && !Array.isArray(p)) ? p : {}; } catch { return {}; }
    }
    return {};
  };

  const normalizeFields = (fields: any[]): RegistrationField[] => {
    if (!Array.isArray(fields)) return [];
    return fields.map((f: any) => ({
      ...f,
      options: safeParseOptions(f.options),
      settings: safeParseSettings(f.settings),
    }));
  };

  const openEdit = async (reg: Registration) => {
    try {
      const res = await registrationsApi.getOne(reg.id);
      if (res.success && res.data) {
        const data = res.data;
        setEditing(data);
        setForm({
          title: data.title, description: data.description, eventDate: data.eventDate || '',
          eventTime: data.eventTime || '', location: data.location || '', videoUrl: data.videoUrl || '',
          maxParticipants: String(data.maxParticipants ?? ''), status: data.status,
          registrationStart: data.registrationStart || '', registrationEnd: data.registrationEnd || '',
          closedMessage: data.closedMessage || '', mapCoords: data.mapCoords || '',
          showLimit: data.showLimit ?? 1, showTimer: data.showTimer ?? 1,
          organizer: data.organizer || '',
          color: data.color || '',
          theme: data.theme || 'cyberpunk',
          waitlistEnabled: data.waitlistEnabled ?? 1,
          checkinEnabled: data.checkinEnabled ?? 1,
          showMap: data.showMap ?? 1,
          maxWaitlist: String(data.maxWaitlist ?? ''),
        });
        setRegFields(normalizeFields(data.fields));
        setStep(1);
        setImageUrl(data.imageUrl || '');
        setImageFiles([]);
        setVideoUrl(data.videoUrl || '');
        setVideoFile(null);
        // Load media
        try {
          const mediaRes = await registrationsApi.getMedia(reg.id);
          if (mediaRes.success && mediaRes.data) setMediaItems(Array.isArray(mediaRes.data) ? mediaRes.data : []);
        } catch { setMediaItems([]); }
        setMediaFiles([]);
        setView('constructor');
      }
    } catch { showToast('Ошибка загрузки', 'error'); }
  };

  const openSubmissions = async (reg: Registration) => {
    try {
      const [subRes, regRes] = await Promise.all([
        registrationsApi.getSubmissions(reg.id),
        registrationsApi.getOne(reg.id),
      ]);
      if (subRes.success && subRes.data) setSubmissions(subRes.data);
      if (regRes.success && regRes.data) setRegFields(regRes.data.fields || []);
      setEditing(reg);
      setView('submissions');
      fetchStats(reg.id);
    } catch { showToast('Ошибка', 'error'); }
  };

  type FormErrors = Record<string, string>;

  /** Валидация по блокам: возвращает ошибки {поле: сообщение} и список блоков */
  const validateForm = (): { errs: FormErrors; blocks: string[] } => {
    const errs: FormErrors = {};
    const blocks = new Set<string>();

    if (!form.title.trim()) { errs.title = 'Укажите название мероприятия'; blocks.add('Информация'); }
    if (form.status === 'draft') {
      return { errs, blocks: Array.from(blocks) };
    }

    // Блок «Информация»
    if (!form.organizer.trim()) { errs.organizer = 'Укажите организатора'; blocks.add('Информация'); }
    if (!form.eventDate) { errs.eventDate = 'Укажите дату проведения'; blocks.add('Информация'); }
    if (!form.eventTime) { errs.eventTime = 'Укажите время проведения'; blocks.add('Информация'); }
    if (!form.location.trim()) { errs.location = 'Укажите место проведения'; blocks.add('Информация'); }

    // Блок «Регистрация» (окно записи)
    if (!form.registrationStart) { errs.registrationStart = 'Укажите начало регистрации'; blocks.add('Регистрация'); }
    if (!form.registrationEnd) { errs.registrationEnd = 'Укажите конец регистрации'; blocks.add('Регистрация'); }
    if (form.registrationStart && form.registrationEnd &&
        new Date(form.registrationEnd).getTime() <= new Date(form.registrationStart).getTime()) {
      errs.registrationEnd = 'Конец регистрации должен быть позже начала';
      blocks.add('Регистрация');
    }
    if (form.eventDate && form.registrationEnd &&
        new Date(form.registrationEnd).getTime() > new Date(form.eventDate + 'T' + (form.eventTime || '23:59')).getTime()) {
      errs.registrationEnd = 'Регистрация должна закрыться до старта мероприятия';
      blocks.add('Регистрация');
    }

    // Блок «Описание»
    if (!form.description.trim()) { errs.description = 'Введите описание мероприятия'; blocks.add('Описание'); }

    return { errs, blocks: Array.from(blocks) };
  };

  /** Класс поля с ошибкой */
  const errCls = (key: string) =>
    errors[key] ? ' border-[var(--color-danger)]' : '';

  /** Подпись ошибки под полем */
  const ErrMsg = ({ k }: { k: string }) =>
    errors[k] ? <p className="text-[10px] font-mono mt-1" style={{ color: 'var(--color-danger)' }}>{errors[k]}</p> : null;

  /** Числовые поля храним строками (можно стереть 0 и ввести новое число) — на сервер числа */
  const formPayload = (overrides?: { imageUrl?: string; videoUrl?: string }) => ({
    ...form,
    imageUrl: overrides?.imageUrl !== undefined ? overrides.imageUrl : imageUrl,
    videoUrl: overrides?.videoUrl !== undefined ? overrides.videoUrl : videoUrl,
    maxParticipants: Number(form.maxParticipants) || 0,
    maxWaitlist: Number(form.maxWaitlist) || 0,
  });

  const handleSave = async () => {
    const { errs, blocks } = validateForm();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      const firstKey = Object.keys(errs)[0];
      showToast(`Не заполнено в блоках: ${blocks.join(', ')}`, 'error');
      const el = document.querySelector(`[data-field="${firstKey}"]`);
      if (el) (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setErrors({});
    try {
      let regId = editing?.id;
      if (editing) {
        await registrationsApi.update(editing.id, formPayload());
        regId = editing.id;
      } else {
        const res = await registrationsApi.create(formPayload());
        if (res.success && res.data) regId = res.data.id;
      }

      // Upload image if new file selected
      if (imageFiles.length > 0 && regId) {
        setUploading(true);
        await registrationsApi.uploadImage(regId, imageFiles[0]);
      }

      // Upload video if new file selected
      if (videoFile && regId) {
        setUploading(true);
        await registrationsApi.uploadVideo(regId, videoFile);
      }

      // Upload media files
      if (mediaFiles.length > 0 && regId) {
        setUploading(true);
        for (const file of mediaFiles) {
          await registrationsApi.uploadMedia(regId, file);
        }
      }

      setUploading(false);

      // Save fields
      if (regId) {
        // Delete removed fields
        const existingIds = regFields.map(f => f.id);
        const currentFields = editing ? (await registrationsApi.getOne(regId)).data?.fields || [] : [];
        for (const f of currentFields) {
          if (!existingIds.includes(f.id)) {
            await registrationsApi.deleteField(regId, f.id);
          }
        }
        // Create/update fields
        for (let i = 0; i < regFields.length; i++) {
          const field = regFields[i];
          const fieldData = {
            ...field,
            position: i,
            options: Array.isArray(field.options) ? JSON.stringify(field.options) : (typeof field.options === 'string' ? field.options : '[]'),
            settings: (typeof field.settings === 'object' && field.settings !== null && !Array.isArray(field.settings)) ? JSON.stringify(field.settings) : (typeof field.settings === 'string' ? field.settings : '{}'),
          };
          if (field.id.startsWith('temp-')) {
            await registrationsApi.createField(regId, fieldData);
          } else {
            await registrationsApi.updateField(regId, field.id, fieldData);
          }
        }
      }

      showToast(editing ? 'Обновлено' : 'Создано', 'success');
      setView('list');
      fetchData();
    } catch { showToast('Ошибка сохранения', 'error'); }
    finally { setUploading(false); }
  };

  const handleSaveAndNotify = async () => {
    if (!editing) return;
    const { errs, blocks } = validateForm();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToast(`Не заполнено в блоках: ${blocks.join(', ')}`, 'error');
      return;
    }
    setErrors({});
    try {
      setUploading(true);
      // Upload media first (same as handleSave) — иначе файлы теряются
      let nextImageUrl = imageUrl;
      let nextVideoUrl = videoUrl;
      if (imageFiles.length > 0) {
        const upImg = await registrationsApi.uploadImage(editing.id, imageFiles[0]);
        if (upImg?.success && upImg.data?.imageUrl) {
          nextImageUrl = upImg.data.imageUrl;
          setImageUrl(nextImageUrl);
        }
      }
      if (videoFile) {
        const upVid = await registrationsApi.uploadVideo(editing.id, videoFile);
        if (upVid?.success && upVid.data?.videoUrl) {
          nextVideoUrl = upVid.data.videoUrl;
          setVideoUrl(nextVideoUrl);
        }
      }
      if (mediaFiles.length > 0) {
        for (const file of mediaFiles) {
          await registrationsApi.uploadMedia(editing.id, file);
        }
        setMediaFiles([]);
      }
      setImageFiles([]);
      setVideoFile(null);
      // Save fields first (same as handleSave)
      const currentRes = await registrationsApi.getOne(editing.id);
      if (currentRes.success && currentRes.data) {
        for (const f of (currentRes.data.fields || [])) {
          if (!regFields.find(rf => rf.id === f.id)) {
            await registrationsApi.deleteField(editing.id, f.id);
          }
        }
        for (let i = 0; i < regFields.length; i++) {
          const field = regFields[i];
          const fieldData = {
            ...field, position: i,
            options: Array.isArray(field.options) ? JSON.stringify(field.options) : (typeof field.options === 'string' ? field.options : '[]'),
            settings: (typeof field.settings === 'object' && field.settings !== null && !Array.isArray(field.settings)) ? JSON.stringify(field.settings) : (typeof field.settings === 'string' ? field.settings : '{}'),
          };
          if (field.id.startsWith('temp-')) await registrationsApi.createField(editing.id, fieldData);
          else await registrationsApi.updateField(editing.id, field.id, fieldData);
        }
      }

      // Update and notify
      const res = await registrationsApi.updateAndNotify(editing.id, formPayload({ imageUrl: nextImageUrl, videoUrl: nextVideoUrl }));
      if (res.success) {
        showToast(res.message || 'Обновлено и отправлено!', 'success');
        setView('list');
        fetchData();
      } else {
        showToast(res.error || 'Ошибка', 'error');
      }
    } catch { showToast('Ошибка сохранения', 'error'); }
    finally { setUploading(false); }
  };

  const handleDuplicate = async (id: string) => {
    try {
      const res = await registrationsApi.duplicate(id);
      if (res.success) {
        showToast('Регистрация скопирована', 'success');
        fetchData();
      }
    } catch {
      showToast('Ошибка копирования', 'error');
    }
  };

  // Статус-чип на карточке — выпадашка как в квизах/опросах
  const [openStatusId, setOpenStatusId] = useState<string | null>(null);
  const [statusPos, setStatusPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!openStatusId) return;
    const close = () => setOpenStatusId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openStatusId]);

  const changeRegStatus = async (reg: Registration, next: string) => {
    try {
      await registrationsApi.update(reg.id, { status: next });
      showToast('Статус обновлён', 'success');
      fetchData();
    } catch {
      showToast('Ошибка смены статуса', 'error');
    }
  };

  const handleDelete = (reg: Registration) => {
    showConfirm('УДАЛИТЬ?', `"${reg.title}" будет удалён безвозвратно.`, async () => {
      try { await registrationsApi.delete(reg.id); showToast('Удалено', 'success'); fetchData(); }
      catch { showToast('Ошибка', 'error'); }
    }, 'danger');
  };

  const addField = (type: FieldType) => {
    const tempId = `temp-${Date.now()}`;
    const config = FIELD_TYPE_CONFIG[type];
    const newField: RegistrationField = {
      id: tempId, registrationId: '', type, label: config.label,
      placeholder: '', required: 0, options: ['Вариант 1', 'Вариант 2'] as any,
      settings: {} as any, position: regFields.length, createdAt: new Date().toISOString(),
    };
    setRegFields(prev => [...prev, newField]);
  };

  const updateField = (fieldId: string, data: Partial<RegistrationField>) => {
    setRegFields(prev => prev.map(f => f.id === fieldId ? { ...f, ...data } : f));
  };

  const deleteField = (fieldId: string) => {
    setRegFields(prev => prev.filter(f => f.id !== fieldId));
  };

  const duplicateField = (fieldId: string) => {
    setRegFields(prev => {
      const src = prev.find(f => f.id === fieldId);
      if (!src) return prev;
      const dup: RegistrationField = {
        ...src,
        id: `temp-${Date.now()}`,
        label: src.label + ' (копия)',
        position: prev.length,
        createdAt: new Date().toISOString(),
      };
      const idx = prev.findIndex(f => f.id === fieldId);
      const arr = [...prev];
      arr.splice(idx + 1, 0, dup);
      return arr;
    });
  };

  const reorderFields = (from: number, to: number) => {
    setRegFields(prev => {
      const arr = [...prev];
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
      return arr;
    });
  };

  const publicUrl = editing?.publicSlug ? `${window.location.origin}/reg/${editing.publicSlug}` : '';

  const copyTextToClipboard = (text: string, successMsg = 'Скопировано') => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(successMsg, 'success')).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  };

  const copyLink = () => {
    if (!publicUrl) return;
    copyTextToClipboard(publicUrl, 'Ссылка скопирована');
  };

  const copyLinkForReg = async (reg: Registration) => {
    let slug = reg.publicSlug;
    if (!slug) {
      try {
        const res = await registrationsApi.ensureSlug(reg.id);
        if (res.success && res.data?.publicSlug) {
          slug = res.data.publicSlug;
          handleSlugResolved(reg.id, slug);
        }
      } catch {
        showToast('Не удалось получить ссылку', 'error');
        return;
      }
    }
    if (!slug) return;
    const url = `${window.location.origin}/reg/${slug}`;
    copyTextToClipboard(url, 'Ссылка скопирована');
    setCopiedRegId(reg.id);
    window.setTimeout(() => setCopiedRegId((prev) => (prev === reg.id ? null : prev)), 1800);
  };

  const openEmbedFor = (reg: { id: string; title: string; publicSlug?: string | null }) => {
    setEmbedTarget({ id: reg.id, title: reg.title, publicSlug: reg.publicSlug });
  };

  const openQrFor = async (reg: Registration) => {
    let slug = reg.publicSlug;
    if (!slug) {
      try {
        const res = await registrationsApi.ensureSlug(reg.id);
        if (res.success && res.data?.publicSlug) {
          slug = res.data.publicSlug;
          handleSlugResolved(reg.id, slug);
        }
      } catch {
        showToast('Не удалось получить ссылку для QR', 'error');
        return;
      }
    }
    if (slug) setQrTarget({ ...reg, publicSlug: slug });
  };

  const handleSlugResolved = useCallback((regId: string, slug: string) => {
    setRegistrations((prev) => prev.map((r) => (r.id === regId ? { ...r, publicSlug: slug } : r)));
    setEditing((prev) => (prev && prev.id === regId ? { ...prev, publicSlug: slug } : prev));
    setEmbedTarget((prev) => (prev && prev.id === regId ? { ...prev, publicSlug: slug } : prev));
    setQrTarget((prev) => (prev && prev.id === regId ? { ...prev, publicSlug: slug } : prev));
  }, [setRegistrations]);

  const fallbackCopy = (text: string, successMsg = 'Ссылка скопирована') => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(successMsg, 'success'); }
    catch { showToast('Не удалось скопировать', 'error'); }
    document.body.removeChild(ta);
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <SkeletonHeader />
        <SkeletonGrid count={6} />
      </div>
    );
  }

  // ── Submissions View ──
  if (view === 'submissions' && editing) {
    const subStatus = STATUS_CONFIG[editing.status] || STATUS_CONFIG.draft;
    return (
      <div className="space-y-2.5 md:space-y-4">
        {/* Hero band */}
        <div className="nx-bezel nx-rise">
          <div className="nx-core px-3 py-2.5 md:px-6 md:py-5 flex items-center justify-between gap-2.5 md:gap-4 flex-wrap">
            <div className="flex items-center gap-2.5 md:gap-4 flex-wrap">
              <div className="flex items-center gap-2.5 md:gap-4">
                <button onClick={() => setView('list')} className="flex items-center gap-2 px-3 py-2 rounded-xl font-mono text-xs md:text-sm text-gray-400 hover:text-gray-200 glass transition-colors nx-press">
                  <ArrowLeft className="w-4 h-4" /> НАЗАД
                </button>
                <div>
                  <div className="nx-eyebrow mb-1 md:mb-2"
                    style={{ color: subStatus.color, background: `${subStatus.color}18`, borderColor: `${subStatus.color}40`, boxShadow: `0 0 16px ${subStatus.color}25` }}>
                    {subStatus.label}
                  </div>
                  <h1 className="text-base md:text-2xl font-bold font-mono neon-text" style={{ color: 'var(--color-primary)' }}>{editing.title}</h1>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => openEmbedFor(editing)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium transition-all nx-press reg-cut-sm"
                  style={{
                    color: 'var(--color-primary)',
                    background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--color-primary) 32%, transparent)',
                  }}
                  title="Скопировать код для вставки через iframe на другой сайт"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Код iframe
                </button>
                {editing.publicSlug && (
                  <a
                    href={`/reg/${editing.publicSlug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium text-gray-300 hover:text-white glass transition-colors nx-press"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Открыть
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Statistics cards */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 md:gap-4">
            <div className="nx-tile p-2.5 md:p-5 text-center nx-rise nx-rise-1">
              <p className="font-mono text-[9px] text-gray-500 mb-1 md:mb-2 tracking-[0.18em] uppercase">ВСЕГО ЗАЯВОК</p>
              <p className="font-mono text-xl md:text-3xl font-bold" style={{ color: 'var(--color-primary)' }}>{stats.total || submissions.length}</p>
            </div>
            <div className="nx-tile p-2.5 md:p-5 text-center nx-rise nx-rise-2">
              <p className="font-mono text-[9px] text-gray-500 mb-1 md:mb-2 tracking-[0.18em] uppercase">ПОДТВЕРЖДЕНО</p>
              <p className="font-mono text-xl md:text-3xl font-bold" style={{ color: '#00d4ff' }}>{stats.confirmed || submissions.filter(s => s.status === 'confirmed').length}</p>
            </div>
            <div className="nx-tile p-2.5 md:p-5 text-center nx-rise nx-rise-3">
              <p className="font-mono text-[9px] text-gray-500 mb-1 md:mb-2 tracking-[0.18em] uppercase">ЗАРЕГИСТРИРОВАНО</p>
              <p className="font-mono text-xl md:text-3xl font-bold" style={{ color: '#00ff88' }}>{stats.registered || submissions.filter(s => s.status === 'registered').length}</p>
            </div>
            <div className="nx-tile p-2.5 md:p-5 text-center nx-rise nx-rise-4">
              <p className="font-mono text-[9px] text-gray-500 mb-1 md:mb-2 tracking-[0.18em] uppercase">В ОЖИДАНИИ</p>
              <p className="font-mono text-xl md:text-3xl font-bold" style={{ color: '#eab308' }}>{stats.waitlist || submissions.filter(s => s.status === 'waitlist').length}</p>
            </div>
          </div>
        )}

        {/* Daily trend */}
        {stats?.dailyTrend && stats.dailyTrend.length > 0 && (
          <div className="nx-panel p-3 md:p-5">
            <h3 className="nx-eyebrow mb-2 md:mb-3"><BarChart3 className="w-3.5 h-3.5" /> РЕГИСТРАЦИИ ПО ДНЯМ</h3>
            <div className="nx-divider mb-2.5 md:mb-4" />
            <div className="flex items-end gap-1 h-20">
              {stats.dailyTrend.map((d: any, i: number) => {
                const max = Math.max(...stats.dailyTrend.map((x: any) => x.count), 1);
                const height = (d.count / max) * 100;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1" title={`${d.date}: ${d.count}`}>
                    <span className="font-mono text-[8px] text-gray-500">{d.count}</span>
                    <div className="w-full rounded-t" style={{ height: `${height}%`, minHeight: 2, background: 'var(--color-primary)', opacity: 0.7 }} />
                    <span className="font-mono text-[7px] text-gray-600 truncate w-full text-center">{d.date?.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <SubmissionsTable registrationId={editing.id} fields={regFields} submissions={submissions} onRefresh={() => openSubmissions(editing)} onClose={() => setView('list')} />
        <RegistrationEmbedModal
          open={Boolean(embedTarget)}
          onClose={() => setEmbedTarget(null)}
          registration={embedTarget}
          onSlugResolved={handleSlugResolved}
        />
        <ConfirmModal isOpen={confirmState.isOpen} onConfirm={() => { confirmState.onConfirm(); closeConfirm(); }} onCancel={closeConfirm} title={confirmState.title} message={confirmState.message} type={confirmState.type} />
      </div>
    );
  }

  // ── Constructor View ──
  if (view === 'constructor') {
    return (
      <div className="space-y-3 md:space-y-6">
        {/* Workshop toolbar */}
        <div className="nx-tile px-3 py-2 md:px-4 md:py-3 flex items-center justify-between gap-2 md:gap-3 overflow-x-auto">
          <button onClick={() => setView('list')} className="flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-xl font-mono text-xs md:text-sm text-gray-400 hover:text-gray-200 transition-colors nx-press flex-shrink-0">
            <ArrowLeft className="w-4 h-4" /> НАЗАД
          </button>

          {/* Status toggle — prominent */}
          <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
            <button onClick={() => {
              const newStatus = form.status === 'active' ? 'draft' : 'active';
              setForm(prev => ({ ...prev, status: newStatus }));
            }}
              className="flex items-center gap-2 px-3 md:px-4 py-2 min-h-[40px] rounded-xl font-mono text-xs md:text-sm font-bold transition-all nx-press whitespace-nowrap"
              style={form.status === 'active'
                ? { background: 'rgba(0,255,136,0.15)', border: '1px solid rgba(0,255,136,0.3)', color: '#00ff88', boxShadow: '0 0 12px rgba(0,255,136,0.2)' }
                : form.status === 'closed'
                ? { background: 'rgba(255,59,48,0.15)', border: '1px solid rgba(255,59,48,0.3)', color: '#ff3b30' }
                : { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#6b7280' }}>
              {form.status === 'active' ? '● АКТИВНА' : form.status === 'closed' ? '● ЗАКРЫТА' : '○ ЧЕРНОВИК'}
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {editing && (
              <>
                <button onClick={() => openSubmissions(editing)} title={`Заявки (${editing.confirmedCount || 0})`} className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-xl glass hover:bg-white/10 nx-press flex-shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => openQrFor(editing)} title="QR-код" aria-label="QR-код" className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-xl glass hover:bg-white/10 nx-press flex-shrink-0">
                  <QrCode className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setShowPreview(true)} title="Предпросмотр" className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-xl glass hover:bg-white/10 nx-press flex-shrink-0">
                  <Eye className="w-3.5 h-3.5" />
                </button>
                {publicUrl && (
                  <button onClick={copyLink} title="Копировать ссылку" aria-label="Копировать ссылку" className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-xl glass hover:bg-white/10 nx-press flex-shrink-0">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
                <button onClick={() => openEmbedFor(editing)} title="Код для iframe на другой сайт" aria-label="Код для iframe" className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-xl glass hover:bg-white/10 nx-press flex-shrink-0" style={{ color: 'var(--color-primary)' }}>
                  <Code2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button onClick={handleSave} disabled={uploading}
              className="btn-primary nx-press flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl font-mono text-[10px] sm:text-sm font-bold disabled:opacity-50 flex-shrink-0"
              >
              {uploading ? 'СОХРАНЕНИЕ...' : 'СОХРАНИТЬ'}
            </button>
            {editing && (
              <button onClick={handleSaveAndNotify} disabled={uploading}
                className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl font-mono text-[10px] sm:text-sm font-bold disabled:opacity-50 nx-press flex-shrink-0 whitespace-nowrap"
                style={{ backgroundColor: 'rgba(234,179,8,0.15)', color: '#eab308', border: '1px solid rgba(234,179,8,0.3)' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path d="M22 2L11 13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                ИЗМЕНИТЬ И ОПОВЕСТИТЬ
              </button>
            )}
          </div>
        </div>

        {/* Шаги мастера — кликабельны */}
        <div className="flex items-center gap-2 flex-wrap">
          {([1, 2, 3, 4] as const).map((n, i) => (
            <div key={n} className="flex items-center gap-2 flex-1 min-w-fit">
              {i > 0 && <div className="flex-1 h-px min-w-3" style={{ background: 'rgba(255,255,255,0.1)' }} />}
              <button
                type="button"
                onClick={() => setStep(n)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-full text-[9px] sm:text-[10px] font-mono tracking-wider nx-press"
                style={step === n
                  ? { background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)', color: 'var(--color-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 35%, transparent)' }
                  : { background: 'rgba(255,255,255,0.04)', color: '#8b9bbb', border: '1px solid rgba(255,255,255,0.08)' }}
              >
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0"
                  style={step === n
                    ? { background: 'var(--color-primary)', color: '#000' }
                    : { background: 'rgba(255,255,255,0.08)', color: '#8b9bbb' }}
                >{n}</span>
                {n === 1 ? 'ДАННЫЕ' : n === 2 ? 'РЕГИСТРАЦИЯ' : n === 3 ? 'ОФОРМЛЕНИЕ' : 'БЛОКИ'}
              </button>
            </div>
          ))}
        </div>

        {/* ── Шаг 1: данные мероприятия ── */}
        {step === 1 && (
          <div className="space-y-2.5 md:space-y-4">
            <div className="nx-panel p-3 md:p-6 space-y-2.5 md:space-y-4">
              <h2 className="nx-eyebrow">ИНФОРМАЦИЯ</h2>
              <div className="nx-divider" />
              <input data-field="title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="// НАЗВАНИЕ МЕРОПРИЯТИЯ *"
                className={`w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]${errCls('title')}`} />
                <ErrMsg k="title" />
              <input data-field="organizer" value={form.organizer} onChange={e => setForm({ ...form, organizer: e.target.value })} placeholder="// ОРГАНИЗАТОР"
                className={`w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]${errCls('organizer')}`} />
                <ErrMsg k="organizer" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3 min-w-0">
                <div className="min-w-0">
                  <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">ДАТА</label>
                  <input data-field="eventDate" type="date" value={form.eventDate} onChange={e => setForm({ ...form, eventDate: e.target.value })}
                    className={`w-full min-w-0 max-w-full px-3 py-2.5 rounded-xl text-[12px] sm:text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)]${errCls('eventDate')}`} />
                <ErrMsg k="eventDate" />
                </div>
                <div className="min-w-0">
                  <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">ВРЕМЯ</label>
                  <input data-field="eventTime" type="time" value={form.eventTime} onChange={e => setForm({ ...form, eventTime: e.target.value })}
                    className={`w-full min-w-0 max-w-full px-3 py-2.5 rounded-xl text-[12px] sm:text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)]${errCls('eventTime')}`} />
                <ErrMsg k="eventTime" />
                </div>
              </div>
              <textarea data-field="location" rows={2} value={form.location} onChange={e => {
                  const el = e.target as HTMLTextAreaElement;
                  setForm({ ...form, location: el.value });
                  // поле растягивается под содержимое
                  requestAnimationFrame(() => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; });
                }}
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } }}
                placeholder="// МЕСТО ПРОВЕДЕНИЯ"
                className={`w-full min-w-0 px-3 py-2.5 rounded-xl font-mono text-[12px] sm:text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]${errCls('location')}`} ></textarea>
                <ErrMsg k="location" />
              {/* Location map */}
              <div>
                <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">МЕСТО НА КАРТЕ</label>
                <MapField value={form.mapCoords || ''} onChange={coords => setForm(prev => ({ ...prev, mapCoords: coords }))} />
                <div className="flex items-center justify-between mt-2">
                  <span className="font-mono text-[10px] text-gray-500">Показывать карту на странице</span>
                  <button type="button" onClick={() => setForm({ ...form, showMap: form.showMap ? 0 : 1 })}
                    className="w-10 h-5 rounded-full transition-colors relative"
                    style={{ background: form.showMap ? 'var(--color-primary)' : '#3a3a50' }}>
                    <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform"
                      style={{ transform: form.showMap ? 'translateX(20px)' : 'translateX(2px)' }} />
                  </button>
                </div>
              </div>
              <input value={form.videoUrl} onChange={e => setForm({ ...form, videoUrl: e.target.value })} placeholder="// ССЫЛКА НА ВИДЕО"
                className="w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
            </div>

            <div className="nx-panel p-3 md:p-6">
              <h2 className="nx-eyebrow mb-2 md:mb-3">ОПИСАНИЕ</h2>
              <div className="nx-divider mb-2.5 md:mb-4" />
              <RichEditor content={form.description} onChange={html => setForm({ ...form, description: html })} placeholder="// ОПИСАНИЕ МЕРОПРИЯТИЯ..." />
              <ErrMsg k="description" />
            </div>

            {/* Custom message after close */}
            <div className="nx-panel p-3 md:p-6">
              <h2 className="nx-eyebrow mb-2 md:mb-3">ТЕКСТ ПОСЛЕ ЗАКРЫТИЯ</h2>
              <div className="nx-divider mb-2.5 md:mb-4" />
              <textarea value={form.closedMessage} onChange={e => setForm({ ...form, closedMessage: e.target.value })}
                placeholder="// ТЕКСТ ПОСЛЕ ЗАКРЫТИЯ"
                rows={3}
                className="w-full px-3 py-2 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] resize-none [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
            </div>

            <div className="nx-panel p-3 md:p-6">
              <h2 className="nx-eyebrow mb-2 md:mb-3">ОБЛОЖКА</h2>
              <div className="nx-divider mb-2.5 md:mb-4" />
              {/* Current image preview */}
              {imageUrl && !imageFiles.length ? (
                <div className="relative rounded-xl overflow-hidden mb-3 group">
                  <SmartImage loading="lazy" src={imageUrl} alt="" draggable="false" className="w-full h-40 object-cover rounded-xl select-none" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button onClick={() => { setImageUrl(''); }} className="p-2 rounded-lg bg-red-500/30 hover:bg-red-500/50 transition-colors nx-press">
                      <X className="w-4 h-4 text-red-400" />
                    </button>
                  </div>
                </div>
              ) : null}
              {/* New file preview with upload button */}
              {imageFiles.length > 0 && (
                <div className="mb-3">
                  <div className="relative rounded-xl overflow-hidden mb-2">
                    <SmartImage loading="lazy" src={imagePreview} alt="" draggable="false" className="w-full h-40 object-cover rounded-xl select-none" />
                    <button onClick={() => { setImageFiles([]); }} className="absolute top-2 right-2 p-1 rounded-full bg-black/60 hover:bg-black/80 nx-press">
                      <X className="w-4 h-4 text-white" />
                    </button>
                  </div>
                  {!editing ? (
                    <p className="font-mono text-[10px] text-gray-500 text-center">Обложка будет загружена при сохранении</p>
                  ) : (
                    <button onClick={async () => {
                      setUploading(true);
                      try {
                        const res = await registrationsApi.uploadImage(editing.id, imageFiles[0]);
                        if (res.success && res.data) {
                          setImageUrl(res.data.imageUrl);
                          setImageFiles([]);
                          showToast('Обложка загружена', 'success');
                        }
                      } catch { showToast('Ошибка загрузки', 'error'); }
                      finally { setUploading(false); }
                    }} disabled={uploading}
                      className="w-full py-2 rounded-lg font-mono text-xs font-bold transition-all disabled:opacity-50 nx-press"
                      style={{ backgroundColor: 'var(--color-primary)', color: '#000' }}>
                      {uploading ? 'ЗАГРУЗКА...' : 'ЗАГРУЗИТЬ ОБЛОЖКУ'}
                    </button>
                  )}
                </div>
              )}
              {/* Drag-and-drop zone */}
              <label
                onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--color-primary)'; e.currentTarget.style.background = 'rgba(0,255,136,0.05)'; }}
                onDragLeave={e => { e.currentTarget.style.borderColor = ''; e.currentTarget.style.background = ''; }}
                onDrop={e => {
                  e.preventDefault();
                  e.currentTarget.style.borderColor = '';
                  e.currentTarget.style.background = '';
                  const file = Array.from(e.dataTransfer.files).find(f => f.type.startsWith('image/'));
                  if (file) setImageFiles([file]);
                }}
                className="flex flex-col items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 border-dashed border-gray-700 hover:border-gray-500 cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-gray-400" />
                <span className="font-mono text-[10px] text-gray-500">ПЕРЕТАЩИТЕ ОБЛОЖКУ ИЛИ ВЫБЕРИТЕ</span>
                <span className="font-mono text-[9px] text-gray-600">JPG, PNG, WebP</span>
                <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) setImageFiles([f]); }} />
              </label>
            </div>

            {/* Video */}
            <div className="nx-panel p-3 md:p-6">
              <h2 className="nx-eyebrow mb-2 md:mb-3">ВИДЕО</h2>
              <div className="nx-divider mb-2.5 md:mb-4" />
              {videoUrl && !videoFile ? (
                <div className="relative rounded-xl overflow-hidden mb-3 group">
                  <video src={videoUrl} controls draggable="false" className="w-full rounded-xl select-none" style={{ maxHeight: 300 }} />
                  <button onClick={() => { setVideoUrl(''); setForm(prev => ({ ...prev, videoUrl: '' })); }}
                    className="absolute top-2 right-2 p-1 rounded-full bg-black/60 hover:bg-red-500/80 opacity-0 group-hover:opacity-100 transition-opacity nx-press">
                    <X className="w-4 h-4 text-white" />
                  </button>
                </div>
              ) : null}
              {videoFile && (
                <div className="mb-3">
                  <div className="relative rounded-xl overflow-hidden mb-2">
                    <video src={videoPreview} controls draggable="false" className="w-full rounded-xl select-none" style={{ maxHeight: 300 }} />
                    <button onClick={() => setVideoFile(null)} className="absolute top-2 right-2 p-1 rounded-full bg-black/60 hover:bg-black/80 nx-press">
                      <X className="w-4 h-4 text-white" />
                    </button>
                  </div>
                  {!editing ? (
                    <p className="font-mono text-[10px] text-gray-500 text-center">Видео будет загружено при сохранении</p>
                  ) : (
                    <button onClick={async () => {
                      setUploading(true);
                      try {
                        const res = await registrationsApi.uploadVideo(editing.id, videoFile);
                        if (res.success && res.data) {
                          setVideoUrl(res.data.videoUrl);
                          setVideoFile(null);
                          showToast('Видео загружено', 'success');
                        }
                      } catch { showToast('Ошибка загрузки', 'error'); }
                      finally { setUploading(false); }
                    }} disabled={uploading}
                      className="w-full py-2 rounded-lg font-mono text-xs font-bold transition-all disabled:opacity-50 nx-press"
                      style={{ backgroundColor: 'var(--color-primary)', color: '#000' }}>
                      {uploading ? 'ЗАГРУЗКА...' : 'ЗАГРУЗИТЬ ВИДЕО'}
                    </button>
                  )}
                </div>
              )}
              <label
                onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--color-primary)'; e.currentTarget.style.background = 'rgba(0,255,136,0.05)'; }}
                onDragLeave={e => { e.currentTarget.style.borderColor = ''; e.currentTarget.style.background = ''; }}
                onDrop={e => {
                  e.preventDefault();
                  e.currentTarget.style.borderColor = '';
                  e.currentTarget.style.background = '';
                  const file = e.dataTransfer.files[0];
                  if (file && file.type.startsWith('video/')) {
                    setVideoFile(file);
                  }
                }}
                className="flex flex-col items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 border-dashed border-gray-700 hover:border-gray-500 cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-gray-400" />
                <span className="font-mono text-[10px] text-gray-500">ПЕРЕТАЩИТЕ ВИДЕО ИЛИ ВЫБЕРИТЕ</span>
                <span className="font-mono text-[9px] text-gray-600">MP4, WebM, OGG</span>
                <input type="file" accept="video/mp4,video/webm,video/ogg" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) setVideoFile(f); }} />
              </label>
            </div>

            {/* Media Gallery */}
            <div className="nx-panel p-3 md:p-6">
              <div className="flex items-center justify-between mb-2 md:mb-3">
                <h2 className="nx-eyebrow">МЕДИАГАЛЕРЕЯ ({mediaItems.length + mediaFiles.length})</h2>
                {editing && mediaFiles.length > 0 && (
                  <button onClick={async () => {
                    setUploading(true);
                    let ok = 0;
                    for (const file of mediaFiles) {
                      try { await registrationsApi.uploadMedia(editing.id, file); ok++; } catch {}
                    }
                    setUploading(false);
                    showToast(`Загружено: ${ok} файлов`, 'success');
                    setMediaFiles([]);
                    try { const res = await registrationsApi.getMedia(editing.id); if (res.success && res.data) setMediaItems(Array.isArray(res.data) ? res.data : []); } catch {}
                  }} disabled={uploading}
                    className="px-3 py-1.5 min-h-[40px] rounded-lg font-mono text-[10px] font-bold transition-all disabled:opacity-50 nx-press"
                    style={{ backgroundColor: 'var(--color-primary)', color: '#000' }}>
                    {uploading ? 'ЗАГРУЗКА...' : `ЗАГРУЗИТЬ ВСЕ (${mediaFiles.length})`}
                  </button>
                )}
              </div>
              <div className="nx-divider mb-2.5 md:mb-4" />
              {/* Existing media */}
              {mediaItems.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
                  {mediaItems.map((m: any) => (
                    <div key={m.id} className="relative rounded-lg overflow-hidden group">
                      {m.type === 'video' ? (
                        <video src={m.url} draggable="false" className="w-full h-24 object-cover select-none" />
                      ) : (
                        <SmartImage loading="lazy" src={m.url} alt="" draggable="false" className="w-full h-24 object-cover select-none" />
                      )}
                      <button onClick={async () => { await registrationsApi.deleteMedia(m.id); setMediaItems(prev => prev.filter((i: any) => i.id !== m.id)); showToast('Удалено', 'success'); }}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity nx-press">
                        <X className="w-3 h-3 text-white" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {/* New files preview */}
              {mediaFiles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
                  {mediaFiles.map((f, i) => (
                    <div key={i} className="relative rounded-lg overflow-hidden">
                      {f.type.startsWith('video/') ? (
                        <video src={mediaPreviews[i]} draggable="false" className="w-full h-24 object-cover select-none" />
                      ) : (
                        <SmartImage loading="lazy" src={mediaPreviews[i]} alt="" draggable="false" className="w-full h-24 object-cover select-none" />
                      )}
                      <button onClick={() => setMediaFiles(prev => prev.filter((_, j) => j !== i))}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/60 nx-press">
                        <X className="w-3 h-3 text-white" />
                      </button>
                      <div className="absolute bottom-1 left-1 right-1 text-center">
                        <span className="text-[8px] font-mono px-1 py-0.5 rounded bg-black/60 text-gray-300 truncate block">{f.name}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* Drag-and-drop zone */}
              <label
                onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--color-primary)'; e.currentTarget.style.background = 'rgba(0,255,136,0.05)'; }}
                onDragLeave={e => { e.currentTarget.style.borderColor = ''; e.currentTarget.style.background = ''; }}
                onDrop={e => {
                  e.preventDefault();
                  e.currentTarget.style.borderColor = '';
                  e.currentTarget.style.background = '';
                  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/') || f.type.startsWith('video/'));
                  if (files.length > 0) setMediaFiles(prev => [...prev, ...files]);
                }}
                className="flex flex-col items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 border-dashed border-gray-700 hover:border-gray-500 cursor-pointer transition-colors">
                <Plus className="w-5 h-5 text-gray-400" />
                <span className="font-mono text-[10px] text-gray-500">ПЕРЕТАЩИТЕ ИЛИ ВЫБЕРИТЕ</span>
                <span className="font-mono text-[9px] text-gray-600">Фото + Видео • можно несколько сразу</span>
                <input type="file" accept="image/*,video/*" multiple className="hidden" onChange={e => { const files = e.target.files; if (files) setMediaFiles(prev => [...prev, ...Array.from(files)]); }} />
              </label>
            </div>
          </div>
        )}

        {/* ── Шаг 2: параметры регистрации ── */}
        {step === 2 && (
          <div className="nx-panel p-3 md:p-6 space-y-2.5 md:space-y-4">
            <h2 className="nx-eyebrow">РЕГИСТРАЦИЯ</h2>
            <div className="nx-divider" />
            <div>
              <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">СТАТУС</label>
              <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]">
                <option value="draft">Черновик</option>
                <option value="active">Активна</option>
                <option value="closed">Закрыта</option>
              </select>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3 min-w-0">
              <div className="min-w-0">
                <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">НАЧАЛО РЕГИСТРАЦИИ</label>
                <input data-field="registrationStart" type="datetime-local" value={form.registrationStart} onChange={e => setForm({ ...form, registrationStart: e.target.value })}
                  className={`w-full min-w-0 max-w-full px-3 py-2.5 rounded-xl text-[12px] sm:text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)]${errCls('registrationStart')}`} />
                <ErrMsg k="registrationStart" />
              </div>
              <div className="min-w-0">
                <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">КОНЕЦ РЕГИСТРАЦИИ</label>
                <input data-field="registrationEnd" type="datetime-local" value={form.registrationEnd} onChange={e => setForm({ ...form, registrationEnd: e.target.value })}
                  className={`w-full min-w-0 max-w-full px-3 py-2.5 rounded-xl text-[12px] sm:text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)]${errCls('registrationEnd')}`} />
                <ErrMsg k="registrationEnd" />
              </div>
            </div>
            <div>
              <label className="font-mono text-[9px] sm:text-[10px] text-gray-500 mb-1 block break-words">ЛИМИТ УЧАСТНИКОВ</label>
              <input type="text" inputMode="numeric" value={form.maxParticipants}
                onChange={e => setForm({ ...form, maxParticipants: e.target.value.replace(/\D/g, '') })}
                placeholder="0 = без лимита"
                className="w-full min-w-0 px-2 sm:px-3 py-2 rounded-xl font-mono text-[12px] sm:text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
              <p className="text-[10px] font-mono text-gray-600 mt-1">Можно стереть полностью и ввести новое число.</p>
            </div>
            <div className="flex items-center gap-4 sm:gap-6 pt-1 flex-wrap">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div onClick={() => setForm(prev => ({ ...prev, showLimit: prev.showLimit ? 0 : 1 }))}
                  className="w-10 h-5 rounded-full transition-colors relative cursor-pointer"
                  style={{ background: form.showLimit ? 'var(--color-primary)' : '#3a3a50' }}>
                  <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${form.showLimit ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </div>
                <span className="font-mono text-xs text-gray-300">Показывать лимит мест</span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div onClick={() => setForm(prev => ({ ...prev, showTimer: prev.showTimer ? 0 : 1 }))}
                  className="w-10 h-5 rounded-full transition-colors relative cursor-pointer"
                  style={{ background: form.showTimer ? 'var(--color-primary)' : '#3a3a50' }}>
                  <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${form.showTimer ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </div>
                <span className="font-mono text-xs text-gray-300">Показывать таймер</span>
              </label>
            </div>
            {/* Waitlist */}
            <div>
              <label className="text-xs font-mono text-gray-500 mb-2 block">ВЕЙТЛИСТ</label>
              <div className="flex items-center gap-3">
                <button onClick={() => setForm({ ...form, waitlistEnabled: form.waitlistEnabled ? 0 : 1 })}
                  className="w-10 h-5 rounded-full transition-colors relative"
                  style={{ background: form.waitlistEnabled ? 'var(--color-primary)' : '#3a3a50' }}>
                  <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform"
                    style={{ transform: form.waitlistEnabled ? 'translateX(20px)' : 'translateX(2px)' }} />
                </button>
                <span className="text-xs font-mono text-gray-400">{form.waitlistEnabled ? 'Включён' : 'Выключен'}</span>
              </div>
              {form.waitlistEnabled === 1 && (
                <div className="mt-2">
                  <label className="text-xs font-mono text-gray-500 mb-1 block">Лимит вейтлиста (0 = без лимита)</label>
                  <input type="text" inputMode="numeric" value={form.maxWaitlist}
                    onChange={e => setForm({ ...form, maxWaitlist: e.target.value.replace(/\D/g, '') })}
                    className="w-full px-4 py-2.5 rounded-xl font-mono text-sm bg-black/30 border border-gray-700 text-gray-200 focus:outline-none focus:border-[var(--color-primary)] [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
                </div>
              )}
            </div>
            {/* Checkin */}
            <div>
              <label className="text-xs font-mono text-gray-500 mb-2 block">КОНТРОЛЬ ПОСЕЩЕНИЯ (С QR)</label>
              <div className="flex items-center gap-3">
                <button onClick={() => setForm({ ...form, checkinEnabled: form.checkinEnabled ? 0 : 1 })}
                  className="w-10 h-5 rounded-full transition-colors relative"
                  style={{ background: form.checkinEnabled ? 'var(--color-primary)' : '#3a3a50' }}>
                  <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform"
                    style={{ transform: form.checkinEnabled ? 'translateX(20px)' : 'translateX(2px)' }} />
                </button>
                <span className="text-xs font-mono text-gray-400">{form.checkinEnabled ? 'Включён — QR в письме и на экране' : 'Выключён — только информация'}</span>
              </div>
              <p className="text-[10px] font-mono text-gray-600 mt-1">Когда выключен — письмо и итоговый экран содержат только основную информацию и кнопку отмены.</p>
            </div>
          </div>
        )}

        {/* ── Шаг 3: оформление ── */}
        {step === 3 && (
          <div className="nx-panel p-3 md:p-6 space-y-4">
            <h2 className="nx-eyebrow">ОФОРМЛЕНИЕ</h2>
            <div className="nx-divider" />
            <label className="block">
              <span className="font-mono text-sm text-gray-300">ЦВЕТ АКЦЕНТА</span>
              <div className="flex items-center gap-3 mt-1">
                <input type="color" value={form.color || '#00ff88'}
                  onChange={e => setForm({ ...form, color: e.target.value })}
                  className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border border-gray-700" />
                <span className="font-mono text-xs text-gray-400">{form.color || '#00ff88'}</span>
                {form.color && (
                  <button onClick={() => setForm({ ...form, color: '' })} className="text-xs text-gray-500 hover:text-gray-300 nx-press">Сбросить</button>
                )}
              </div>
            </label>
            <div>
              <label className="text-xs font-mono text-gray-500 mb-2 block">ТЕМА ОФОРМЛЕНИЯ</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {REG_THEMES.map(t => (
                  <button key={t.id} onClick={() => setForm({ ...form, theme: t.id })}
                    className="rounded-xl p-2 min-h-[40px] transition-all text-center nx-press"
                    style={form.theme === t.id
                      ? { background: t.preview.primary, color: t.preview.bg, border: `2px solid ${t.preview.primary}`, boxShadow: `0 0 12px ${t.preview.primary}40` }
                      : { background: t.preview.card, color: t.preview.text, border: `1px solid ${t.preview.border}` }
                    }>
                    <div className="text-[10px] font-mono font-bold">{t.label}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Шаг 4: блоки формы ── */}
        {step === 4 && (
          <div className="nx-panel p-3 md:p-6">
            {/* Системные блоки — аккордеон */}
            <div className="mb-3 md:mb-5">
              <button type="button"
                onClick={() => setShowSysBlocks(v => !v)}
                className="w-full flex items-center justify-between mb-1.5 md:mb-2 min-h-[40px] nx-press">
                <span className="nx-eyebrow">СИСТЕМНЫЕ БЛОКИ</span>
                <span className="font-mono text-[9px] text-gray-500">{showSysBlocks ? "Свернуть" : "Развернуть просмотр"}</span>
              </button>
              <div className="nx-divider mb-2 md:mb-3" />
              {showSysBlocks && (
                <div className="space-y-2 mb-2">
                  <div className="nx-tile p-3 opacity-90">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-gray-300">ФИО</span>
                      <span className="font-mono text-[9px] text-gray-500">Фамилия* · Имя* · Отчество</span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      <div className="h-8 rounded-lg bg-white/5 border border-white/10 flex items-center px-3"><span className="font-mono text-[9px] text-gray-600">// ФАМИЛИЯ *</span></div>
                      <div className="h-8 rounded-lg bg-white/5 border border-white/10 flex items-center px-3"><span className="font-mono text-[9px] text-gray-600">// ИМЯ *</span></div>
                      <div className="h-8 rounded-lg bg-white/5 border border-white/10 flex items-center px-3"><span className="font-mono text-[9px] text-gray-600">// ОТЧЕСТВО</span></div>
                    </div>
                  </div>
                  <div className="nx-tile p-3 opacity-90">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-gray-300">КОНТАКТНЫЕ ДАННЫЕ</span>
                      <span className="font-mono text-[9px] text-gray-500">Email* · Телефон</span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      <div className="h-8 rounded-lg bg-white/5 border border-white/10 flex items-center px-3"><span className="font-mono text-[9px] text-gray-600">// EMAIL *</span></div>
                      <div className="h-8 rounded-lg bg-white/5 border border-white/10 flex items-center px-3"><span className="font-mono text-[9px] text-gray-600">// ТЕЛЕФОН</span></div>
                    </div>
                  </div>
                  <p className="text-[10px] font-mono text-gray-600">Эти блоки всегда первые на публичной форме — не редактируются. Ниже — ваши поля.</p>
                </div>
              )}
            </div>

            {/* Пользовательские блоки — аккордеон */}
            <div>
              <button type="button"
                onClick={() => setShowUserBlocks(v => !v)}
                className="w-full flex items-center justify-between mb-1.5 md:mb-2 min-h-[40px] nx-press">
                <span className="nx-eyebrow">ПОЛЬЗОВАТЕЛЬСКИЕ БЛОКИ ({regFields.length})</span>
                <span className="font-mono text-[9px] text-gray-500">{showUserBlocks ? "Свернуть" : "Развернуть"}</span>
              </button>
              <div className="nx-divider mb-2 md:mb-3" />
              {showUserBlocks && (
                <FieldBuilder fields={regFields} onAdd={addField} onUpdate={updateField} onDelete={deleteField} onDuplicate={duplicateField} onReorder={reorderFields} />
              )}
            </div>
          </div>
        )}

        {/* Нижняя панель мастера */}
        <div className="flex items-center gap-2 sticky bottom-0 pt-2 flex-wrap" style={{ background: 'linear-gradient(transparent, rgba(10,10,15,0.9) 30%)' }}>
          {step > 1 && (
            <button onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)} className="btn-ghost nx-press px-3 sm:px-5 py-2.5 min-h-[40px] flex-shrink-0">НАЗАД</button>
          )}
          <div className="flex-1 min-w-0" />
          {step < 4 ? (
            <button onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4)} className="btn-primary nx-press px-3 sm:px-5 py-2.5 min-h-[40px] flex-shrink-0">ДАЛЕЕ</button>
          ) : (
            <button onClick={handleSave} disabled={uploading} className="btn-primary nx-press px-3 sm:px-5 py-2.5 min-h-[40px] flex-shrink-0">
              <Save className="w-4 h-4 inline mr-1" />{uploading ? 'СОХРАНЕНИЕ…' : 'СОХРАНИТЬ'}
            </button>
          )}
        </div>

        {/* Public link плашка — useform-style with Copy + iframe code button */}
        {editing && (
          <div className="reg-shell reg-scope reg-fade-up">
            <div className="reg-core p-3.5 md:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <Link2 className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
                  <span className="reg-caption">Публичная ссылка</span>
                </div>
                {publicUrl ? (
                  <p className="font-mono text-xs sm:text-sm break-all select-all" style={{ color: 'var(--color-primary)' }}>
                    {publicUrl}
                  </p>
                ) : (
                  <p className="text-xs text-[var(--reg-text-muted)]">
                    Ссылка сформируется автоматически при копировании или получении кода iframe
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                <button
                  type="button"
                  onClick={() => copyLinkForReg(editing)}
                  className="reg-btn-outline min-h-[40px] px-3.5 text-xs"
                  title="Скопировать публичную ссылку"
                >
                  {copiedRegId === editing.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                      <span style={{ color: 'var(--color-primary)' }}>Скопировано</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Копировать</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => openEmbedFor(editing)}
                  className="reg-btn-primary reg-cut-sm min-h-[40px] px-4 text-xs"
                  title="Скопировать HTML-код iframe для вставки на другой сайт"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Код iframe</span>
                </button>
                <button
                  type="button"
                  onClick={() => openQrFor(editing)}
                  className="reg-btn-outline min-h-[40px] px-3 text-xs"
                  title="QR-код"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">QR</span>
                </button>
                {publicUrl && (
                  <a
                    href={publicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reg-btn-outline min-h-[40px] px-3 text-xs no-underline"
                    title="Открыть публичную страницу"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Открыть</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* QR Modal */}
        <AnimatePresence>
          {showQR && editing && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
              onClick={() => setShowQR(false)}>
              <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
                className="nx-bezel" onClick={e => e.stopPropagation()}>
                <div className="nx-core p-4 md:p-6 text-center">
                <div className="nx-eyebrow mb-2 md:mb-3">QR</div>
                <h3 className="font-mono text-xs md:text-sm font-bold mb-3 md:mb-4" style={{ color: 'var(--color-primary)' }}>QR-КОД РЕГИСТРАЦИИ</h3>
                <div className="nx-divider mb-3 md:mb-4" />
                <div className="inline-block p-3 md:p-4 bg-white rounded-xl">
                  <QRCodeSVG value={publicUrl} size={200} />
                </div>
                <p className="font-mono text-xs text-gray-400 mt-3 break-all max-w-xs mx-auto">{publicUrl}</p>
                <button onClick={() => setShowQR(false)} className="mt-4 px-4 py-2 rounded-xl glass font-mono text-xs text-gray-400 nx-press">ЗАКРЫТЬ</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Предпросмотр публичной страницы — обновлённый дизайн useform */}
      {showPreview && (() => {
        const t = REG_THEMES.find(th => th.id === form.theme) || REG_THEMES[0];
        const isLightPreview = t.id === 'minimal' || t.id === 'corporate';
        return (
          <div className="fixed inset-0 z-[110] flex items-start justify-center p-3 overflow-y-auto"
            style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)' }}
            onClick={() => setShowPreview(false)}>
            <div className="nx-bezel w-full max-w-md my-6" onClick={e => e.stopPropagation()}>
              <div className="nx-core p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Eye className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
                    <span className="nx-eyebrow">ПРЕДПРОСМОТР</span>
                    <span className="text-[10px] text-gray-500 truncate">так видит пользователь</span>
                  </div>
                  <button onClick={() => setShowPreview(false)} className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg hover:bg-white/10 nx-press flex-shrink-0" aria-label="Закрыть">
                    <X className="w-4 h-4 text-gray-400" />
                  </button>
                </div>
                <div
                  className={`rounded-2xl overflow-hidden p-4 space-y-3.5 ${isLightPreview ? 'reg-light' : ''}`}
                  style={{ background: t.preview.bg, border: `1px solid ${t.preview.border}`, color: t.preview.text }}
                >
                  {imageUrl && (
                    <div className="relative aspect-[2/1] w-full overflow-hidden rounded-xl" style={{ border: `1px solid ${t.preview.border}` }}>
                      <SmartImage loading="lazy" src={imageUrl} alt="" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div>
                    <span
                      className="inline-flex items-center px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] reg-cut-xs mb-2"
                      style={{ background: `${t.preview.primary}22`, border: `1px solid ${t.preview.primary}55`, color: t.preview.primary }}
                    >
                      Регистрация открыта
                    </span>
                    <h3 className="text-lg font-bold tracking-tight leading-snug" style={{ color: t.preview.text }}>
                      {form.title || 'Название мероприятия'}
                    </h3>
                    <p className="text-xs mt-1 leading-relaxed break-words opacity-75">
                      {stripHtml(form.description) || 'Краткое описание мероприятия'}
                    </p>
                  </div>
                  {(form.eventDate || form.location) && (
                    <div className="grid grid-cols-2 gap-2">
                      {form.eventDate && (
                        <div className="rounded-xl px-2.5 py-2 text-[11px]" style={{ background: isLightPreview ? '#ffffff' : 'rgba(255,255,255,0.04)', border: `1px solid ${t.preview.border}` }}>
                          <div className="text-[9px] uppercase tracking-wider opacity-60">Дата</div>
                          <div className="font-medium truncate">{form.eventDate}{form.eventTime ? ` · ${form.eventTime}` : ''}</div>
                        </div>
                      )}
                      {form.location && (
                        <div className="rounded-xl px-2.5 py-2 text-[11px]" style={{ background: isLightPreview ? '#ffffff' : 'rgba(255,255,255,0.04)', border: `1px solid ${t.preview.border}` }}>
                          <div className="text-[9px] uppercase tracking-wider opacity-60">Место</div>
                          <div className="font-medium truncate">{form.location}</div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="rounded-2xl p-3.5 space-y-2.5" style={{ background: isLightPreview ? '#ffffff' : 'rgba(255,255,255,0.04)', border: `1px solid ${t.preview.border}` }}>
                    <div className="text-xs font-semibold">Форма регистрации</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="h-9 rounded-lg px-2.5 flex items-center text-[11px] opacity-55" style={{ border: `1px solid ${t.preview.border}`, background: isLightPreview ? '#f8fafc' : 'rgba(0,0,0,0.22)' }}>Фамилия *</div>
                      <div className="h-9 rounded-lg px-2.5 flex items-center text-[11px] opacity-55" style={{ border: `1px solid ${t.preview.border}`, background: isLightPreview ? '#f8fafc' : 'rgba(0,0,0,0.22)' }}>Имя *</div>
                    </div>
                    <div className="h-9 rounded-lg px-2.5 flex items-center text-[11px] opacity-55" style={{ border: `1px solid ${t.preview.border}`, background: isLightPreview ? '#f8fafc' : 'rgba(0,0,0,0.22)' }}>E-mail *</div>
                    <div className="h-9 rounded-lg px-2.5 flex items-center text-[11px] opacity-55" style={{ border: `1px solid ${t.preview.border}`, background: isLightPreview ? '#f8fafc' : 'rgba(0,0,0,0.22)' }}>Телефон</div>
                    <div className="h-10 rounded-xl px-3.5 flex items-center justify-between font-semibold text-xs" style={{ background: t.preview.primary, color: isLightPreview ? '#fff' : '#000' }}>
                      <span>Зарегистрироваться</span>
                      <span className="w-5 h-5 rounded-full bg-black/15 flex items-center justify-center text-[10px]">→</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <RegistrationEmbedModal
        open={Boolean(embedTarget)}
        onClose={() => setEmbedTarget(null)}
        registration={embedTarget}
        onSlugResolved={handleSlugResolved}
      />
      <ConfirmModal isOpen={confirmState.isOpen} onConfirm={() => { confirmState.onConfirm(); closeConfirm(); }} onCancel={closeConfirm} title={confirmState.title} message={confirmState.message} type={confirmState.type} />
      </div>
    );
  }

  // ── List View ──
  return (
    <div className="reg-scope space-y-5 md:space-y-7">
      {/* Header (useform dashboard/forms rhythm + NEXUS CRM colors) */}
      <div className="reg-shell reg-fade-up">
        <div className="reg-core px-4 py-5 sm:px-7 sm:py-6 space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="reg-badge reg-cut-sm mb-2">
                <ClipboardList className="w-3 h-3" />
                {registrations.length} {registrations.length === 1 ? 'форма' : 'форм'}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[var(--color-text-primary)]">
                Регистрации
              </h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <a href="/checkin-scanner" className="reg-btn-outline min-h-[42px] px-4 text-xs no-underline">
                <Camera className="w-4 h-4" /> Сканер
              </a>
              <button onClick={() => { setShowContacts(true); fetchContacts(); }} className="reg-btn-outline min-h-[42px] px-4 text-xs">
                <Users className="w-4 h-4" /> База
              </button>
              <button onClick={openCreate} className="reg-btn-primary reg-cut-sm min-h-[42px] px-5 text-xs sm:text-sm">
                <Plus className="w-4 h-4" /> Новая регистрация
              </button>
            </div>
          </div>

          {/* Live counters — clean inset tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Всего форм', value: registrations.length, icon: ClipboardList },
              { label: 'Активных', value: registrations.filter(r => r.status === 'active').length, icon: CheckCircle },
              { label: 'Участников', value: registrations.reduce((s, r) => s + (r.confirmedCount || 0), 0), icon: Users },
              { label: 'Вейтлист', value: registrations.reduce((s, r) => s + (r.waitlistCount || 0), 0), icon: Clock },
            ].map((chip, i) => (
              <div key={chip.label} className={`reg-inset p-3.5 sm:p-4 flex items-center gap-3 reg-fade-up reg-fade-${Math.min(i + 1, 4)}`}>
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--color-primary) 22%, transparent)',
                  }}
                >
                  <chip.icon className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums leading-none text-[var(--color-text-primary)]">{chip.value}</p>
                  <p className="reg-caption mt-1 truncate">{chip.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Search + Filter Bar (useform FormTypeFilter + FormSearchBar pattern) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 reg-fade-up reg-fade-2">
        <div className="flex items-center gap-1.5 p-1 rounded-2xl reg-inset w-fit max-w-full overflow-x-auto">
          {([
            { key: 'all' as const, label: 'Все', count: registrations.length },
            { key: 'active' as const, label: 'Активные', count: registrations.filter(r => r.status === 'active').length },
            { key: 'planned' as const, label: 'Запланированы', count: registrations.filter(r => r.status === 'draft').length },
            { key: 'archive' as const, label: 'Архив', count: registrations.filter(r => r.status === 'archived' || r.status === 'closed').length },
          ]).map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap reg-cut-xs"
                style={
                  isActive
                    ? {
                        background: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
                        color: 'var(--color-primary)',
                        border: '1px solid color-mix(in srgb, var(--color-primary) 35%, transparent)',
                      }
                    : {
                        color: 'var(--reg-text-muted)',
                        border: '1px solid transparent',
                      }
                }
              >
                <span>{tab.label}</span>
                <span
                  className="font-mono text-[10px] px-1.5 py-0.5 rounded-md"
                  style={{
                    background: isActive ? 'color-mix(in srgb, var(--color-primary) 18%, transparent)' : 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)',
                    color: isActive ? 'var(--color-primary)' : 'var(--reg-text-muted)',
                  }}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--reg-text-muted)]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Поиск по названию…"
            className="reg-field !min-h-[42px] !pl-10 text-sm"
          />
        </div>
      </div>

      {/* Cards grid (useform FormCard pattern: double-bezel + stripe texture + clean status + always-visible actions incl. iframe) */}
      <div ref={listRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
        {filtered.map((reg, idx) => {
          const status = STATUS_CONFIG[reg.status] || STATUS_CONFIG.draft;
          const plainDesc = stripHtml(reg.description || '').split('\n')[0] || '';
          const regAccent = reg.color || 'var(--color-primary)';
          return (
            <motion.div
              key={reg.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2), ease: [0.32, 0.72, 0, 1] }}
              className={`reg-shell reg-shell-interactive reg-card-tex relative group flex flex-col cursor-pointer ${openStatusId === reg.id ? 'z-30' : ''}`}
              onClick={() => openEdit(reg)}
            >
              <div className="reg-core flex flex-1 flex-col overflow-hidden">
                {/* Optional cover image banner (useform FormCard photo header) */}
                {reg.imageUrl && (
                  <div className="relative h-28 w-full overflow-hidden">
                    <SmartImage loading="lazy" src={reg.imageUrl} alt="" className="h-full w-full object-cover" />
                    <div className="pointer-events-none absolute inset-0 bg-black/25" />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  </div>
                )}

                {/* Card body */}
                <div className="flex flex-1 flex-col p-5 pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[var(--color-text-primary)] line-clamp-2 break-words transition-colors duration-300 group-hover:text-[var(--color-primary)]">
                        {reg.color && (
                          <span className="inline-block w-2.5 h-2.5 rounded-full mr-2 align-middle" style={{ backgroundColor: reg.color }} />
                        )}
                        {reg.title}
                      </h3>
                    </div>

                    {/* Type + Status badge (useform FormTypeStatus pattern, NEXUS colors, clickable) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (openStatusId === reg.id) { setOpenStatusId(null); return; }
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setStatusPos({ x: Math.max(12, Math.min(r.right - 150, window.innerWidth - 170)), y: r.bottom + 6 });
                        setOpenStatusId(reg.id);
                      }}
                      className="flex flex-col items-end gap-1 shrink-0 rounded-lg px-1.5 py-1 -mr-1 -mt-1 transition-colors hover:bg-[color-mix(in_srgb,var(--color-text-primary)_6%,transparent)]"
                      title="Нажмите, чтобы сменить статус"
                      aria-label="Сменить статус"
                    >
                      <span
                        className="text-[11px] font-semibold uppercase leading-none tracking-[0.14em]"
                        style={{ color: regAccent }}
                      >
                        Регистрация
                      </span>
                      <span
                        className="text-[11px] font-semibold uppercase leading-none tracking-[0.14em]"
                        style={{ color: status.color }}
                      >
                        {status.label}
                      </span>
                    </button>
                  </div>

                  {plainDesc && (
                    <p className="mt-2 text-xs sm:text-sm leading-relaxed text-[var(--reg-text-muted)] line-clamp-2 break-words">
                      {plainDesc}
                    </p>
                  )}
                </div>

                {/* Footer: meta left + always-visible action buttons right (useform FormCard pattern) */}
                <div className="px-5 pb-4 pt-2 border-t border-[var(--reg-hairline)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--reg-text-muted)]">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--color-text-primary)]">
                      <Users className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                      {reg.confirmedCount || 0}{reg.maxParticipants > 0 ? `/${reg.maxParticipants}` : ''}
                    </span>
                    {reg.eventDate && (
                      <>
                        <span className="opacity-35">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {reg.eventDate}
                        </span>
                      </>
                    )}
                    {reg.location && (
                      <>
                        <span className="opacity-35">·</span>
                        <span className="inline-flex items-center gap-1 max-w-[150px] truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{reg.location}</span>
                        </span>
                      </>
                    )}
                    {(reg.waitlistCount || 0) > 0 && (
                      <>
                        <span className="opacity-35">·</span>
                        <span className="inline-flex items-center gap-1 font-mono" style={{ color: 'var(--color-warning)' }}>
                          <Clock className="w-3 h-3" />
                          {reg.waitlistCount}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Action buttons on the плашка — always visible with instant hover tooltips */}
                  <div className="flex items-center gap-0.5 flex-wrap -mr-1">
                    <ActionTooltip label="Редактировать">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openEdit(reg); }}
                        aria-label="Редактировать"
                        className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Статистика и заявки">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openSubmissions(reg); }}
                        aria-label="Статистика и заявки"
                        className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Список участников">
                      <a
                        href={`/registrations/${reg.id}/participants`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label="Участники"
                        className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" />
                      </a>
                    </ActionTooltip>
                    <ActionTooltip label={copiedRegId === reg.id ? 'Ссылка скопирована' : 'Скопировать ссылку'}>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); copyLinkForReg(reg); }}
                        aria-label="Скопировать публичную ссылку"
                        className="flex items-center justify-center h-9 w-9 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)]"
                        style={{ color: copiedRegId === reg.id ? 'var(--color-primary)' : 'var(--reg-text-muted)' }}
                      >
                        {copiedRegId === reg.id ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Код для сайта (iframe)">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openEmbedFor(reg); }}
                        aria-label="Код iframe для вставки на другой сайт"
                        className="flex items-center justify-center h-9 w-9 rounded-lg transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_14%,transparent)]"
                        style={{ color: 'var(--color-primary)' }}
                      >
                        <Code2 className="w-3.5 h-3.5" />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="QR-код">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openQrFor(reg); }}
                        aria-label="QR-код"
                        className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>
                    </ActionTooltip>
                    {reg.publicSlug && (
                      <ActionTooltip label="Открыть страницу">
                        <a
                          href={`/reg/${reg.publicSlug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          aria-label="Открыть публичную страницу"
                          className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </ActionTooltip>
                    )}
                    <ActionTooltip label="Дублировать">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleDuplicate(reg.id); }}
                        aria-label="Дублировать"
                        className="flex items-center justify-center h-9 w-9 rounded-lg text-[var(--reg-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[color-mix(in_srgb,var(--color-text-primary)_8%,transparent)] transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </ActionTooltip>
                    <ActionTooltip label="Удалить">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleDelete(reg); }}
                        aria-label="Удалить"
                        className="flex items-center justify-center h-9 w-9 rounded-lg text-red-400 hover:bg-red-500/15 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </ActionTooltip>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Статус — фиксированная выпадашка */}
      {openStatusId && statusPos && (
        <div
          className="fixed rounded-xl overflow-hidden"
          style={{ left: statusPos.x, top: statusPos.y, zIndex: 300, minWidth: 150, background: 'rgba(20,20,35,0.98)', border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 12px 32px rgba(0,0,0,0.5)' }}
          onClick={(e) => e.stopPropagation()}
        >
          {(['draft', 'active', 'closed'] as const).map((st) => {
            const cfg = STATUS_CONFIG[st];
            return (
              <button
                key={st}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const target = filtered.find((x) => x.id === openStatusId);
                  setOpenStatusId(null);
                  if (target && target.status !== st) changeRegStatus(target, st);
                }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-left nx-press hover:bg-white/5"
                style={{ color: cfg.color }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.color }} />
                <span className="font-mono text-[10px]">{cfg.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {filtered.length === 0 && (
        <div className="nx-tile p-6 md:p-12 text-center">
          <ClipboardList className="w-10 h-10 md:w-16 md:h-16 mx-auto mb-3 md:mb-4 opacity-30 text-gray-500" />
          <p className="font-mono text-gray-500">// НЕТ РЕГИСТРАЦИЙ</p>
        </div>
      )}

      <ConfirmModal isOpen={confirmState.isOpen} onConfirm={() => { confirmState.onConfirm(); closeConfirm(); }} onCancel={closeConfirm} title={confirmState.title} message={confirmState.message} type={confirmState.type} />

      {/* Contacts Database Modal */}
      <AnimatePresence>
        {showContacts && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
            onClick={() => { setShowContacts(false); setSelectedContact(null); }}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="nx-bezel w-full max-w-3xl max-h-[85vh] flex flex-col"
              onClick={e => e.stopPropagation()}
            >
              <div className="nx-core flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Header */}
              <div className="flex items-center justify-between px-3 py-2.5 md:px-6 md:py-4">
                <h3 className="font-mono text-base md:text-lg font-bold" style={{ color: 'var(--color-primary)' }}>БАЗА КОНТАКТОВ</h3>
                <button onClick={() => { setShowContacts(false); setSelectedContact(null); }} className="p-1.5 rounded-lg hover:bg-white/10 nx-press" aria-label="Закрыть">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>
              <div className="nx-divider" />
              
              {/* Search */}
              <div className="px-3 py-2 md:px-6 md:py-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-500" />
                  <input
                    value={contactSearch}
                    onChange={e => setContactSearch(e.target.value)}
                    placeholder="Поиск по имени, телефону, email..."
                    className="w-full pl-10 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-gray-200 focus:border-white/20 transition-colors placeholder:text-gray-600 [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]"
                  />
                </div>
              </div>
              
              {/* Table */}
              <div className="flex-1 overflow-y-auto px-2 md:px-6">
                {contactsLoading ? (
                  <div className="text-center py-8">
                    <div className="w-8 h-8 rounded-full border-2 border-t-transparent animate-spin mx-auto" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
                  </div>
                ) : (
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-white/5">
                        <th className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">№</th>
                        <th className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ФАМИЛИЯ</th>
                        <th className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ИМЯ</th>
                        <th className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ОТЧЕСТВО</th>
                        <th className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ТЕЛЕФОН</th>
                        <th className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gray-500">ПОЧТА</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contacts
                        .filter(c => {
                          if (!contactSearch) return true;
                          const q = contactSearch.toLowerCase();
                          return (
                            (c.contactLastName || '').toLowerCase().includes(q) ||
                            (c.contactFirstName || '').toLowerCase().includes(q) ||
                            (c.contactPatronymic || '').toLowerCase().includes(q) ||
                            (c.contactName || '').toLowerCase().includes(q) ||
                            (c.contactPhone || '').toLowerCase().includes(q) ||
                            (c.contactEmail || '').toLowerCase().includes(q)
                          );
                        })
                        .map((c, i) => (
                          <tr key={i} className="group border-b border-white/5 hover:bg-white/[0.04] cursor-pointer transition-colors"
                            onClick={() => setSelectedContact(c)}>
                            <td className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-xs text-gray-500 group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200">{i + 1}</td>
                            <td className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-sm text-gray-200 group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200">{c.contactLastName || c.contactName?.split(' ')[0] || '—'}</td>
                            <td className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-sm text-gray-200 group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200">{c.contactFirstName || c.contactName?.split(' ')[1] || '—'}</td>
                            <td className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-xs text-gray-400 group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200">{c.contactPatronymic || c.contactName?.split(' ')[2] || '—'}</td>
                            <td className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-xs text-gray-300 group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200">{c.contactPhone || '—'}</td>
                            <td className="px-2 py-2 md:px-3 md:py-2.5 font-mono text-xs text-gray-300 group-hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200">{c.contactEmail || '—'}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
                {!contactsLoading && contacts.length === 0 && (
                  <div className="text-center py-8">
                    <p className="font-mono text-xs text-gray-500">// НЕТ КОНТАКТОВ</p>
                  </div>
                )}
              </div>
              
              <div className="nx-divider" />
              {/* Footer */}
              <div className="px-3 py-2 md:px-6 md:py-3 text-right">
                <span className="font-mono text-[10px] text-gray-500">{contacts.length} контактов</span>
              </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* Contact detail modal */}
        {selectedContact && (() => {
          const c = selectedContact;
          const displayName = [c.contactLastName, c.contactFirstName, c.contactPatronymic].filter(Boolean).join(' ')
            || c.contactName || 'Без имени';
          const cleanPhone = (c.contactPhone || '').replace(/[^\d+]/g, '');
          const copyText = [displayName, c.contactPhone, c.contactEmail].filter(Boolean).join('\n');

          // МАКС: на телефоне — шейлер с приложением, на десктопе — web.max.ru
          const shareToMaxHandler = () => shareToMax(displayName, copyText);

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[210] flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
              onClick={() => setSelectedContact(null)}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 20 }}
                className="nx-bezel w-full max-w-md"
                onClick={e => e.stopPropagation()}
              >
                <div className="nx-core">
                {/* Header */}
                <div className="flex items-center justify-between px-3 py-2.5 md:px-6 md:py-4">
                  <h3 className="font-mono text-base md:text-lg font-bold" style={{ color: 'var(--color-primary)' }}>КОНТАКТ</h3>
                  <button onClick={() => setSelectedContact(null)} className="p-2 rounded-lg hover:bg-white/10 nx-press" aria-label="Закрыть">
                    <X className="w-4 h-4 text-gray-400" />
                  </button>
                </div>
                <div className="nx-divider" />

                <div className="p-3 md:p-6 space-y-2.5 md:space-y-4">
                  {/* Avatar + name */}
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-full flex items-center justify-center text-2xl font-bold shrink-0"
                      style={{ background: 'rgba(0,255,136,0.15)', color: 'var(--color-primary)' }}>
                      {(c.contactLastName || displayName)[0]?.toUpperCase() || '?'}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-mono text-sm font-bold text-gray-200 line-clamp-2">{displayName}</h4>
                      {c.contactPhone && <p className="font-mono text-xs text-gray-400">{c.contactPhone}</p>}
                      {c.contactEmail && <p className="font-mono text-xs text-gray-500 break-all">{c.contactEmail}</p>}
                    </div>
                  </div>

                  {/* Stats */}
                  {(c.eventCount != null || c.lastRegistration) && (
                    <div className="flex gap-2">
                      {c.eventCount != null && (
                        <div className="flex-1 nx-tile px-3 py-2.5">
                          <p className="font-mono text-[9px] text-gray-500 tracking-[0.18em] uppercase">МЕРОПРИЯТИЙ</p>
                          <p className="font-mono text-sm font-bold" style={{ color: 'var(--color-primary)' }}>{c.eventCount}</p>
                        </div>
                      )}
                      {c.lastRegistration && (
                        <div className="flex-1 nx-tile px-3 py-2.5">
                          <p className="font-mono text-[9px] text-gray-500 tracking-[0.18em] uppercase">ПОСЛЕДНЯЯ РЕГ.</p>
                          <p className="font-mono text-xs text-gray-300 mt-0.5">{String(c.lastRegistration).slice(0, 10)}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Actions: copy + socials */}
                  <div className="grid grid-cols-5 gap-2">
                    <button onClick={() => { navigator.clipboard.writeText(copyText); showToast('Скопировано'); }}
                      className="flex flex-col items-center gap-1 p-2.5 rounded-xl glass hover:bg-white/10 transition-all nx-press">
                      <Copy className="w-4 h-4 text-gray-400" />
                      <span className="font-mono text-[9px] text-gray-500">Копия</span>
                    </button>

                    <a href={`https://t.me/share/url?url=${encodeURIComponent(copyText)}`} target="_blank" rel="noopener noreferrer"
                      className="flex flex-col items-center gap-1 p-2.5 rounded-xl glass hover:bg-white/10 transition-all nx-press no-underline">
                      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="#0088CC"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                      <span className="font-mono text-[9px] text-gray-500">Telegram</span>
                    </a>

                    {cleanPhone ? (
                      <a href={`https://api.whatsapp.com/send?phone=${cleanPhone.replace(/^\+/, '')}`} target="_blank" rel="noopener noreferrer"
                        className="flex flex-col items-center gap-1 p-2.5 rounded-xl glass hover:bg-white/10 transition-all nx-press no-underline">
                        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="#25D366"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                        <span className="font-mono text-[9px] text-gray-500">WhatsApp</span>
                      </a>
                    ) : (
                      <div className="flex flex-col items-center gap-1 p-2.5 rounded-xl opacity-30">
                        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="#25D366"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                        <span className="font-mono text-[9px] text-gray-500">WhatsApp</span>
                      </div>
                    )}

                    <a href={`https://vk.com/share.php?url=${encodeURIComponent(window.location.href)}&title=${encodeURIComponent(displayName)}&comment=${encodeURIComponent(copyText)}`} target="_blank" rel="noopener noreferrer"
                      className="flex flex-col items-center gap-1 p-2.5 rounded-xl glass hover:bg-white/10 transition-all nx-press no-underline">
                      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="#0077FF"><path d="M12.785 16.241s.288-.032.436-.194c.136-.148.132-.427.132-.427s-.02-1.304.587-1.496c.596-.189 1.362 1.26 2.174 1.817.613.42 1.079.328 1.079.328l2.172-.03s1.136-.07.598-.964c-.044-.073-.314-.66-1.618-1.866-1.364-1.264-1.182-1.06.462-3.246.999-1.33 1.398-2.143 1.273-2.49-.12-.334-.86-.246-.86-.246l-2.446.015s-.182-.025-.316.056c-.131.079-.216.263-.216.263s-.387 1.026-.902 1.906c-1.086 1.85-1.524 1.952-1.702 1.838-.415-.268-.312-1.076-.312-1.65 0-1.793.272-2.54-.529-2.734-.266-.064-.462-.107-1.143-.114-.874-.008-1.613.003-2.032.208-.28.137-.496.442-.363.46.163.022.532.099.728.366.254.346.245 1.124.245 1.124s.146 2.15-.34 2.416c-.333.184-.791-.19-1.776-1.9-.503-.877-.882-1.844-.882-1.844s-.073-.18-.204-.277c-.159-.118-.38-.156-.38-.156l-2.32.015s-.348.01-.476.162c-.114.135-.01.413-.01.413s1.82 4.262 3.882 6.408c1.89 1.968 4.04 1.836 4.04 1.836h.976z"/></svg>
                      <span className="font-mono text-[9px] text-gray-500">ВКонтакте</span>
                    </a>

                    <button onClick={shareToMaxHandler}
                      className="flex flex-col items-center gap-1 p-2.5 rounded-xl glass hover:bg-white/10 transition-all nx-press no-underline">
                      <svg viewBox="0 0 100 100" className="w-4 h-4" fill="currentColor"><path fillRule="evenodd" d="M50.76 0c27.53 0 49.12 22.34 49.12 49.89S77.61 99.23 51.02 99.23c-9.43 0-14.01-1.33-21.37-6.54-.5-.36-1.2-.26-1.63.19-5.66 6.04-20.17 10.28-20.83 2.03C7.19 80.53 0 71.18 0 49.61 0 21.3 23.22 0 50.76 0m.77 24.55c-13.07-.68-23.26 8.39-25.51 22.58-1.86 11.75 1.44 26.07 4.26 26.8 1.2.3 4.08-1.9 6.18-3.88.4-.37.99-.44 1.45-.15 3.27 2 6.97 3.5 11.05 3.71 13.42.7 25.3-9.8 26-23.21.71-13.42-10.01-25.14-23.43-25.85" clipRule="evenodd"/></svg>
                      <span className="font-mono text-[9px] text-gray-500">МАКС</span>
                    </button>
                  </div>

                  {/* Call button */}
                  {cleanPhone && (
                    <a href={`tel:${cleanPhone}`}
                      className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-mono text-sm font-bold w-full transition-all nx-press"
                      style={{ background: 'rgba(0,255,136,0.15)', color: 'var(--color-primary)', border: '1px solid rgba(0,255,136,0.3)' }}>
                      <Phone className="w-4 h-4" /> ПОЗВОНИТЬ
                    </a>
                  )}

                  {/* Copy phone / copy email */}
                  <div className="flex gap-2">
                    {c.contactPhone && (
                      <button onClick={() => { navigator.clipboard.writeText(c.contactPhone); showToast('Телефон скопирован'); }}
                        className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-all text-gray-300 nx-press">
                        <Copy className="w-3.5 h-3.5" /> ТЕЛЕФОН
                      </button>
                    )}
                    {c.contactEmail && (
                      <button onClick={() => { navigator.clipboard.writeText(c.contactEmail); showToast('Email скопирован'); }}
                        className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg font-mono text-xs glass hover:bg-white/10 transition-all text-gray-300 nx-press">
                        <Copy className="w-3.5 h-3.5" /> EMAIL
                      </button>
                    )}
                  </div>
                </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      <RegistrationEmbedModal
        open={Boolean(embedTarget)}
        onClose={() => setEmbedTarget(null)}
        registration={embedTarget}
        onSlugResolved={handleSlugResolved}
      />

      {/* QR Modal from card плашка */}
      <AnimatePresence>
        {qrTarget && qrTarget.publicSlug && (() => {
          const qrUrl = `${window.location.origin}/reg/${qrTarget.publicSlug}`;
          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[220] flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(8px)' }}
              onClick={() => setQrTarget(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 10 }}
                className="reg-shell reg-scope w-full max-w-sm"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="reg-core p-6 text-center">
                  <div className="flex items-center justify-between mb-3">
                    <span className="reg-caption">QR-код</span>
                    <button
                      type="button"
                      onClick={() => setQrTarget(null)}
                      aria-label="Закрыть"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--reg-text-muted)] hover:bg-white/10"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-sm font-semibold mb-4" style={{ color: 'var(--color-primary)' }}>{qrTarget.title}</p>
                  <div className="inline-block p-4 bg-white rounded-2xl shadow-lg">
                    <QRCodeSVG value={qrUrl} size={190} />
                  </div>
                  <p className="font-mono text-xs text-[var(--reg-text-muted)] mt-4 break-all">{qrUrl}</p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyTextToClipboard(qrUrl, 'Ссылка скопирована')}
                      className="reg-btn-outline min-h-[38px] px-3.5 text-xs"
                    >
                      <Copy className="w-3.5 h-3.5" /> Копировать
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrTarget(null)}
                      className="reg-btn-primary min-h-[38px] px-4 text-xs"
                    >
                      Готово
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
