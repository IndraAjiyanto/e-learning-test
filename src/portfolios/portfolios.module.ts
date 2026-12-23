import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule } from 'src/common/common.module';
import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { PortfolioGuide } from 'src/entities/portfolio-guide.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { User } from 'src/entities/user.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { FinalAssignmentModule } from 'src/final_assignment/final_assignment.module';
import { PortfoliosController } from './portfolios.controller';
import { PortfoliosService } from './portfolios.service';
import { PortfolioMediaService } from './services/portfolio-media.service';
import { PortfolioMutationService } from './services/portfolio-mutation.service';
import { PortfolioQueryService } from './services/portfolio-query.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Portofolios,
      User,
      Course,
      Category,
      CourseType,
      UserCourse,
      PortfolioGuide,
    ]),
    CommonModule,
    FinalAssignmentModule,
  ],
  controllers: [PortfoliosController],
  providers: [
    PortfoliosService,
    PortfolioQueryService,
    PortfolioMutationService,
    PortfolioMediaService,
  ],
  exports: [PortfoliosService],
})
export class PortfoliosModule {}
