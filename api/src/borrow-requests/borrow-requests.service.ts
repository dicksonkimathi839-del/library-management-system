import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { BorrowStatus } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { UpdateBorrowRequestStatusDto } from './dto/update-borrow-request-status.dto';
import { calculateFine } from './fine-calculator';

@Injectable()
export class BorrowRequestsService {
  private readonly fineRatePerDay = 20;

  constructor(private readonly prisma: PrismaService) {}

  async create(userId: number, dto: CreateBorrowRequestDto) {
    const book = await this.prisma.book.findUnique({
      where: { id: dto.bookId },
    });

    if (!book) {
      throw new NotFoundException('Book not found.');
    }

    if (book.availableCopies <= 0) {
      throw new ConflictException(
        'This book is currently unavailable for borrowing.',
      );
    }

    return this.prisma.borrowRequest.create({
      data: {
        userId,
        bookId: dto.bookId,
        notes: dto.notes,
      },
      include: { book: true },
    });
  }

  async findMine(userId: number) {
    return this.prisma.borrowRequest.findMany({
      where: { userId },
      include: { book: true },
      orderBy: { requestDate: 'desc' },
    });
  }

  async findAll() {
    return this.prisma.borrowRequest.findMany({
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        book: true,
      },
      orderBy: { requestDate: 'desc' },
    });
  }

  async findOne(id: number) {
    const request = await this.prisma.borrowRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        book: true,
      },
    });

    if (!request) {
      throw new NotFoundException('Borrow request not found.');
    }

    return request;
  }

  async cancelMine(id: number, userId: number) {
    const request = await this.findOne(id);

    if (request.userId !== userId) {
      throw new ForbiddenException(
        'You can only cancel your own borrow requests.',
      );
    }

    if (request.status !== BorrowStatus.REQUESTED) {
      throw new BadRequestException(
        'Only pending requests can be cancelled.',
      );
    }

    const result = await this.prisma.borrowRequest.updateMany({
      where: {
        id,
        userId,
        status: BorrowStatus.REQUESTED,
      },
      data: {
        status: BorrowStatus.CANCELLED,
      },
    });

    if (result.count === 0) {
      throw new ConflictException(
        'This request has already been processed.',
      );
    }

    return this.findOne(id);
  }

  async updateStatus(
    id: number,
    dto: UpdateBorrowRequestStatusDto,
  ) {
    const request = await this.findOne(id);

    if (dto.status === BorrowStatus.APPROVED) {
      if (request.status !== BorrowStatus.REQUESTED) {
        throw new BadRequestException(
          'Only requested books can be approved.',
        );
      }

      const dueDate = dto.dueDate
        ? new Date(dto.dueDate)
        : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

      if (dueDate <= new Date()) {
        throw new BadRequestException(
          'The due date must be in the future.',
        );
      }

      return this.prisma.$transaction(async (tx) => {
        // Claim the request first to prevent duplicate approvals.
        const claimed = await tx.borrowRequest.updateMany({
          where: {
            id,
            status: BorrowStatus.REQUESTED,
          },
          data: {
            status: BorrowStatus.APPROVED,
            approvedAt: new Date(),
            dueDate,
          },
        });

        if (claimed.count === 0) {
          throw new ConflictException(
            'This request has already been processed.',
          );
        }

        // Reserve one copy atomically.
        const stock = await tx.book.updateMany({
          where: {
            id: request.bookId,
            availableCopies: { gt: 0 },
          },
          data: {
            availableCopies: { decrement: 1 },
          },
        });

        if (stock.count === 0) {
          throw new ConflictException(
            'No available copies remain for this book.',
          );
        }

        return tx.borrowRequest.findUnique({
          where: { id },
          include: { book: true },
        });
      });
    }

    if (dto.status === BorrowStatus.REJECTED) {
      if (request.status !== BorrowStatus.REQUESTED) {
        throw new BadRequestException(
          'Only requested books can be rejected.',
        );
      }

      const result = await this.prisma.borrowRequest.updateMany({
        where: {
          id,
          status: BorrowStatus.REQUESTED,
        },
        data: { status: BorrowStatus.REJECTED },
      });

      if (result.count === 0) {
        throw new ConflictException(
          'This request has already been processed.',
        );
      }

      return this.findOne(id);
    }

    if (dto.status === BorrowStatus.BORROWED) {
      if (request.status !== BorrowStatus.APPROVED) {
        throw new BadRequestException(
          'Only approved requests can be marked as borrowed.',
        );
      }

      const result = await this.prisma.borrowRequest.updateMany({
        where: {
          id,
          status: BorrowStatus.APPROVED,
        },
        data: {
          status: BorrowStatus.BORROWED,
          borrowedAt: new Date(),
        },
      });

      if (result.count === 0) {
        throw new ConflictException(
          'This request has already been processed.',
        );
      }

      return this.findOne(id);
    }

    if (dto.status === BorrowStatus.OVERDUE) {
      if (request.status !== BorrowStatus.BORROWED) {
        throw new BadRequestException(
          'Only borrowed books can be marked overdue.',
        );
      }

      if (!request.dueDate || request.dueDate >= new Date()) {
        throw new BadRequestException(
          'This book is not yet overdue.',
        );
      }

      const result = await this.prisma.borrowRequest.updateMany({
        where: {
          id,
          status: BorrowStatus.BORROWED,
        },
        data: { status: BorrowStatus.OVERDUE },
      });

      if (result.count === 0) {
        throw new ConflictException(
          'This request has already been processed.',
        );
      }

      return this.findOne(id);
    }

    if (dto.status === BorrowStatus.RETURNED) {
      if (
        request.status !== BorrowStatus.BORROWED &&
        request.status !== BorrowStatus.OVERDUE
      ) {
        throw new BadRequestException(
          'Only borrowed or overdue books can be returned.',
        );
      }

      if (!request.dueDate) {
        throw new BadRequestException(
          'This request has no due date.',
        );
      }

      const returnDate = new Date();
      const fineAmount = calculateFine(
        request.dueDate,
        returnDate,
        this.fineRatePerDay,
      );

      return this.prisma.$transaction(async (tx) => {
        // Claim the return to prevent duplicate stock increments.
        const returned = await tx.borrowRequest.updateMany({
          where: {
            id,
            status: {
              in: [
                BorrowStatus.BORROWED,
                BorrowStatus.OVERDUE,
              ],
            },
          },
          data: {
            status: BorrowStatus.RETURNED,
            returnedAt: returnDate,
            fineAmount,
          },
        });

        if (returned.count === 0) {
          throw new ConflictException(
            'This book has already been returned or processed.',
          );
        }

        await tx.book.update({
          where: { id: request.bookId },
          data: {
            availableCopies: { increment: 1 },
          },
        });

        return tx.borrowRequest.findUnique({
          where: { id },
          include: { book: true },
        });
      });
    }

    throw new BadRequestException(
      `Status transition to ${dto.status} is not supported.`,
    );
  }
}
