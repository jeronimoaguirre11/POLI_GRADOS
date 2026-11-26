import { Query, Resolver } from '@nestjs/graphql';
import { EstadoServicio } from '../modelos/estado-servicio.model.js';
import { ClienteServicios, SERVICIOS, type Servicio } from '../servicios/cliente-servicios.service.js';

@Resolver()
export class EstadoResolver {
  constructor(private readonly servicios: ClienteServicios) {}

  @Query(() => [EstadoServicio], {
    description: 'Consulta el /health de todos los microservicios en una sola peticion',
  })
  async estadoServicios(): Promise<EstadoServicio[]> {
    // Las 10 consultas salen en paralelo: GraphQL agrega varios servicios
    // detras de un unico endpoint.
    return Promise.all(SERVICIOS.map((servicio) => this.consultar(servicio)));
  }

  private async consultar(nombre: Servicio): Promise<EstadoServicio> {
    const url = this.servicios.urlBase(nombre);
    if (!url) {
      return { nombre, ok: false, detalle: 'URL no configurada' };
    }
    try {
      const respuesta = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) });
      return {
        nombre,
        ok: respuesta.ok,
        detalle: respuesta.ok ? null : `HTTP ${respuesta.status}`,
      };
    } catch (error) {
      // Esta consulta no pide sesion: no se devuelve el mensaje de error
      // original porque incluye direcciones internas (ECONNREFUSED 10.0.0.5:3002).
      const tiempoAgotado = (error as Error)?.name === 'TimeoutError';
      return { nombre, ok: false, detalle: tiempoAgotado ? 'tiempo de espera agotado' : 'sin respuesta' };
    }
  }
}
