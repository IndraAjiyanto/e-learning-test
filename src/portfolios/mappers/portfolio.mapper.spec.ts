import { Course } from 'src/entities/course.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import {
  buildPortfolioRedirectUrl,
  buildRemoveRedirectUrl,
  extractContentImageUrls,
  extractFirstUploadedAudioUrl,
  extractFirstUploadedImageUrl,
  extractKeptImages,
  extractPortfolioErrorMessage,
  extractUploadedImageUrls,
  hasPassedQuizSet,
  isFromProfileCreate,
  isFromProfileUpdate,
  isPrivilegedPortfolioRole,
  mapCourseForPanel,
  mapPortfolioItemForPanel,
  parseEditorJsContent,
  selectQuizSyllabus,
} from './portfolio.mapper';

describe('portfolio.mapper', () => {
  describe('redirect & role helpers', () => {
    it('builds portfolio redirect URLs accurately', () => {
      expect(buildPortfolioRedirectUrl(undefined, false)).toBe(
        '/users/profile?tab=portfolio',
      );
      expect(buildPortfolioRedirectUrl('c-1', true)).toBe(
        '/users/profile?tab=portfolio',
      );
      expect(buildPortfolioRedirectUrl('course/1', false)).toBe(
        '/users/profile?tab=course-portfolio&courseId=course%2F1',
      );
    });

    it('builds remove redirect URLs for privileged and student roles', () => {
      expect(buildRemoveRedirectUrl('c-1', true)).toBe(
        '/program/detail/program/admin/c-1',
      );
      expect(buildRemoveRedirectUrl('c-1', false)).toBe(
        '/users/profile?tab=course-portfolio&courseId=c-1',
      );
    });

    it('detects privileged roles', () => {
      expect(isPrivilegedPortfolioRole('admin')).toBe(true);
      expect(isPrivilegedPortfolioRole('super_admin')).toBe(true);
      expect(isPrivilegedPortfolioRole('user')).toBe(false);
      expect(isPrivilegedPortfolioRole(undefined)).toBe(false);
    });

    it('determines profile source for create and update', () => {
      expect(isFromProfileCreate({}, undefined, undefined)).toBe(true);
      expect(isFromProfileCreate({ fromCourse: true }, undefined, 'c-1')).toBe(
        false,
      );
      expect(isFromProfileCreate({ from: 'portfolio' }, undefined, 'c-1')).toBe(
        true,
      );
      expect(
        isFromProfileCreate({ fromCourse: true }, 'portfolio', 'c-1'),
      ).toBe(true);
      expect(isFromProfileUpdate({}, undefined)).toBe(false);
      expect(isFromProfileUpdate({ from: 'portfolio' }, undefined)).toBe(true);
      expect(isFromProfileUpdate({}, 'portfolio')).toBe(true);
    });
  });

  describe('upload & body helpers', () => {
    it('extracts uploaded image and audio URLs', () => {
      expect(
        extractUploadedImageUrls({ uploadedImageUrls: ['/a.png'] }),
      ).toEqual(['/a.png']);
      expect(extractUploadedImageUrls(undefined)).toEqual([]);
      expect(
        extractFirstUploadedImageUrl({
          uploadedImageUrls: ['/a.png', '/b.png'],
        }),
      ).toBe('/a.png');
      expect(
        extractFirstUploadedAudioUrl({ uploadedAudioUrls: ['/a.mp3'] }),
      ).toBe('/a.mp3');
      expect(extractFirstUploadedAudioUrl({})).toBeUndefined();
    });

    it('extracts kept images from keepImages, keepImages[], or fallback dto image', () => {
      expect(extractKeptImages({ keepImages: '/a.png' })).toEqual(['/a.png']);
      expect(
        extractKeptImages({ 'keepImages[]': ['/a.png', '', '/b.png'] }),
      ).toEqual(['/a.png', '/b.png']);
      expect(extractKeptImages({}, ['/fallback.png'])).toEqual([
        '/fallback.png',
      ]);
      expect(extractKeptImages({})).toEqual([]);
    });

    it('extracts error message with fallback', () => {
      expect(extractPortfolioErrorMessage(new Error('Boom'), 'Fallback')).toBe(
        'Boom',
      );
      expect(extractPortfolioErrorMessage(new Error(''), 'Fallback')).toBe(
        'Fallback',
      );
      expect(extractPortfolioErrorMessage('non-error', 'Fallback')).toBe(
        'Fallback',
      );
    });
  });

  describe('panel mapping helpers', () => {
    it('maps course and portfolio item with server-side isMine flag', () => {
      const course = {
        id: 'course-1',
        name: 'Fullstack',
        startEnd: 'Jan - Mar',
        month: 3,
        programType: 'bootcamp',
        category: { id: 'cat-1', name: 'Tech' },
        courseType: { id: 'ct-1', nameClassesType: 'Intensive' },
        technologies: [
          { id: 't-1', name: 'NestJS', svg: '<svg/>', imgUrl: '/nest.svg' },
        ],
      } as unknown as Course;

      const mappedCourse = mapCourseForPanel(course);
      expect(mappedCourse).toEqual({
        id: 'course-1',
        name: 'Fullstack',
        startEnd: 'Jan - Mar',
        month: 3,
        programType: 'bootcamp',
        hasScheduleAndLocation: true,
        category: { id: 'cat-1', name: 'Tech' },
        courseType: { id: 'ct-1', name: 'Intensive' },
        technologies: [
          { id: 't-1', name: 'NestJS', svg: '<svg/>', imgUrl: '/nest.svg' },
        ],
      });

      const item = {
        id: 'p-1',
        title: 'My Project',
        description: 'Desc',
        link: 'https://example.com',
        content: '<p>Hi</p>',
        contentHtml: '<p>Hi</p>',
        image: ['/cover.png'],
        createdAt: new Date('2026-01-01'),
        user: { id: 'user-1', username: 'indra' },
        course,
      } as unknown as Portofolios;

      expect(mapPortfolioItemForPanel(item, 'user-1').isMine).toBe(true);
      expect(mapPortfolioItemForPanel(item, 'user-2').isMine).toBe(false);
    });
  });

  describe('quiz & content helpers', () => {
    it('selects final syllabus quiz or latest syllabus with quizzes', () => {
      expect(selectQuizSyllabus([])).toBeNull();
      const s1 = { quiz: [{ id: 'q1' }] };
      const s2 = { isFinal: true, quiz: [] };
      expect(selectQuizSyllabus([s1, s2])).toBe(s1);
      const s3 = { isFinal: true, quiz: [{ id: 'q3' }] };
      expect(selectQuizSyllabus([s1, s3])).toBe(s3);
    });

    it('checks whether user passed all quizzes using best score', () => {
      const quizzes = [
        { id: 'q1', minScore: 70 },
        { id: 'q2' }, // default 80
      ];
      expect(
        hasPassedQuizSet(quizzes, [
          { quiz: { id: 'q1' }, score: 50 },
          { quiz: { id: 'q1' }, score: '75' },
          { quiz: { id: 'q2' }, score: 80 },
        ]),
      ).toBe(true);
      expect(
        hasPassedQuizSet(quizzes, [
          { quiz: { id: 'q1' }, score: 90 },
          { quiz: { id: 'q2' }, score: 79 },
        ]),
      ).toBe(false);
    });

    it('parses EditorJS JSON or wraps plain text as a paragraph block', () => {
      const valid = JSON.stringify({ blocks: [{ type: 'header' }] });
      expect(parseEditorJsContent(valid)).toEqual({
        blocks: [{ type: 'header' }],
      });
      expect(parseEditorJsContent('Hello world').blocks).toEqual([
        { type: 'paragraph', data: { text: 'Hello world' } },
      ]);
      expect(parseEditorJsContent('   ').blocks).toEqual([]);
    });

    it('extracts permanent portfolio content image URLs', () => {
      const html =
        '<p><img src="/asset/portfolio/isi/a.png"><img src="/asset/portfolio/temp/b.png"><img src=\'/asset/portfolio/isi/c.jpg\'></p>';
      expect(extractContentImageUrls(html)).toEqual([
        '/asset/portfolio/isi/a.png',
        '/asset/portfolio/isi/c.jpg',
      ]);
    });
  });
});
