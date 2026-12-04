import { PortfoliosController } from './portfolios.controller';
import { PortfoliosService } from './portfolios.service';
import { Request, Response } from 'express';

describe('PortfoliosController', () => {
  let controller: PortfoliosController;
  const portfoliosService = {
    findCategoryMyPortfolio: jest.fn(),
    findCourseTypes: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new PortfoliosController(
      portfoliosService as unknown as PortfoliosService,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('provides all course types to the My Portfolio filter', async () => {
    const categories = [{ id: 'category-id' }];
    const courseTypes = [{ id: 'course-type-id', type: 'hipster' }];
    portfoliosService.findCategoryMyPortfolio.mockResolvedValue(categories);
    portfoliosService.findCourseTypes.mockResolvedValue(courseTypes);
    const response = { render: jest.fn() } as unknown as Response;

    await controller.myPortfolio(
      { user: { id: 'user-id' } } as unknown as Request,
      response,
      'user-id',
    );

    expect(portfoliosService.findCourseTypes).toHaveBeenCalledTimes(1);
    expect(response.render).toHaveBeenCalledWith('user/myportfolio', {
      user: { id: 'user-id' },
      category: categories,
      courseType: courseTypes,
    });
  });
});
