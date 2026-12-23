import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { existsSync } from 'node:fs';
import { CoursesService } from 'src/courses/courses.service';
import {
  buildLocalDownloadCandidates,
  isHttpUrl,
  normalizeGoogleSlidesExportUrl,
} from 'src/materials/mappers/material.mapper';
import {
  SYLLABUS_LOCKED_MESSAGE,
  SYLLABUS_PPTX_CONTENT_TYPE,
  buildMyProgramRedirectUrl,
  buildPptEmbedInfo,
  buildSyllabusFileDownloadName,
  buildSyllabusLearnPath,
  buildSyllabusPptDownloadFilename,
  selectPptMaterial,
} from '../mappers/syllabus.mapper';
import type {
  SyllabusLearnDetailResult,
  SyllabusMaterialDownloadResult,
  SyllabusPptViewerResult,
  SyllabusRedirectErrorResult,
  SyllabusViewer,
} from '../syllabus.types';
import {
  SyllabusQueryService,
  SyllabusUserDetail,
} from './syllabus-query.service';

type SyllabusAccessResult =
  | SyllabusRedirectErrorResult
  | { action: 'ok'; detail: SyllabusUserDetail };

/**
 * Alur halaman belajar silabus untuk peserta: cek kunci silabus berurutan,
 * viewer slide PPT, serta resolusi unduhan berkas materi.
 */
@Injectable()
export class SyllabusLearningService {
  constructor(
    private readonly queryService: SyllabusQueryService,
    private readonly coursesService: CoursesService,
  ) {}

  /**
   * Muat detail silabus untuk viewer. Peserta (`role === 'user'`) ditolak bila
   * silabus masih terkunci karena kuis silabus sebelumnya belum lulus.
   */
  private async loadAccessibleDetail(
    syllabusId: string,
    viewer: SyllabusViewer,
  ): Promise<SyllabusAccessResult> {
    const detail = await this.queryService.findDetailForUser(
      syllabusId,
      viewer.id,
    );

    if (viewer.role === 'user' && detail.course?.id) {
      const userSyllabuses = await this.coursesService.findSyllabusForUser(
        detail.course.id,
        viewer.id,
      );
      const current = userSyllabuses.find((s) => s.id === syllabusId);
      if (current && !current.isUnlocked) {
        return {
          action: 'redirect_error',
          message: SYLLABUS_LOCKED_MESSAGE,
          redirectUrl: buildMyProgramRedirectUrl(viewer.id, detail.course.id),
        };
      }
    }

    return { action: 'ok', detail };
  }

  async resolveLearnDetailPage(
    syllabusId: string,
    viewer: SyllabusViewer,
  ): Promise<SyllabusLearnDetailResult> {
    const access = await this.loadAccessibleDetail(syllabusId, viewer);
    if (access.action !== 'ok') {
      return access;
    }
    return {
      action: 'render',
      viewData: { ...access.detail, bareShell: true },
    };
  }

  async resolvePptViewerPage(
    syllabusId: string,
    materialId: string | undefined,
    viewer: SyllabusViewer,
  ): Promise<SyllabusPptViewerResult> {
    const access = await this.loadAccessibleDetail(syllabusId, viewer);
    if (access.action !== 'ok') {
      return access;
    }
    const { detail } = access;

    const pptList = detail.pptMaterials || [];
    const selected = selectPptMaterial(pptList, materialId);
    if (!selected) {
      return {
        action: 'redirect_error',
        message: 'Slide presentasi belum tersedia.',
        redirectUrl: buildSyllabusLearnPath(syllabusId),
      };
    }

    return {
      action: 'render',
      viewData: {
        syllabus: detail.syllabus,
        course: detail.course,
        pptList,
        selected: {
          ...selected,
          ...buildPptEmbedInfo(selected.file || ''),
        },
        bareShell: true,
      },
    };
  }

  async resolveMaterialDownload(
    syllabusId: string,
    materialId: string,
    viewer: SyllabusViewer,
  ): Promise<SyllabusMaterialDownloadResult> {
    const access = await this.loadAccessibleDetail(syllabusId, viewer);
    if (access.action !== 'ok') {
      return access;
    }

    const learnPath = buildSyllabusLearnPath(syllabusId);
    const fail = (message: string): SyllabusRedirectErrorResult => ({
      action: 'redirect_error',
      message,
      redirectUrl: learnPath,
    });

    const material = (access.detail.materials || []).find(
      (m) => m.id === materialId,
    );
    if (!material || !material.file) {
      return fail('Berkas materi tidak ditemukan.');
    }

    if (material.fileType === 'ppt') {
      const rawDownloadUrl = material.downloadUrl?.trim();
      if (!rawDownloadUrl) {
        return fail('Tautan unduhan belum disediakan untuk materi slide ini.');
      }

      const downloadUrl = normalizeGoogleSlidesExportUrl(rawDownloadUrl);
      const safeFilename = buildSyllabusPptDownloadFilename(material);

      if (isHttpUrl(downloadUrl)) {
        try {
          const response = await axios.get<NodeJS.ReadableStream>(downloadUrl, {
            responseType: 'stream',
            timeout: 30000,
          });
          return {
            action: 'stream',
            stream: response.data,
            filename: safeFilename,
            contentType: SYLLABUS_PPTX_CONTENT_TYPE,
          };
        } catch {
          return fail(
            'Gagal mengunduh berkas presentasi dari tautan penyedia.',
          );
        }
      }

      const localPptPath = this.findExistingLocalFile(downloadUrl);
      if (localPptPath) {
        return {
          action: 'download_local',
          filePath: localPptPath,
          filename: safeFilename,
        };
      }
      return fail('Berkas fisik tidak ditemukan di server.');
    }

    const fileUrl = material.file;
    if (isHttpUrl(fileUrl)) {
      return { action: 'redirect_external', redirectUrl: fileUrl };
    }

    const localFilePath = this.findExistingLocalFile(fileUrl);
    if (localFilePath) {
      return {
        action: 'download_local',
        filePath: localFilePath,
        filename: buildSyllabusFileDownloadName(material),
      };
    }
    return fail('Berkas fisik tidak ditemukan di server.');
  }

  private findExistingLocalFile(fileOrUrl: string): string | null {
    for (const filePath of buildLocalDownloadCandidates(fileOrUrl)) {
      if (existsSync(filePath)) {
        return filePath;
      }
    }
    return null;
  }
}
