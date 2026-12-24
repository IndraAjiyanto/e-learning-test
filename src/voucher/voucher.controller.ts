import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { CreateVoucherDto } from './dto/create-voucher.dto';
import { UpdateVoucherDto } from './dto/update-voucher.dto';
import { VoucherService } from './voucher.service';

@UseGuards(AuthenticatedGuard)
@Roles('super_admin')
@Controller('voucher')
export class VoucherController {
  constructor(private readonly voucherService: VoucherService) {}

  // ─── LIST ─────────────────────────────────────────────────────────────────

  @Get()
  async findAll(@Res() res: Response, @Req() req: Request) {
    const { vouchers, fallbackError } =
      await this.voucherService.getIndexViewData();
    const flashError = req.flash('error')[0];

    res.render('super_admin/voucher/index', {
      user: req.user,
      vouchers,
      error: fallbackError ? flashError || fallbackError : flashError,
    });
  }

  // ─── FORM CREATE ──────────────────────────────────────────────────────────

  // Cek ketersediaan kode sebelum form disubmit. Dipanggil dari Alpine saat
  // super admin mengetik/meninggalkan field kode, supaya konflik terlihat
  // sebelum tombol Create/Edit ditekan. `excludeId` diisi di halaman edit.
  @Get('check-code')
  async checkCode(
    @Query('code') code: string,
    @Query('excludeId') excludeId: string,
    @Res() res: Response,
  ) {
    const available = await this.voucherService.isCodeAvailable(
      code ?? '',
      excludeId || undefined,
    );
    res.json({ available });
  }

  @Get('formCreate')
  async formCreate(@Res() res: Response, @Req() req: Request) {
    // Kirim semua program dan user ke view untuk ditampilkan di search-select Alpine.js
    const { courses, users } =
      await this.voucherService.getCreateFormViewData();
    res.render('super_admin/voucher/create', {
      user: req.user,
      courses,
      users,
      error: req.flash('error')[0],
    });
  }

  // ─── PROSES CREATE ────────────────────────────────────────────────────────

  @Post()
  async create(
    @Body() createVoucherDto: CreateVoucherDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.voucherService.createVoucher(createVoucherDto);

    if (result.status === 'ok') {
      flashToast(
        req,
        'Voucher Created',
        'The voucher has been issued successfully.',
      );
      return res.redirect('/voucher');
    }

    if (result.status === 'duplicate') {
      flashToastError(
        req,
        'Voucher Code Already In Use',
        'That code is already taken by another voucher. Please use a different code.',
      );
    } else {
      flashToastError(req, 'Voucher Not Created', result.message);
    }
    res.redirect('/voucher/formCreate');
  }

  // ─── FORM EDIT ────────────────────────────────────────────────────────────

  @Get('formEdit/:id')
  async formEdit(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.voucherService.getEditFormViewData(id);

    if (result.status === 'not_found') {
      req.flash('error', result.message);
      return res.redirect('/voucher');
    }

    res.render('super_admin/voucher/edit', {
      user: req.user,
      voucher: result.voucher,
      usage: result.usage,
      courses: result.courses,
      users: result.users,
      error: req.flash('error')[0],
    });
  }

  // ─── PROSES UPDATE ────────────────────────────────────────────────────────

  // Browser POST ke /voucher/:id?_method=PATCH
  // Middleware method-override mengubahnya menjadi PATCH sebelum sampai sini
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updateVoucherDto: UpdateVoucherDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.voucherService.updateVoucher(
      id,
      updateVoucherDto,
    );

    if (result.status === 'ok') {
      flashToast(
        req,
        'Voucher Updated',
        'The changes to this voucher have been saved.',
      );
      return res.redirect('/voucher');
    }

    if (result.status === 'duplicate') {
      flashToastError(
        req,
        'Voucher Code Already In Use',
        'That code is already taken by another voucher. Please use a different code.',
      );
    } else {
      flashToastError(req, 'Voucher Not Updated', result.message);
    }
    res.redirect(`/voucher/formEdit/${id}`);
  }

  // ─── PROSES DELETE ────────────────────────────────────────────────────────

  // Browser POST ke /voucher/:id?_method=DELETE
  // Middleware method-override mengubahnya menjadi DELETE sebelum sampai sini
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const result = await this.voucherService.removeVoucher(id);

    if (result.status === 'ok') {
      flashToast(
        req,
        'Voucher Deleted',
        'The voucher has been removed successfully.',
      );
    } else {
      req.flash('error', result.message);
    }
    res.redirect('/voucher');
  }
}
