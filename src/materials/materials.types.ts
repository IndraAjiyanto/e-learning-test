import { FileType, Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { CreateMaterialDto } from './dto/create-material.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';

export interface CreateSessionPdfParams {
  sessionId: string;
  dto: CreateMaterialDto;
  file?: Express.Multer.File;
  uploadedFileUrl: string;
}

export interface CreateSyllabusPdfParams {
  syllabusId: string;
  dto: CreateMaterialDto;
  file?: Express.Multer.File;
  uploadedFileUrl: string;
}

export interface CreateSessionPptParams {
  sessionId: string;
  dto: CreateMaterialDto;
  file?: Express.Multer.File;
}

export interface CreateSyllabusPptParams {
  syllabusId: string;
  dto: CreateMaterialDto;
  file?: Express.Multer.File;
}

export interface UpdatePdfMaterialParams {
  id: string;
  dto: UpdateMaterialDto;
  file?: Express.Multer.File;
  uploadedFileUrl: string;
}

export interface UpdatePptMaterialParams {
  id: string;
  dto: UpdateMaterialDto;
  file?: Express.Multer.File;
}

export type MaterialUpdateWorkflowResult =
  | {
      ok: true;
      redirectPath: string;
    }
  | {
      ok: false;
      redirectPath: string;
      message: string;
    };

export interface SessionMaterialIndexViewData {
  id: string;
  materipdf: Material[];
  materippt: Material[];
  materivideo: Material[];
}

export type SyllabusCreateFormResult =
  | {
      action: 'already_exists';
      redirectUrl: string;
      message: string;
    }
  | {
      action: 'render';
      viewData: {
        syllabusId: string;
        syllabusMode: true;
        jenis_file: string;
      };
    };

export interface MaterialEditFormViewData {
  sessionId: string;
  syllabusId: string;
  syllabusMode: boolean;
  jenis_file: FileType;
  editMode: true;
  material: Material;
}

export type DecoratedMaterialItem = Material & {
  missing: boolean;
};

export interface SessionMaterialViewerResult {
  view: 'materi/video' | 'materi/pdf' | 'materi/ppt';
  viewData: {
    materi: DecoratedMaterialItem[];
    selected: DecoratedMaterialItem | null;
    selectedMissing: boolean;
    session: Session | null;
    bareShell: true;
  };
}

export type MaterialDownloadResult =
  | {
      action: 'stream';
      stream: NodeJS.ReadableStream;
      filename: string;
      contentType: string;
    }
  | {
      action: 'download_local';
      filePath: string;
      filename: string;
    }
  | {
      action: 'redirect_external';
      redirectUrl: string;
    }
  | {
      action: 'error';
      message: string;
    };
