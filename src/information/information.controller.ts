import { Controller, Get, Req, Res, Sse } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserActivityService } from 'src/user_activity/user-activity.service';

@Controller('information')
export class InformationController {
  constructor(private readonly userActivityService: UserActivityService) {}

  @Roles('super_admin')
  @Get()
  async index(@Req() req: Request, @Res() res: Response) {
    await this.userActivityService.purgeExpired(120).catch(() => undefined);
    const WEEKLY_THRESHOLD_MINUTES = 5;

    const [summary, weekly, activeUsersList, learningList, coursesByCategory] =
      await Promise.all([
        this.userActivityService.getSummaryToday(),
        this.userActivityService.getWeeklyChart(),
        this.userActivityService.getActiveParticipants(
          WEEKLY_THRESHOLD_MINUTES,
        ),
        this.userActivityService.getCurrentlyLearning(WEEKLY_THRESHOLD_MINUTES),
        this.userActivityService.getTopCourses(6),
      ]);

    const topCourseCategories = Array.from(
      new Map(
        coursesByCategory.map((course) => [
          course.categoryId ?? '__uncategorized__',
          {
            id: course.categoryId ?? '__uncategorized__',
            name: course.categoryName,
          },
        ]),
      ).values(),
    );
    const topCourses = [...coursesByCategory]
      .sort(
        (a, b) =>
          b.userCount - a.userCount || a.name.localeCompare(b.name),
      )
      .slice(0, 6)
      .map((course, index) => ({ ...course, rank: index + 1 }));

    res.render('super_admin/information/index', {
      user: req.user,
      title: 'Dashboard Overview',
      subtitle: 'Monitor user activity and metrics summary',
      summary,
      totalRegisteredUsers: summary.totalRegisteredUsers ?? 0,
      totalEnrolledUsers: summary.totalEnrolledUsers ?? 0,
      totalPortfolios: summary.totalPortfolios ?? 0,
      totalUserLogin: summary.totalUserLogin ?? summary.onlineNow,
      activeUserLearn: summary.activeUserLearn ?? learningList.length,
      totalMentorLogin: summary.totalMentorLogin ?? summary.activeMentors,
      activeToday: summary.activeToday,
      activeUsers: summary.onlineNow,
      activeMentors: summary.activeMentors,
      chartData: weekly.map((w) => ({
        day: w.label,
        loginHeight: w.login > 0 ? Math.max(8, w.loginH) : 3,
        activeHeight: w.active > 0 ? Math.max(8, w.activeH) : 3,
        mentorHeight: w.mentor > 0 ? Math.max(8, w.mentorH) : 3,
        login: w.login,
        active: w.active,
        mentor: w.mentor,
        max: w.max,
      })),
      activeUsersList,
      learningList,
      learningListJson: JSON.stringify(learningList),
      topCourses,
      topCourseCategories,
      topCoursesJson: JSON.stringify(coursesByCategory),
    });
  }

  @Roles('super_admin')
  @Sse('api/learning/stream')
  learningStream(): Observable<any> {
    return this.userActivityService.learningStream();
  }

  @Roles('super_admin')
  @Sse('api/overview/stream')
  overviewStream(): Observable<any> {
    return this.userActivityService.overviewStream();
  }
}
