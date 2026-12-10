import { Controller, Get, Param, Res, Req } from '@nestjs/common';
import { flashToastError } from 'src/common/utils/toast.util';
import { CertificatesService } from './certificates.service';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Request, Response } from 'express';

@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Roles('user')
  @Get(':courseId/preview')
  async preview(
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    if (!req.user) {
      return res.redirect('/login');
    }

    try {
      const html = await this.certificatesService.getPreviewHtml(
        courseId,
        req.user.id,
      );
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.type('html').send(html);
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error && 'status' in error
          ? Number((error as { status?: unknown }).status) || 500
          : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Certificate preview is not available.';
      const fallbackHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f8fafc; color: #475569; }
            .box { text-align: center; max-width: 440px; padding: 32px 24px; background: white; border-radius: 16px; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.05); }
            .icon { font-size: 36px; margin-bottom: 12px; }
            h3 { margin: 0 0 8px 0; color: #1e293b; font-size: 18px; font-weight: 600; }
            p { font-size: 14px; line-height: 1.5; color: #64748b; margin: 0; }
          </style>
        </head>
        <body>
          <div class="box">
            <div class="icon">🔒</div>
            <h3>Certificate Preview</h3>
            <p>${message}</p>
          </div>
        </body>
        </html>
      `;
      return res.status(status).type('html').send(fallbackHtml);
    }
  }

  @Roles('user')
  @Get(':courseId/download')
  async download(
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    if (!req.user) {
      return res.redirect('/login');
    }

    try {
      const html = await this.certificatesService.getPreviewHtml(
        courseId,
        req.user.id,
      );
      const pdf = await this.certificatesService.renderCertificatePdf(html);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="certificate-${courseId}.pdf"`,
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', pdf.length);
      return res.end(pdf);
    } catch (error: unknown) {
      console.error(
        '[CertificatesController] Error rendering certificate download:',
        error,
      );
      const status =
        typeof error === 'object' && error && 'status' in error
          ? Number((error as { status?: unknown }).status) || 500
          : 500;
      const message =
        error instanceof Error
          ? error.message
          : 'Certificate download is not available.';
      return res.status(status).type('text').send(message);
    }
  }

  @Roles('user')
  @Get(':courseId')
  async generate(
    @Param('courseId') courseId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    if (!req.user) {
      return res.redirect('/login');
    }

    try {
      const certificate = await this.certificatesService.generateCertificate(
        courseId,
        req.user.id,
      );

      // Route ini sebelumnya me-render view 'user/certificates/detail' yang TIDAK
      // ADA di repo, jadi tombol "Download Certificate" di shell selalu berakhir
      // 500. generateCertificate() sudah mengunggah PDF-nya ke Cloudinary dan
      // mengembalikan URL publiknya, jadi yang benar adalah mengantar user ke
      // berkas itu — bukan ke halaman perantara yang isinya cuma satu tautan.
      if (!certificate?.certificate) {
        flashToastError(
          req,
          'Certificate not ready',
          'The file has not been generated yet. Please try again in a moment.',
        );
        return res.redirect('/users/profile?tab=certificate');
      }

      return res.redirect(certificate.certificate);
    } catch (error: unknown) {
      console.error(
        'Gagal membuat sertifikat:',
        error instanceof Error ? error.message : error,
      );
      req.flash(
        'error',
        (error instanceof Error ? error.message : null) ||
          'Sertifikat gagal dibuat. Hubungi admin bila berlanjut.',
      );
      return res.redirect('/users/profile?tab=certificate');
    }
  }
}
