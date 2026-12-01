import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// Registro de auditoria: el gateway ve pasar todas las peticiones, asi que
// aqui se anota cada accion que modifica datos (y algunas descargas
// sensibles) y se envia a auditoria-service. Nunca se lee ni se guarda el
// cuerpo de la peticion (contrasenas, formularios): solo quien, que, cuando,
// desde donde y el resultado.

export interface UsuarioToken {
  sub?: string;
  email?: string;
  rol?: string;
}

// [metodo, patron de la ruta, descripcion legible]. ":id" es cualquier
// segmento. El primero que coincida gana.
const ACCIONES: Array<[string, string, string]> = [
  ['POST', '/auth/register', 'Registrarse en la plataforma'],
  ['POST', '/auth/logout', 'Cerrar sesión'],
  ['PATCH', '/auth/perfil', 'Actualizar su cuenta (nombre, correo o contraseña)'],

  ['POST', '/administracion/usuarios/coordinadores', 'Crear coordinador'],
  ['POST', '/administracion/usuarios/docentes', 'Crear docente'],
  ['POST', '/administracion/usuarios/estudiantes', 'Crear estudiante'],
  ['POST', '/administracion/usuarios/empresas', 'Crear empresa'],
  ['PATCH', '/administracion/usuarios/:id/perfil', 'Editar perfil de una cuenta'],
  ['PATCH', '/administracion/usuarios/:id/password', 'Cambiar contraseña de una cuenta'],
  ['PATCH', '/administracion/usuarios/:id/estado', 'Activar o desactivar una cuenta'],
  ['PATCH', '/administracion/usuarios/:id', 'Editar nombre o correo de una cuenta'],

  ['POST', '/coordinadores/docentes', 'Crear docente (coordinación)'],
  ['POST', '/coordinadores/asignaciones-docentes', 'Asignar docente a estudiante'],
  ['PUT', '/coordinadores/asignaciones-docentes', 'Reasignar docente'],
  ['DELETE', '/coordinadores/asignaciones-docentes/:id', 'Retirar docente asignado'],
  ['GET', '/coordinadores/reportes/convocatorias-activas.pdf', 'Descargar reporte de convocatorias'],

  ['PATCH', '/empresas/perfil', 'Actualizar perfil de empresa'],
  ['POST', '/empresas/ofertas', 'Publicar convocatoria'],
  ['PATCH', '/empresas/ofertas/:id', 'Editar convocatoria'],
  ['DELETE', '/empresas/ofertas/:id', 'Eliminar convocatoria'],
  ['PATCH', '/empresas/postulaciones/:id', 'Cambiar estado de una postulación'],
  ['GET', '/empresas/postulaciones/:id/hoja-vida', 'Descargar hoja de vida'],

  ['PATCH', '/estudiantes/perfil', 'Actualizar perfil de estudiante'],

  ['POST', '/postulaciones', 'Postularse a una convocatoria'],
  ['DELETE', '/postulaciones/:id', 'Retirar postulación'],

  ['POST', '/diplomados', 'Crear diplomado'],
  ['POST', '/diplomados/:id/inscripciones', 'Inscribirse a diplomado'],
  ['DELETE', '/diplomados/:id/inscripciones', 'Cancelar inscripción a diplomado'],

  ['POST', '/investigaciones', 'Proponer investigación'],
  // PATCH lo usa el coordinador para aprobar o rechazar (no edita la
  // propuesta) y DELETE la marca como CANCELADA (no la borra).
  ['PATCH', '/investigaciones/:id', 'Evaluar investigación (aprobar o rechazar)'],
  ['DELETE', '/investigaciones/:id', 'Cancelar propuesta de investigación'],
];

const METODOS_QUE_MODIFICAN = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function coincide(patron: string, ruta: string) {
  const a = patron.split('/');
  const b = ruta.split('/');
  return a.length === b.length && a.every((parte, i) => parte === ':id' || parte === b[i]);
}

export function describirAccion(metodo: string, ruta: string) {
  const encontrada = ACCIONES.find(([m, patron]) => m === metodo && coincide(patron, ruta));
  return encontrada?.[2];
}

function leerCookie(cabecera: string | undefined, nombre: string) {
  for (const parte of (cabecera ?? '').split(';')) {
    const [clave, ...valor] = parte.trim().split('=');
    if (clave === nombre) return decodeURIComponent(valor.join('='));
  }
  return undefined;
}

