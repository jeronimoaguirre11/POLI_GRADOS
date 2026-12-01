// Colombia no tiene horario de verano: la hora oficial siempre es UTC-5.
const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

// Las fechas de una convocatoria son "solo dia" (se guardan como medianoche
// UTC, p. ej. 2026-12-15T00:00:00Z). Esta funcion devuelve el dia de hoy en
// Colombia con ese mismo formato para comparar dia contra dia. Es la misma
// regla que usa empresas-service (src/common/fechas.ts).
export function hoyEnColombia(ahora: Date = new Date()): Date {
  const local = new Date(ahora.getTime() - DESFASE_COLOMBIA_MS);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()),
  );
}
