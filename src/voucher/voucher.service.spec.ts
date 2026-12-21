import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { VoucherService } from './voucher.service';
import { Voucher } from 'src/entities/voucher.entity';
import { Course } from 'src/entities/course.entity';
import { User } from 'src/entities/user.entity';
import { Payment } from 'src/entities/payment.entity';

describe('VoucherService', () => {
  let service: VoucherService;
  let voucherRepo: {
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    remove: jest.Mock;
  };
  let courseRepo: {
    findBy: jest.Mock;
    find: jest.Mock;
  };
  let userRepo: {
    find: jest.Mock;
    findBy: jest.Mock;
  };
  let paymentRepo: {
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    voucherRepo = {
      createQueryBuilder: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      remove: jest.fn(),
    };
    courseRepo = {
      findBy: jest.fn(),
      find: jest.fn(),
    };
    userRepo = {
      find: jest.fn(),
      findBy: jest.fn(),
    };
    paymentRepo = {
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VoucherService,
        {
          provide: getRepositoryToken(Voucher),
          useValue: voucherRepo,
        },
        {
          provide: getRepositoryToken(Course),
          useValue: courseRepo,
        },
        {
          provide: getRepositoryToken(User),
          useValue: userRepo,
        },
        {
          provide: getRepositoryToken(Payment),
          useValue: paymentRepo,
        },
      ],
    }).compile();

    service = module.get<VoucherService>(VoucherService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findByCode', () => {
    it('returns null if code is empty', async () => {
      const result = await service.findByCode('   ');
      expect(result).toBeNull();
      expect(voucherRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('queries voucher with case-insensitive lowercase match', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValue({ id: 'v1', code_voucher: 'DISKON50' }),
      };
      voucherRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findByCode('diskon50');
      expect(voucherRepo.createQueryBuilder).toHaveBeenCalledWith('voucher');
      expect(qb.where).toHaveBeenCalledWith(
        'LOWER(voucher.code_voucher) = LOWER(:code)',
        { code: 'diskon50' },
      );
      expect(result).toEqual({ id: 'v1', code_voucher: 'DISKON50' });
    });
  });

  describe('isCodeAvailable', () => {
    it('returns true if no existing voucher matches code', async () => {
      jest.spyOn(service, 'findByCode').mockResolvedValue(null);
      const available = await service.isCodeAvailable('NEWCODE');
      expect(available).toBe(true);
    });

    it('returns false if existing voucher found and no excludeId given', async () => {
      jest.spyOn(service, 'findByCode').mockResolvedValue({
        id: 'v1',
        code_voucher: 'EXISTING',
      } as Voucher);
      const available = await service.isCodeAvailable('EXISTING');
      expect(available).toBe(false);
    });

    it('returns true if existing voucher has same id as excludeId (self update)', async () => {
      jest.spyOn(service, 'findByCode').mockResolvedValue({
        id: 'v1',
        code_voucher: 'EXISTING',
      } as Voucher);
      const available = await service.isCodeAvailable('EXISTING', 'v1');
      expect(available).toBe(true);
    });

    it('returns false if existing voucher belongs to a different id', async () => {
      jest.spyOn(service, 'findByCode').mockResolvedValue({
        id: 'v2',
        code_voucher: 'EXISTING',
      } as Voucher);
      const available = await service.isCodeAvailable('EXISTING', 'v1');
      expect(available).toBe(false);
    });
  });

  describe('create', () => {
    it('throws ConflictException if voucher code is already in use', async () => {
      jest.spyOn(service, 'isCodeAvailable').mockResolvedValue(false);

      await expect(
        service.create({
          code_voucher: 'DUPLICATE',
          type: 'discount',
          percent: '10',
        }),
      ).rejects.toThrow(ConflictException);

      expect(voucherRepo.save).not.toHaveBeenCalled();
    });

    it('creates and saves voucher successfully if code is available', async () => {
      jest.spyOn(service, 'isCodeAvailable').mockResolvedValue(true);
      voucherRepo.create.mockImplementation(
        (data: Partial<Voucher>) => data as Voucher,
      );
      voucherRepo.save.mockImplementation((data: Voucher) =>
        Promise.resolve({
          ...data,
          id: 'new-id',
        }),
      );

      const result = await service.create({
        code_voucher: 'UNIQUECODE',
        type: 'discount',
        percent: '20',
        quota: '25',
        active: 'true',
      });

      expect(result).toMatchObject({
        code_voucher: 'UNIQUECODE',
        type: 'discount',
        percent: 20,
        quota: 25,
        active: true,
      });
      expect(voucherRepo.save).toHaveBeenCalled();
    });

    it('stores null quota when quota is omitted or empty', async () => {
      jest.spyOn(service, 'isCodeAvailable').mockResolvedValue(true);
      voucherRepo.create.mockImplementation(
        (data: Partial<Voucher>) => data as Voucher,
      );
      voucherRepo.save.mockImplementation((data: Voucher) =>
        Promise.resolve({ ...data, id: 'new-id' }),
      );

      const result = await service.create({
        code_voucher: 'UNLIMITED',
        type: 'free',
        quota: '',
        active: 'true',
      });

      expect(result.quota).toBeNull();
    });

    it('throws BadRequestException when quota is invalid', async () => {
      jest.spyOn(service, 'isCodeAvailable').mockResolvedValue(true);

      await expect(
        service.create({
          code_voucher: 'BADQUOTA',
          type: 'free',
          quota: '0',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create({
          code_voucher: 'BADQUOTA2',
          type: 'free',
          quota: '1.5',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('throws ConflictException if updated code is taken by another voucher', async () => {
      jest.spyOn(service, 'findOne').mockResolvedValue({
        id: 'v1',
        code_voucher: 'OLDCODE',
      } as Voucher);
      jest.spyOn(service, 'isCodeAvailable').mockResolvedValue(false);

      await expect(
        service.update('v1', { code_voucher: 'TAKENCODE' }),
      ).rejects.toThrow(ConflictException);

      expect(voucherRepo.save).not.toHaveBeenCalled();
    });

    it('saves updated voucher when code is available', async () => {
      const existing = {
        id: 'v1',
        code_voucher: 'OLDCODE',
        type: 'discount',
      } as Voucher;
      jest.spyOn(service, 'findOne').mockResolvedValue(existing);
      jest.spyOn(service, 'isCodeAvailable').mockResolvedValue(true);
      voucherRepo.save.mockImplementation((data: Voucher) =>
        Promise.resolve(data),
      );

      const result = await service.update('v1', {
        code_voucher: 'NEWCODE',
        quota: '50',
      });

      expect(result.code_voucher).toBe('NEWCODE');
      expect(result.quota).toBe(50);
      expect(voucherRepo.save).toHaveBeenCalled();
    });

    it('clears quota to null when updated with empty string', async () => {
      const existing = {
        id: 'v1',
        code_voucher: 'OLDCODE',
        type: 'free',
        quota: 10,
      } as Voucher;
      jest.spyOn(service, 'findOne').mockResolvedValue(existing);
      voucherRepo.save.mockImplementation((data: Voucher) =>
        Promise.resolve(data),
      );

      const result = await service.update('v1', {
        quota: '',
      });

      expect(result.quota).toBeNull();
    });
  });

  describe('validateVoucher', () => {
    const mockCourse = { id: 'c1', name: 'Course 1' } as Course;
    const mockUser1 = { id: 'u1', username: 'user1' } as User;

    it('allows redemption for public voucher with no target users', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'PUBLIC10',
        active: true,
        type: 'discount',
        percent: 10,
        courses: [],
        allowed_users: [],
      });

      const result = await service.validateVoucher(
        'PUBLIC10',
        'c1',
        100000,
        'u1',
      );

      expect(result.discountAmount).toBe(10000);
      expect(result.finalTotal).toBe(90000);
    });

    it('allows redemption when user is included in allowed_users', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'VIP50',
        active: true,
        type: 'discount',
        percent: 50,
        courses: [mockCourse],
        allowed_users: [mockUser1],
      });

      const result = await service.validateVoucher('VIP50', 'c1', 200000, 'u1');

      expect(result.discountAmount).toBe(100000);
      expect(result.finalTotal).toBe(100000);
    });

    it('rejects redemption when user is not in allowed_users', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'VIP50',
        active: true,
        type: 'discount',
        percent: 50,
        courses: [mockCourse],
        allowed_users: [mockUser1],
      });

      await expect(
        service.validateVoucher('VIP50', 'c1', 200000, 'u2'),
      ).rejects.toThrow(
        'Anda tidak memiliki hak akses untuk menggunakan kode voucher ini.',
      );
    });

    it('rejects redemption when course does not match voucher courses', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'REACT10',
        active: true,
        type: 'discount',
        percent: 10,
        courses: [{ id: 'course-react' } as Course],
        allowed_users: [],
      });

      await expect(
        service.validateVoucher('REACT10', 'course-nodejs', 100000, 'u1'),
      ).rejects.toThrow('Voucher tidak berlaku untuk program ini.');
    });

    it('allows 100% discount for free voucher', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'FREE100',
        active: true,
        type: 'free',
        percent: null,
        courses: [],
        allowed_users: [],
      });

      const result = await service.validateVoucher(
        'FREE100',
        'c1',
        150000,
        'u1',
      );

      expect(result.discountAmount).toBe(150000);
      expect(result.finalTotal).toBe(0);
    });

    it('allows redemption when quota has remaining slots', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'LIMITED5',
        active: true,
        type: 'discount',
        percent: 20,
        quota: 5,
        courses: [],
        allowed_users: [],
      });
      const countSpy = jest
        .spyOn(service, 'countUsedByCode')
        .mockResolvedValue(4);

      const result = await service.validateVoucher(
        'LIMITED5',
        'c1',
        100000,
        'u1',
      );

      expect(countSpy).toHaveBeenCalledWith('LIMITED5');
      expect(result.discountAmount).toBe(20000);
      expect(result.finalTotal).toBe(80000);
    });

    it('rejects redemption when voucher quota is exhausted', async () => {
      voucherRepo.findOne.mockResolvedValue({
        id: 'v1',
        code_voucher: 'LIMITED5',
        active: true,
        type: 'discount',
        percent: 20,
        quota: 5,
        courses: [],
        allowed_users: [],
      });
      jest.spyOn(service, 'countUsedByCode').mockResolvedValue(5);

      await expect(
        service.validateVoucher('LIMITED5', 'c1', 100000, 'u1'),
      ).rejects.toThrow('Kuota voucher sudah habis.');
    });
  });

  describe('getUsageCountsMap', () => {
    it('returns empty map when no codes provided', async () => {
      const map = await service.getUsageCountsMap([]);
      expect(map.size).toBe(0);
      expect(paymentRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('counts only approved payments in used while keeping pending separately', async () => {
      const qb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest
          .fn()
          .mockResolvedValue([
            { code: 'diskon50', approved: '2', pending: '1' },
          ]),
      };
      paymentRepo.createQueryBuilder.mockReturnValue(qb);

      const map = await service.getUsageCountsMap(['DISKON50', 'FREE100']);

      expect(map.get('diskon50')).toEqual({
        used: 2,
        approved: 2,
        pending: 1,
      });
      expect(map.get('free100')).toBeUndefined();
    });
  });

  describe('countUsedByCode', () => {
    it('returns 0 when code is blank', async () => {
      const count = await service.countUsedByCode('   ');
      expect(count).toBe(0);
      expect(paymentRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('counts only approved payments for the voucher code', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(2),
      };
      paymentRepo.createQueryBuilder.mockReturnValue(qb);

      const count = await service.countUsedByCode('  DISKON50 ');

      expect(paymentRepo.createQueryBuilder).toHaveBeenCalledWith('payment');
      expect(qb.andWhere).toHaveBeenCalledWith(
        'LOWER(TRIM(payment.voucher_code)) = :code',
        { code: 'diskon50' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('payment.process = :approved', {
        approved: 'approved',
      });
      expect(count).toBe(2);
    });
  });
});
