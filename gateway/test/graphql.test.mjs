// Prueba de punta a punta del GraphQL del gateway: levanta la aplicacion real
// (crearApp) en un puerto libre y, en lugar de los 10 microservicios, un
// servidor HTTP falso que responde como ellos. Asi se prueba el esquema, los
// resolvers, el manejo de errores y la auditoria sin Docker ni base de datos.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'secreto-de-pruebas';
process.env.INTERNAL_API_KEY = 'clave-interna-de-pruebas';

const VARIABLES = [
  'AUTH_SERVICE_URL',
  'EMPRESAS_SERVICE_URL',
  'ESTUDIANTES_SERVICE_URL',
  'POSTULACIONES_SERVICE_URL',
  'COORDINADORES_SERVICE_URL',
  'DIPLOMADO_SERVICE_URL',
  'INVESTIGACION_SERVICE_URL',
  'DOCENTES_SERVICE_URL',
  'ADMINISTRACION_SERVICE_URL',
  'AUDITORIA_SERVICE_URL',
];
const PUERTO_CERRADO = 'http://127.0.0.1:9';

function firmar(datos) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(datos)}`;
  const firma = createHmac('sha256', process.env.JWT_SECRET).update(cuerpo).digest('base64url');
  return `${cuerpo}.${firma}`;
}
const cookieDe = (rol) =>
  `token=${firmar({ sub: `usuario-${rol}`, email: `${rol}@prueba.co`, rol, exp: Math.floor(Date.now() / 1000) + 600 })}`;

const OFERTAS = [
  { id: 'o1', empresaId: 'e1', titulo: 'Practicante de riego', estado: 'ABIERTA', ubicacion: 'Medellín', perfilBuscado: 'INGENIERO_AGROPECUARIO', modalidadContratacion: 'CONVENIO', empresa: { nombreEmpresa: 'AgroTest', sector: 'Agro' } },
  { id: 'o2', empresaId: 'e2', titulo: 'Auxiliar administrativo', estado: 'ABIERTA', ubicacion: 'Rionegro', perfilBuscado: 'ADMINISTRACION_EMPRESAS_AGROPECUARIAS', modalidadContratacion: 'CONTRATO_SENA', empresa: { nombreEmpresa: 'Campo SAS', sector: 'Servicios' } },
];
const DIPLOMADO = { id: 'd1', nombre: 'Diplomado en riego', descripcion: 'x', duracionHoras: 120, fechaInicio: '2027-01-15T00:00:00.000Z', cuposTotales: 30, cuposDisponibles: 29, estado: 'ACTIVO' };

// Registro de lo que recibio el servidor falso.
let llamadas = [];
let eventos = [];

function rolDeCookie(cookie = '') {
  const token = /token=([^;]+)/.exec(cookie)?.[1];
  if (!token) return undefined;
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).rol;
}

const falso = http.createServer((req, res) => {
  let cuerpo = '';
  req.on('data', (parte) => (cuerpo += parte));
  req.on('end', () => {
    const ruta = req.url;
    llamadas.push({ metodo: req.method, ruta, cookie: req.headers.cookie });
    const responder = (estado, datos) => {
      res.writeHead(estado, { 'content-type': 'application/json' });
      res.end(JSON.stringify(datos));
    };
    const rol = rolDeCookie(req.headers.cookie);

    if (req.method === 'POST' && ruta === '/internal/eventos') {
      assert.equal(req.headers['x-internal-key'], process.env.INTERNAL_API_KEY);
      eventos.push(JSON.parse(cuerpo));
      return responder(201, {});
    }
    if (ruta === '/health') return responder(200, { status: 'ok' });
    // Como los microservicios reales: sin cookie de sesion responden 401.
    if (!rol) return responder(401, { message: 'Token no proporcionado', error: 'Unauthorized', statusCode: 401 });

    const rutas = {
      'GET /auth/me': () => responder(200, { nombre: 'Persona', email: `${rol}@prueba.co`, rol }),
      'GET /ofertas': () => responder(200, OFERTAS),
      'GET /ofertas/o1': () => responder(200, OFERTAS[0]),
      'GET /estudiantes/perfil': () => responder(200, { codigo: '2026', programa: 'INGENIERO_AGROPECUARIO', semestre: 8 }),
      'GET /postulaciones/mias': () =>
        responder(200, [{ id: 'p1', ofertaId: 'o1', estado: 'SELECCIONADO', fecha: '2026-11-01T00:00:00.000Z', oferta: { titulo: 'Practicante de riego', empresa: OFERTAS[0].empresa } }]),
      'GET /diplomados/mias': () => responder(200, []),
      'GET /investigaciones/mias': () => responder(200, []),
      'GET /diplomados': () => responder(500, { message: 'detalle interno secreto: tabla Diplomado bloqueada' }),
      'GET /diplomados/d1': () => responder(200, DIPLOMADO),
      'POST /diplomados/d1/inscripciones': () =>
        responder(201, { id: 'ins-1', diplomadoId: 'd1', estudianteId: `usuario-${rol}`, estado: 'INSCRITO', fechaInscripcion: '2026-11-26T00:00:00.000Z' }),
      'POST /diplomados/lleno/inscripciones': () =>
        responder(409, { message: 'No hay cupos disponibles para este diplomado', error: 'Conflict', statusCode: 409 }),
      'DELETE /postulaciones/p1': () => responder(200, { eliminado: true }),
    };
    const manejador = rutas[`${req.method} ${ruta}`];
    return manejador ? manejador() : responder(404, { message: 'No encontrado', statusCode: 404 });
  });
});

let app;
let urlGraphql;
let baseFalso;

function usarServicioFalsoEnTodo() {
  for (const variable of VARIABLES) process.env[variable] = baseFalso;
}

async function graphql(query, { rol, cabeceras = {} } = {}) {
  const respuesta = await fetch(urlGraphql, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(rol && { cookie: cookieDe(rol) }), ...cabeceras },
    body: JSON.stringify({ query }),
  });
  return { estado: respuesta.status, ...(await respuesta.json()) };
}

// La auditoria se envia sin esperar respuesta: se da un momento para que llegue.
const esperarEventos = () => new Promise((resolver) => setTimeout(resolver, 150));

before(async () => {
  await new Promise((resolver) => falso.listen(0, '127.0.0.1', resolver));
  baseFalso = `http://127.0.0.1:${falso.address().port}`;
  usarServicioFalsoEnTodo();
  const { crearApp } = await import('../dist/app.js');
  app = await crearApp();
  await app.listen(0, '127.0.0.1');
  urlGraphql = `http://127.0.0.1:${app.getHttpServer().address().port}/graphql`;
});