// Verifica un JWT HS256 (el que firma auth-service) sin librerias extra. Si
// la firma no es valida o ya vencio, se trata como peticion sin usuario.
export function leerUsuario(token: string | undefined, secreto: string | undefined) {
  if (!token || !secreto) return undefined;
  const partes = token.split('.');
  if (partes.length !== 3) return undefined;

  const firmaEsperada = createHmac('sha256', secreto)
    .update(`${partes[0]}.${partes[1]}`)
    .digest();
  const firma = Buffer.from(partes[2], 'base64url');
  if (firma.length !== firmaEsperada.length || !timingSafeEqual(firma, firmaEsperada)) {
    return undefined;
  }

  try {
    const datos = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
    if (typeof datos.exp === 'number' && datos.exp * 1000 < Date.now()) return undefined;
    return datos as UsuarioToken;
  } catch {
    return undefined;
  }
}

// Quien hace la peticion, segun la cookie de sesion (undefined si no hay
// sesion valida).
export function usuarioDeLaPeticion(cabeceraCookie: string | undefined) {
  return leerUsuario(leerCookie(cabeceraCookie, 'token'), process.env.JWT_SECRET);
}

// El gateway es la puerta de entrada: la IP es la de la conexion. No se usa
// x-forwarded-for del cliente porque cualquiera podria inventarla.
export function ipDeLaConexion(direccion: string | undefined) {
  return direccion?.replace(/^::ffff:/, '') || undefined;
}

interface DatosEvento {
  usuario?: UsuarioToken;
  metodo: string;
  ruta: string;
  estado: number;
  ip?: string;
  // Texto legible. Si no se da, se busca en ACCIONES.
  accion?: string;
}

let avisoMostrado = false;

// Envia un evento a auditoria-service. Sin await: la auditoria nunca debe
// frenar ni tumbar la peticion. La usan el middleware (rutas REST) y el
// cliente HTTP de GraphQL (mutaciones).
export function registrarEvento(datos: DatosEvento) {
  const destino = process.env.AUDITORIA_SERVICE_URL;
  if (!destino) return;

  const ruta = datos.ruta.split('?')[0];
  const evento = {
    usuarioId: datos.usuario?.sub,
    email: datos.usuario?.email,
    rol: datos.usuario?.rol,
    accion: datos.accion ?? describirAccion(datos.metodo, ruta) ?? `${datos.metodo} ${ruta}`,
    metodo: datos.metodo,
    ruta: ruta.slice(0, 300),
    servicio: ruta.split('/')[1] || 'gateway',
    estado: datos.estado,
    exito: datos.estado < 400,
    ip: datos.ip?.slice(0, 64),
  };

  fetch(`${destino}/internal/eventos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-internal-key': process.env.INTERNAL_API_KEY ?? '',
    },
    body: JSON.stringify(evento),
  }).catch((error: Error) => {
    if (!avisoMostrado) {
      avisoMostrado = true;
      console.warn(`[auditoria] No se pudo registrar el evento: ${error.message}`);
    }
  });
}

// Decide si una peticion que pasa por el proxy REST se audita.
export function debeAuditarse(metodo: string, ruta: string) {
  // El inicio de sesion lo registra auth-service (sabe quien lo intento).
  if (ruta === '/auth/login') return false;
  // GraphQL siempre llega por POST, incluso para consultas de solo lectura:
  // antes cada consulta quedaba en el historial como "POST /graphql". Las
  // mutaciones de GraphQL se auditan una por una desde el cliente HTTP de
  // GraphQL (graphql/servicios/cliente-servicios.service.ts), con la accion
  // real y el resultado real.
  if (ruta === '/graphql') return false;
  // Acciones que modifican datos y descargas sensibles.
  return METODOS_QUE_MODIFICAN.has(metodo) || describirAccion(metodo, ruta) !== undefined;
}

export function crearMiddlewareAuditoria() {
  return (req: Request, res: Response, next: NextFunction) => {
    const metodo = req.method.toUpperCase();
    const ruta = (req.originalUrl ?? req.url).split('?')[0];

    if (!process.env.AUDITORIA_SERVICE_URL || !debeAuditarse(metodo, ruta)) {
      return next();
    }

    const usuario = usuarioDeLaPeticion(req.headers.cookie);
    const ip = ipDeLaConexion(req.socket.remoteAddress);

    res.on('finish', () => {
      registrarEvento({ usuario, metodo, ruta, estado: res.statusCode, ip });
    });

    next();
  };
}
