import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { SpacesService } from './spaces.service';

describe('SpacesService', () => {
  let service: SpacesService;
  let prisma: PrismaService;
  let bookingsService: BookingsService;

  const mockSpace = {
    id: 3,
    name: 'Study Room',
    description: 'Library study room',
    capacity: 1,
    isActive: true,
  };

  const mockDto = {
    space: 'Study Room',
    date: '2030-06-15',
    startTime: '09:00',
    endTime: '10:00',
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      space: {
        upsert: jest.fn(),
      },
    } as unknown as PrismaService;

    bookingsService = {
      create: jest.fn(),
      findMine: jest.fn(),
    } as unknown as BookingsService;

    service = new SpacesService(prisma, bookingsService);
  });

  it('should reject a booking when end time is before start time', async () => {
    await expect(
      service.createBooking(10, {
        ...mockDto,
        startTime: '11:00',
        endTime: '10:00',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.space.upsert).not.toHaveBeenCalled();
    expect(bookingsService.create).not.toHaveBeenCalled();
  });

  it('should reject a booking when start and end times are equal', async () => {
    await expect(
      service.createBooking(10, {
        ...mockDto,
        startTime: '09:00',
        endTime: '09:00',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should reject an invalid booking date', async () => {
    await expect(
      service.createBooking(10, {
        ...mockDto,
        date: '2030-02-30',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.space.upsert).not.toHaveBeenCalled();
  });

  it('should create or retrieve a space and delegate booking creation', async () => {
    (prisma.space.upsert as jest.Mock).mockResolvedValue(mockSpace);

    const expectedBooking = {
      id: 20,
      spaceId: 3,
      userId: 10,
    };

    (bookingsService.create as jest.Mock).mockResolvedValue(
      expectedBooking,
    );

    const result = await service.createBooking(10, mockDto);

    expect(prisma.space.upsert).toHaveBeenCalledWith({
      where: { name: 'Study Room' },
      update: {},
      create: {
        name: 'Study Room',
        description: 'Library study room',
        capacity: 1,
        isActive: true,
      },
    });

    expect(bookingsService.create).toHaveBeenCalledWith(10, {
      spaceId: 3,
      startAt: '2030-06-15T09:00:00.000Z',
      endAt: '2030-06-15T10:00:00.000Z',
    });

    expect(result).toEqual(expectedBooking);
  });

  it('should return the formatted bookings for a user', async () => {
    const createdAt = new Date('2030-06-01T08:00:00.000Z');

    const bookings = [
      {
        id: 20,
        space: { name: 'Study Room' },
        startAt: new Date('2030-06-15T09:00:00.000Z'),
        endAt: new Date('2030-06-15T10:00:00.000Z'),
        userId: 10,
        status: 'CONFIRMED',
        createdAt,
      },
    ];

    (bookingsService.findMine as jest.Mock).mockResolvedValue(bookings);

    const result = await service.getMyBookings(10);

    expect(bookingsService.findMine).toHaveBeenCalledWith(10);

    expect(result).toEqual([
      {
        id: 20,
        space: 'Study Room',
        date: '2030-06-15',
        startTime: '09:00',
        endTime: '10:00',
        userId: 10,
        status: 'CONFIRMED',
        createdAt,
      },
    ]);
  });

  it('should return an empty list when the user has no bookings', async () => {
    (bookingsService.findMine as jest.Mock).mockResolvedValue([]);

    const result = await service.getMyBookings(10);

    expect(result).toEqual([]);
  });
});
