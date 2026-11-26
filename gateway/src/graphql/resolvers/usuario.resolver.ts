import { Context, Query, Resolver } from '@nestjs/graphql';
import type { ContextoGraphql } from '../contexto.js';
import { Usuario } from '../modelos/usuario.model.js';
import { ClienteServicios } from '../servicios/cliente-servicios.service.js';

@Resolver(() => Usuario)
export class UsuarioResolver {
  constructor(private readonly servicios: ClienteServicios) {}

  @Query(() => Usuario, { description: 'Usuario con la sesion iniciada (requiere sesion)' })
  yo(@Context() contexto: ContextoGraphql): Promise<Usuario> {
    return this.servicios.pedir<Usuario>(contexto, 'auth', '/auth/me');
  }
}
