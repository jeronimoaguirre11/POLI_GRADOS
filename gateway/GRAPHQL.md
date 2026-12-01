# API GraphQL de POLI-GRADOS

El gateway expone, además del proxy REST, una API GraphQL en **`http://localhost:3000/graphql`**.

## Qué es y por qué está aquí

En REST hay una URL por recurso (`/auth/me`, `/postulaciones/mias`, `/diplomados/mias`…) y cada una devuelve lo que el servidor decida. Con GraphQL hay **una sola URL** y el cliente escribe **qué campos quiere**. El gateway se encarga de pedir los datos a cada microservicio y juntarlos.

Por ejemplo, el portal del estudiante necesita su perfil, sus postulaciones, su diplomado y sus investigaciones. Por REST son **4 peticiones a 4 microservicios**; por GraphQL es **una**:

```graphql
{
  panelEstudiante {
    perfil { codigo programa semestre }
    postulaciones { estado oferta { titulo empresa { nombreEmpresa } } }
    inscripcionesDiplomado { diplomado { nombre fechaInicio } }
    investigaciones { nombre estado }
    modalidadActual
  }
}
```

El gateway solo llama a los servicios de los campos que se pidieron. Si se pide solo `perfil`, no se consulta a diplomado ni a investigación.

## Cómo está hecho

```
gateway/src/graphql/
├─ graphql-api.module.ts         configuración (Apollo, errores, límite de profundidad)
├─ contexto.ts                   lo que recibe cada resolver: la petición HTTP y una caché
├─ errores.ts                    códigos de error y limpieza de las respuestas
├─ limite-profundidad.ts         rechaza consultas demasiado anidadas
├─ servicios/
│  └─ cliente-servicios.service.ts  único punto que llama a los microservicios
├─ modelos/                      tipos del esquema (@ObjectType)
└─ resolvers/                    consultas y mutaciones (@Query, @Mutation)
```

- **Esquema "code-first"**: el esquema se genera a partir de las clases TypeScript con decoradores (`@ObjectType`, `@Field`). No hay archivos `.graphql`.
- **Sin lógica de negocio duplicada**: los resolvers usan las **mismas rutas REST públicas** que los frontends y reenvían la cookie de sesión. Cada microservicio sigue validando el token, el rol y sus reglas (cupos, una sola modalidad por semestre, etc.).
- **Caché por petición**: si dos campos necesitan el mismo dato (por ejemplo `postulaciones` y `modalidadActual`), el microservicio se llama una sola vez.
- **Resultados parciales**: si un microservicio está caído, solo su campo sale en `null` (con su error) y el resto de la respuesta llega normal.
- **Auditoría**: las consultas de solo lectura no se auditan. Cada mutación se registra en auditoría con la acción y el resultado reales (por ejemplo, "Inscribirse a diplomado", 201 o 409).

## Operaciones disponibles

| Tipo | Operación | Requiere | Qué hace |
| --- | --- | --- | --- |
| Query | `estadoServicios` | — | Salud de los 10 microservicios en una sola consulta |
| Query | `yo` | sesión | Nombre, correo y rol del usuario (como `GET /auth/me`) |
| Query | `ofertas(busqueda, perfilBuscado, modalidadContratacion)` | sesión | Convocatorias abiertas y vigentes, con filtros opcionales |
| Query | `oferta(id)` | sesión | Una convocatoria (`null` si no existe o ya cerró) |
| Query | `diplomados` / `diplomado(id)` | sesión | Diplomados activos |
| Query | `panelEstudiante` | estudiante | Perfil, postulaciones, diplomado, investigaciones y modalidad actual |
| Mutation | `inscribirseDiplomado(diplomadoId)` | estudiante | Inscribe en un diplomado |
| Mutation | `cancelarInscripcionDiplomado(diplomadoId)` | estudiante | Cancela la inscripción |
| Mutation | `cancelarPostulacion(postulacionId)` | estudiante | Retira una postulación (no si ya fue seleccionado) |

