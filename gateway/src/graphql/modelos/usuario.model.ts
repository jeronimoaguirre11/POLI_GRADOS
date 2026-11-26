import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'Usuario con la sesion iniciada (lo mismo que GET /auth/me)' })
export class Usuario {
  @Field(() => String)
  nombre!: string;

  @Field(() => String)
  email!: string;

  @Field(() => String, {
    description: 'ESTUDIANTE, EMPRESA, COORDINADOR, DOCENTE o SUPERADMIN',
  })
  rol!: string;
}
