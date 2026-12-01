import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'Datos basicos de la empresa que publica la oferta' })
export class EmpresaResumen {
  @Field(() => String)
  nombreEmpresa!: string;

  @Field(() => String, { nullable: true })
  sector?: string | null;
}

// Las fechas viajan como texto ISO (2026-11-27T00:00:00.000Z), igual que en
// las respuestas REST.
@ObjectType({ description: 'Convocatoria de practica publicada por una empresa' })
export class Oferta {
  @Field(() => ID)
  id!: string;

  @Field(() => String)
  empresaId!: string;

  @Field(() => String)
  titulo!: string;

  @Field(() => String, { nullable: true })
  descripcion?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'TECNOLOGIA_AGROPECUARIA, ADMINISTRACION_EMPRESAS_AGROPECUARIAS o INGENIERO_AGROPECUARIO',
  })
  perfilBuscado?: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'CONTRATO_SENA, CONVENIO o VOLUNTARIA',
  })
  modalidadContratacion?: string | null;

  @Field(() => String, { nullable: true })
  ubicacion?: string | null;

  @Field(() => String, { nullable: true })
  funciones?: string | null;

  @Field(() => String, { nullable: true })
  fechaInicioConvocatoria?: string | null;

  @Field(() => String, { nullable: true })
  fechaFinConvocatoria?: string | null;

  @Field(() => String, { nullable: true })
  fechaInicioPractica?: string | null;

  @Field(() => Int, { nullable: true })
  duracionMeses?: number | null;

  @Field(() => String, { nullable: true })
  imagenUrl?: string | null;

  @Field(() => String)
  estado!: string;

  @Field(() => String, { nullable: true })
  fechaPublicacion?: string | null;

  @Field(() => EmpresaResumen, { nullable: true })
  empresa?: EmpresaResumen | null;
}
