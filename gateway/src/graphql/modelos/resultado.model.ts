import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'Respuesta de las mutaciones que no devuelven un objeto' })
export class ResultadoOperacion {
  @Field(() => Boolean)
  ok!: boolean;

  @Field(() => String)
  mensaje!: string;
}
