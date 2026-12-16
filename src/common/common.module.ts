import { Module } from '@nestjs/common';
import { scheduleImports } from './config/schedule.config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ValidateImageInterceptor } from './interceptors/validate-image.interceptor';
import { ValidateFileInterceptor } from './interceptors/validate-file.interceptor';
import { ValidateFileOnlyInterceptor } from './interceptors/validate-file-only.interceptor';
import { ValidateAudioInterceptor } from './interceptors/validate-audio.interceptor';
import { UploadService } from './upload/upload.service';
import { OrphanImageCleanupService } from './cleanup/orphan-image-cleanup.service';
import { NotificationService } from './notification/notification.service';
import { User } from 'src/entities/user.entity';

@Module({
  imports: [...scheduleImports(), TypeOrmModule.forFeature([User])],
  providers: [
    UploadService,
    ValidateImageInterceptor,
    ValidateFileInterceptor,
    ValidateFileOnlyInterceptor,
    ValidateAudioInterceptor,
    OrphanImageCleanupService,
    NotificationService,
  ],
  exports: [
    UploadService,
    ValidateImageInterceptor,
    ValidateFileInterceptor,
    ValidateFileOnlyInterceptor,
    ValidateAudioInterceptor,
    NotificationService,
  ],
})
export class CommonModule {}
