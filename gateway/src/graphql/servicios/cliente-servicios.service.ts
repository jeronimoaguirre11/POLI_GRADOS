import { Injectable } from '@nestjs/common';
import { ipDeLaConexion, registrarEvento, usuarioDeLaPeticion } from '../../auditoria.js';
import type { ContextoGraphql } from '../contexto.js';
import { crearError, errorDeServicio } from '../errores.js';

// Variable de entorno con la URL interna de cada microservicio. Son las
// mismas que usa el proxy REST (rutas.ts).
const URL_DE_SERVICIO = {
  auth: 'AUTH_SERVICE_URL',
  empresas: 'EMPRESAS_SERVICE_URL',
  estudiantes: 'ESTUDIANTES_SERVICE_URL',
  postulaciones: 'POSTULACIONES_SERVICE_URL',
  coordinadores: 'COORDINADORES_SERVICE_URL',
  diplomado: 'DIPLOMADO_SERVICE_URL',
  investigacion: 'INVESTIGACION_SERVICE_URL',
  docentes: 'DOCENTES_SERVICE_URL',
  administracion: 'ADMINISTRACION_SERVICE_URL',
  auditoria: 'AUDITORIA_SERVICE_URL',
} as const;

export type Servicio = keyof typeof URL_DE_SERVICIO;
export const SERVICIOS = Object.keys(URL_DE_SERVICIO) as Servicio[];

type Metodo = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface Opciones {
  metodo?: Metodo;
  cuerpo?: unknown;
}

const TIEMPO_MAXIMO_MS = 5000;

// Unico punto por el que GraphQL habla con los microservicios. Todas las
// consultas usan las MISMAS rutas REST publicas que los frontends, asi que
// cada microservicio sigue validando la sesion, el rol y sus reglas: GraphQL
// no duplica esa logica, solo combina los resultados.
@Injectable()
export class ClienteServicios {
  urlBase(servicio: Servicio): string | undefined {
    return process.env[URL_DE_SERVICIO[servicio]];
  }

  async pedir<T>(
    contexto: ContextoGraphql,
    servicio: Servicio,
    ruta: string,
    opciones: Opciones = {},
  ): Promise<T> {
    const metodo = opciones.metodo ?? 'GET';
    if (metodo !== 'GET') {
      return this.ejecutar<T>(contexto, servicio, ruta, metodo, opciones.cuerpo);
    }

    // Las lecturas se reutilizan dentro de la misma peticion GraphQL.
    const clave = `${servicio} ${ruta}`;
    let pendiente = contexto.cache.get(clave) as Promise<T> | undefined;
    if (!pendiente) {
      pendiente = this.ejecutar<T>(contexto, servicio, ruta, metodo);
      contexto.cache.set(clave, pendiente);
    }
    return pendiente;
  }

  // Igual que pedir(), pero un 404 se devuelve como null (para consultas
  // del tipo "buscar por id").
  async pedirOpcional<T>(
    contexto: ContextoGraphql,
    servicio: Servicio,
    ruta: string,
  ): Promise<T | null> {
    try {
      return await this.pedir<T>(contexto, servicio, ruta);
    } catch (error) {
      if ((error as { extensions?: { code?: string } }).extensions?.code === 'NOT_FOUND') {
        return null;
      }
      throw error;
    }
  }

  private async ejecutar<T>(
    contexto: ContextoGraphql,
    servicio: Servicio,
    ruta: string,
    metodo: Metodo,
    cuerpo?: unknown,
  ): Promise<T> {
    const base = this.urlBase(servicio);
    if (!base) {
      throw crearError(`${servicio}-service no esta configurado`, 'SERVICE_UNAVAILABLE');
    }

    // Se reenvia la sesion del usuario: el microservicio decide si puede.
    const { cookie, authorization } = contexto.req.headers;
    const cabeceras: Record<string, string> = {};
    if (typeof cookie === 'string') cabeceras.cookie = cookie;
    if (typeof authorization === 'string') cabeceras.authorization = authorization;
    if (cuerpo !== undefined) cabeceras['content-type'] = 'application/json';

    let respuesta: Response;
    try {
      respuesta = await fetch(`${base}${ruta}`, {
        method: metodo,
        headers: cabeceras,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      });
    } catch {
      throw crearError(`${servicio}-service no responde`, 'SERVICE_UNAVAILABLE');
    }

    // Las escrituras hechas desde GraphQL no pasan por el proxy REST, asi
    // que se auditan aqui, con la ruta y el resultado reales.
    if (metodo !== 'GET') {
      registrarEvento({
        usuario: usuarioDeLaPeticion(cookie),
        metodo,
        ruta,
        estado: respuesta.status,
        ip: ipDeLaConexion(contexto.req.socket?.remoteAddress),
      });
    }

    const texto = await respuesta.text();
    let datos: unknown = null;
    if (texto) {
      try {
        datos = JSON.parse(texto);
      } catch {
        datos = null;
      }
    }

    if (!respuesta.ok) {
      throw errorDeServicio(servicio, respuesta.status, datos);
    }
    return datos as T;
  }
}
