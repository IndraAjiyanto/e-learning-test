import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from 'src/common/common.module';
import { LibreOfficeService } from 'src/common/config/libreoffice.service';
import { Course } from 'src/entities/course.entity';
import { Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { GoogleSlidesService } from './google-slides.service';
import { MaterialController } from './material.controller';
import { MaterialService } from './material.service';
import { MaterialMutationService } from './services/material-mutation.service';
import { MaterialQueryService } from './services/material-query.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Material, Course, Session, Syllabus]),
    CommonModule,
  ],
  controllers: [MaterialController],
  providers: [
    MaterialService,
    MaterialQueryService,
    MaterialMutationService,
    LibreOfficeService,
    GoogleSlidesService,
  ],
  exports: [MaterialService],
})
export class MaterialsModule {}
