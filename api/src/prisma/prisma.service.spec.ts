import { PrismaService } from './prisma.service';

describe('PrismaService lifecycle', () => {
  let service: PrismaService;

  beforeEach(() => {
    service = Object.create(PrismaService.prototype) as PrismaService;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should connect to the database during module initialization', async () => {
    const connectSpy = jest
      .spyOn(service, '$connect')
      .mockResolvedValue(undefined);

    const logSpy = jest.spyOn(console, 'log').mockImplementation();

    await service.onModuleInit();

    expect(connectSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      'Successfully connected to PostgreSQL database.',
    );
  });

  it('should disconnect from the database during module destruction', async () => {
    const disconnectSpy = jest
      .spyOn(service, '$disconnect')
      .mockResolvedValue(undefined);

    const logSpy = jest.spyOn(console, 'log').mockImplementation();

    await service.onModuleDestroy();

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      'Prisma database connection closed.',
    );
  });
});