El esquema completo, con la descripción de cada campo, se ve en el explorador (introspección).

## Cómo probarlo

### Desde el navegador (con sesión)

1. Inicia sesión en `http://localhost:5173`.
2. En la consola del navegador (F12), estando en cualquier frontend:

```js
const r = await fetch('http://localhost:3000/graphql', {
  method: 'POST',
  credentials: 'include',            // envía la cookie de sesión
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: '{ yo { nombre rol } }' }),
});
console.log(await r.json());
```

### Con curl

```bash
# 1. Iniciar sesión y guardar la cookie
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"admin@elpoli.edu.co","password":"Admin12345"}' \
  http://localhost:3000/auth/login

# 2. Consultar
curl -b cookies.txt -H 'Content-Type: application/json' \
  -d '{"query":"{ yo { nombre rol } estadoServicios { nombre ok } }"}' \
  http://localhost:3000/graphql
```

`Content-Type: application/json` es obligatorio. Apollo bloquea las peticiones "simples" (sin ese encabezado) como protección contra CSRF.

### Ejemplos

```graphql
# Buscar convocatorias en Medellín (no importan las tildes ni las mayúsculas)
{ ofertas(busqueda: "medellin") { id titulo ubicacion fechaFinConvocatoria empresa { nombreEmpresa } } }

# Inscribirse a un diplomado y ver los cupos que quedan
mutation { inscribirseDiplomado(diplomadoId: "ID-DEL-DIPLOMADO") { id diplomado { nombre cuposDisponibles } } }
```

## Errores

GraphQL responde casi siempre HTTP 200. Los errores llegan en `errors`, con un código en `extensions.code`:

| Código | Cuándo | Equivale en REST |
| --- | --- | --- |
| `UNAUTHENTICATED` | no hay sesión o venció | 401 |
| `FORBIDDEN` | el rol no puede hacer eso | 403 |
| `NOT_FOUND` | no existe | 404 |
| `BAD_USER_INPUT` | datos inválidos | 400 |
| `CONFLICT` | rompe una regla del negocio (sin cupos, ya inscrito…) | 409 |
| `SERVICE_UNAVAILABLE` | el microservicio no responde o falló | 5xx |
| `GRAPHQL_VALIDATION_FAILED` | la consulta está mal escrita o es demasiado profunda | — |

```json
{ "errors": [{ "message": "No hay cupos disponibles para este diplomado",
               "path": ["inscribirseDiplomado"], "extensions": { "code": "CONFLICT" } }],
  "data": null }
```

Las respuestas de error no incluyen detalles internos: ni el stacktrace, ni el objeto de error de NestJS, ni direcciones de red, ni el mensaje de un error 500.

## Seguridad

- **Sesión**: la misma cookie `httpOnly` del resto de la plataforma; cada microservicio la valida.
- **CSRF**: Apollo rechaza peticiones sin `Content-Type: application/json` (o sin el encabezado `apollo-require-preflight`). CORS solo admite los frontends configurados.
- **Profundidad máxima**: 7 niveles (`PROFUNDIDAD_MAXIMA` en `graphql-api.module.ts`). Una consulta más anidada se rechaza antes de ejecutarse.
- **Introspección**: activa para el explorador y la demo. En un despliegue real se apaga con `GRAPHQL_INTROSPECTION=false`.

## Cómo agregar una consulta nueva

1. Si el dato es nuevo, crea su tipo en `modelos/` con `@ObjectType()` y un `@Field()` por campo.
2. En un resolver de `resolvers/`, agrega un método con `@Query(() => Tipo)` que llame a `this.servicios.pedir(contexto, 'servicio', '/ruta-rest')`.
3. Si es un resolver nuevo, regístralo en `providers` de `graphql-api.module.ts`.
4. Agrega una prueba en `gateway/test/graphql.test.mjs`: el servidor falso del inicio del archivo responde como los microservicios.
