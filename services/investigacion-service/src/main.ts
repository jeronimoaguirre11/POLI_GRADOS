// Debe ser el primer import: carga las variables de .env (como DATABASE_URL,
// JWT_SECRET) en process.env antes de que cualquier otro modulo las lea.
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Lee la cookie "token" (la sesion) para que JwtAuthGuard pueda validarla.
  app.use(cookieParser());
  // Valida y limpia automaticamente el body de cada request contra los DTO.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3007);
}
await bootstrap();
