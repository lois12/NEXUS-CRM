import { useCallback } from 'react';
import FormEmbedModal from '../ui/FormEmbedModal';
import { registrationsApi } from '../../services/api';

export interface EmbedTargetReg {
  id: string;
  title: string;
  publicSlug?: string | null;
}

interface RegistrationEmbedModalProps {
  open: boolean;
  onClose: () => void;
  registration: EmbedTargetReg | null;
  onSlugResolved?: (regId: string, slug: string) => void;
}

export default function RegistrationEmbedModal({
  open,
  onClose,
  registration,
  onSlugResolved,
}: RegistrationEmbedModalProps) {
  const handleEnsureSlug = useCallback(async (): Promise<string | null> => {
    if (!registration) return null;
    const res = await registrationsApi.ensureSlug(registration.id);
    if (res.success && res.data?.publicSlug) {
      onSlugResolved?.(registration.id, res.data.publicSlug);
      return res.data.publicSlug;
    }
    return null;
  }, [registration, onSlugResolved]);

  return (
    <FormEmbedModal
      open={open}
      onClose={onClose}
      title={registration?.title || ''}
      publicPath="/reg"
      slug={registration?.publicSlug}
      eventType="nexus-reg-resize"
      badgeLabel="Встраивание"
      heading="Форма на вашем сайте"
      description="Скопируйте код и вставьте в HTML-разметку сайта (Tilda, WordPress, конструктор) — регистрация откроется прямо в блоке страницы."
      onEnsureSlug={handleEnsureSlug}
    />
  );
}
