import assert from 'node:assert/strict';
import test from 'node:test';
import { EstudiantesService } from '../dist/modules/estudiantes/estudiantes.service.js';

const perfilCompleto = {
  id: 'est-1',
  usuarioId: 'usuario-1',
  codigo: '20261234',
  programa: 'INGENIERO_AGROPECUARIO',
  semestre: 8,
};

test('el perfil solo expone codigo, programa y semestre', async () => {
  const service = new EstudiantesService({
    estudiante: { findUnique: async () => perfilCompleto },
  });
  assert.deepEqual(await service.obtenerPerfil({ sub: 'usuario-1', rol: 'ESTUDIANTE' }), {
    codigo: '20261234',
    programa: 'INGENIERO_AGROPECUARIO',
    semestre: 8,
  });
});

test('otros roles no pueden ver ni editar un perfil de estudiante', async () => {
  const service = new EstudiantesService({ estudiante: { findUnique: async () => perfilCompleto } });
  await assert.rejects(service.obtenerPerfil({ sub: 'u', rol: 'EMPRESA' }), (e) => e.getStatus() === 403);
  await assert.rejects(service.actualizarPerfil({ sub: 'u', rol: 'DOCENTE' }, {}), (e) => e.getStatus() === 403);
});

test('un usuario sin perfil de estudiante recibe 404', async () => {
  const service = new EstudiantesService({ estudiante: { findUnique: async () => null } });
  await assert.rejects(
    service.obtenerPerfil({ sub: 'usuario-x', rol: 'ESTUDIANTE' }),
    (e) => e.getStatus() === 404,
  );
});

test('actualizarPerfil solo cambia los campos que llegan', async () => {
  let datos;
  const service = new EstudiantesService({
    estudiante: {
      findUnique: async () => perfilCompleto,
      update: async ({ data }) => ((datos = data), { ...perfilCompleto, ...data }),
    },
  });
  await service.actualizarPerfil({ sub: 'usuario-1', rol: 'ESTUDIANTE' }, { semestre: 9 });
  assert.deepEqual(datos, { semestre: 9 });
});

test('no se crean dos perfiles con el mismo codigo', async () => {
  const service = new EstudiantesService({ estudiante: { findUnique: async () => perfilCompleto } });
  await assert.rejects(
    service.crearPerfil({ usuarioId: 'u2', codigo: '20261234', programa: 'INGENIERO_AGROPECUARIO' }),
    (e) => e.getStatus() === 409,
  );
});
