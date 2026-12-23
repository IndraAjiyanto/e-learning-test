import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { About } from 'src/entities/about.entity';
import { Alumni } from 'src/entities/alumni.entity';
import { Award } from 'src/entities/award.entity';
import { Background } from 'src/entities/background.entity';
import { Benefit } from 'src/entities/benefit.entity';
import { Category } from 'src/entities/category.entity';
import { CategoryPartner } from 'src/entities/category_partner.entity';
import { Commitment } from 'src/entities/commitment.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Experience } from 'src/entities/experience.entity';
import { Faq } from 'src/entities/faq.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { Mission } from 'src/entities/mission.entity';
import { Paragraph } from 'src/entities/paragraph.entity';
import { Partner } from 'src/entities/partner.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { Social } from 'src/entities/social.entity';
import { Team } from 'src/entities/team.entity';
import { TeamLead } from 'src/entities/team_lead.entity';
import { Value } from 'src/entities/value.entity';
import { Vision } from 'src/entities/visions.entity';
import { TranslationModule } from 'src/translation/translation.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardQueryService } from './services/dashboard-query.service';
import { DashboardViewService } from './services/dashboard-view.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Commitment,
      TeamLead,
      Vision,
      Value,
      About,
      Team,
      Benefit,
      Course,
      Social,
      Faq,
      Alumni,
      Portofolios,
      Category,
      CourseType,
      Partner,
      Mission,
      Experience,
      Award,
      Background,
      Paragraph,
      CategoryPartner,
      Gallery,
    ]),
    TranslationModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardQueryService, DashboardViewService],
  exports: [DashboardService],
})
export class DashboardModule {}
