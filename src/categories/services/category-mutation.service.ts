import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Category } from 'src/entities/category.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { CategoryUploadedFilesMap } from '../categories.types';
import { CreateCategoriesDto } from '../dto/create-categories.dto';
import { UpdateCategoriesDto } from '../dto/update-categories.dto';
import {
  extractCategoryFiles,
  normalizeCategoryLangNames,
  normalizeCategoryName,
  parseCategoryIdList,
  parseCategoryOrderNo,
  parseCourseTypeIds,
  validateCategoryCaption,
  validateCategoryContact,
} from '../mappers/category.mapper';
import { CategoryMediaService } from './category-media.service';
import { CategoryQueryService } from './category-query.service';

@Injectable()
export class CategoryMutationService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
    @InjectRepository(CourseType)
    private readonly courseTypeRepository: Repository<CourseType>,
    private readonly queryService: CategoryQueryService,
    private readonly mediaService: CategoryMediaService,
  ) {}

  private async ensureUniqueName(normalizedName: string, excludeId?: string) {
    const qb = this.categoryRepository
      .createQueryBuilder('c')
      .where(
        `LOWER(REGEXP_REPLACE(TRIM(c.name), '\\s+', ' ', 'g')) = LOWER(:normalizedName)`,
        { normalizedName },
      );

    if (excludeId) {
      qb.andWhere('c.id != :categoryId', { categoryId: excludeId });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw new BadRequestException(
        `Category name "${normalizedName}" already exists.`,
      );
    }
  }

  async create(createCategoriesDto: CreateCategoriesDto) {
    const rawCourseTypes =
      createCategoriesDto.courseType ??
      (createCategoriesDto as unknown as Record<string, unknown>)[
        'courseType[]'
      ];
    const courseTypeIds = parseCourseTypeIds(rawCourseTypes, true);
    validateCategoryCaption(createCategoriesDto.text, true);
    validateCategoryContact(createCategoriesDto.contact, true);

    const {
      courseType: _ignoredCourseType,
      no,
      ...categoryData
    } = createCategoriesDto;

    const normalizedName = normalizeCategoryName(
      categoryData.name,
      'Category name is required.',
    );
    await this.ensureUniqueName(normalizedName);

    categoryData.name = normalizedName;
    normalizeCategoryLangNames(categoryData);
    const targetNo = parseCategoryOrderNo(no, true) as number;

    // Transaksi: geser kategori dengan no >= target ke +1, lalu simpan yang baru
    // di posisi target. Menjaga urutan rapat 1..N tanpa duplikat/gap.
    return await this.categoryRepository.manager.transaction(
      async (manager) => {
        await manager.query(
          `UPDATE "category" SET "no" = "no" + 1 WHERE "no" >= $1`,
          [targetNo],
        );

        const category = manager.create(Category, {
          ...categoryData,
          no: targetNo,
        });

        if (courseTypeIds.length > 0) {
          category.courseTypes =
            await this.courseTypeRepository.findByIds(courseTypeIds);
        }

        return manager.save(category);
      },
    );
  }

  async createWithFiles(
    createCategoriesDto: CreateCategoriesDto,
    files?: CategoryUploadedFilesMap | null,
  ) {
    const uploads = extractCategoryFiles(files);
    this.mediaService.validateCategoryUploads(uploads);

    const saved = await this.mediaService.saveCategoryUploads(uploads);
    const payload: CreateCategoriesDto = { ...createCategoriesDto };

    if (saved.iconUrl) {
      payload.icon = saved.iconUrl;
    }
    if (saved.heroUrl) {
      payload.hero_section_image = saved.heroUrl;
    }

    try {
      return await this.create(payload);
    } catch (error) {
      await this.mediaService.deleteFiles(saved.savedUrls);
      throw error;
    }
  }

  async update(categoryId: string, updateCategoriesDto: UpdateCategoriesDto) {
    const category = await this.queryService.findOne(categoryId);
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const hasCourseTypeInPayload =
      updateCategoriesDto.courseType !== undefined ||
      (updateCategoriesDto as unknown as Record<string, unknown>)[
        'courseType[]'
      ] !== undefined;

    const courseTypeIds = hasCourseTypeInPayload
      ? parseCourseTypeIds(
          updateCategoriesDto.courseType ??
            (updateCategoriesDto as unknown as Record<string, unknown>)[
              'courseType[]'
            ],
          true,
        )
      : undefined;

    if (updateCategoriesDto.text !== undefined) {
      validateCategoryCaption(updateCategoriesDto.text, true);
    }
    if (updateCategoriesDto.contact !== undefined) {
      validateCategoryContact(updateCategoriesDto.contact, true);
    }

    const {
      courseType: _ignoredCourseType,
      no,
      ...updateData
    } = updateCategoriesDto;

    if (updateData.name !== undefined) {
      const normalizedName = normalizeCategoryName(
        updateData.name,
        'Category name cannot be empty.',
      );
      await this.ensureUniqueName(normalizedName, categoryId);
      updateData.name = normalizedName;
    }

    normalizeCategoryLangNames(updateData);

    const oldNo = category.no;
    const newNo = parseCategoryOrderNo(no, false) ?? oldNo;

    return await this.categoryRepository.manager.transaction(
      async (manager) => {
        // Auto geser saat nomor berubah: menutup celah di posisi lama, membuka
        // celah di posisi baru. Baris lama yang masih NULL tidak digeser.
        if (
          newNo !== undefined &&
          newNo !== null &&
          oldNo !== null &&
          newNo !== oldNo
        ) {
          if (newNo < oldNo) {
            await manager.query(
              `UPDATE "category" SET "no" = "no" + 1 WHERE "no" >= $1 AND "no" < $2`,
              [newNo, oldNo],
            );
          } else {
            await manager.query(
              `UPDATE "category" SET "no" = "no" - 1 WHERE "no" > $1 AND "no" <= $2`,
              [oldNo, newNo],
            );
          }
        }

        Object.assign(category, updateData);
        if (newNo !== undefined) category.no = newNo;

        if (courseTypeIds !== undefined) {
          category.courseTypes =
            courseTypeIds.length > 0
              ? await this.courseTypeRepository.findByIds(courseTypeIds)
              : [];
        }

        return manager.save(category);
      },
    );
  }

  async updateWithFiles(
    categoryId: string,
    updateCategoriesDto: UpdateCategoriesDto,
    files?: CategoryUploadedFilesMap | null,
  ) {
    const existing = await this.queryService.findOne(categoryId);
    const uploads = extractCategoryFiles(files);

    this.mediaService.validateCategoryUploads(uploads);

    const saved = await this.mediaService.saveCategoryUploads(uploads);
    const payload: UpdateCategoriesDto = { ...updateCategoriesDto };
    const oldUrlsToDelete: Array<string | null | undefined> = [];

    if (saved.iconUrl) {
      payload.icon = saved.iconUrl;
      oldUrlsToDelete.push(existing.icon);
    }
    if (saved.heroUrl) {
      payload.hero_section_image = saved.heroUrl;
      oldUrlsToDelete.push(existing.hero_section_image);
    }

    try {
      const updated = await this.update(categoryId, payload);
      await this.mediaService.deleteFiles(oldUrlsToDelete);
      return updated;
    } catch (error) {
      await this.mediaService.deleteFiles(saved.savedUrls);
      throw error;
    }
  }

  async remove(categoryId: string) {
    const category = await this.categoryRepository.findOne({
      where: { id: categoryId },
      relations: ['courses'],
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    const programCount = category.courses?.length || 0;
    if (programCount > 0) {
      throw new BadRequestException(
        `Category "${category.name}" cannot be deleted because it still contains ${programCount} program(s). Please move or delete the programs first.`,
      );
    }
    const removedNo = category.no;
    await this.categoryRepository.manager.transaction(async (manager) => {
      await manager.remove(category);
      // Rapatkan nomor urut setelah penghapusan (menjaga count == max no).
      if (removedNo !== null && removedNo !== undefined) {
        await manager.query(
          `UPDATE "category" SET "no" = "no" - 1 WHERE "no" > $1`,
          [removedNo],
        );
      }
    });

    await this.mediaService.deleteFiles([
      category.icon,
      category.hero_section_image,
    ]);

    return { message: 'category successfully deleted' };
  }

  async removeMany(ids: string[]) {
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      throw new BadRequestException(
        'Please select at least one category to delete.',
      );
    }

    const categories = await this.categoryRepository.find({
      where: { id: In(ids) },
      relations: ['courses'],
    });
    if (!categories || categories.length === 0) {
      throw new NotFoundException('Selected categories were not found.');
    }

    const withCourses = categories.filter((c) => (c.courses || []).length > 0);
    if (withCourses.length > 0) {
      if (withCourses.length === 1) {
        throw new BadRequestException(
          `Category "${withCourses[0].name}" cannot be deleted because it still contains ${withCourses[0].courses.length} program(s). Please delete or reassign the programs first.`,
        );
      } else {
        const names = withCourses.map((c) => `"${c.name}"`).join(', ');
        throw new BadRequestException(
          `Categories ${names} cannot be deleted because they still contain related programs. Please delete or reassign the programs first.`,
        );
      }
    }

    const filesToDelete = categories.flatMap((category) => [
      category.icon,
      category.hero_section_image,
    ]);

    await this.categoryRepository.remove(categories);
    await this.mediaService.deleteFiles(filesToDelete);

    return { success: true, count: categories.length };
  }

  async removeManyFromRawIds(rawIds: unknown) {
    return this.removeMany(parseCategoryIdList(rawIds));
  }
}
