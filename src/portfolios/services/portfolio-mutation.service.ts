import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Course } from 'src/entities/course.entity';
import { PortfolioGuide } from 'src/entities/portfolio-guide.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { User } from 'src/entities/user.entity';
import { Repository } from 'typeorm';
import { CreatePortfolioDto } from '../dto/create-portfolio.dto';
import { UpdatePortfolioDto } from '../dto/update-portfolio.dto';
import {
  PORTFOLIO_CONTENT_FOLDER,
  PORTFOLIO_TEMP_FOLDER,
  buildPortfolioRedirectUrl,
  buildRemoveRedirectUrl,
  extractKeptImages,
  extractPortfolioErrorMessage,
  extractUploadedImageUrls,
  isFromProfileCreate,
  isFromProfileUpdate,
  isPrivilegedPortfolioRole,
} from '../mappers/portfolio.mapper';
import {
  CreatePortfolioWorkflowInput,
  CreatePortfolioWorkflowResult,
  RemovePortfolioWorkflowInput,
  RemovePortfolioWorkflowResult,
  UpdatePortfolioWorkflowInput,
  UpdatePortfolioWorkflowResult,
} from '../portfolios.types';
import { PortfolioMediaService } from './portfolio-media.service';
import { PortfolioQueryService } from './portfolio-query.service';

@Injectable()
export class PortfolioMutationService {
  constructor(
    @InjectRepository(Portofolios)
    private readonly portfolioRepository: Repository<Portofolios>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(PortfolioGuide)
    private readonly portfolioGuideRepository: Repository<PortfolioGuide>,

    private readonly queryService: PortfolioQueryService,
    private readonly mediaService: PortfolioMediaService,
  ) {}

  private async validateCreateTargets(
    userId: string,
    courseId: string,
  ): Promise<{ user: User; course: Course }> {
    const [user, course] = await Promise.all([
      this.userRepository.findOne({ where: { id: userId } }),
      this.courseRepository.findOne({ where: { id: courseId } }),
    ]);

    if (!user) {
      throw new NotFoundException('user not found');
    }

    if (!course) {
      throw new NotFoundException('course not found');
    }

    if (!(await this.queryService.isEnrolledInCourse(user.id, course.id))) {
      throw new ForbiddenException(
        'You can only add a portfolio to a program you are enrolled in.',
      );
    }

    if (!(await this.queryService.hasCompletedLearning(user.id, course.id))) {
      throw new ForbiddenException(
        'You must complete all learning requirements before creating a portfolio.',
      );
    }

    const existing = await this.portfolioRepository.findOne({
      where: {
        user: { id: user.id },
        course: { id: course.id },
      },
    });
    if (existing) {
      throw new BadRequestException(
        'You already have a portfolio for this program. Edit the one you have instead of creating another.',
      );
    }

    return { user, course };
  }

  async create(createPortfolioDto: CreatePortfolioDto): Promise<Portofolios> {
    const { user, course } = await this.validateCreateTargets(
      createPortfolioDto.userId,
      createPortfolioDto.courseId,
    );

    const portfolio = this.portfolioRepository.create({
      ...createPortfolioDto,
      user,
      course,
    });

    return await this.portfolioRepository.save(portfolio);
  }

  async createFromRequest(
    input: CreatePortfolioWorkflowInput,
  ): Promise<CreatePortfolioWorkflowResult> {
    const { dto, body, paramCourseId, queryFrom, userId } = input;
    const uploadedImages = extractUploadedImageUrls(body);
    const resolvedCourseId = dto.courseId || String(paramCourseId || '');
    const isFromProfile = isFromProfileCreate(body, queryFrom, paramCourseId);
    const redirectUrl = buildPortfolioRedirectUrl(
      resolvedCourseId,
      isFromProfile,
    );

    try {
      dto.courseId = resolvedCourseId;
      dto.image = uploadedImages;
      if (userId) {
        dto.userId = userId;
      }

      // Validasi user/program/enrollment/kelulusan/duplikat sebelum
      // memindahkan gambar konten dari folder temp.
      const { user, course } = await this.validateCreateTargets(
        dto.userId,
        dto.courseId,
      );

      const contentHtml = this.mediaService.moveContentImages(
        dto.content,
        PORTFOLIO_TEMP_FOLDER,
        PORTFOLIO_CONTENT_FOLDER,
      );
      dto.content = contentHtml;
      dto.contentHtml = contentHtml;

      const portfolio = this.portfolioRepository.create({
        ...dto,
        user,
        course,
      });
      const data = await this.portfolioRepository.save(portfolio);

      return { status: 'ok', data, redirectUrl };
    } catch (error: unknown) {
      await this.mediaService.deleteFiles(uploadedImages);
      return {
        status: 'error',
        message: extractPortfolioErrorMessage(
          error,
          'Failed to upload portofolios',
        ),
        toastMessage: extractPortfolioErrorMessage(
          error,
          'The image could not be uploaded. Please try again.',
        ),
        redirectUrl,
      };
    }
  }

