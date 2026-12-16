import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PostulacionesController } from './postulaciones.controller.js';
import { InternalController } from './internal.controller.js';
import { PostulacionesService } from './postulaciones.service.js';
import { NotificacionesPostulacionService } from './notificaciones-postulacion.service.js';

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET,
    }),
  ],
  controllers: [PostulacionesController, InternalController],
  providers: [PostulacionesService, NotificacionesPostulacionService],
})
export class PostulacionesModule {}
