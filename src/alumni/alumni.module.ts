import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from 'src/common/common.module';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { AlumniController } from './alumni.controller';
import { AlumniService } from './alumni.service';
import { AlumniMediaService } from './services/alumni-media.service';
import { AlumniMutationService } from './services/alumni-mutation.service';
import { AlumniQueryService } from './services/alumni-query.service';

@Module({
  imports: [TypeOrmModule.forFeature([Alumni, Course]), CommonModule],
  controllers: [AlumniController],
  providers: [
    AlumniService,
    AlumniQueryService,
    AlumniMutationService,
    AlumniMediaService,
  ],
  exports: [AlumniService],
})
export class AlumniModule {}
