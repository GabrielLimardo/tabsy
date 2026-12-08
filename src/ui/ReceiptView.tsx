import { useEffect, useState } from 'react';
import { openDataUrl } from '../app/files';
import { isNative, nativeShareBase64 } from '../app/native';
import { useStore } from '../app/store';
import type { Attachment, StoredFile } from '../domain/types';
import { t } from '../i18n/i18n';
import { toast } from './ui';

/** Botón "Ver comprobante": la foto se muestra acá mismo; un PDF se abre con el visor del sistema. */
export function ReceiptButton({ groupId, receipt }: { groupId: string; receipt: Attachment }) {
  const { repo } = useStore();
  const [file, setFile] = useState<StoredFile | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setBusy(true);
    try {
      const f = await repo.getFile(groupId, receipt.id);
      if (!f) return toast(t('No se encontró el comprobante'));
      if (f.type.startsWith('image/')) return setFile(f);
      if (isNative()) await nativeShareBase64(f.name, f.data.split(',')[1], f.name);
      else openDataUrl(f.data, f.name);
    } catch {
      toast(t('No se encontró el comprobante'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button className="btn ghost wide" onClick={open} disabled={busy}>
        📎 {busy ? t('Abriendo…') : t('Ver comprobante')}
      </button>
      {file && <ImageViewer file={file} onClose={() => setFile(null)} />}
    </>
  );
}

function ImageViewer({ file, onClose }: { file: StoredFile; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="viewer" role="dialog" aria-label={t('Comprobante')} onClick={onClose}>
      <img src={file.data} alt={file.name} />
      <button className="round-btn viewer-close" aria-label={t('Cerrar')} onClick={onClose}>
        ✕
      </button>
    </div>
  );
}
