import {
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CoursesService } from 'src/courses/courses.service';
import { Alumni } from 'src/entities/alumni.entity';
import { BenefitCategory } from 'src/entities/benefit_category.entity';
import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { CategoryFaq } from 'src/entities/faqs.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import {
  CategoryEditFormViewData,
  CategoryFormViewData,
  CategoryProgramPageResult,
} from '../categories.types';
import {
  buildOrderNumbers,
  formatCategoryWhatsappContact,
  isJapanSpecialProgram,
} from '../mappers/category.mapper';

@Injectable()
export class CategoryQueryService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,
    @InjectRepository(Alumni)
    private readonly alumniRepository: Repository<Alumni>,
    @InjectRepository(CategoryFaq)
    private readonly faqRepository: Repository<CategoryFaq>,
    @InjectRepository(BenefitCategory)
    private readonly benefitCategoryRepository: Repository<BenefitCategory>,
    @InjectRepository(Gallery)
    private readonly galleryRepository: Repository<Gallery>,
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,
    @Inject(forwardRef(() => CoursesService))
    private readonly coursesService: CoursesService,
  ) {}

  async count() {
    return await this.categoryRepository.count();
  }

  async getTakenNumbers(excludeId?: string) {
    const qb = this.categoryRepository
      .createQueryBuilder('c')
      .select('c.no', 'no')
      .where('c.no IS NOT NULL');
    if (excludeId) {
      qb.andWhere('c.id != :excludeId', { excludeId });
    }
    const rows: { no: number | null }[] = await qb.getRawMany<{
      no: number | null;
    }>();
    return rows
      .map((r) => r.no)
      .filter((n): n is number => n !== null && n !== undefined)
      .sort((a, b) => a - b);
  }

  async getTakenCategoryNames(excludeId?: string): Promise<string[]> {
    const qb = this.categoryRepository
      .createQueryBuilder('c')
      .select('c.name', 'name')
      .where('c.name IS NOT NULL');
    if (excludeId) {
      qb.andWhere('c.id != :excludeId', { excludeId });
    }
    const rows: { name: string | null }[] = await qb.getRawMany<{
      name: string | null;
    }>();
    return rows
      .map((r) => r.name?.trim())
      .filter((name): name is string => Boolean(name));
  }

  async findOneCategory(categoryName: string) {
    const category = await this.categoryRepository.findOne({
      where: { name: categoryName },
      relations: ['courseTypes'],
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }

  async findCourseTypes() {
    return await this.courseTypeRepository.find({
      select: ['id', 'nameClassesType', 'icon'],
      order: { nameClassesType: 'ASC' },
    });
  }

  async findAll() {
    // Urutan harus eksplisit: tanpa ini Postgres mengembalikan baris sesuai
    // urutan fisiknya, dan sebuah UPDATE memindahkan baris yang diedit ke
    // belakang — daftar teracak dan nomor barisnya ikut berubah (lihat TC-045).
    return await this.categoryRepository.find({
      relations: ['courses'],
      order: { createdAt: 'ASC' },
    });
  }

  async findOne(categoryId: string) {
    const category = await this.categoryRepository.findOne({
      where: { id: categoryId },
      relations: ['courseTypes'],
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }

  /**
   * Program untuk section "program" di halaman detail category.
   *
   * Hanya program yang statusnya Published/launch yang dikirim ke view
   * (launch = true ATAU status = 'launch'; keduanya biasanya sinkron, tapi
   * jalur updateLaunch lama hanya mengubah kolom launch). Jika hasilnya
   * kosong, section program dirender sebagai Coming Soon.
   */
  async findCourseByCategory(categoryId: string) {
    const courses = await this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.courseType', 'courseType')
      .leftJoinAndSelect('course.category', 'category')
      .where('category.id = :categoryId', { categoryId })
      .andWhere('(course.launch = :launch OR course.status = :status)', {
        launch: true,
        status: 'launch',
      })
      .orderBy('course.createdAt', 'DESC')
      .getMany();

    await Promise.all(
      courses.map(async (course) => {
        try {
          const count = await this.coursesService.sumStudent(course.id);
          course.enrolledCount = count;
        } catch {
          course.enrolledCount = 0;
        }
      }),
    );

    return courses;
  }

  async findCourseByCategoryAll(categoryId: string) {
    return await this.courseRepository.find({
      where: { category: { id: categoryId } },
      relations: [
        'courseType',
        'category',
        'userCourses',
        'mentorings',
        'mentorings.user',
        'mentors',
      ],
      order: { launch: 'DESC' },
    });
  }

  async findCourseByCourseType(typeId: string) {
    return await this.courseRepository.find({
      where: { courseType: { id: typeId } },
      relations: ['category', 'courseType'],
    });
  }

  async findBenefitByCategory(categoryId: string) {
    return await this.benefitCategoryRepository.find({
      where: { category: { id: categoryId } },
    });
  }

  async findFaqByCategory(categoryId: string) {
    return await this.faqRepository.find({
      where: { category: { id: categoryId } },
    });
  }

  async findAlumniByCategory(categoryId: string) {
    return await this.alumniRepository.find({
      where: { course: { category: { id: categoryId } } },
      relations: ['course', 'course.category'],
    });
  }

  async findGalleryByCategory(categoryId: string) {
    const gallery = await this.galleryRepository.find({
      where: { category: { id: categoryId } },
      order: { no: 'ASC' },
      take: 6,
    });

    const initial: ((typeof gallery)[number] | null)[] = [
      null,
      null,
      null,
      null,
      null,
      null,
    ];
    return gallery.reduce((items, item) => {
      items[Number(item.no) - 1] = item;
      return items;
    }, initial);
  }

  async findPortfolioByCategory(categoryId: string) {
    return await this.portfolioRepository.find({
      where: { course: { category: { id: categoryId } } },
      relations: ['course', 'course.category'],
      order: { createdAt: 'DESC' },
      take: 3,
    });
  }

  async getCreateFormViewData(): Promise<CategoryFormViewData> {
    const [courseTypes, count, takenNumbers, takenCategoryNames] =
      await Promise.all([
        this.findCourseTypes(),
        this.count(),
        this.getTakenNumbers(),
        this.getTakenCategoryNames(),
      ]);

    return {
      courseTypes,
      noNumbers: buildOrderNumbers(count, true),
      takenNumbers,
      takenCategoryNames,
    };
  }

  async getEditFormViewData(
    categoryId: string,
  ): Promise<CategoryEditFormViewData> {
    const [category, courseTypes, count, takenNumbers, takenCategoryNames] =
      await Promise.all([
        this.findOne(categoryId),
        this.findCourseTypes(),
        this.count(),
        this.getTakenNumbers(categoryId),
        this.getTakenCategoryNames(categoryId),
      ]);

    return {
      category,
      courseTypes,
      noNumbers: buildOrderNumbers(count, false),
      takenNumbers,
      takenCategoryNames,
    };
  }

  async getProgramPageViewData(
    categoryName: string,
  ): Promise<CategoryProgramPageResult> {
    const category = await this.findOneCategory(categoryName);
    category.contact = formatCategoryWhatsappContact(category.contact);

    const [
      benefit_category,
      gallery,
      faqs,
      alumni,
      courses,
      courseTypes,
      portfolio,
    ] = await Promise.all([
      this.findBenefitByCategory(category.id),
      this.findGalleryByCategory(category.id),
      this.findFaqByCategory(category.id),
      this.findAlumniByCategory(category.id),
      this.findCourseByCategory(category.id),
      this.findCourseTypes(),
      category.type === 'Paid Program'
        ? this.findPortfolioByCategory(category.id)
        : Promise.resolve(null),
    ]);

    const baseViewData = {
      category,
      courses,
      courseTypes,
      alumni,
      benefit_category,
      faqs,
      gallery,
    };

    if (category.type === 'Special Program') {
      return {
        template: 'special_program',
        viewData: {
          ...baseViewData,
          isJapan: isJapanSpecialProgram(category.name),
        },
      };
    }

    if (category.type === 'Paid Program') {
      return {
        template: 'paid_program',
        viewData: {
          ...baseViewData,
          portfolio,
        },
      };
    }

    if (category.type === 'Free Program') {
      return {
        template: 'free_program',
        viewData: baseViewData,
      };
    }

    return null;
  }
}
