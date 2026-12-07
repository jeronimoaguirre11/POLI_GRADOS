import type { Server } from 'node:http';
import { Socket } from 'node:net';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { AppModule } from './app.module.js';
import { crearMiddlewareAuditoria } from './auditoria.js';
import { construirRutas, origenesPermitidos } from './rutas.js';

// Arma la aplicacion completa (GraphQL, CORS, auditoria y proxy REST) sin
// ponerla a escuchar. main.ts la arranca; las pruebas la crean en un puerto
// libre para probarla de punta a punta.
export async function crearApp() {
  // bodyParser: false es clave: el gateway no debe leer ni parsear el body
  // de las peticiones REST. Si lo hiciera, el stream original ya estaria
  // consumido cuando http-proxy-middleware intente reenviarlo, y se
  // romperian las subidas de archivos (imagen de oferta, hoja de vida) y
  // cualquier POST/PATCH con JSON.
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: process.env.NODE_ENV === 'test' ? false : undefined,
  });

  // GraphQL si necesita el body ya leido. Este parser aplica solo a /graphql.
  app.use('/graphql', express.json({ limit: '100kb' }));

  app.enableCors({
    origin: origenesPermitidos(),
    credentials: true,
    // Necesario para que el frontend pueda leer el nombre del archivo al
    // descargar la hoja de vida (ver empresas.controller.ts).
    exposedHeaders: ['Content-Disposition'],
  });

  // Antes del proxy: anota quien hizo cada accion y con que resultado.
  app.use(crearMiddlewareAuditoria());

  for (const { prefijo, destino } of construirRutas()) {
    app.use(
      prefijo,
      createProxyMiddleware({
        target: destino,
        changeOrigin: true,
        // Reenvia la IP del navegador (x-forwarded-for) para la auditoria.
        xfwd: true,
        // Al montar el middleware con app.use(prefijo, ...), Express le
        // quita el prefijo del path antes de que llegue aca. Se lo volvemos
        // a poner porque el microservicio de destino sigue esperando sus
        // rutas completas, con el prefijo incluido (p. ej. /auth/register).
        pathRewrite: (path) => `${prefijo}${path}`,
      }),
    );
  }

  const proxyNotificaciones = createProxyMiddleware({
    target: process.env.POSTULACIONES_SERVICE_URL,
    changeOrigin: true,
  });
  const http: Server = app.getHttpServer();
  http.on('upgrade', (req, socket, head) => {
    if (req.url === '/postulaciones/notificaciones' && socket instanceof Socket) {
      proxyNotificaciones.upgrade(req, socket, head);
    } else {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    }
  });

  return app;
}
