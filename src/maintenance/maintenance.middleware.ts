import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { MaintenanceService } from './maintenance.service';

@Injectable()
export class MaintenanceMiddleware implements NestMiddleware {
  constructor(private readonly maintenanceService: MaintenanceService) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const path = req.path || '';

    if (
      path.startsWith('/public') ||
      path.startsWith('/asset') ||
      path.startsWith('/uploads') ||
      path.startsWith('/api') ||
      path === '/favicon.ico' ||
      /\.(css|js|png|jpe?g|gif|svg|ico|woff2?|ttf|map)$/i.test(path)
    ) {
      return next();
    }

    const user = req.user as { role?: string } | undefined;
    const role = user?.role;

    if (role !== 'super_admin') {
      try {
        const cookies = req.cookies as { lang?: string } | undefined;
        const locals = res.locals as { lang?: string } | undefined;
        const lang = cookies?.lang || locals?.lang || 'en';
        const notice = await this.maintenanceService.getActiveNotice(lang);
        if (notice) {
          res.locals.maintenanceBanner = notice;
        }
      } catch (error) {
        console.error('Maintenance middleware error:', error);
      }
    }

    next();
  }
}