  async update(
    portfolioId: string,
    updatePortfolioDto: UpdatePortfolioDto,
  ): Promise<void> {
    await this.portfolioRepository.update(portfolioId, updatePortfolioDto);
  }

  async updateFromRequest(
    input: UpdatePortfolioWorkflowInput,
  ): Promise<UpdatePortfolioWorkflowResult> {
    const { portfolioId, courseId, dto, body, queryFrom, userId } = input;
    const uploadedImages = extractUploadedImageUrls(body);
    const isFromProfile = isFromProfileUpdate(body, queryFrom);
    const redirectUrl = buildPortfolioRedirectUrl(courseId, isFromProfile);

    try {
      const oldPortfolio = await this.queryService.findOwnedOne(
        portfolioId,
        userId,
      );

      const oldContent = oldPortfolio.content;
      const oldImages = [...(oldPortfolio.image ?? [])];
      const hasContentUpdate = Boolean(dto.content);

      if (hasContentUpdate && dto.content) {
        const finalHtml = this.mediaService.moveContentImages(
          dto.content,
          PORTFOLIO_TEMP_FOLDER,
          PORTFOLIO_CONTENT_FOLDER,
        );
        dto.content = finalHtml;
        dto.contentHtml = finalHtml;
      }

      const keptImages = extractKeptImages(body, dto.image);
      const newImageUrls = [...keptImages, ...uploadedImages];

      const updateData = {
        title: dto.title,
        description: dto.description,
        link: dto.link,
        image: newImageUrls,
        content: dto.content,
        contentHtml: dto.contentHtml,
      };

      await this.portfolioRepository.update(portfolioId, updateData);

      // Hapus file lama hanya setelah update DB berhasil.
      await this.mediaService.deleteUnusedImages(oldImages, newImageUrls);
      if (hasContentUpdate && dto.content) {
        await this.mediaService.cleanupRemovedContentImages(
          oldContent,
          dto.content,
        );
      }

      return { status: 'ok', redirectUrl };
    } catch (error: unknown) {
      await this.mediaService.deleteFiles(uploadedImages);
      return {
        status: 'error',
        message: extractPortfolioErrorMessage(
          error,
          'Failed to update portfolio',
        ),
        redirectUrl,
      };
    }
  }

  async remove(portfolio: Portofolios): Promise<Portofolios> {
    return await this.portfolioRepository.remove(portfolio);
  }

  async removeFromRequest(
    input: RemovePortfolioWorkflowInput,
  ): Promise<RemovePortfolioWorkflowResult> {
    const { portfolioId, courseId, userId, userRole } = input;
    const isPrivileged = isPrivilegedPortfolioRole(userRole);
    const redirectUrl = buildRemoveRedirectUrl(courseId, isPrivileged);

    try {
      const portfolio = isPrivileged
        ? await this.queryService.findOne(portfolioId)
        : await this.queryService.findOwnedOne(portfolioId, userId);

      const imageUrls = [...(portfolio.image ?? [])];
      await this.portfolioRepository.remove(portfolio);

      // Hapus file gambar hanya setelah record DB berhasil dihapus.
      await this.mediaService.deleteFiles(imageUrls);

      return { status: 'ok', redirectUrl };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractPortfolioErrorMessage(
          error,
          'Failed to delete portfolio',
        ),
        toastMessage: extractPortfolioErrorMessage(
          error,
          'Please try again in a moment.',
        ),
        redirectUrl,
      };
    }
  }

  async deletePortfolioGuide(courseId: string): Promise<void> {
    const guide = await this.portfolioGuideRepository.findOne({
      where: { course: { id: courseId } },
    });
    if (guide) {
      await this.portfolioGuideRepository.remove(guide);
    }
  }
}
