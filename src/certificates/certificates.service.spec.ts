import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CertificatesService } from './certificates.service';
import { Course } from '../entities/course.entity';
import { Certificates } from '../entities/certificate.entity';
import { User } from '../entities/user.entity';
import { Biodata } from '../entities/biodata.entity';
import { Portofolios } from '../entities/portofolios.entity';
import { UserCourse } from '../entities/user_course.entity';

describe('CertificatesService', () => {
  let service: CertificatesService;
  let userRepo: { findOne: jest.Mock };
  let courseRepo: { findOne: jest.Mock };
  let userCourseRepo: { findOne: jest.Mock };
  let certRepo: { findOne: jest.Mock; save: jest.Mock; create: jest.Mock };

  beforeEach(async () => {
    userRepo = { findOne: jest.fn() };
    courseRepo = { findOne: jest.fn() };
    userCourseRepo = { findOne: jest.fn() };
    certRepo = { findOne: jest.fn(), save: jest.fn(), create: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CertificatesService,
        {
          provide: getRepositoryToken(Course),
          useValue: courseRepo,
        },
        {
          provide: getRepositoryToken(Certificates),
          useValue: certRepo,
        },
        {
          provide: getRepositoryToken(User),
          useValue: userRepo,
        },
        {
          provide: getRepositoryToken(Biodata),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(Portofolios),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(UserCourse),
          useValue: userCourseRepo,
        },
      ],
    }).compile();

    service = module.get<CertificatesService>(CertificatesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('injects dynamic name overflow layout script in preview HTML', async () => {
    const longName = 'Muhammad Rizky Pratama Putra Wijaya Kusumawardhana';
    userRepo.findOne.mockResolvedValue({
      id: 'user-1',
      username: 'rizky',
      biodata: { fullName: longName },
    });
    courseRepo.findOne.mockResolvedValue({
      id: 'course-1',
      name: 'Fullstack NestJS Bootcamp',
      method: 'Online',
      programType: 'bootcamp',
      category: { name: 'Intensive Bootcamp', type: 'Bootcamp' },
      courseType: { nameClassesType: 'Excellent' },
      startDate: new Date('2026-01-01'),
      startEnd: new Date('2026-03-01'),
    });
    userCourseRepo.findOne.mockResolvedValue({ progress: true });
    certRepo.findOne.mockResolvedValue({
      id: 'cert-1',
      noCertificate: 'KSA-KC-0001',
      createdAt: new Date('2026-03-02'),
    });

    const html = await service.getPreviewHtml('course-1', 'user-1');

    expect(html).toContain(longName);
    expect(html).toContain('adjustNameOverflow');
    expect(html).toContain('[data-role="part"], [data-role="wtitle"], #part, #wtitle');
  });
});
