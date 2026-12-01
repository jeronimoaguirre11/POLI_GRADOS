import assert from 'node:assert/strict';
import test from 'node:test';
import { coincideFirma } from '../dist/common/tipo-archivo.js';
import { hoyEnColombia } from '../dist/common/fechas.js';
import { PostulacionesService } from '../dist/modules/postulaciones/postulaciones.service.js';

const estudiante = { sub: 'usuario-1', rol: 'ESTUDIANTE' };
const PDF = Buffer.from('%PDF-1.4\n...');

function diaRelativo(dias) {
  const fecha = hoyEnColombia();
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString();
}

function servicioCon(oferta) {
  const service = new PostulacionesService({
    postulacion: {
      create: async () => ({ id: 'p1', ofertaId: 'o1', estado: 'PENDIENTE', fecha: new Date(), updatedAt: new Date() }),
    },
  });
  service.obtenerEstudianteDelUsuario = async () => ({ id: 'estudiante-1' });
  service.obtenerOfertaParaValidar = async () => oferta;
  service.guardarHojaVida = async () => '/uploads/hojas-vida/x.pdf';
  return service;
}

test('coincideFirma reconoce PDF, DOC y DOCX por sus primeros bytes', () => {
  assert.equal(coincideFirma(PDF, 'pdf'), true);
  assert.equal(coincideFirma(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]), 'doc'), true);
  assert.equal(coincideFirma(Buffer.from('PK\u0003\u0004resto'), 'docx'), true);
  assert.equal(coincideFirma(Buffer.from('MZ ejecutable'), 'pdf'), false);
  assert.equal(coincideFirma(Buffer.from('%P'), 'pdf'), false);
  assert.equal(coincideFirma(undefined, 'pdf'), false);
});

test('una hoja de vida con mimetype de PDF pero contenido falso se rechaza', async () => {
  const service = new PostulacionesService({});
  await assert.rejects(
    service.guardarHojaVida({
      mimetype: 'application/pdf',
      size: 20,
      buffer: Buffer.from('esto no es un pdf'),
    }),
    /no es un PDF o Word valido/,
  );
});

test('no se puede postular a una convocatoria vencida', async () => {
  const service = servicioCon({
    id: 'o1',
    estado: 'ABIERTA',
    fechaInicioConvocatoria: diaRelativo(-10),
    fechaFinConvocatoria: diaRelativo(-1),
  });
  await assert.rejects(service.postularse(estudiante, 'o1', {}), /ya cerro/);
});

test('no se puede postular antes de que abra la convocatoria', async () => {
  const service = servicioCon({
    id: 'o1',
    estado: 'ABIERTA',
    fechaInicioConvocatoria: diaRelativo(1),
    fechaFinConvocatoria: diaRelativo(10),
  });
  await assert.rejects(service.postularse(estudiante, 'o1', {}), /todavia no esta abierta/);
});

test('el ultimo dia de la convocatoria todavia se puede postular', async () => {
  const service = servicioCon({
    id: 'o1',
    estado: 'ABIERTA',
    fechaInicioConvocatoria: diaRelativo(-5),
    fechaFinConvocatoria: diaRelativo(0),
  });
  const resultado = await service.postularse(estudiante, 'o1', {});
  assert.equal(resultado.estado, 'PENDIENTE');
});

test('una convocatoria cerrada por la empresa se rechaza aunque este en fechas', async () => {
  const service = servicioCon({
    id: 'o1',
    estado: 'CERRADA',
    fechaInicioConvocatoria: diaRelativo(-5),
    fechaFinConvocatoria: diaRelativo(5),
  });
  await assert.rejects(service.postularse(estudiante, 'o1', {}), /ya no esta abierta/);
});

test('si no se puede verificar al estudiante, no se le selecciona', async () => {
  let actualizado = false;
  const service = new PostulacionesService({
    postulacion: {
      findUnique: async () => ({ estudianteId: 'estudiante-1' }),
      update: async () => ((actualizado = true), {}),
    },
  });
  // Simula estudiantes-service caido: antes esto devolvia null y la
  // seleccion seguia sin revisar diplomado ni investigacion.
  process.env.ESTUDIANTES_SERVICE_URL = 'http://127.0.0.1:9';

  await assert.rejects(
    service.actualizarInterna('p1', { estado: 'SELECCIONADO' }),
    /No se pudo verificar el estado del estudiante/,
  );
  assert.equal(actualizado, false);
});

test('seleccionar a un estudiante con diplomado activo se rechaza', async () => {
  let actualizado = false;
  const service = new PostulacionesService({
    postulacion: {
      findUnique: async () => ({ estudianteId: 'estudiante-1' }),
      update: async () => ((actualizado = true), {}),
    },
  });
  service.obtenerUsuarioIdDeEstudiante = async () => 'usuario-1';
  service.estaComprometidoEnDiplomado = async () => true;
  service.estaComprometidoEnInvestigacion = async () => false;

  await assert.rejects(
    service.actualizarInterna('p1', { estado: 'SELECCIONADO' }),
    /inscrito en un diplomado/,
  );
  assert.equal(actualizado, false);
});
