import assert from 'node:assert/strict';
import test from 'node:test';
import { hoyEnColombia, validarFechasConvocatoria } from '../dist/common/fechas.js';
import { OfertasService } from '../dist/modules/ofertas/ofertas.service.js';
import { EmpresasService } from '../dist/modules/empresas/empresas.service.js';

const dia = (texto) => new Date(`${texto}T00:00:00.000Z`);

test('hoyEnColombia usa el dia de Colombia, no el de UTC', () => {
  // 11:30 pm del 15 en Colombia = 04:30 del 16 en UTC.
  assert.deepEqual(hoyEnColombia(new Date('2026-12-16T04:30:00Z')), dia('2026-12-15'));
  // 7:00 am del 16 en Colombia.
  assert.deepEqual(hoyEnColombia(new Date('2026-12-16T12:00:00Z')), dia('2026-12-16'));
  // Siempre devuelve medianoche UTC (el mismo formato con que se guardan).
  assert.equal(hoyEnColombia().getUTCHours(), 0);
});

test('validarFechasConvocatoria rechaza fechas en desorden', () => {
  assert.doesNotThrow(() =>
    validarFechasConvocatoria({
      fechaInicioConvocatoria: dia('2026-12-01'),
      fechaFinConvocatoria: dia('2026-12-15'),
      fechaInicioPractica: dia('2026-12-15'),
    }),
  );
  assert.throws(
    () =>
      validarFechasConvocatoria({
        fechaInicioConvocatoria: dia('2026-12-15'),
        fechaFinConvocatoria: dia('2026-12-01'),
        fechaInicioPractica: dia('2027-01-10'),
      }),
    /fin de la convocatoria no puede ser anterior/,
  );
  assert.throws(
    () =>
      validarFechasConvocatoria({
        fechaInicioConvocatoria: dia('2026-12-01'),
        fechaFinConvocatoria: dia('2026-12-15'),
        fechaInicioPractica: dia('2026-12-10'),
      }),
    /no puede empezar antes de que cierre/,
  );
});

test('el listado publico solo trae convocatorias abiertas y dentro de sus fechas', async () => {
  let consulta;
  const service = new OfertasService({
    oferta: { findMany: async (opciones) => ((consulta = opciones), []) },
  });

  await service.listarAbiertas();

  const hoy = hoyEnColombia();
  assert.equal(consulta.where.estado, 'ABIERTA');
  assert.deepEqual(consulta.where.fechaInicioConvocatoria, { lte: hoy });
  assert.deepEqual(consulta.where.fechaFinConvocatoria, { gte: hoy });
});

test('obtenerAbierta aplica la misma regla a una sola convocatoria', async () => {
  let consulta;
  const service = new OfertasService({
    oferta: { findFirst: async (opciones) => ((consulta = opciones), null) },
  });

  assert.equal(await service.obtenerAbierta('oferta-1'), null);
  assert.equal(consulta.where.id, 'oferta-1');
  assert.equal(consulta.where.estado, 'ABIERTA');
  assert.ok(consulta.where.fechaFinConvocatoria.gte instanceof Date);
  assert.deepEqual(consulta.include.empresa.select, { nombreEmpresa: true, sector: true });
});

test('crearOferta valida las fechas antes de guardar la imagen', async () => {
  const service = new EmpresasService({});
  let imagenGuardada = false;
  service.obtenerEmpresaDelUsuario = async () => ({ id: 'empresa-1' });
  service.guardarImagenOferta = async () => ((imagenGuardada = true), '/uploads/x.png');

  await assert.rejects(
    service.crearOferta(
      { sub: 'u1', rol: 'EMPRESA' },
      {
        fechaInicioConvocatoria: dia('2026-12-15'),
        fechaFinConvocatoria: dia('2026-12-01'),
        fechaInicioPractica: dia('2027-01-10'),
      },
      { mimetype: 'image/png' },
    ),
    /fin de la convocatoria/,
  );
  assert.equal(imagenGuardada, false);
});

test('actualizarOferta combina las fechas nuevas con las guardadas al validar', async () => {
  let actualizada = false;
  const service = new EmpresasService({
    oferta: { update: async () => ((actualizada = true), {}) },
  });
  service.obtenerEmpresaDelUsuario = async () => ({ id: 'empresa-1' });
  service.obtenerOfertaPropia = async () => ({
    fechaInicioConvocatoria: dia('2026-12-01'),
    fechaFinConvocatoria: dia('2026-12-15'),
    fechaInicioPractica: dia('2027-01-10'),
  });

  // Solo cambia el fin, pero lo deja despues del inicio de la practica.
  await assert.rejects(
    service.actualizarOferta({ sub: 'u1', rol: 'EMPRESA' }, 'oferta-1', {
      fechaFinConvocatoria: dia('2027-02-01'),
    }),
    /no puede empezar antes de que cierre/,
  );
  assert.equal(actualizada, false);

  // Un cambio que respeta el orden si se guarda.
  await service.actualizarOferta({ sub: 'u1', rol: 'EMPRESA' }, 'oferta-1', {
    fechaFinConvocatoria: dia('2026-12-20'),
  });
  assert.equal(actualizada, true);
});
