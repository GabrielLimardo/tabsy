import type { CustomCategory, Expense } from './types';

export interface Category {
  emoji: string;
  /** Nombre en español (clave de traducción). */
  name: string;
  /** Palabras que delatan la categoría en el título (es, en, it, fr, de, pt y marcas comunes). */
  words: string[];
}

export const OTHER = '🧾';

export const CATEGORIES: Category[] = [
  { emoji: '🛒', name: 'Súper', words: ['super', 'supermercado', 'mercado', 'mercadona', 'carrefour', 'lidl', 'aldi', 'dia', 'eroski', 'alcampo', 'hipercor', 'coto', 'jumbo', 'compra', 'compras', 'verduleria', 'fruteria', 'carniceria', 'panaderia', 'almacen', 'chino', 'groceries', 'grocery', 'spesa', 'esselunga', 'conad', 'coop', 'courses', 'supermarche', 'einkauf', 'rewe', 'edeka', 'pingo doce', 'continente'] },
  { emoji: '🍽️', name: 'Restaurantes', words: ['cena', 'almuerzo', 'comida', 'restaurante', 'resto', 'pizza', 'pizzeria', 'sushi', 'burger', 'hamburguesa', 'mcdonalds', 'burger king', 'kebab', 'tapas', 'asado', 'delivery', 'glovo', 'uber eats', 'just eat', 'pedidosya', 'rappi', 'deliveroo', 'dinner', 'lunch', 'restaurant', 'pranzo', 'ristorante', 'diner', 'dejeuner', 'essen', 'jantar', 'almoco', 'brunch', 'desayuno', 'breakfast', 'merienda', 'cafe', 'coffee', 'cafeteria', 'helado', 'heladeria'] },
  { emoji: '🍻', name: 'Bares y salidas', words: ['bar', 'cerveza', 'birra', 'copas', 'copa', 'tragos', 'trago', 'vino', 'boliche', 'discoteca', 'disco', 'fiesta', 'beer', 'drinks', 'pub', 'aperitivo', 'apero', 'bier', 'fernet', 'previa', 'cocktail', 'coctel'] },
  { emoji: '🏠', name: 'Casa y alquiler', words: ['alquiler', 'renta', 'expensas', 'comunidad', 'hipoteca', 'rent', 'affitto', 'loyer', 'miete', 'aluguel', 'muebles', 'ikea', 'leroy merlin', 'limpieza', 'casa', 'fianza', 'deposito'] },
  { emoji: '💡', name: 'Servicios', words: ['luz', 'electricidad', 'gas', 'agua', 'internet', 'wifi', 'fibra', 'telefono', 'movil', 'celular', 'factura', 'facturas', 'bolletta', 'bollette', 'electricity', 'water', 'strom', 'vodafone', 'movistar', 'orange', 'iberdrola', 'endesa', 'naturgy', 'enel', 'seguro'] },
  { emoji: '🎵', name: 'Suscripciones', words: ['netflix', 'spotify', 'hbo', 'disney', 'amazon prime', 'youtube', 'icloud', 'suscripcion', 'subscription', 'abbonamento', 'abonnement', 'assinatura', 'dazn', 'chatgpt'] },
  { emoji: '🚕', name: 'Transporte', words: ['taxi', 'uber', 'cabify', 'bolt', 'freenow', 'bus', 'autobus', 'colectivo', 'metro', 'subte', 'tren', 'train', 'treno', 'zug', 'peaje', 'parking', 'estacionamiento', 'aparcamiento', 'renfe', 'trenitalia', 'bici', 'patinete', 'sube', 'abono', 'blablacar', 'alquiler auto', 'rent a car'] },
  { emoji: '⛽', name: 'Combustible', words: ['nafta', 'gasolina', 'combustible', 'diesel', 'gasoil', 'benzina', 'fuel', 'petrol', 'essence', 'tanken', 'ypf', 'shell', 'repsol', 'cepsa', 'axion', 'galp'] },
  { emoji: '✈️', name: 'Vuelos y viajes', words: ['vuelo', 'vuelos', 'avion', 'pasaje', 'pasajes', 'ryanair', 'vueling', 'iberia', 'easyjet', 'aerolineas', 'flight', 'volo', 'vol', 'flug', 'voo', 'aeropuerto', 'viaje', 'trip', 'equipaje'] },
  { emoji: '🏨', name: 'Alojamiento', words: ['hotel', 'airbnb', 'hostel', 'hostal', 'booking', 'alojamiento', 'apartamento', 'camping', 'albergo', 'hebergement', 'unterkunft', 'pousada'] },
  { emoji: '🎟️', name: 'Ocio', words: ['cine', 'entradas', 'entrada', 'teatro', 'concierto', 'museo', 'show', 'partido', 'futbol', 'padel', 'tenis', 'gimnasio', 'gym', 'juego', 'juegos', 'bowling', 'ticket', 'tickets', 'cinema', 'kino', 'excursion', 'tour', 'parque'] },
  { emoji: '👕', name: 'Ropa', words: ['ropa', 'zara', 'primark', 'decathlon', 'zapatillas', 'zapatos', 'remera', 'camiseta', 'pantalon', 'clothes', 'vestiti', 'vetements', 'kleidung', 'roupa', 'nike', 'adidas', 'h&m'] },
  { emoji: '💊', name: 'Salud', words: ['farmacia', 'medico', 'dentista', 'remedios', 'medicamentos', 'hospital', 'clinica', 'pharmacy', 'pharmacie', 'apotheke', 'analisis', 'optica', 'psicologo', 'fisio'] },
  { emoji: '💇', name: 'Cuidado personal', words: ['peluqueria', 'barberia', 'corte', 'manicura', 'estetica', 'cosmetica', 'perfume', 'perfumeria', 'parrucchiere', 'coiffeur', 'friseur', 'cabeleireiro'] },
  { emoji: '🐶', name: 'Mascotas', words: ['veterinario', 'vete', 'perro', 'gato', 'pienso', 'mascota', 'mascotas', 'vet', 'tiendanimal'] },
  { emoji: '📚', name: 'Educación', words: ['libro', 'libros', 'curso', 'clases', 'colegio', 'escuela', 'universidad', 'facultad', 'matricula', 'academia', 'books', 'libri', 'livres', 'bucher', 'livros', 'udemy'] },
  { emoji: '📱', name: 'Tecnología', words: ['amazon', 'mediamarkt', 'fnac', 'apple', 'samsung', 'cargador', 'auriculares', 'computadora', 'ordenador', 'portatil', 'notebook', 'tablet', 'pc'] },
  { emoji: '🎁', name: 'Regalos', words: ['regalo', 'regalos', 'cumple', 'cumpleanos', 'gift', 'cadeau', 'geschenk', 'presente', 'navidad', 'reyes'] },
  { emoji: '💶', name: 'Dinero y pagos', words: ['bizum', 'transferencia', 'pago', 'prestamo', 'devolucion', 'deuda', 'comision', 'banco', 'cajero', 'paypal'] },
  { emoji: OTHER, name: 'Otros', words: [] },
];

