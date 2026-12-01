import assert from 'node:assert/strict';
import test from 'node:test';
import { construirRutas, origenesPermitidos } from '../dist/rutas.js';

const entornoCompleto = Object.fromEntries(
  [
    'AUTH', 'EMPRESAS', 'ESTUDIANTES', 'POSTULACIONES', 'COORDINADORES',
    'DOCENTES', 'ADMINISTRACION', 'AUDITORIA', 'DIPLOMADO', 'INVESTIGACION',
  ].map((nombre) => [`${nombre}_SERVICE_URL`, `http://${nombre.toLowerCase()}:1`]),
);

test('cada prefijo apunta a su microservicio y nunca se expone /internal', () => {
  const rutas = construirRutas(entornoCompleto);
  const destinoDe = (prefijo) => rutas.find((r) => r.prefijo === prefijo)?.destino;

  assert.equal(destinoDe('/auth'), 'http://auth:1');
  // /ofertas vive en empresas-service.
  assert.equal(destinoDe('/ofertas'), 'http://empresas:1');
  assert.equal(destinoDe('/investigaciones'), 'http://investigacion:1');
  assert.equal(rutas.some((r) => r.prefijo.startsWith('/internal')), false);
});

test('si falta una URL el gateway no arranca y dice cual', () => {
  const { DOCENTES_SERVICE_URL: _, ...incompleto } = entornoCompleto;
  assert.throws(() => construirRutas(incompleto), /DOCENTES_SERVICE_URL/);
});

test('CORS solo permite los frontends configurados', () => {
  assert.deepEqual(
    origenesPermitidos({ FRONTEND_AUTH_URL: 'http://localhost:5173', FRONTEND_DOCENTES_URL: 'http://localhost:5180' }),
    ['http://localhost:5173', 'http://localhost:5180'],
  );
});