after(async () => {
  await app?.close();
  falso.close();
});

beforeEach(() => {
  llamadas = [];
  eventos = [];
  usarServicioFalsoEnTodo();
});

test('ofertas filtra por texto (sin importar tildes) y por perfil', async () => {
  const porTexto = await graphql('{ ofertas(busqueda: "MEDELLIN") { id } }', { rol: 'ESTUDIANTE' });
  assert.deepEqual(porTexto.data.ofertas, [{ id: 'o1' }]);

  const porPerfil = await graphql(
    '{ ofertas(perfilBuscado: "ADMINISTRACION_EMPRESAS_AGROPECUARIAS") { titulo empresa { nombreEmpresa } } }',
    { rol: 'ESTUDIANTE' },
  );
  assert.deepEqual(porPerfil.data.ofertas, [{ titulo: 'Auxiliar administrativo', empresa: { nombreEmpresa: 'Campo SAS' } }]);
});

test('oferta(id) usa GET /ofertas/:id y devuelve null si no existe', async () => {
  const existe = await graphql('{ oferta(id: "o1") { titulo } }', { rol: 'ESTUDIANTE' });
  assert.equal(existe.data.oferta.titulo, 'Practicante de riego');
  assert.ok(llamadas.some((l) => l.ruta === '/ofertas/o1'));
  assert.ok(!llamadas.some((l) => l.ruta === '/ofertas'), 'ya no descarga la lista completa');

  const noExiste = await graphql('{ oferta(id: "nada") { titulo } }', { rol: 'ESTUDIANTE' });
  assert.equal(noExiste.data.oferta, null);
  assert.equal(noExiste.errors, undefined);
});

test('la cookie de sesion se reenvia al microservicio', async () => {
  await graphql('{ yo { rol } }', { rol: 'DOCENTE' });
  assert.equal(llamadas[0].ruta, '/auth/me');
  assert.match(llamadas[0].cookie, /^token=/);
});

test('sin sesion el error es UNAUTHENTICATED y no trae detalles internos', async () => {
  const { data, errors } = await graphql('{ yo { nombre } }');
  assert.equal(data, null);
  assert.equal(errors[0].message, 'Token no proporcionado');
  assert.deepEqual(errors[0].extensions, { code: 'UNAUTHENTICATED' });
});

test('un error 500 de un servicio no revela su mensaje interno', async () => {
  const { errors } = await graphql('{ diplomados { id } }', { rol: 'ESTUDIANTE' });
  assert.equal(errors[0].extensions.code, 'SERVICE_UNAVAILABLE');
  assert.doesNotMatch(errors[0].message, /secreto|tabla/);
});

