import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'Estado de salud de un microservicio' })
export class EstadoServicio {
  @Field(() => String)
  nombre!: string;

  @Field(() => Boolean)
  ok!: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'Motivo cuando ok es false (sin detalles internos de red)',
  })
  detalle?: string | null;
}
