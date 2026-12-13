import { ConcertConfig } from '../models/concert.models';

/**
 * Configuración centralizada del concierto al aire libre (Estadio 360° Premium).
 * - 300 Mesas VIP de Gala (12 sillas por mesa) rodeando el escenario 360°
 * - Tribuna Azul Preferencial (28 filas curvas con techo blanco iluminado)
 * - Gradería Curva General (28 filas curvas con cabina de prensa)
 */
export const CONCERT_CONFIG: ConcertConfig = {
  artist: 'LUIS VEGA',
  tour: 'ESTADIO CANTINA 360',
  date: 'Viernes, 30 de Abril · 2027',
  time: '21:30 h',
  doorsOpen: '19:30 h',
  venue: 'Estadio Gran Mamoré',
  city: 'Trinidad, Beni',
  currency: 'USD',
  currencySymbol: '$',
  /**
   * Video alojado en Supabase Storage que se reproduce bajo demanda en las 4 pantallas LED 360°
   * al pulsar "Simular Show" (sin consumir tráfico de Firebase Hosting).
   */
  stageVideoUrl:
    'https://uoqghysejkvjasxvefgq.supabase.co/storage/v1/object/public/portadas/portadas/show-video.mp4',
  stageYoutubeId: '',
  /**
   * false = Modo Experiencia 3D pura (oculta venta de boletos, precios, checkout y panel admin).
   * Cambia a true si deseas reactivar la venta de boletos y el panel administrativo.
   */
  enableTicketing: false,
  zones: {
    campoVip: {
      id: 'campoVip',
      type: 'standing',
      name: 'Mesas VIP',
      shortName: 'Mesa VIP',
      price: 1200,
      color: '#9f1d45',
      accentHex: '#f5b041',
      dotColor: '#e11d48',
      description: 'Mesas de gala en cancha rodeando el escenario 360°',
    },
    preferencial: {
      id: 'preferencial',
      type: 'seated',
      name: 'Tribuna Azul',
      shortName: 'Tribuna Azul',
      rows: Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, '0')),
      price: 155,
      color: '#1e4fa3',
      accentHex: '#60a5fa',
      dotColor: '#3b82f6',
      description: 'Tribuna Azul curva con sector techado y vista privilegiada',
    },
    general: {
      id: 'general',
      type: 'seated',
      name: 'Gradería Curva',
      shortName: 'Gradería Curva',
      rows: Array.from({ length: 28 }, (_, i) => String(i + 1).padStart(2, '0')),
      price: 95,
      color: '#5a1e44',
      accentHex: '#c084fc',
      dotColor: '#9333ea',
      description: 'Gradería curva Este bajo el cielo nocturno estrellado',
    },
  },
};

export function formatPrice(amount: number): string {
  return `${CONCERT_CONFIG.currencySymbol}${amount.toLocaleString('es-ES')} ${CONCERT_CONFIG.currency}`;
}

export function formatShortPrice(amount: number): string {
  return `${CONCERT_CONFIG.currencySymbol}${amount.toLocaleString('es-ES')}`;
}
