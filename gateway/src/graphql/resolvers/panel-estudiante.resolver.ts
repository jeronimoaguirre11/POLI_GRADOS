import { Args, Context, ID, Mutation, Query, ResolveField, Resolver } from '@nestjs/graphql';
import type { ContextoGraphql } from '../contexto.js';
import { InscripcionDiplomado } from '../modelos/diplomado.model.js';
import {
  Investigacion,
  PanelEstudiante,
  PerfilEstudiante,
  Postulacion,
} from '../modelos/estudiante.model.js';
import { ResultadoOperacion } from '../modelos/resultado.model.js';
import type { Usuario } from '../modelos/usuario.model.js';
import { crearError } from '../errores.js';
import { ClienteServicios } from '../servicios/cliente-servicios.service.js';

// Sin GraphQL, el portal del estudiante necesita 4 peticiones a 4
// microservicios distintos. Con panelEstudiante es UNA peticion; el gateway
// llama en paralelo solo a los servicios de los campos que se pidieron.
@Resolver(() => PanelEstudiante)
export class PanelEstudianteResolver {
  constructor(private readonly servicios: ClienteServicios) {}

  @Query(() => PanelEstudiante, {
    description: 'Resumen del estudiante con sesion (solo rol ESTUDIANTE)',
  })
  async panelEstudiante(@Context() contexto: ContextoGraphql): Promise<PanelEstudiante> {
    // Se valida una vez aqui para dar un solo error claro, en vez de un
    // error repetido en cada campo.
    const usuario = await this.servicios.pedir<Usuario>(contexto, 'auth', '/auth/me');
    if (usuario.rol !== 'ESTUDIANTE') {
      throw crearError('El panel del estudiante es solo para cuentas de estudiante', 'FORBIDDEN');
    }
    return {};
  }

  // Los campos son "nullable": si un microservicio esta caido, ese campo
  // sale null con su error y el resto del panel igual se muestra.
  @ResolveField('perfil', () => PerfilEstudiante, { nullable: true })
  perfil(@Context() contexto: ContextoGraphql) {
    return this.servicios.pedir<PerfilEstudiante>(contexto, 'estudiantes', '/estudiantes/perfil');
  }

  @ResolveField('postulaciones', () => [Postulacion], { nullable: true })
  postulaciones(@Context() contexto: ContextoGraphql) {
    return this.servicios.pedir<Postulacion[]>(contexto, 'postulaciones', '/postulaciones/mias');
  }

  @ResolveField('inscripcionesDiplomado', () => [InscripcionDiplomado], { nullable: true })
  inscripcionesDiplomado(@Context() contexto: ContextoGraphql) {
    return this.servicios.pedir<InscripcionDiplomado[]>(contexto, 'diplomado', '/diplomados/mias');
  }

  @ResolveField('investigaciones', () => [Investigacion], { nullable: true })
  investigaciones(@Context() contexto: ContextoGraphql) {
    return this.servicios.pedir<Investigacion[]>(contexto, 'investigacion', '/investigaciones/mias');
  }

  // Un estudiante solo puede estar comprometido en una modalidad por
  // semestre (la regla la aplican los microservicios). Este campo dice en
  // cual, juntando datos de tres servicios.
  @ResolveField('modalidadActual', () => String, {
    nullable: true,
    description: 'PRACTICAS, DIPLOMADO, INVESTIGACION o null si aun no tiene ninguna',
  })
  async modalidadActual(@Context() contexto: ContextoGraphql): Promise<string | null> {
    const [postulaciones, inscripciones, investigaciones] = await Promise.all([
      this.postulaciones(contexto),
      this.inscripcionesDiplomado(contexto),
      this.investigaciones(contexto),
    ]);
    if (postulaciones.some((p) => p.estado === 'SELECCIONADO')) return 'PRACTICAS';
    if (inscripciones.length > 0) return 'DIPLOMADO';
    if (investigaciones.some((i) => i.estado === 'APROBADA')) return 'INVESTIGACION';
    return null;
  }

  @Mutation(() => ResultadoOperacion, {
    description: 'Retira una postulacion del estudiante con sesion (no si ya fue seleccionado)',
  })
  async cancelarPostulacion(
    @Args('postulacionId', { type: () => ID }) postulacionId: string,
    @Context() contexto: ContextoGraphql,
  ): Promise<ResultadoOperacion> {
    await this.servicios.pedir(
      contexto,
      'postulaciones',
      `/postulaciones/${encodeURIComponent(postulacionId)}`,
      { metodo: 'DELETE' },
    );
    return { ok: true, mensaje: 'Postulación retirada' };
  }
}
