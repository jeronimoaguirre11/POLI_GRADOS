import assert from 'node:assert/strict';
import test from 'node:test';
import { DiplomadoService } from '../dist/modules/diplomados/diplomado.service.js';

const estudiante = { sub: 'estudiante-1', rol: 'ESTUDIANTE' };

// Prisma falso: $transaction ejecuta la funcion con el mismo objeto.
function prismaFalso({ otraActiva = null, cupos = 5, existente = null } = {}) {
  const llamadas = { decrementos: 0, incrementos: 0, creadas: [] };
  const prisma = {
    llamadas,
    inscripcion: {
      findFirst: async () => otraActiva,
      findUnique: async () => existente,
      create: async ({ data }) => (llamadas.creadas.push(data), { id: 'ins-1', ...data }),
      update: async ({ data }) => ({ ...existente, ...data }),
      findMany: async () => [],
    },
    diplomado: {
      create: async ({ data }) => ({ id: 'dip-1', ...data }),
      updateMany: async () => {
        if (cupos <= 0) return { count: 0 };
        llamadas.decrementos += 1;
        return { count: 1 };
      },
      update: async () => ((llamadas.incrementos += 1), {}),
      findUnique: async () => ({ id: 'dip-1' }),
    },
  };
  prisma.$transaction = async (fn) => fn(prisma);
  return prisma;
}

function servicio(opciones) {
  const prisma = prismaFalso(opciones);
  const service = new DiplomadoService(prisma);
  service.estaComprometidoEnPracticas = async () => false;
  service.estaComprometidoEnInvestigacion = async () => false;
  return { service, prisma };
}

test('al crear un diplomado los cupos disponibles empiezan iguales a los totales', async () => {
  const { service } = servicio();
  const creado = await service.crear(
    { sub: 'coord-1', rol: 'COORDINADOR' },
    { nombre: 'Riego', descripcion: 'x', fechaInicio: '2027-01-15', duracionHoras: 120, cuposTotales: 30 },
  );
  assert.equal(creado.cuposDisponibles, 30);
  assert.equal(creado.creadoPorId, 'coord-1');
});

test('solo un coordinador crea diplomados y solo un estudiante se inscribe', async () => {
  const { service } = servicio();
  await assert.rejects(service.crear(estudiante, {}), /Solo el coordinador/);
  await assert.rejects(
    service.inscribirse({ sub: 'c1', rol: 'COORDINADOR' }, 'dip-1'),
    /Solo las cuentas de estudiante/,
  );
});

test('inscribirse descuenta un cupo y crea la inscripcion', async () => {
  const { service, prisma } = servicio();
  const inscripcion = await service.inscribirse(estudiante, 'dip-1');
  assert.equal(inscripcion.estudianteId, 'estudiante-1');
  assert.equal(prisma.llamadas.decrementos, 1);
});

test('no se puede estar en dos diplomados a la vez', async () => {
  const { service } = servicio({ otraActiva: { id: 'otra' } });
  await assert.rejects(service.inscribirse(estudiante, 'dip-1'), /otro diplomado/);
});

test('no se puede inscribir quien ya esta en practicas o en investigacion', async () => {
  const practicas = servicio();
  practicas.service.estaComprometidoEnPracticas = async () => true;
  await assert.rejects(practicas.service.inscribirse(estudiante, 'dip-1'), /Practicas Profesionales/);

  const investigacion = servicio();
  investigacion.service.estaComprometidoEnInvestigacion = async () => true;
  await assert.rejects(investigacion.service.inscribirse(estudiante, 'dip-1'), /investigacion aprobada/);
});

test('sin cupos la inscripcion se rechaza', async () => {
  const { service } = servicio({ cupos: 0 });
  await assert.rejects(service.inscribirse(estudiante, 'dip-1'), /No hay cupos/);
});

test('una inscripcion cancelada se reactiva en vez de duplicarse', async () => {
  const { service, prisma } = servicio({ existente: { id: 'ins-1', estado: 'CANCELADO' } });
  const resultado = await service.inscribirse(estudiante, 'dip-1');
  assert.equal(resultado.estado, 'INSCRITO');
  assert.equal(prisma.llamadas.creadas.length, 0);
});

test('cancelar devuelve el cupo; sin inscripcion activa da 404', async () => {
  const activa = servicio({ existente: { id: 'ins-1', estado: 'INSCRITO' } });
  assert.deepEqual(await activa.service.cancelarInscripcion(estudiante, 'dip-1'), { cancelado: true });
  assert.equal(activa.prisma.llamadas.incrementos, 1);

  const cancelada = servicio({ existente: { id: 'ins-1', estado: 'CANCELADO' } });
  await assert.rejects(
    cancelada.service.cancelarInscripcion(estudiante, 'dip-1'),
    (error) => error.getStatus() === 404,
  );
});
