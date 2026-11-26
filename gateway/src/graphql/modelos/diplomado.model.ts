import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'Diplomado (modalidad de grado)' })
export class Diplomado {
  @Field(() => ID)
  id!: string;

  @Field(() => String)
  nombre!: string;

  @Field(() => String)
  descripcion!: string;

  @Field(() => Int)
  duracionHoras!: number;

  @Field(() => String)
  fechaInicio!: string;

  @Field(() => Int)
  cuposTotales!: number;

  @Field(() => Int)
  cuposDisponibles!: number;

  @Field(() => String, { description: 'ACTIVO o INACTIVO' })
  estado!: string;
}

@ObjectType({ description: 'Inscripcion activa de un estudiante a un diplomado' })
export class InscripcionDiplomado {
  @Field(() => ID)
  id!: string;

  @Field(() => ID)
  diplomadoId!: string;

  @Field(() => String)
  fechaInscripcion!: string;

  // Se resuelve en DiplomadosResolver: si la respuesta REST ya lo trae se
  // usa tal cual; si no, se pide a diplomado-service.
  diplomado?: Diplomado | null;
}
