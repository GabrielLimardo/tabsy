/** Enlaces públicos de Tabsy (Perfil → Acerca de). */
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? '';
export const SOURCE_URL = 'https://github.com/GabrielLimardo/tabsy';
export const LICENSE_URL = `${SOURCE_URL}/blob/main/LICENSE`;
export const PRIVACY_URL = 'https://gabriellimardo.github.io/tabsy/privacidad.html';
export const TERMS_URL = 'https://gabriellimardo.github.io/tabsy/terminos.html';
export const LICENSES_URL = 'https://gabriellimardo.github.io/tabsy/licencias.html';
export const CHANGELOG_URL = `${SOURCE_URL}/releases`;

/**
 * Donaciones (Ko-fi, GitHub Sponsors…): solo se muestran si la build tiene VITE_DONATE_URL.
 * En una build para Google Play conviene dejarla vacía: Play no deja mandar a pagos de fuera.
 */
export const DONATE_URL: string = import.meta.env.VITE_DONATE_URL ?? '';

/** Dónde se compra un código de Tabsy+ (tienda de Ko-fi, por ejemplo). Vacío = no se muestra el botón. */
export const PLUS_URL: string = import.meta.env.VITE_PLUS_URL ?? '';
