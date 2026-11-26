import { Args, Context, ID, Query, Resolver } from '@nestjs/graphql';
import type { ContextoGraphql } from '../contexto.js';
import { Oferta } from '../modelos/oferta.model.js';
import { ClienteServicios } from '../servicios/cliente-servicios.service.js';

// Quita tildes y pasa a minusculas para que "medellin" encuentre "Medellín".
function normalizar(texto: string | null | undefined) {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

@Resolver(() => Oferta)
export class OfertasResolver {
  constructor(private readonly servicios: ClienteServicios) {}

  @Query(() => [Oferta], {
    description:
      'Convocatorias abiertas y vigentes (requiere sesion). Todos los filtros son opcionales.',
  })
  async ofertas(
    @Context() contexto: ContextoGraphql,
    @Args('busqueda', {
      type: () => String,
      nullable: true,
      description: 'Texto a buscar en el titulo, la empresa o la ubicacion',
    })
    busqueda?: string | null,
    @Args('perfilBuscado', { type: () => String, nullable: true }) perfilBuscado?: string | null,
    @Args('modalidadContratacion', { type: () => String, nullable: true })
    modalidadContratacion?: string | null,
  ): Promise<Oferta[]> {
    const ofertas = await this.servicios.pedir<Oferta[]>(contexto, 'empresas', '/ofertas');
    const texto = normalizar(busqueda?.trim());

    return ofertas.filter(
      (oferta) =>
        (!perfilBuscado || oferta.perfilBuscado === perfilBuscado) &&
        (!modalidadContratacion || oferta.modalidadContratacion === modalidadContratacion) &&
        (!texto ||
          [oferta.titulo, oferta.ubicacion, oferta.empresa?.nombreEmpresa].some((campo) =>
            normalizar(campo).includes(texto),
          )),
    );
  }

  @Query(() => Oferta, {
    nullable: true,
    description: 'Una convocatoria abierta por su id (null si no existe o ya cerro)',
  })
  oferta(
    @Args('id', { type: () => ID }) id: string,
    @Context() contexto: ContextoGraphql,
  ): Promise<Oferta | null> {
    // Antes se descargaba la lista completa y se filtraba aqui; ahora
    // empresas-service tiene GET /ofertas/:id.
    return this.servicios.pedirOpcional<Oferta>(
      contexto,
      'empresas',
      `/ofertas/${encodeURIComponent(id)}`,
    );
  }
}
