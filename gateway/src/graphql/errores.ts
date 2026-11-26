import { GraphQLError, type GraphQLFormattedError } from 'graphql';

// En GraphQL la respuesta HTTP casi siempre es 200: el error viaja dentro
// del JSON, en "errors", con un codigo en extensions.code. Estos son los
// codigos que usa esta API (los mismos nombres que usa Apollo):
//
//   UNAUTHENTICATED     no hay sesion o vencio                  (REST 401)
//   FORBIDDEN           hay sesion pero el rol no puede hacerlo (REST 403)
//   NOT_FOUND           no existe                               (REST 404)
//   BAD_USER_INPUT      datos invalidos                         (REST 400)
//   CONFLICT            choca con una regla del negocio         (REST 409)
//   SERVICE_UNAVAILABLE el microservicio no responde            (REST 502/503)
const CODIGO_POR_ESTADO: Record<number, string> = {
  400: 'BAD_USER_INPUT',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
};

export function crearError(mensaje: string, codigo: string) {
  return new GraphQLError(mensaje, { extensions: { code: codigo } });
}

// NestJS responde los errores como { message, error, statusCode }, y en los
// errores de validacion "message" es una lista.
function mensajeDelCuerpo(cuerpo: unknown): string | undefined {
  const mensaje = (cuerpo as { message?: unknown } | null)?.message;
  if (Array.isArray(mensaje)) return mensaje.map(String).join('. ');
  if (typeof mensaje === 'string' && mensaje.trim()) return mensaje;
  return undefined;
}

// Convierte la respuesta de error de un microservicio en un error GraphQL
// con el mismo significado. Se conserva el mensaje del microservicio (ya
// esta pensado para mostrarse al usuario) salvo en los errores 5xx, que
// pueden traer detalles internos.
export function errorDeServicio(
  servicio: string,
  estado: number,
  cuerpo: unknown,
): GraphQLError {
  const codigo = CODIGO_POR_ESTADO[estado];
  if (codigo) {
    return crearError(mensajeDelCuerpo(cuerpo) ?? `Error ${estado}`, codigo);
  }
  return crearError(
    `${servicio}-service no pudo completar la operacion (HTTP ${estado})`,
    'SERVICE_UNAVAILABLE',
  );
}

// Ultimo filtro antes de responder. Antes la respuesta incluia
// extensions.originalError (el objeto interno de NestJS) y podia incluir el
// stacktrace. Ahora solo sale el mensaje, la ubicacion y el codigo; los
// errores inesperados (codigo INTERNAL_SERVER_ERROR) no revelan su mensaje.
export function formatearError(error: GraphQLFormattedError): GraphQLFormattedError {
  const codigo = (error.extensions?.code as string | undefined) ?? 'INTERNAL_SERVER_ERROR';
  const inesperado = codigo === 'INTERNAL_SERVER_ERROR';

  return {
    message: inesperado ? 'Error interno del servidor' : error.message,
    ...(error.locations && { locations: error.locations }),
    ...(error.path && { path: error.path }),
    extensions: { code: codigo },
  };
}