const BY_EMOJI = new Map(CATEGORIES.map((c) => [c.emoji, c]));

/** Nombre (en español, clave de traducción) de una categoría guardada; las desconocidas cuentan como "Otros". */
export function categoryName(emoji: string, custom: CustomCategory[] = []): string {
  if (emoji === '⇄') return 'Pagos entre ustedes';
  return custom.find((c) => c.emoji === emoji)?.name ?? BY_EMOJI.get(emoji)?.name ?? 'Otros';
}

type SegmenterCtor = new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> };

/** Caracteres visibles (un emoji con tono de piel o una bandera cuenta como uno). */
export function graphemes(s: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment) : Array.from(s);
}

/** Primer emoji/carácter de lo que se escribió con el teclado (sirve cualquier emoji). */
export function firstGrapheme(s: string): string {
  return graphemes(s.trim())[0] ?? '';
}

/** El último escrito: en un campo de un solo emoji, lo nuevo reemplaza a lo anterior. */
export function lastGrapheme(s: string): string {
  const g = graphemes(s.trim());
  return g[g.length - 1] ?? '';
}

export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9&ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Adivina la categoría por el título:
 * 1) lo que ya se usó en el grupo con ese mismo título (aprende de ustedes),
 * 2) palabras clave (una frase de varias palabras gana a una suelta: "uber eats" ≠ "uber"),
 * 3) null si no hay pista.
 */
export function guessCategory(title: string, expenses: Expense[] = []): string | null {
  const q = normalize(title);
  if (!q) return null;
  const learned = expenses
    .filter((e) => !e.deleted && e.category !== OTHER && normalize(e.title) === q)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (learned) return learned.category;

  const words = q.split(' ');
  let best: { emoji: string; score: number } | null = null;
  for (const c of CATEGORIES) {
    for (const k of c.words) {
      let score = 0;
      if (k.includes(' ')) score = ` ${q} `.includes(` ${k} `) ? 3 : 0;
      else if (words.includes(k)) score = 2;
      else if (k.length >= 4 && words.some((w) => w.startsWith(k))) score = 1; // "cervezas" → "cerveza"
      if (score && (!best || score > best.score)) best = { emoji: c.emoji, score };
    }
  }
  return best?.emoji ?? null;
}
