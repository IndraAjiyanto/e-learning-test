import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { VoucherService } from './voucher.service';
import { ValidateVoucherApiPayload } from './voucher.types';

@UseGuards(AuthenticatedGuard)
@Roles('user')
@Controller('api/voucher')
export class ApiVoucherController {
  constructor(private readonly voucherService: VoucherService) {}

  @Post('validate')
  async validate(
    @Body() body: ValidateVoucherApiPayload,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.voucherService.validateVoucherForApi(
      body,
      req.user?.id,
    );

    if (result.statusCode !== 200) {
      return res.status(result.statusCode).json(result.body);
    }

    return res.json(result.body);
  }
}
