import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { multerConfigMemoryOnly } from 'src/common/config/multer.config';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ValidateImage } from 'src/common/decorators/validate-image.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import {
  extractPaymentErrorMessage,
  extractUploadedImageUrl,
  resolveAdminPaymentReturnUrl,
} from './mappers/payment.mapper';
import { PaymentsService } from './payments.service';
import { ManualPaymentSubmissionResult } from './payments.types';

const PAYMENT_PROOF_IMAGE_OPTIONS = {
  maxSize: 5 * 1024 * 1024,
  allowedTypes: ['image/jpeg', 'image/jpg', 'image/png'],
  folder: 'payment',
};

@UseGuards(AuthenticatedGuard)
@Controller('payment')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  private respondManualPaymentSubmission(
    req: Request,
    res: Response,
    result: ManualPaymentSubmissionResult,
  ) {
    if (result.ok) {
      flashToast(
        req,
        'Proof submitted',
        'Your payment proof is being reviewed by the admin.',
      );
      return res.redirect(result.redirectUrl);
    }

    switch (result.reason) {
      case 'method_inactive':
        flashToastError(
          req,
          'Method inactive',
          'Manual payment is currently disabled.',
        );
        break;
      case 'invalid_phone':
        flashToastError(
          req,
          'Validasi Gagal',
          'Nomor WhatsApp tidak valid. Gunakan format diawali 08, 628, atau +628 dengan panjang minimal 10 digit.',
        );
        break;
      case 'duplicate_payment':
        flashToastError(
          req,
          'Proof not submitted',
          'You already have an active payment for this program.',
        );
        break;
      case 'invalid_payment_data':
        flashToastError(
          req,
          'Proof not submitted',
          'Payment data is incomplete or invalid.',
        );
        break;
      default:
        flashToastError(
          req,
          'Proof not submitted',
          result.message || 'Please try again in a moment.',
        );
        break;
    }

    return res.redirect(result.redirectUrl);
  }

  // ======================== XENDIT REDIRECT PAGES ========================

  @Roles('user')
  @Get('success/:orderId')
  async paymentSuccess(
    @Param('orderId') orderId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const result =
        await this.paymentsService.resolvePaymentSuccessPage(orderId);

      if (result.action === 'redirect_installment') {
        return res.redirect(result.redirectUrl);
      }

      if (result.action === 'not_found') {
        req.flash('error', 'Order tidak ditemukan.');
        return res.redirect(result.redirectUrl);
      }

      return res.render('payments/index', {
        ...result.viewData,
        user: req.user,
        success: req.flash('success'),
        error: req.flash('error'),
      });
    } catch {
      req.flash('error', 'Terjadi kesalahan.');
      return res.redirect('/');
    }
  }

  @Roles('user')
  @Get('failed/:orderId')
  async paymentFailed(
    @Param('orderId') orderId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const viewData =
        await this.paymentsService.getPaymentFailedViewData(orderId);
      return res.render('payments/failed', {
        ...viewData,
        user: req.user,
        success: req.flash('success'),
        error: req.flash('error'),
      });
    } catch {
      req.flash('error', 'Terjadi kesalahan.');
      return res.redirect('/');
    }
  }

  @Roles('user')
  @Post(':userId/:courseId')
  async create(
    @Param('userId') userId: string,
    @Param('courseId') courseId: string,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const result = await this.paymentsService.initiateDirectXenditPayment(
        userId,
        courseId,
        body || {},
      );

      if (result.status === 'approved') {
        flashToast(
          req,
          'Registration complete',
          'Your place is confirmed - the program is open in My Learning.',
        );
        return res.redirect(result.redirectUrl);
      }

      if (result.status === 'missing_invoice_url') {
        flashToastError(
          req,
          'Payment unavailable',
          'Invoice belum siap. Silakan coba lagi beberapa saat.',
        );
        return res.redirect(result.redirectUrl);
      }

      return res.redirect(result.redirectUrl);
    } catch (error: unknown) {
      req.flash(
        'error',
        extractPaymentErrorMessage(error, 'Payment initiation failed'),
      );
      return res.redirect(`/payment/detail/${courseId}`);
    }
  }

  // ======================== MANUAL PAYMENT (BANK TRANSFER) ========================
  // PENTING: rute literal '/manual' dan 'manual/reupload/:paymentId' WAJIB berada
  // sebelum rute param ':userId/:courseId/:installmentsId' agar tidak tertelan
  // sebagai parameter dinamis oleh Express.

  @Roles('user')
  @Post(':userId/:courseId/manual')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(PAYMENT_PROOF_IMAGE_OPTIONS)
  async createManualFullPayment(
    @Param('userId') userId: string,
    @Param('courseId') courseId: string,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.submitManualFullPayment({
      userId,
      courseId,
      body: body || {},
      uploadedFile: extractUploadedImageUrl(req.body),
    });
    return this.respondManualPaymentSubmission(req, res, result);
  }

  @Roles('user')
  @Post('manual/reupload/:paymentId')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(PAYMENT_PROOF_IMAGE_OPTIONS)
  async reuploadManualProof(
    @Param('paymentId') paymentId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.submitManualProofReupload({
      userId: req.user!.id,
      paymentId,
      uploadedFile: extractUploadedImageUrl(req.body),
    });

    if (result.ok) {
      flashToast(
        req,
        'Proof submitted',
        'Your payment proof is being reviewed by the admin.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.reason === 'method_inactive') {
      flashToastError(
        req,
        'Method inactive',
        'Manual payment is currently disabled.',
      );
      return res.redirect(result.redirectUrl);
    }

    flashToastError(
      req,
      'Proof not submitted',
      result.message || 'Please try again in a moment.',
    );
    return res.redirect(result.redirectUrl);
  }

  @Roles('user')
  @Post(':userId/:courseId/:installmentsId')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(PAYMENT_PROOF_IMAGE_OPTIONS)
  async createInstallmentPayment(
    @Param('installmentsId') installmentsId: string,
    @Param('userId') userId: string,
    @Param('courseId') courseId: string,
    @Body() createPaymentDto: CreatePaymentDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.submitManualDownPayment({
      userId,
      courseId,
      installmentsId,
      body: (req.body || {}) as Record<string, unknown>,
      createPaymentDto,
      uploadedFile: extractUploadedImageUrl(req.body),
    });
    return this.respondManualPaymentSubmission(req, res, result);
  }

  @Roles('user')
  @Post('manual/installment/:paymentId/:month')
  @UseInterceptors(
    FileInterceptor('file', multerConfigMemoryOnly),
    ValidateImageInterceptor,
  )
  @ValidateImage(PAYMENT_PROOF_IMAGE_OPTIONS)
  async createManualInstallmentMonthPayment(
    @Param('paymentId') paymentId: string,
    @Param('month') month: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.submitManualInstallmentMonthProof(
      {
        userId: req.user!.id,
        paymentId,
        month,
        body: (req.body || {}) as Record<string, unknown>,
        uploadedFile: extractUploadedImageUrl(req.body),
      },
    );

    if (result.ok) {
      flashToast(
        req,
        'Proof submitted',
        'Your installment payment proof is being reviewed by the admin.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.reason === 'method_inactive') {
      flashToastError(
        req,
        'Method inactive',
        'Manual payment is currently disabled.',
      );
      return res.redirect(result.redirectUrl);
    }

    flashToastError(
      req,
      'Proof not submitted',
      result.message || 'Please try again in a moment.',
    );
    return res.redirect(result.redirectUrl);
  }

  @Roles('super_admin')
  @Patch('installment/:proses/:id')
  async updateManualInstallmentPayment(
    @Param('proses') proses: string,
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.reviewManualInstallmentPayment(
      id,
      proses,
    );

    if (result.ok) {
      flashToast(
        req,
        result.approved ? 'Cicilan Disetujui' : 'Cicilan Ditolak',
        `Cicilan bulan ${result.month} telah ${result.approved ? 'disetujui' : 'ditolak'}.`,
      );
      return res.redirect(result.redirectUrl);
    }

    switch (result.reason) {
      case 'not_found':
        flashToastError(
          req,
          'Cicilan Tidak Ditemukan',
          'Data cicilan tidak ditemukan.',
        );
        break;
      case 'locked':
        flashToastError(
          req,
          'Status Terkunci',
          'Status cicilan tidak dapat diubah setelah disetujui atau ditolak.',
        );
        break;
      case 'unknown_status':
        flashToastError(
          req,
          'Status Tidak Dikenali',
          `Status "${result.proses ?? proses}" tidak dikenali.`,
        );
        break;
      default:
        flashToastError(
          req,
          'Gagal Memperbarui Status Cicilan',
          result.message || 'Gagal memperbarui status cicilan.',
        );
        break;
    }

    return res.redirect(result.redirectUrl);
  }

  // ======================== STUDENT PAYMENT HISTORY & REGISTRATION ========================

  @Roles('user')
  @Get('api/payment/:userId')
  async getPayment(@Param('userId') userId: string, @Res() res: Response) {
    const payment =
      await this.paymentsService.getReconciledUserPayments(userId);
    return res.json({ data: payment });
  }

  @Roles('user')
  @Get('api/history')
  async getPaymentHistory(@Req() req: Request, @Res() res: Response) {
    if (!req.user) {
      return res.status(401).json({ data: [] });
    }
    const data = await this.paymentsService.findPaymentHistory(req.user.id);
    return res.json({ data });
  }

  @Roles('user')
  @Get('api/registration/:userId')
  async getRegistration(@Param('userId') userId: string, @Res() res: Response) {
    const registration = await this.paymentsService.findRegistration(userId);
    return res.json({ data: registration });
  }

  @Roles('user')
  @Get('api/installment/:userId')
  async getInstallment(@Param('userId') userId: string, @Res() res: Response) {
    const installments = await this.paymentsService.findInstallments(userId);
    return res.json({ data: installments });
  }

  @Roles('user')
  @Get('api/installment-detail/:userId')
  async getInstallmentDetail(
    @Param('userId') userId: string,
    @Res() res: Response,
  ) {
    const detail = await this.paymentsService.getUserInstallmentDetail(userId);
    return res.json({ data: detail });
  }

  @Roles('user')
  @Get('history/:userId')
  riwayat(
    @Param('userId') userId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    res.render('user/riwayat', {
      user: req.user,
      userId,
    });
  }

  @Roles('user')
  @Get('registration/:courseId')
  async registrationPage(
    @Param('courseId') courseId: string,
    @Query('method') method: string | undefined,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.resolveRegistrationPage({
      courseId,
      userId: req.user?.id,
      method,
    });

    if (result.action === 'already_approved') {
      flashToast(
        req,
        'Pembayaran Sudah Diterima',
        'Anda sudah terdaftar di program ini.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.action === 'already_processing') {
      flashToast(
        req,
        'Pembayaran Sedang Diproses',
        'Anda sudah memiliki transaksi yang sedang menunggu konfirmasi untuk program ini.',
      );
      return res.redirect(result.redirectUrl);
    }

    if (result.action === 'course_full') {
      flashToastError(
        req,
        'Program Penuh',
        'Mohon maaf, kuota peserta untuk program ini sudah penuh.',
      );
      return res.redirect(result.redirectUrl);
    }

    return res.render('payments/index', {
      user: req.user,
      ...result.viewData,
    });
  }

  // ======================== SUPER ADMIN MANAGEMENT ========================

  @Roles('super_admin')
  @Get()
  async findAll(@Res() res: Response, @Req() req: Request) {
    const viewData = await this.paymentsService.getAdminPaymentsOverview();
    res.render('super_admin/payments/index', {
      user: req.user,
      ...viewData,
    });
  }

  @Roles('super_admin')
  @Get(':paymentId')
  async findPaymentDetails(
    @Param('paymentId') paymentId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const payment = await this.paymentsService.findOne(paymentId);
    res.render('super_admin/payments/detail', { user: req.user, payment });
  }

  @Roles('super_admin')
  @Patch(':proses/:paymentId')
  async update(
    @Param('paymentId') paymentId: string,
    @Param('proses') proses: string,
    @Body() updatePaymentDto: UpdatePaymentDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const backTo = (courseId?: string | null) =>
      resolveAdminPaymentReturnUrl(
        req.get('referer'),
        req.headers.host,
        courseId,
      );

    const result = await this.paymentsService.reviewMainPayment({
      paymentId,
      proses,
      updatePaymentDto,
    });

    if (result.ok) {
      if (result.status === 'approved') {
        flashToast(
          req,
          'Pembayaran Disetujui',
          'Status pembayaran telah diubah menjadi approved.',
        );
      } else {
        flashToast(
          req,
          'Pembayaran Ditolak',
          'Status pembayaran telah diubah menjadi rejected.',
        );
      }
      return res.redirect(backTo(result.courseId));
    }

    switch (result.reason) {
      case 'not_found':
        flashToastError(
          req,
          'Pembayaran Tidak Ditemukan',
          'Data pembayaran tidak ditemukan.',
        );
        return res.redirect('/payment');
      case 'incomplete_data':
        flashToastError(
          req,
          'Data Pembayaran Tidak Lengkap',
          'Pembayaran tidak terhubung ke user atau program.',
        );
        break;
      case 'locked':
        flashToastError(
          req,
          'Status Terkunci',
          'Status pembayaran tidak dapat diubah setelah disetujui atau ditolak.',
        );
        break;
      case 'unknown_status':
        flashToastError(
          req,
          'Status Tidak Dikenali',
          `Status "${result.proses ?? proses}" tidak dikenali.`,
        );
        break;
      case 'quota_full':
        flashToastError(
          req,
          'Kuota Program Penuh',
          `Program sudah mencapai kapasitas maksimal (${result.quota} siswa). Pembayaran tidak dapat disetujui.`,
        );
        break;
      default:
        flashToastError(
          req,
          'Gagal Memperbarui Status Pembayaran',
          result.message || 'Gagal memperbarui status pembayaran.',
        );
        break;
    }

    return res.redirect(backTo(result.courseId));
  }
}
