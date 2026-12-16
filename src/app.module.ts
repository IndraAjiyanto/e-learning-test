import { MiddlewareConsumer, Module, RequestMethod } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { InvoiceModule } from './invoice/invoice.module';
import { AttendancesModule } from './attendances/attendances.module';
import { MaterialsModule } from './materials/material.module';
import { CoursesModule } from './courses/courses.module';
import { SessionsModule } from './sessions/session.module';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './data-source';
import { AuthModule } from './auth/auth.module';
import { BiodatasModule } from './biodatas/biodatas.module';
import { PortfoliosModule } from './portfolios/portfolios.module';
import { CategoriesModule } from './categories/categories.module';
import { AnswersModule } from './answers/answers.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { PaymentsModule } from './payments/payments.module';
import { QuestionsModule } from './questions/questions.module';
import { AnswerTasksModule } from './assignment_answers/assignment_answers.module';
import { UserAnswersModule } from './user_answers/user_answers.module';
import { CommentsModule } from './comments/comments.module';
import { LogbookModule } from './logbook/logbook.module';
import { WeeksModule } from './weeks/weeks.module';
import { QuizModule } from './quiz/quiz.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { FaqsModule } from './faqs/faqs.module';
import { AlumniModule } from './alumni/alumni.module';
import { CourseTypesModule } from './course_types/course_types.module';
import { CertificatesModule } from './certificates/certificates.module';
import { CourseQuestionsModule } from './course_questions/course_questions.module';
import { MentorLogbookModule } from './mentor_logbook/mentor_logbook.module';
import { BenefitModule } from './benefit/benefit.module';
import { MentorModule } from './mentor/mentor.module';
import { CourseFlowsModule } from './course_flows/course_flows.module';
import { ProgramBenefitModule } from './course_benefits/course_benefits.module';
import { ParticipantsModule } from './participants/participants.module';
import { TeamModule } from './team/team.module';
import { VisionsModule } from './visions/visions.module';
import { SocialModule } from './social/social.module';
import { InstallmentsModule } from './installments/installments.module';
import { AboutModule } from './about/about.module';
import { TechnologiesModule } from './technologies/technologies.module';
import { TeamLeadModule } from './team_lead/team_lead.module';
import { ValueModule } from './value/value.module';
import { CommitmentModule } from './commitment/commitment.module';
import { RegistrationsModule } from './registrations/registrations.module';
import { ParagraphsModule } from './paragraphs/paragraphs.module';
import { ContactModule } from './contact/contact.module';
import { AwardModule } from './award/award.module';
import { ExperienceModule } from './experience/experience.module';
import { BackgroundModule } from './background/background.module';
import { MissionsModule } from './missions/missions.module';
import { BenefitCategoryModule } from './benefit_category/benefit_category.module';
import { FaqModule } from './faq/faq.module';
import { AuthMiddleware } from './auth/auth.middleware';
import { UserActivityMiddleware } from './user_activity/user-activity.middleware';
import { CookieResolver, I18nModule } from 'nestjs-i18n';
import { GalleryModule } from './gallery/gallery.module';
import { CategoryPartnerModule } from './category_partner/category_partner.module';
import { PartnerModule } from './partner/partner.module';
import { VoucherModule } from './voucher/voucher.module';
import { InformationModule } from './information/information.module';
import { UserActivityModule } from './user_activity/user-activity.module';
import { FooterModule } from './footer/footer.module';
import { FooterMiddleware } from './footer/footer.middleware';
import { InstallmentReminderModule } from './installment_reminder/installment-reminder.module';
import { InstallmentPaymentModule } from './installment_payment/installment-payment.module';
import { PaymentSettingsModule } from './payment-settings/payment-settings.module';
import { SyllabusModule } from './syllabus/syllabus.module';
import { FinalAssignmentModule } from './final_assignment/final_assignment.module';
import { SearchModule } from './search/search.module';
import { BulkDeleteModule } from './bulk_delete/bulk-delete.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { MaintenanceMiddleware } from './maintenance/maintenance.middleware';
import { DatabaseBackupModule } from './database-backup/database-backup.module';
import path from 'path';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    I18nModule.forRoot({
      fallbackLanguage: 'en',
      loaderOptions: {
        path: path.join(__dirname, '/i18n/'),
        // File watcher hanya berguna saat dev; di production cuma memakan
        // file handle & CPU di tiap replika.
        watch: process.env.NODE_ENV !== 'production',
      },
      resolvers: [
        { use: CookieResolver, options: ['lang'] },
      ],
    }),
    TypeOrmModule.forRoot(dataSourceOptions),
    // ServeStaticModule.forRoot({
    //   rootPath: join(__dirname, '..','src', 'common','public'),
    // }),
    UsersModule,
    InvoiceModule,
    AttendancesModule,
    MaterialsModule,
    CoursesModule,
    SessionsModule,
    AuthModule,
    BiodatasModule,
    PortfoliosModule,
    CategoriesModule,
    AnswersModule,
    AssignmentsModule,
    PaymentsModule,
    QuestionsModule,
    AnswerTasksModule,
    UserAnswersModule,
    CommentsModule,
    LogbookModule,
    WeeksModule,
    QuizModule,
    DashboardModule,
    FaqsModule,
    AlumniModule,
    CourseTypesModule,
    CertificatesModule,
    CourseQuestionsModule,
    MentorLogbookModule,
    BenefitModule,
    MentorModule,
    CourseFlowsModule,
    ProgramBenefitModule,
    ParticipantsModule,
    TeamModule,
    VisionsModule,
    SocialModule,
    InstallmentsModule,
    AboutModule,
    TechnologiesModule,
    TeamLeadModule,
    ValueModule,
    CommitmentModule,
    RegistrationsModule,
    ParagraphsModule,
    ContactModule,
    AwardModule,
    ExperienceModule,
    BackgroundModule,
    MissionsModule,
    BenefitCategoryModule,
    FaqModule,
    GalleryModule,
    CategoryPartnerModule,
    PartnerModule,
    VoucherModule,
    InformationModule,
    UserActivityModule,
    FooterModule,
    InstallmentReminderModule,
    InstallmentPaymentModule,
    PaymentSettingsModule,
    SyllabusModule,
    FinalAssignmentModule,
    SearchModule,
    BulkDeleteModule,
    MaintenanceModule,
    DatabaseBackupModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    // consumer.apply(I18nMiddleware).forRoutes('*');
    consumer
      .apply(AuthMiddleware)
      .exclude(
        '/',
        '/healthz',
        '/login',
        '/auth/google',
        '/auth/google/callback',
        '/translation',
        '/register',
        'program/*path',
        'category/*path',
        'blog/*path',
        '/register/:id',
        '/session-expired',
        '/users/send-verify-email',
        '/users/verify-email-success',
        '/users/verify-email',
        '/users/verify-email-change',
        '/users/reset-password',
        '/users/forgot-password',
        '/public/*path',
        '/asset/*path',
        '/uploads/*path',
        '/alumni/filter',
        '/dashboard',
        '/dashboard/*path',
        '/api/search',
        { path: '/invoice/webhook/xendit', method: RequestMethod.POST },
      )
      .forRoutes('*');

    consumer
      .apply(UserActivityMiddleware)
      .exclude({ path: '/invoice/webhook/xendit', method: RequestMethod.POST })
      .forRoutes('*');

    consumer
      .apply(FooterMiddleware)
      .exclude({ path: '/invoice/webhook/xendit', method: RequestMethod.POST })
      .forRoutes('*');

    consumer
      .apply(MaintenanceMiddleware)
      .exclude({ path: '/invoice/webhook/xendit', method: RequestMethod.POST })
      .forRoutes('*');
  }
}
