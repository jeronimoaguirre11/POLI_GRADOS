import type { IncomingHttpHeaders } from 'node:http';

// Lo que recibe cada resolver en @Context(). Se crea uno nuevo por peticion
// en graphql-api.module.ts.
export interface ContextoGraphql {
  req: {
    headers: IncomingHttpHeaders;
    socket?: { remoteAddress?: string };
  };
  // Respuestas GET ya pedidas durante ESTA peticion. Si una consulta pide
  // dos campos que necesitan el mismo dato (p. ej. postulaciones y
  // modalidadActual del panel), el microservicio se llama una sola vez.
  cache: Map<string, Promise<unknown>>;
}

export function crearContexto({ req }: { req: ContextoGraphql['req'] }): ContextoGraphql {
  return { req, cache: new Map() };
}
