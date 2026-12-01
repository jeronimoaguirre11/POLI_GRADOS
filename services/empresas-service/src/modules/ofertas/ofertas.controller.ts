import {
  Controller,
  Get,
  NotFoundException,
  Param,
  UseGuards,
} from '@nestjs/common';
import { OfertasService } from './ofertas.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';

@Controller('ofertas')
@UseGuards(JwtAuthGuard)
export class OfertasController {
  constructor(private readonly ofertasService: OfertasService) {}

  @Get()
  async listarAbiertas() {
    return this.ofertasService.listarAbiertas();
  }

  // Detalle de una convocatoria abierta y vigente. Lo usa la consulta
  // GraphQL `oferta(id)`, que antes descargaba la lista completa para
  // quedarse con una sola.
  @Get(':id')
  async obtenerAbierta(@Param('id') id: string) {
    const oferta = await this.ofertasService.obtenerAbierta(id);
    if (!oferta) {
      throw new NotFoundException('Convocatoria no encontrada');
    }
    return oferta;
  }
}
