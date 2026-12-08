import { useEffect, useState } from 'react';
import { track } from './analytics';
import { del, get, set } from 'idb-keyval';
import { parseReceiptText, type ParsedReceipt } from '../domain/receiptText';

/**
 * Lector de tickets sin conexión (Tesseract, OCR libre). No viene con la app: se descarga a pedido
 * desde el CDN público jsDelivr (solo se bajan archivos, no se manda nada del usuario), queda en el
 * dispositivo y se puede borrar. Lee la foto en el propio teléfono: gratis y sin servidor.
 *
 * Se guarda en IndexedDB (la base de idb-keyval que también usa Tesseract):
 *  - `tabsy-ocr/core.js`: motor (WebAssembly, ~3,9 MB)
 *  - `tabsy-ocr/spa.traineddata`: modelo de español (~2 MB comprimido); lo escribe Tesseract.
 */
const CORE_VERSION = '7.0.0';
const LANG = 'spa';
const CACHE = 'tabsy-ocr';
const CORE_KEY = `${CACHE}/core.js`;
const LANG_KEY = `${CACHE}/${LANG}.traineddata`;
export const OCR_SIZE_MB = 6;

type Status = 'unknown' | 'absent' | 'downloading' | 'ready';
let status: Status = 'unknown';
let progress = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const setStatus = (s: Status, p = progress) => {
  status = s;
  progress = p;
  emit();
};

async function check() {
  try {
    const ok = (await get(CORE_KEY)) !== undefined && (await get(LANG_KEY)) !== undefined;
    if (status !== 'downloading') setStatus(ok ? 'ready' : 'absent');
  } catch {
    setStatus('absent');
  }
}

/** Estado del lector para la UI: se actualiza solo al descargar o borrar. */
export function useOcr() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    listeners.add(f);
    if (status === 'unknown') void check();
    return () => void listeners.delete(f);
  }, []);
  return { status, progress };
}

async function coreFile() {
  const { simd } = await import('wasm-feature-detect');
  return (await simd()) ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
}

/** Descarga con avance (0..1) a partir del Content-Length. */
async function download(url: string, onProgress: (p: number) => void): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total) onProgress(got / total);
  }
  return new Blob(chunks as BlobPart[], { type: 'text/javascript' });
}

let workerPromise: Promise<import('tesseract.js').Worker> | null = null;
let coreUrl: string | null = null;

async function getWorker(onLangProgress?: (p: number) => void) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const [{ createWorker, OEM }, { default: workerUrl }] = await Promise.all([
        import('tesseract.js'),
        import('tesseract.js/dist/worker.min.js?url'),
      ]);
      const core = (await get(CORE_KEY)) as Blob | undefined;
      if (!core) throw new Error('ocr-missing');
      coreUrl = URL.createObjectURL(core);
      return createWorker(LANG, OEM.LSTM_ONLY, {
        workerPath: new URL(workerUrl, location.href).href,
        // El "#.js" final le dice a Tesseract que es el archivo del motor y no una carpeta.
        corePath: `${coreUrl}#core.js`,
        cachePath: CACHE,
        logger: (m) => {
          if (m.status === 'loading language traineddata' && onLangProgress) onLangProgress(m.progress);
        },
      });
    })();
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

async function dropWorker() {
  const w = workerPromise;
  workerPromise = null;
  if (w) await w.then((x) => x.terminate()).catch(() => {});
  if (coreUrl) URL.revokeObjectURL(coreUrl);
  coreUrl = null;
}

/** Baja motor y modelo. El modelo lo guarda Tesseract la primera vez que arranca. */
export async function installOcr() {
  if (status === 'downloading') return;
  setStatus('downloading', 0);
  try {
    const file = await coreFile();
    const core = await download(`https://cdn.jsdelivr.net/npm/tesseract.js-core@${CORE_VERSION}/${file}`, (p) => setStatus('downloading', p * 0.65));
    await set(CORE_KEY, core);
    await getWorker((p) => setStatus('downloading', 0.65 + p * 0.35));
    if ((await get(LANG_KEY)) === undefined) throw new Error('ocr-lang');
    setStatus('ready', 1);
    track('ocr_installed');
  } catch (e) {
    await removeOcr();
    throw e;
  }
}

/** Libera el espacio: borra motor y modelo del dispositivo. */
export async function removeOcr() {
  await dropWorker();
  await Promise.all([del(CORE_KEY), del(LANG_KEY)]).catch(() => {});
  setStatus('absent', 0);
}

/** Lee la foto en el dispositivo y separa productos, total, fecha y comercio. */
export async function readReceipt(image: Blob): Promise<ParsedReceipt> {
  const w = await getWorker();
  const { data } = await w.recognize(image);
  return parseReceiptText(data.text);
}