test('panelEstudiante junta varios servicios y no repite llamadas', async () => {
  const { data, errors } = await graphql(
    '{ panelEstudiante { perfil { codigo } postulaciones { estado oferta { titulo } } inscripcionesDiplomado { id } modalidadActual } }',
    { rol: 'ESTUDIANTE' },
  );
  assert.equal(errors, undefined);
  assert.equal(data.panelEstudiante.perfil.codigo, '2026');
  assert.equal(data.panelEstudiante.postulaciones[0].oferta.titulo, 'Practicante de riego');
  assert.equal(data.panelEstudiante.modalidadActual, 'PRACTICAS');
  // postulaciones y modalidadActual necesitan /postulaciones/mias: una sola llamada.
  assert.equal(llamadas.filter((l) => l.ruta === '/postulaciones/mias').length, 1);
});

test('panelEstudiante solo llama a los servicios de los campos pedidos', async () => {
  await graphql('{ panelEstudiante { perfil { programa } } }', { rol: 'ESTUDIANTE' });
  const rutas = llamadas.map((l) => l.ruta);
  assert.deepEqual(rutas.sort(), ['/auth/me', '/estudiantes/perfil']);
});

test('panelEstudiante con otro rol responde FORBIDDEN', async () => {
  const { errors } = await graphql('{ panelEstudiante { modalidadActual } }', { rol: 'EMPRESA' });
  assert.equal(errors[0].extensions.code, 'FORBIDDEN');
});

test('si un servicio esta caido, el resto del panel igual responde', async () => {
  process.env.INVESTIGACION_SERVICE_URL = PUERTO_CERRADO;
  const { data, errors } = await graphql(
    '{ panelEstudiante { perfil { codigo } investigaciones { id } } }',
    { rol: 'ESTUDIANTE' },
  );
  assert.equal(data.panelEstudiante.perfil.codigo, '2026');
  assert.equal(data.panelEstudiante.investigaciones, null);
  assert.equal(errors.length, 1);
  assert.deepEqual(errors[0].path, ['panelEstudiante', 'investigaciones']);
  assert.equal(errors[0].extensions.code, 'SERVICE_UNAVAILABLE');
});

test('la mutacion de inscripcion funciona y queda en la auditoria con su resultado real', async () => {
  const { data, errors } = await graphql(
    'mutation { inscribirseDiplomado(diplomadoId: "d1") { id diplomado { nombre } } }',
    { rol: 'ESTUDIANTE' },
  );
  assert.equal(errors, undefined);
  assert.deepEqual(data.inscribirseDiplomado, { id: 'ins-1', diplomado: { nombre: 'Diplomado en riego' } });

  await esperarEventos();
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].accion, 'Inscribirse a diplomado');
  assert.equal(eventos[0].estado, 201);
  assert.equal(eventos[0].exito, true);
  assert.equal(eventos[0].usuarioId, 'usuario-ESTUDIANTE');
  assert.equal(eventos[0].rol, 'ESTUDIANTE');
});

test('una regla de negocio rota responde CONFLICT y se audita como fallida', async () => {
  const { errors } = await graphql('mutation { inscribirseDiplomado(diplomadoId: "lleno") { id } }', { rol: 'ESTUDIANTE' });
  assert.equal(errors[0].extensions.code, 'CONFLICT');
  assert.equal(errors[0].message, 'No hay cupos disponibles para este diplomado');

  await esperarEventos();
  assert.equal(eventos[0].estado, 409);
  assert.equal(eventos[0].exito, false);
});

test('las consultas de solo lectura ya no llenan la auditoria', async () => {
  await graphql('{ ofertas { id } }', { rol: 'ESTUDIANTE' });
  await graphql('{ noExiste }', { rol: 'ESTUDIANTE' });
  await esperarEventos();
  assert.deepEqual(eventos, []);
});

test('cancelarPostulacion devuelve un resultado simple', async () => {
  const { data } = await graphql('mutation { cancelarPostulacion(postulacionId: "p1") { ok mensaje } }', { rol: 'ESTUDIANTE' });
  assert.deepEqual(data.cancelarPostulacion, { ok: true, mensaje: 'Postulación retirada' });
});

test('estadoServicios no revela direcciones internas de un servicio caido', async () => {
  process.env.DOCENTES_SERVICE_URL = PUERTO_CERRADO;
  const { data } = await graphql('{ estadoServicios { nombre ok detalle } }');
  const docentes = data.estadoServicios.find((s) => s.nombre === 'docentes');
  assert.deepEqual(docentes, { nombre: 'docentes', ok: false, detalle: 'sin respuesta' });
  assert.equal(data.estadoServicios.filter((s) => s.ok).length, 9);
});

test('una peticion GET simple se bloquea como posible CSRF', async () => {
  const respuesta = await fetch(`${urlGraphql}?query=${encodeURIComponent('{ yo { nombre } }')}`, {
    headers: { cookie: cookieDe('ESTUDIANTE') },
  });
  assert.equal(respuesta.status, 400);
  assert.ok(!llamadas.some((l) => l.ruta === '/auth/me'));
});
