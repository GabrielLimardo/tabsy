import { useEffect, useState } from 'react';
import { publicBase } from '../app/router';
import { useStore } from '../app/store';
import type { AccountTransfer } from '../domain/types';
import { t } from '../i18n/i18n';
import { copyText, shareOrCopy, toast } from './ui';

/** Link de traspaso: escanear este QR desde el móvil nuevo (o abrir el link allí). */
export function transferUrl(code: string): string {
  return `${publicBase()}#/transfer/${code}`;
}

/** Móvil viejo: muestra el QR y el link del traspaso mientras no venza. */
export function TransferSheet({ transfer, onClose }: { transfer: AccountTransfer; onClose: () => void }) {
  const { repo } = useStore();
  const url = transferUrl(transfer.id);
  const [qr, setQr] = useState('');
  const [left, setLeft] = useState(transfer.expiresAt - Date.now());

  useEffect(() => {
    let alive = true;
    void import('qrcode')
      .then((QR) => QR.toDataURL(url, { margin: 1, width: 260, errorCorrectionLevel: 'M' }))
      .then((d) => alive && setQr(d))
      .catch(() => alive && setQr(''));
    return () => {
      alive = false;
    };
  }, [url]);

  useEffect(() => {
    const id = setInterval(() => setLeft(transfer.expiresAt - Date.now()), 1000);
    return () => clearInterval(id);
  }, [transfer.expiresAt]);

  const cancel = async () => {
    try {
      await repo.deleteTransfer(transfer.id);
    } catch {
      /* ya vencido o borrado */
    }
    onClose();
  };

  const min = Math.max(0, Math.ceil(left / 60000));
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="sheet transfer-sheet" role="dialog" aria-label={t('Pasar a otro móvil')}>
        <div className="sheet-grip" />
        <h3>📲 {t('Pasar a otro móvil')}</h3>
        {left <= 0 ? (
          <p className="muted">{t('El código venció. Crea uno nuevo.')}</p>
        ) : (
          <>
            <p className="muted small">{t('En el móvil nuevo, instala Tabsy y escanea este código con la cámara (o abre el link allí). Entra a tus {n} grupos con tu mismo nombre.', { n: transfer.seats.length })}</p>
            <div className="qr-box">{qr ? <img src={qr} alt={t('Código QR del traspaso')} width={260} height={260} /> : <span className="muted small">…</span>}</div>
            <p className="small muted">{t('Vence en {n} min. No lo compartas: quien lo tenga entra a tus grupos.', { n: min })}</p>
            <div className="row-btns">
              <button className="btn wide" onClick={() => copyText(url, t('Link copiado'))}>
                {t('Copiar link')}
              </button>
              <button className="btn ghost wide" onClick={() => void shareOrCopy(t('Pasar a otro móvil'), t('Abre este link en tu móvil nuevo para pasar tus grupos de Tabsy:'), url).catch(() => toast(t('No se pudo compartir.')))}>
                {t('Compartir')}
              </button>
            </div>
          </>
        )}
        <button className="btn ghost wide" onClick={() => void cancel()}>
          {t('Cancelar el código')}
        </button>
      </section>
    </>
  );
}
