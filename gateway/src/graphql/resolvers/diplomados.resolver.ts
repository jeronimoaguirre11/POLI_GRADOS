import { Args, Context, ID, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import type { ContextoGraphql } from '../contexto.js';
import { Diplomado, InscripcionDiplomado } from '../modelos/diplomado.model.js';
import { ResultadoOperacion } from '../modelos/resultado.model.js';
import { ClienteServicios } from '../servicios/cliente-servicios.service.js';

@Resolver(() => Diplomado)
export class DiplomadosResolver {
  constructor(private readonly servicios: ClienteServicios) {}

  @Query(() => [Diplomado], { description: 'Diplomados activos (requiere sesion)' })
  diplomados(@Context() contexto: ContextoGraphql): Promise<Diplomado[]> {
    return this.servicios.pedir<Diplomado[]>(contexto, 'diplomado', '/diplomados');
  }

  @Query(() => Diplomado, { nullable: true, description: 'Un diplomado por su id (null si no existe)' })
  diplomado(
    @Args('id', { type: () => ID }) id: string,
    @Context() contexto: ContextoGraphql,
  ): Promise<Diplomado | null> {
    return this.servicios.pedirOpcional<Diplomado>(
      contexto,
      'diplomado',
      `/diplomados/${encodeURIComponent(id)}`,
    );
  }

  // Las reglas (un solo diplomado por semestre, cupos, no estar en practicas
  // ni en investigacion) las sigue aplicando diplomado-service.
  @Mutation(() => InscripcionDiplomado, { description: 'Inscribe al estudiante con sesion en un diplomado' })
  inscribirseDiplomado(
    @Args('diplomadoId', { type: () => ID }) diplomadoId: string,
    @Context() contexto: ContextoGraphql,
  ): Promise<InscripcionDiplomado> {
    return this.servicios.pedir<InscripcionDiplomado>(
      contexto,
      'diplomado',
      `/diplomados/${encodeURIComponent(diplomadoId)}/inscripciones`,
      { metodo: 'POST' },
    );
  }

  @Mutation(() => ResultadoOperacion, { description: 'Cancela la inscripcion del estudiante con sesion' })
  async cancelarInscripcionDiplomado(
    @Args('diplomadoId', { type: () => ID }) diplomadoId: string,
    @Context() contexto: ContextoGraphql,
  ): Promise<ResultadoOperacion> {
    await this.servicios.pedir(
      contexto,
      'diplomado',
      `/diplomados/${encodeURIComponent(diplomadoId)}/inscripciones`,
      { metodo: 'DELETE' },
    );
    return { ok: true, mensaje: 'Inscripción cancelada' };
  }
}

@Resolver(() => InscripcionDiplomado)
export class InscripcionDiplomadoResolver {
  constructor(private readonly servicios: ClienteServicios) {}

  @ResolveField('diplomado', () => Diplomado, { nullable: true })
  diplomado(
    @Parent() inscripcion: InscripcionDiplomado,
    @Context() contexto: ContextoGraphql,
  ): Promise<Diplomado | null> | Diplomado {
    // GET /diplomados/mias ya trae el diplomado; la mutacion de inscripcion
    // no, y solo en ese caso se pide.
    if (inscripcion.diplomado) return inscripcion.diplomado;
    return this.servicios.pedirOpcional<Diplomado>(
      contexto,
      'diplomado',
      `/diplomados/${encodeURIComponent(inscripcion.diplomadoId)}`,
    );
  }
}
