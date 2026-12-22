import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { Category } from 'src/entities/category.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Technology } from 'src/entities/technology.entity';
import { Mentors } from 'src/entities/mentor.entity';
import { CourseQuestions } from 'src/entities/course_question.entity';
import { ProgramBenefits } from 'src/entities/course_benefit.entity';
import { Participants } from 'src/entities/participants.entity';
import { CourseFlow } from 'src/entities/course_flow.entity';
import { Alumni } from 'src/entities/alumni.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Installment } from 'src/entities/installment.entity';
import { dateHelpers } from 'src/common/helpers/date.helpers';

@Injectable()
export class CourseCatalogService {
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,
    @InjectRepository(Technology)
    private readonly technologiesRepository: Repository<Technology>,
    @InjectRepository(Mentors)
    private readonly mentorRepository: Repository<Mentors>,
    @InjectRepository(CourseQuestions)
    private readonly courseQuestionRepository: Repository<CourseQuestions>,
    @InjectRepository(ProgramBenefits)
    private readonly programBenefitRepository: Repository<ProgramBenefits>,
    @InjectRepository(Participants)
    private readonly participantsRepository: Repository<Participants>,
    @InjectRepository(CourseFlow)
    private readonly courseFlowRepository: Repository<CourseFlow>,
    @InjectRepository(Alumni)
    private readonly alumniRepository: Repository<Alumni>,
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,
    @InjectRepository(Installment)
    private readonly installmentsRepository: Repository<Installment>,
  ) {}

  async findOneCategory(categoryId: string) {
    const category = await this.categoryRepository.findOne({
      where: { id: categoryId },
    });
    if (!category) {
      throw new NotFoundException('category not Found');
    }
    return category;
  }

  async findCategory() {
    return await this.categoryRepository.find({
      order: { name: 'ASC' },
    });
  }

  async findCourseTypes() {
    return await this.courseTypeRepository.find();
  }

  async findTechnologies() {
    return await this.technologiesRepository.find();
  }

  async findCourseTechnologies(courseId: string) {
    return await this.technologiesRepository.find({
      where: { course: { id: courseId } },
    });
  }

  async findAll() {
    return await this.courseRepository.find({ relations: ['category'] });
  }

  async findAllLaunch() {
    return await this.courseRepository.find({
      where: { launch: true },
      relations: ['category'],
    });
  }

  async findAllCourses() {
    return await this.courseRepository.find({
      relations: ['userCourses', 'category', 'mentorings', 'mentorings.user'],
    });
  }

  async allClassExcept(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['category', 'courseType'],
    });

    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const usedIds = [courseId];
    const results: Course[] = [];

    // 1. category & courseType sama (1 data)
    const sameAll = await this.courseRepository.find({
      where: {
        id: Not(In(usedIds)),
        launch: true,
        category: { id: course.category.id },
        courseType: { id: course.courseType.id },
      },
      relations: ['userCourses', 'category', 'courseType'],
      order: { createdAt: 'DESC' },
      take: 1,
    });

    results.push(...sameAll);
    usedIds.push(...sameAll.map((k) => k.id));

    // 2. category sama (1 data)
    const sameKategori = await this.courseRepository.find({
      where: {
        id: Not(In(usedIds)),
        launch: true,
        category: { id: course.category.id },
      },
      relations: ['userCourses', 'category', 'courseType'],
      order: { createdAt: 'DESC' },
      take: 1,
    });

    results.push(...sameKategori);
    usedIds.push(...sameKategori.map((k) => k.id));

    // 3. courseType sama (1 data)
    const sameJenis = await this.courseRepository.find({
      where: {
        id: Not(In(usedIds)),
        launch: true,
        courseType: { id: course.courseType.id },
      },
      relations: ['userCourses', 'category', 'courseType'],
      order: { createdAt: 'DESC' },
      take: 1,
    });

    results.push(...sameJenis);
    usedIds.push(...sameJenis.map((k) => k.id));

    // Fallback kalau kurang dari 3
    if (results.length < 3) {
      const remaining = 3 - results.length;

      const filler = await this.courseRepository
        .createQueryBuilder('course')
        .leftJoinAndSelect('course.userCourses', 'userCourses')
        .leftJoinAndSelect('course.category', 'category')
        .leftJoinAndSelect('course.courseType', 'courseType')
        .where('course.id NOT IN (:...ids)', { ids: usedIds })
        .andWhere('course.launch = true')
        .orderBy('RANDOM()')
        .limit(remaining)
        .getMany();

      results.push(...filler);
    }

    return results;
  }

  async findOneCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: [
        'category',
        'category.benefit_category',
        'category.courseTypes',
        'courseType',
        'technologies',
        'userCourses',
        'weeks',
        'programBenefits',
        'participants',
        'courseFlow',
      ],
      order: {
        courseFlow: { createdAt: 'ASC', sequence: 'ASC' },
      },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    return course;
  }

  async findOneUserCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId, launch: true },
      relations: [
        'category',
        'category.benefit_category',
        'courseType',
        'userCourses',
        'userCourses.user',
        'programBenefits',
        'participants',
        'courseFlow',
      ],
      order: {
        courseFlow: { createdAt: 'ASC', sequence: 'ASC' },
      },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    return course;
  }

  async findOneUserLaunchCourse(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['category', 'courseType', 'userCourses', 'userCourses.user'],
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }
    return course;
  }

  async findMentor(courseId: string) {
    return await this.mentorRepository.find({
      where: { course: { id: courseId } },
      relations: ['technologies'],
    });
  }

  async findCourseMentors(courseId: string) {
    return await this.findMentor(courseId);
  }

  async findCourseQuestions(courseId: string) {
    return await this.courseQuestionRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC' },
    });
  }

  async findProgramBenefit(courseId: string) {
    return await this.programBenefitRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC' },
    });
  }

  async findCourseParticipants(courseId: string) {
    return await this.participantsRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC' },
    });
  }

  async findCourseFlows(courseId: string) {
    return await this.courseFlowRepository.find({
      where: { course: { id: courseId } },
      order: { createdAt: 'ASC', sequence: 'ASC' },
    });
  }

  async findCourseInstallments(courseId: string) {
    const installments = await this.installmentsRepository.find({
      where: { course: { id: courseId } },
      relations: ['payment'],
      order: { month: 'ASC' },
    });

    return installments.map((i) => ({
      ...i,
      hasPayment: (i.payment || []).length > 0,
      dueDates: dateHelpers.toDateOnlyArray(i.dueDates),
    }));
  }

  async findNo(courseId: string) {
    const installment = await this.findCourseInstallments(courseId);
    const usedNumbers = installment.map((i) => Number(i.month));
    return [3].filter((n) => !usedNumbers.includes(n));
  }

  async findCourseAlumni(courseId: string) {
    return await this.alumniRepository.find({
      where: { course: { id: courseId } },
    });
  }

  async findCoursePortfolios(courseId: string) {
    return await this.portfolioRepository
      .createQueryBuilder('portfolio')
      .leftJoin('portfolio.course', 'course')
      .leftJoinAndSelect('portfolio.user', 'user')
      .select([
        'portfolio.id',
        'portfolio.title',
        'portfolio.description',
        'portfolio.link',
        'portfolio.content',
        'portfolio.contentHtml',
        'portfolio.image',
        'portfolio.createdAt',
        'user.id',
        'user.username',
        'user.email',
        'user.profile',
      ])
      .where('course.id = :courseId', { courseId })
      .orderBy('portfolio.createdAt', 'DESC')
      .getMany();
  }
}
