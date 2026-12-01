import { BadRequestException } from '@nestjs/common';

// Colombia no tiene horario de verano: la hora oficial siempre es UTC-5.
const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

// Las fechas de una convocatoria son "solo dia": el frontend envia
// "2026-12-15" y Prisma lo guarda como 2026-12-15T00:00:00Z. Comparar esas
// fechas contra la hora actual (new Date()) da un error de un dia: a las 7 pm
// de Colombia ya son las 00:00 UTC del dia siguiente, y una convocatoria que
// cierra "hoy" desaparecia la noche ANTERIOR.
//
// Esta funcion devuelve el dia de hoy en Colombia con el mismo formato
// (medianoche UTC), para comparar dia contra dia.
export function hoyEnColombia(ahora: Date = new Date()): Date {
  const local = new Date(ahora.getTime() - DESFASE_COLOMBIA_MS);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()),
  );
}

export interface FechasConvocatoria {
  fechaInicioConvocatoria: Date;
  fechaFinConvocatoria: Date;
  fechaInicioPractica: Date;
}

// Reglas de orden entre las fechas de una convocatoria. Se usan al crear y
// al editar (en la edicion se combinan los valores nuevos con los guardados).
export function validarFechasConvocatoria(fechas: FechasConvocatoria) {
  const inicio = new Date(fechas.fechaInicioConvocatoria).getTime();
  const fin = new Date(fechas.fechaFinConvocatoria).getTime();
  const practica = new Date(fechas.fechaInicioPractica).getTime();

  if (fin < inicio) {
    throw new BadRequestException(
      'La fecha de fin de la convocatoria no puede ser anterior a la fecha de inicio',
    );
  }
  if (practica < fin) {
    throw new BadRequestException(
      'La práctica no puede empezar antes de que cierre la convocatoria',
    );
  }
}
