import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { hoyEnColombia } from '../../common/fechas.js';

@Injectable()
export class OfertasService {
  constructor(private readonly prisma: PrismaService) {}

  // Lista publica (para cualquier usuario autenticado, tipicamente
  // estudiantes) de las convocatorias abiertas y vigentes de todas las
  // empresas. Antes solo se miraba el estado, y las convocatorias vencidas
  // seguian apareciendo (y aceptando postulaciones).
  async listarAbiertas() {
    const hoy = hoyEnColombia();

    return this.prisma.oferta.findMany({
      where: {
        estado: 'ABIERTA',
        fechaInicioConvocatoria: { lte: hoy },
        fechaFinConvocatoria: { gte: hoy },
      },
      orderBy: { fechaPublicacion: 'desc' },
      include: {
        empresa: {
          select: { nombreEmpresa: true, sector: true },
        },
      },
    });
  }

  // Misma regla que listarAbiertas, para una sola convocatoria. Devuelve null
  // si no existe, esta cerrada o esta fuera de sus fechas.
  async obtenerAbierta(id: string) {
    const hoy = hoyEnColombia();

    return this.prisma.oferta.findFirst({
      where: {
        id,
        estado: 'ABIERTA',
        fechaInicioConvocatoria: { lte: hoy },
        fechaFinConvocatoria: { gte: hoy },
      },
      include: {
        empresa: {
          select: { nombreEmpresa: true, sector: true },
        },
      },
    });
  }

  // Vista administrativa usada por coordinadores-service para construir el
  // reporte institucional. Selecciona solo los campos que deben aparecer en
  // el PDF y evita transferir imagenes, funciones o descripciones extensas.
  async listarActivasParaReporte() {
    // Dia de hoy en Colombia (ver common/fechas.ts): con new Date() la
    // convocatoria salia del reporte a las 7 pm del dia anterior a su cierre.
    const hoy = hoyEnColombia();

    return this.prisma.oferta.findMany({
      where: {
        estado: 'ABIERTA',
        fechaInicioConvocatoria: { lte: hoy },
        fechaFinConvocatoria: { gte: hoy },
      },
      orderBy: [{ fechaFinConvocatoria: 'asc' }, { fechaPublicacion: 'desc' }],
      select: {
        id: true,
        titulo: true,
        perfilBuscado: true,
        modalidadContratacion: true,
        ubicacion: true,
        fechaInicioConvocatoria: true,
        fechaFinConvocatoria: true,
        fechaInicioPractica: true,
        duracionMeses: true,
        estado: true,
        fechaPublicacion: true,
        empresa: {
          select: {
            nombreEmpresa: true,
            nit: true,
            sector: true,
          },
        },
      },
    });
  }

  // --- Llamado solo por postulaciones-service (rutas internas) ---

  // La usa `postularse` para validar que la convocatoria exista, este
  // ABIERTA y dentro de sus fechas antes de crear la postulacion.
  async obtenerParaValidacion(id: string) {
    return this.prisma.oferta.findUnique({
      where: { id },
      select: {
        id: true,
        estado: true,
        empresaId: true,
        fechaInicioConvocatoria: true,
        fechaFinConvocatoria: true,
      },
    });
  }

  // La usa `listarMias` para armar titulo/empresa de cada postulacion del
  // estudiante sin tocar directamente esta base de datos.
  async obtenerPorLote(ids: string[]) {
    if (ids.length === 0) return [];

    return this.prisma.oferta.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        titulo: true,
        perfilBuscado: true,
        modalidadContratacion: true,
        ubicacion: true,
        empresa: { select: { nombreEmpresa: true, sector: true } },
      },
    });
  }
}
