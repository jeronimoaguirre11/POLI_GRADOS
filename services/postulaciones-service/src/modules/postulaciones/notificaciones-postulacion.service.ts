import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WebSocket, WebSocketServer } from 'ws';
import type { JwtPayload } from '../../common/guards/jwt-auth.guard.js';

const RUTA = '/postulaciones/notificaciones';

interface Conexion {
  estudianteId: string;
  expiraEn: number;
  responde: boolean;
}

@Injectable()
export class NotificacionesPostulacionService implements OnModuleDestroy {
  private readonly servidor = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
  });
  private readonly conexiones = new Map<WebSocket, Conexion>();
  private detener?: () => void;

  constructor(private readonly jwt: JwtService) {}

  escuchar(
    http: Server,
    resolverEstudiante: (
      usuarioId: string,
      signal: AbortSignal,
    ) => Promise<string>,
  ) {
    const origenes = new Set([
      process.env.FRONTEND_ESTUDIANTES_URL ?? 'http://localhost:5175',
      process.env.FRONTEND_POSTULACIONES_URL ?? 'http://localhost:5176',
    ]);
    const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (req.url !== RUTA) {
        socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        return;
      }
      const destruir = () => socket.destroy();
      socket.on('error', destruir);
      const rechazar = (estado: string) => {
        socket.end(`HTTP/1.1 ${estado}\r\nConnection: close\r\n\r\n`);
      };
      if (!origenes.has(req.headers.origin ?? '')) {
        rechazar('403 Forbidden');
        return;
      }

      const token = req.headers.cookie?.match(/(?:^|;\s*)token=([^;]+)/)?.[1];
      let usuario: JwtPayload & { exp: number };
      try {
        if (!token) throw new Error();
        usuario = this.jwt.verify(token, { algorithms: ['HS256'] });
        if (typeof usuario.sub !== 'string' || !Number.isFinite(usuario.exp))
          throw new Error();
      } catch {
        rechazar('401 Unauthorized');
        return;
      }
      if (usuario.rol !== 'ESTUDIANTE') {
        rechazar('403 Forbidden');
        return;
      }

      void resolverEstudiante(usuario.sub, AbortSignal.timeout(5000))
        .then(
          (estudianteId) => {
            if (socket.destroyed) return;
            const expiraEn = usuario.exp * 1000;
            if (Date.now() >= expiraEn) {
              rechazar('401 Unauthorized');
              return;
            }
            this.servidor.handleUpgrade(req, socket, head, (ws) => {
              socket.off('error', destruir);
              const conexion = { estudianteId, expiraEn, responde: true };
              this.conexiones.set(ws, conexion);
              ws.on('pong', () => {
                conexion.responde = true;
              });
              ws.on('error', () => ws.terminate());
              ws.once('close', () => this.conexiones.delete(ws));
            });
          },
          () => rechazar('503 Service Unavailable'),
        )
        .catch(destruir);
    };

    http.on('upgrade', upgrade);
    const latido = setInterval(() => {
      for (const [ws, conexion] of this.conexiones) {
        if (Date.now() >= conexion.expiraEn) {
          ws.close(1008, 'Sesión expirada');
        } else if (!conexion.responde) {
          ws.terminate();
        } else if (ws.readyState === WebSocket.OPEN) {
          conexion.responde = false;
          ws.ping();
        }
      }
    }, 30_000);
    this.detener = () => {
      http.off('upgrade', upgrade);
      clearInterval(latido);
      for (const ws of this.conexiones.keys()) ws.terminate();
      this.servidor.close();
    };
  }

  publicar(estudianteId: string, postulacionId: string, estado: string) {
    const mensaje = JSON.stringify({
      tipo: 'postulacion.estado',
      postulacionId,
      estado,
    });
    for (const [ws, conexion] of this.conexiones) {
      if (
        conexion.estudianteId === estudianteId &&
        ws.readyState === WebSocket.OPEN &&
        Date.now() < conexion.expiraEn
      ) {
        ws.send(mensaje, (error) => {
          if (error) ws.terminate();
        });
      }
    }
  }

  onModuleDestroy() {
    this.detener?.();
  }
}
