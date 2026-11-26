import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { crearContexto } from './contexto.js';
import { formatearError } from './errores.js';
import { limiteProfundidad } from './limite-profundidad.js';
import { DiplomadosResolver, InscripcionDiplomadoResolver } from './resolvers/diplomados.resolver.js';
import { EstadoResolver } from './resolvers/estado.resolver.js';
import { OfertasResolver } from './resolvers/ofertas.resolver.js';
import { PanelEstudianteResolver } from './resolvers/panel-estudiante.resolver.js';
import { UsuarioResolver } from './resolvers/usuario.resolver.js';
import { ClienteServicios } from './servicios/cliente-servicios.service.js';

// Niveles de anidacion permitidos en una consulta. La mas profunda que usa
// esta API es panelEstudiante > postulaciones > oferta > empresa > campo (5).
export const PROFUNDIDAD_MAXIMA = 7;

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // Esquema "code-first": se genera en memoria a partir de los
      // decoradores (@ObjectType, @Field, @Query...), sin archivos .graphql.
      autoSchemaFile: true,
      sortSchema: true,
      path: '/graphql',
      // Permite que el explorador de GraphQL lea el esquema. Se puede apagar
      // con GRAPHQL_INTROSPECTION=false en un despliegue real.
      introspection: process.env.GRAPHQL_INTROSPECTION !== 'false',
      // Respuestas de error limpias: mensaje + codigo, sin detalles internos.
      includeStacktraceInErrorResponses: false,
      formatError: formatearError,
      validationRules: [limiteProfundidad(PROFUNDIDAD_MAXIMA)],
      // Cada peticion recibe la request HTTP (para reenviar la cookie de
      // sesion a los microservicios) y una cache propia.
      context: crearContexto,
    }),
  ],
  providers: [
    ClienteServicios,
    EstadoResolver,
    UsuarioResolver,
    OfertasResolver,
    DiplomadosResolver,
    InscripcionDiplomadoResolver,
    PanelEstudianteResolver,
  ],
})
export class GraphqlApiModule {}
