// Debe ser el primer import: carga las variables de .env en process.env
// antes de que el resto de modulos las lea.
import 'dotenv/config';
import { crearApp } from './app.js';

const app = await crearApp();
await app.listen(process.env.PORT ?? 3000);
