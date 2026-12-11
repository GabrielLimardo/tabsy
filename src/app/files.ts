/**
 * Fotos y archivos de comprobantes. Para que la app siga siendo liviana (y gratis en Firebase),
 * las fotos se achican en el teléfono antes de guardarlas: ~1400 px y JPEG, unos 150–300 KB.
 */

/** Tope del archivo ya codificado (Firestore admite 1 MiB por documento). */
export const MAX_FILE_BYTES = 750_000;

export interface Encoded {
  data: string; // data: URL
  type: string;
  size: number;
  name: string;
}

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    img.src = src;
  });
}

/** Las fotos de la cámara llegan como "JPEG_20261207_220904_8534….jpg": les ponemos un nombre legible. */
function photoName(original: string): string {
  if (/^(JPEG|IMG|PXL)_\d{8}/i.test(original) || /^image\.\w+$/i.test(original)) {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `ticket-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.jpg`;
  }
  return original.replace(/\.\w+$/, '') + '.jpg';
}

/** Pasos de tamaño y calidad: se usa el primero que entra en el tope. Tabsy+ empieza más grande y nítido. */
export function compressionSteps(hq: boolean): readonly (readonly [number, number])[] {
  const base = [[1400, 0.72], [1100, 0.62], [850, 0.55]] as const;
  return hq ? [[2200, 0.86], [1800, 0.82], ...base] : base;
}

async function compressImage(file: File, hq: boolean): Promise<Encoded> {
  const img = await loadImage(await readDataUrl(file));
  for (const [side, quality] of compressionSteps(hq)) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length <= MAX_FILE_BYTES) return { data, type: 'image/jpeg', size: data.length, name: photoName(file.name) };
  }
  throw new Error('La foto es demasiado grande.');
}

/** Foto → JPEG comprimido (con Tabsy+, `hq`: más resolución); PDF u otro archivo → tal cual, si no es demasiado grande. */
export async function encodeFile(file: File, hq = false): Promise<Encoded> {
  if (file.type.startsWith('image/')) return compressImage(file, hq);
  const data = await readDataUrl(file);
  if (data.length > MAX_FILE_BYTES) throw new Error('El archivo es demasiado grande (máximo 500 KB).');
  return { data, type: file.type || 'application/octet-stream', size: data.length, name: file.name };
}

/** Abre un archivo guardado (data: URL) en otra pestaña o el visor del sistema. */
export function openDataUrl(data: string, name: string) {
  const [head, b64] = data.split(',');
  const type = head.match(/data:([^;]+)/)?.[1] ?? 'application/octet-stream';
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Foto de perfil chiquita (96×96, recorte cuadrado al centro, ~4 KB): va dentro del grupo. */
export async function avatarFromFile(file: File, size = 96): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('No se pudo leer la imagen.');
  const img = await loadImage(await readDataUrl(file));
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.8);
}
