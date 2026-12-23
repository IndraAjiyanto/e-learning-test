import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { PaymentsService } from './payments.service';
import {
  ApiCreatePaymentInput,
  ApiInstallmentMonthInput,
  PaymentSettingsPatchInput,
} from './payments.types';

@UseGuards(AuthenticatedGuard)
@Roles('user')
@Controller('api/payment')
export class ApiPaymentController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Roles('user', 'super_admin')
  @Get('settings')
  async getSettings(@Res() res: Response) {
    const settings = await this.paymentsService.getEffectivePaymentSettings();
    return res.json({ status: 'success', data: settings });
  }

  @Roles('super_admin')
  @Patch('settings')
  async updateSettings(
    @Body() body: PaymentSettingsPatchInput,
    @Res() res: Response,
  ) {
    const result =
      await this.paymentsService.updatePaymentChannelSettings(body);

    if (!result.ok) {
      return res.status(400).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.json({
      status: 'success',
      message: result.message,
      data: result.data,
    });
  }

  @Post('create')
  async createPayment(
    @Body() body: ApiCreatePaymentInput,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.paymentsService.createApiGatewayPayment({
      userId: req.user?.id,
      body,
    });

    if (!result.ok) {
      return res.status(400).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.json({
      status: 'success',
      redirect_url: result.redirect_url,
      message: result.message,
    });
  }

  @Post('installment-month')
  async createInstallmentMonthPayment(
    @Body() body: ApiInstallmentMonthInput,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result =
      await this.paymentsService.createApiMonthlyInstallmentPayment({
        userId: req.user?.id,
        body,
      });

    if (!result.ok) {
      return res.status(400).json({
        status: 'error',
        message: result.message,
      });
    }

    return res.json({
      status: 'success',
      redirect_url: result.redirect_url,
      message: result.message,
    });
  }
}
