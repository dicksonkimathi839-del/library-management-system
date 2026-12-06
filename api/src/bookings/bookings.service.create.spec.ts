import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from './bookings.service';

describe('BookingsService creation and retrieval', () => {
  let service: BookingsService;
  let prisma: PrismaService;

  const transactionMock = {
    $queryRaw: jest.fn(),
    space: {
      findUnique: jest.fn(),
    },
    booking: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      booking: {
        findMany: jest.fn(),
      },
      $transaction: jest.fn(),
    } as unknown as PrismaService;

    service = new BookingsService(prisma);

    transactionMock.$queryRaw.mockResolvedValue([]);
    transactionMock.space.findUnique.mockResolvedValue({
      id: 1,
      name: 'Study Room',
      isActive: true,
    });
    transactionMock.booking.findFirst.mockResolvedValue(null);
    transactionMock.booking.create.mockResolvedValue({
      id: 12,
      userId: 1,
      spaceId: 1,
      status: BookingStatus.PENDING,
      space: { id: 1, name: 'Study Room' },
    });

    (prisma.$transaction as jest.Mock).mockImplementation(
      (callback: (tx: typeof transactionMock) => Promise<unknown>) =>
        callback(transactionMock),
    );
  });

  const validDto = () => ({
    spaceId: 1,
    startAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    endAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
    notes: 'Test booking',
  });

  it('should reject invalid date values', async () => {
    await expect(
      service.create(1, {
        ...validDto(),
        startAt: 'invalid-date',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should reject an end time earlier than the start time', async () => {
    const dto = validDto();

    await expect(
      service.create(1, {
        ...dto,
        endAt: new Date(
          new Date(dto.startAt).getTime() - 60 * 60 * 1000,
        ).toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should reject a booking with a start time in the past', async () => {
    await expect(
      service.create(1, {
        ...validDto(),
        startAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should reject a nonexistent booking space', async () => {
    transactionMock.space.findUnique.mockResolvedValue(null);

    await expect(
      service.create(1, validDto()),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(transactionMock.booking.create).not.toHaveBeenCalled();
  });

  it('should reject an inactive booking space', async () => {
    transactionMock.space.findUnique.mockResolvedValue({
      id: 1,
      name: 'Study Room',
      isActive: false,
    });

    await expect(
      service.create(1, validDto()),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(transactionMock.booking.create).not.toHaveBeenCalled();
  });

  it('should reject an overlapping booking', async () => {
    transactionMock.booking.findFirst.mockResolvedValue({
      id: 9,
      status: BookingStatus.CONFIRMED,
    });

    await expect(
      service.create(1, validDto()),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(transactionMock.$queryRaw).toHaveBeenCalled();
    expect(transactionMock.booking.create).not.toHaveBeenCalled();
  });

  it('should create a booking when the space is available', async () => {
    const result = await service.create(1, validDto());

    expect(result.id).toBe(12);
    expect(result.status).toBe(BookingStatus.PENDING);
    expect(transactionMock.$queryRaw).toHaveBeenCalled();
    expect(transactionMock.booking.findFirst).toHaveBeenCalled();
    expect(transactionMock.booking.create).toHaveBeenCalled();
  });

  it('should retrieve bookings belonging to a specific user', async () => {
    (prisma.booking.findMany as jest.Mock).mockResolvedValue([
      { id: 1, userId: 5 },
    ]);

    const result = await service.findMine(5);

    expect(result).toHaveLength(1);
    expect(prisma.booking.findMany).toHaveBeenCalledWith({
      where: { userId: 5 },
      include: { space: true },
      orderBy: { startAt: 'asc' },
    });
  });

  it('should retrieve all bookings with user and space details', async () => {
    (prisma.booking.findMany as jest.Mock).mockResolvedValue([
      { id: 1, userId: 5, spaceId: 1 },
    ]);

    const result = await service.findAll();

    expect(result).toHaveLength(1);
    expect(prisma.booking.findMany).toHaveBeenCalledWith({
      include: {
        space: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  });
});
