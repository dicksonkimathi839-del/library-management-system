
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: number, dto: CreateBookingDto) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);

    if (
      Number.isNaN(startAt.getTime()) ||
      Number.isNaN(endAt.getTime()) ||
      startAt >= endAt
    ) {
      throw new BadRequestException(
        'A valid start time earlier than the end time is required.',
      );
    }

    if (startAt <= new Date()) {
      throw new BadRequestException(
        'Booking must start in the future.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(73421, ${dto.spaceId})
      `;

      const space = await tx.space.findUnique({
        where: { id: dto.spaceId },
      });

      if (!space || !space.isActive) {
        throw new NotFoundException('Active booking space not found.');
      }

      const conflict = await tx.booking.findFirst({
        where: {
          spaceId: dto.spaceId,
          status: {
            in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
          },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
      });

      if (conflict) {
        throw new ConflictException(
          'This space is already booked during the selected time.',
        );
      }

      return tx.booking.create({
        data: {
          userId,
          spaceId: dto.spaceId,
          startAt,
          endAt,
          notes: dto.notes,
        },
        include: { space: true },
      });
    });
  }

  async findMine(userId: number) {
    return this.prisma.booking.findMany({
      where: { userId },
      include: { space: true },
      orderBy: { startAt: 'asc' },
    });
  }

  async findAll() {
    return this.prisma.booking.findMany({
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
  }

  async updateStatus(id: number, status: BookingStatus) {
    const booking = await this.prisma.booking.findUnique({
      where: { id },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found.');
    }

    const allowedTransitions: Record<BookingStatus, BookingStatus[]> = {
      [BookingStatus.PENDING]: [
        BookingStatus.CONFIRMED,
        BookingStatus.CANCELLED,
      ],
      [BookingStatus.CONFIRMED]: [
        BookingStatus.COMPLETED,
        BookingStatus.CANCELLED,
      ],
      [BookingStatus.CANCELLED]: [],
      [BookingStatus.COMPLETED]: [],
    };

    if (!allowedTransitions[booking.status].includes(status)) {
      throw new BadRequestException(
        `Cannot change booking status from ${booking.status} to ${status}.`,
      );
    }

    return this.prisma.booking.update({
      where: { id },
      data: { status },
      include: { space: true },
    });
  }
}
