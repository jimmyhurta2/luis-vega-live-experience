/**
 * Detecta dispositivos móviles / táctiles de pantalla pequeña para aplicar un perfil gráfico
 * ultra-fluido (60 FPS) sin afectar la calidad máxima en escritorio.
 */
export function detectMobilePerformanceMode(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 820;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return mobileUa || (coarsePointer && smallViewport);
}
