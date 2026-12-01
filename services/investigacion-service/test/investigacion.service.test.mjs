import assert from 'node:assert/strict';
import test from 'node:test';
import { InvestigacionService } from '../dist/modules/investigacion/investigacion.service.js';

const estudiante = { sub: 'estudiante-1', rol: 'ESTUDIANTE' };
const coordinador = { sub: 'coordinador-1', rol: 'COORDINADOR' };
const propuesta = { id: 'inv-1', estudianteId: 'estudiante-1', estado: 'PENDIENTE' };

function servicio(investigacion = propuesta, extra = {}) {
  return new InvestigacionService({
    investigacion: {
      findUnique: async () => investigacion,
      findFirst: async () => null,
      update: async ({ data }) => ({ ...investigacion, ...data }),
      create: async ({ data }) => ({ id: 'nueva', ...data }),
      ...extra,
    },
  });
}

test('la duena, el coordinador y el docente pueden ver una propuesta', async () => {
  const service = servicio();
  assert.equal((await service.obtenerPorId(estudiante, 'inv-1')).id, 'inv-1');
  assert.equal((await service.obtenerPorId(coordinador, 'inv-1')).id, 'inv-1');
  assert.equal((await service.obtenerPorId({ sub: 'd1', rol: 'DOCENTE' }, 'inv-1')).id, 'inv-1');
});

test('otro estudiante recibe 404, como si la propuesta no existiera', async () => {
  await assert.rejects(
    servicio().obtenerPorId({ sub: 'otro', rol: 'ESTUDIANTE' }, 'inv-1'),
    (error) => error.getStatus() === 404,
  );
  // Una empresa tampoco (ademas el controlador la rechaza con 403 por rol).
  await assert.rejects(
    servicio().obtenerPorId({ sub: 'e1', rol: 'EMPRESA' }, 'inv-1'),
    (error) => error.getStatus() === 404,
  );
});

test('no se puede tener dos propuestas vivas a la vez', async () => {
  const service = servicio(propuesta, { findFirst: async () => propuesta });
  await assert.rejects(
    service.crear(estudiante, { nombre: 'Otra', duracionMeses: 6 }),
    /pendiente o aprobada/,
  );
});

test('crear asigna la propuesta al estudiante del token', async () => {
  const creada = await servicio().crear(estudiante, { nombre: 'Suelos', duracionMeses: 6 });
  assert.equal(creada.estudianteId, 'estudiante-1');
});

test('solo la duena puede cancelar y solo si esta pendiente', async () => {
  await assert.rejects(
    servicio().cancelar({ sub: 'otro', rol: 'ESTUDIANTE' }, 'inv-1'),
    (error) => error.getStatus() === 404,
  );
  await assert.rejects(
    servicio({ ...propuesta, estado: 'APROBADA' }).cancelar(estudiante, 'inv-1'),
    /mientras este pendiente/,
  );
  assert.equal((await servicio().cancelar(estudiante, 'inv-1')).estado, 'CANCELADA');
});

test('no se aprueba si el estudiante ya esta en un diplomado o en practicas', async () => {
  const conDiplomado = servicio();
  conDiplomado.estaComprometidoEnDiplomado = async () => true;
  conDiplomado.estaComprometidoEnPracticas = async () => false;
  await assert.rejects(
    conDiplomado.evaluar(coordinador, 'inv-1', { estado: 'APROBADA' }),
    /inscrito en un diplomado/,
  );

  const enPracticas = servicio();
  enPracticas.estaComprometidoEnDiplomado = async () => false;
  enPracticas.estaComprometidoEnPracticas = async () => true;
  await assert.rejects(
    enPracticas.evaluar(coordinador, 'inv-1', { estado: 'APROBADA' }),
    /Practicas Profesionales/,
  );
});

test('rechazar no consulta otros servicios y una propuesta evaluada no se reevalua', async () => {
  const service = servicio();
  service.estaComprometidoEnDiplomado = async () => assert.fail('no debe consultarse');
  assert.equal((await service.evaluar(coordinador, 'inv-1', { estado: 'RECHAZADA' })).estado, 'RECHAZADA');

  await assert.rejects(
    servicio({ ...propuesta, estado: 'RECHAZADA' }).evaluar(coordinador, 'inv-1', { estado: 'APROBADA' }),
    /ya fue evaluada/,
  );
});

test('solo cuenta como comprometido con una investigacion APROBADA', async () => {
  let filtro;
  const service = servicio(propuesta, {
    findFirst: async ({ where }) => ((filtro = where), { id: 'inv-1' }),
  });
  assert.deepEqual(await service.obtenerCompromisoInterno('estudiante-1'), {
    comprometido: true,
    investigacionId: 'inv-1',
  });
  assert.equal(filtro.estado, 'APROBADA');
});
