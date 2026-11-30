import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class SpacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingsService: BookingsService,
  ) {}

  async createBooking(userId: number, dto: CreateBookingDto) {
    if (dto.startTime >= dto.endTime) {
      throw new BadRequestException(
        'End time must be later than start time.',
      );
    }

    const date = new Date(`${dto.date}T00:00:00.000Z`);

    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== dto.date
    ) {
      throw new BadRequestException('Invalid booking date.');
    }

    const startAt = new Date(
      `${dto.date}T${dto.startTime}:00.000Z`,
    );
    const endAt = new Date(
      `${dto.date}T${dto.endTime}:00.000Z`,
    );

    const space = await this.prisma.space.upsert({
      where: { name: dto.space },
      update: {},
      create: {
        name: dto.space,
        description: `Library ${dto.space.toLowerCase()}`,
        capacity: 1,
        isActive: true,
      },
    });

    return this.bookingsService.create(userId, {
      spaceId: space.id,
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
    });
  }

  async getMyBookings(userId: number) {
    const bookings = await this.bookingsService.findMine(userId);

    return bookings.map((booking) => ({
      id: booking.id,
      space: booking.space.name,
      date: booking.startAt.toISOString().slice(0, 10),
      startTime: booking.startAt.toISOString().slice(11, 16),
      endTime: booking.endAt.toISOString().slice(11, 16),
      userId: booking.userId,
      status: booking.status,
      createdAt: booking.createdAt,
    }));
  }
}
