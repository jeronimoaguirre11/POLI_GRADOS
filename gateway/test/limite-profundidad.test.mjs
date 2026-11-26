import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSchema, parse, validate } from 'graphql';
import { limiteProfundidad } from '../dist/graphql/limite-profundidad.js';

// Un esquema con un tipo que se contiene a si mismo permite consultas tan
// profundas como se quiera: justo lo que la regla debe frenar.
const esquema = buildSchema(`
  type Persona { nombre: String amigos: [Persona] }
  type Query { yo: Persona }
`);

const errores = (consulta, maximo = 3) =>
  validate(esquema, parse(consulta), [limiteProfundidad(maximo)]).map((e) => e.message);

test('acepta consultas dentro del limite', () => {
  assert.deepEqual(errores('{ yo { amigos { nombre } } }'), []);
});

test('rechaza consultas que pasan el limite', () => {
  const [mensaje] = errores('{ yo { amigos { amigos { amigos { nombre } } } } }');
  assert.match(mensaje, /5 niveles y el maximo es 3/);
});

test('los fragmentos cuentan como si estuvieran escritos en su lugar', () => {
  const consulta = `
    fragment Profundo on Persona { amigos { amigos { amigos { nombre } } } }
    { yo { ...Profundo } }
  `;
  assert.equal(errores(consulta).length, 1);
});

test('la introspeccion del explorador de GraphQL no cuenta', () => {
  const consulta = '{ __schema { types { fields { type { ofType { ofType { name } } } } } } }';
  assert.deepEqual(errores(consulta), []);
});
