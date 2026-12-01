import assert from 'node:assert/strict';
import test from 'node:test';
import axios, { AxiosError } from 'axios';
import { EmpresasService } from '../dist/modules/empresas/empresas.service.js';

const EMPRESA = { sub: 'usuario-empresa', rol: 'EMPRESA' };

const crearServicio = (empresaDuena = 'empresa-1') =>
  new EmpresasService({
    empresa: { findUnique: async () => ({ id: 'empresa-1' }) },
    oferta: {
      findUnique: async () => ({ id: 'oferta-1', empresaId: empresaDuena }),
    },
  });

const errorHttp = (status, data) =>
  new AxiosError('fallo', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    data,
  });

// Reemplaza axios solo durante la prueba; `patch` simula la respuesta de
// postulaciones-service.
const conPostulaciones = async (patch, prueba) => {
  process.env.INTERNAL_API_KEY = 'clave-interna-prueba';
  process.env.POSTULACIONES_SERVICE_URL = 'http://postulaciones';
  const { get, patch: patchOriginal } = axios;
  axios.get = async () => ({
    data: { id: 'postulacion-1', ofertaId: 'oferta-1' },
  });
  axios.patch = patch;
  try {
    await prueba();
  } finally {
    axios.get = get;
    axios.patch = patchOriginal;
  }
};

const seleccionar = (servicio = crearServicio()) =>
  servicio.actualizarPostulacion(EMPRESA, 'postulacion-1', {
    estado: 'SELECCIONADO',
  });

test('la empresa ve el motivo cuando postulaciones-service rechaza el cambio', async () => {
  const casos = [
    [400, ['El estado no es valido']],
    [404, 'Postulacion no encontrada'],
    [409, 'Este estudiante ya esta inscrito en un diplomado este semestre'],
    [503, 'No se pudo verificar el estado del estudiante'],
  ];

  for (const [status, message] of casos) {
    await conPostulaciones(
      async () => {
        throw errorHttp(status, { statusCode: status, message });
      },
      () =>
        assert.rejects(seleccionar(), (error) => {
          assert.equal(error.getStatus?.(), status);
          assert.deepEqual(error.getResponse().message, message);
          return true;
        }),
    );
  }
});

test('si el rechazo no trae mensaje, se usa uno claro', async () => {
  await conPostulaciones(
    async () => {
      throw errorHttp(409, '');
    },
    () =>
      assert.rejects(seleccionar(), (error) => {
        assert.equal(error.getStatus?.(), 409);
        assert.equal(
          error.getResponse().message,
          'No se pudo gestionar la postulacion',
        );
        return true;
      }),
  );
});

test('si postulaciones-service no responde, devuelve 503', async () => {
  await conPostulaciones(
    async () => {
      throw new AxiosError('connect ECONNREFUSED', 'ECONNREFUSED');
    },
    () =>
      assert.rejects(seleccionar(), (error) => {
        assert.equal(error.getStatus?.(), 503);
        assert.doesNotMatch(error.message, /ECONNREFUSED/);
        return true;
      }),
  );
});

test('tambien devuelve 503 si falla la consulta previa de la postulacion', async () => {
  let cambios = 0;
  await conPostulaciones(
    async () => {
      cambios += 1;
      return { data: {} };
    },
    async () => {
      // conPostulaciones restaura axios.get al terminar.
      axios.get = async () => {
        throw new AxiosError('connect ECONNREFUSED', 'ECONNREFUSED');
      };
      await assert.rejects(
        seleccionar(),
        (error) => error.getStatus?.() === 503,
      );
    },
  );
  assert.equal(cambios, 0);
});

test('un fallo interno entre servicios no se le muestra a la empresa', async () => {
  // Un 401 aqui es la clave interna mal configurada, no la sesion de la
  // empresa: no debe llegarle como si su sesion hubiera vencido.
  for (const status of [401, 500]) {
    const original = errorHttp(status, { message: 'detalle interno' });
    await conPostulaciones(
      async () => {
        throw original;
      },
      () => assert.rejects(seleccionar(), (error) => error === original),
    );
  }
});

test('al actualizar bien envia la clave interna y devuelve la postulacion', async () => {
  const llamadas = [];
  await conPostulaciones(
    async (...args) => {
      llamadas.push(args);
      return { data: { id: 'postulacion-1', estado: 'SELECCIONADO' } };
    },
    async () => {
      const resultado = await seleccionar();
      assert.equal(resultado.estado, 'SELECCIONADO');
    },
  );

  assert.equal(llamadas.length, 1);
  const [url, cuerpo, opciones] = llamadas[0];
  assert.equal(url, 'http://postulaciones/internal/postulacion-1');
  assert.deepEqual(cuerpo, { estado: 'SELECCIONADO' });
  assert.equal(opciones.headers['x-internal-key'], 'clave-interna-prueba');
});

test('no deja tocar postulaciones de la convocatoria de otra empresa', async () => {
  let llamadas = 0;
  await conPostulaciones(
    async () => {
      llamadas += 1;
      return { data: {} };
    },
    () =>
      assert.rejects(
        seleccionar(crearServicio('otra-empresa')),
        (error) => error.getStatus?.() === 404,
      ),
  );
  assert.equal(llamadas, 0);
});
