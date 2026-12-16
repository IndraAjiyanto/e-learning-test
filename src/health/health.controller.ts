import { Controller, Get, HttpCode, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Response } from 'express';

/**
 * Dipakai healthcheck Docker & nginx: 200 kalau proses hidup dan DB menjawab,
 * 503 kalau DB tidak bisa dihubungi (container ditandai unhealthy).
 * Sengaja ringan: tanpa sesi, tanpa render view.
 */
@ApiExcludeController()
@Controller('healthz')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @HttpCode(200)
  async check(@Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await this.dataSource.query('SELECT 1');
      return res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
    } catch {
      return res.status(503).json({ status: 'db_unavailable' });
    }
  }
}
