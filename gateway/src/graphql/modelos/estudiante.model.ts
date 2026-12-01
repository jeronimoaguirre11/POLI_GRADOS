import { Field, ID, Int, ObjectType } from '@nestjs/graphql';
import { EmpresaResumen } from './oferta.model.js';

@ObjectType({ description: 'Perfil academico del estudiante' })
export class PerfilEstudiante {
  @Field(() => String)
  codigo!: string;

  @Field(() => String)
  programa!: string;

  @Field(() => Int, { nullable: true })
  semestre?: number | null;
}

@ObjectType({ description: 'Resumen de la convocatoria a la que se postulo' })
export class OfertaDePostulacion {
  @Field(() => String)
  titulo!: string;

  @Field(() => String, { nullable: true })
  perfilBuscado?: string | null;

  @Field(() => String, { nullable: true })
  modalidadContratacion?: string | null;

  @Field(() => String, { nullable: true })
  ubicacion?: string | null;

  @Field(() => EmpresaResumen, { nullable: true })
  empresa?: EmpresaResumen | null;
}

@ObjectType({ description: 'Postulacion del estudiante a una practica' })
export class Postulacion {
  @Field(() => ID)
  id!: string;

  @Field(() => ID)
  ofertaId!: string;

  @Field(() => String, { description: 'PENDIENTE, EN_REVISION, PRESELECCIONADO, RECHAZADO o SELECCIONADO' })
  estado!: string;

  @Field(() => String)
  fecha!: string;

  @Field(() => String, { nullable: true })
  updatedAt?: string | null;

  @Field(() => OfertaDePostulacion, {
    nullable: true,
    description: 'null si la convocatoria ya no existe',
  })
  oferta?: OfertaDePostulacion | null;
}

@ObjectType({ description: 'Propuesta de investigacion (modalidad de grado)' })
export class Investigacion {
  @Field(() => ID)
  id!: string;

  @Field(() => String)
  nombre!: string;

  @Field(() => Int)
  duracionMeses!: number;

  @Field(() => String)
  metodologia!: string;

  @Field(() => String)
  objetivos!: string;

  @Field(() => String)
  sector!: string;

  @Field(() => String)
  resumen!: string;

  @Field(() => String, { description: 'PENDIENTE, APROBADA, RECHAZADA o CANCELADA' })
  estado!: string;

  @Field(() => String)
  createdAt!: string;

  @Field(() => String, { nullable: true })
  updatedAt?: string | null;
}

// No tiene campos propios: cada campo se resuelve por separado en
// PanelEstudianteResolver y SOLO si la consulta lo pide. Si el frontend
// solo pide "postulaciones", no se llama a diplomado ni a investigacion.
@ObjectType({
  description:
    'Todo lo del estudiante en una sola consulta: perfil, postulaciones, diplomado e investigaciones',
})
export class PanelEstudiante {}
