// Un prefijo por microservicio. El gateway NUNCA reenvia nada bajo
// /internal: esas rutas solo se llaman servicio-a-servicio, directo por su
// URL interna (ver los .env de cada servicio), nunca a traves de aca.
const RUTAS: ReadonlyArray<{ prefijo: string; variable: string }> = [
  { prefijo: '/auth', variable: 'AUTH_SERVICE_URL' },
  { prefijo: '/empresas', variable: 'EMPRESAS_SERVICE_URL' },
  { prefijo: '/estudiantes', variable: 'ESTUDIANTES_SERVICE_URL' },
  { prefijo: '/postulaciones', variable: 'POSTULACIONES_SERVICE_URL' },
  { prefijo: '/coordinadores', variable: 'COORDINADORES_SERVICE_URL' },
  { prefijo: '/docentes', variable: 'DOCENTES_SERVICE_URL' },
  // Panel del super administrador (crear cuentas de cualquier rol y
  // activarlas o desactivarlas).
  { prefijo: '/administracion', variable: 'ADMINISTRACION_SERVICE_URL' },
  // Historial de acciones (solo lo consulta el super administrador).
  { prefijo: '/auditoria', variable: 'AUDITORIA_SERVICE_URL' },
  // El listado publico de convocatorias abiertas vive en empresas-service,
  // pero su ruta (heredada del monolito, ver ofertas.controller.ts) es
  // /ofertas y no /empresas/ofertas, asi que necesita su propio prefijo.
  { prefijo: '/ofertas', variable: 'EMPRESAS_SERVICE_URL' },
  { prefijo: '/diplomados', variable: 'DIPLOMADO_SERVICE_URL' },
  { prefijo: '/investigaciones', variable: 'INVESTIGACION_SERVICE_URL' },
];

export function construirRutas(
  entorno: Record<string, string | undefined> = process.env,
): Array<{ prefijo: string; destino: string }> {
  return RUTAS.map(({ prefijo, variable }) => {
    const destino = entorno[variable];
    if (!destino) {
      throw new Error(
        `Falta configurar ${variable} (destino de ${prefijo}) en el .env del gateway`,
      );
    }
    return { prefijo, destino };
  });
}

// Origenes (frontends) a los que el navegador les permite llamar la API con
// cookies. Deben ser exactos: con credenciales, CORS no acepta "*".
export function origenesPermitidos(
  entorno: Record<string, string | undefined> = process.env,
): string[] {
  return [
    entorno.FRONTEND_AUTH_URL,
    entorno.FRONTEND_EMPRESAS_URL,
    entorno.FRONTEND_ESTUDIANTES_URL,
    entorno.FRONTEND_POSTULACIONES_URL,
    entorno.FRONTEND_COORDINADORES_URL,
    entorno.FRONTEND_DIPLOMADO_URL,
    entorno.FRONTEND_INVESTIGACION_URL,
    entorno.FRONTEND_DOCENTES_URL,
    entorno.FRONTEND_ADMINISTRACION_URL,
  ].filter((origen): origen is string => Boolean(origen));
}
