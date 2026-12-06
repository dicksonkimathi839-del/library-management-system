
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from './bookings.service';

describe('BookingsService status transitions', () => {
  let service: BookingsService;
  let prisma: PrismaService;

  beforeEach(() => {
    prisma = {
      booking: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    } as unknown as PrismaService;

    service = new BookingsService(prisma);
  });

  it('should allow PENDING to CONFIRMED', async () => {
    (prisma.booking.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.PENDING,
    });

    (prisma.booking.update as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.CONFIRMED,
      space: {},
    });

    await expect(
      service.updateStatus(1, BookingStatus.CONFIRMED),
    ).resolves.toMatchObject({
      status: BookingStatus.CONFIRMED,
    });
  });

  it('should allow PENDING to CANCELLED', async () => {
    (prisma.booking.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.PENDING,
    });

    (prisma.booking.update as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.CANCELLED,
      space: {},
    });

    await expect(
      service.updateStatus(1, BookingStatus.CANCELLED),
    ).resolves.toMatchObject({
      status: BookingStatus.CANCELLED,
    });
  });

  it('should allow CONFIRMED to COMPLETED', async () => {
    (prisma.booking.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.CONFIRMED,
    });

    (prisma.booking.update as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.COMPLETED,
      space: {},
    });

    await expect(
      service.updateStatus(1, BookingStatus.COMPLETED),
    ).resolves.toMatchObject({
      status: BookingStatus.COMPLETED,
    });
  });

  it('should allow CONFIRMED to CANCELLED', async () => {
    (prisma.booking.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.CONFIRMED,
    });

    (prisma.booking.update as jest.Mock).mockResolvedValue({
      id: 1,
      status: BookingStatus.CANCELLED,
      space: {},
    });

    await expect(
      service.updateStatus(1, BookingStatus.CANCELLED),
    ).resolves.toMatchObject({
      status: BookingStatus.CANCELLED,
    });
  });

  it('should reject invalid status transitions', async () => {
    const invalidTransitions = [
      [BookingStatus.PENDING, BookingStatus.COMPLETED],
      [BookingStatus.PENDING, BookingStatus.PENDING],
      [BookingStatus.CONFIRMED, BookingStatus.PENDING],
      [BookingStatus.CANCELLED, BookingStatus.CONFIRMED],
      [BookingStatus.COMPLETED, BookingStatus.CANCELLED],
    ];

    for (const [currentStatus, nextStatus] of invalidTransitions) {
      (prisma.booking.findUnique as jest.Mock).mockResolvedValue({
        id: 1,
        status: currentStatus,
      });

      await expect(
        service.updateStatus(1, nextStatus as BookingStatus),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    expect(prisma.booking.update).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException for a nonexistent booking', async () => {
    (prisma.booking.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.updateStatus(999, BookingStatus.CONFIRMED),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.booking.update).not.toHaveBeenCalled();
  });
});
