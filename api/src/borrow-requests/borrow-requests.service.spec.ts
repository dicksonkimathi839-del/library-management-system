import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BorrowStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BorrowRequestsService } from './borrow-requests.service';

describe('BorrowRequestsService', () => {
  let service: BorrowRequestsService;
  let prisma: PrismaService;

  const tx = {
    borrowRequest: {
      updateMany: jest.fn(),
      findUnique: jest.fn(),
    },
    book: {
      updateMany: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockRequest = {
    id: 1,
    userId: 10,
    bookId: 5,
    status: BorrowStatus.REQUESTED,
    dueDate: null,
    book: {
      id: 5,
      title: 'Clean Code',
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      book: {
        findUnique: jest.fn(),
      },
      borrowRequest: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(),
    } as unknown as PrismaService;

    service = new BorrowRequestsService(prisma);

    (prisma.$transaction as jest.Mock).mockImplementation(
      (callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );
  });

  it('should create a borrow request when copies are available', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 5,
      availableCopies: 3,
    });

    (prisma.borrowRequest.create as jest.Mock).mockResolvedValue(
      mockRequest,
    );

    const result = await service.create(10, {
      bookId: 5,
      notes: 'Request for study',
    });

    expect(prisma.borrowRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: 10,
          bookId: 5,
          notes: 'Request for study',
        },
      }),
    );

    expect(result).toEqual(mockRequest);
  });

  it('should reject a request for a nonexistent book', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.create(10, { bookId: 999 }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.borrowRequest.create).not.toHaveBeenCalled();
  });

  it('should reject a request when no copies are available', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 5,
      availableCopies: 0,
    });

    await expect(
      service.create(10, { bookId: 5 }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.borrowRequest.create).not.toHaveBeenCalled();
  });

  it('should reject cancellation of another user request', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue({
      ...mockRequest,
      userId: 20,
    });

    await expect(
      service.cancelMine(1, 10),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
  });

  it('should reject cancellation of a processed request', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue({
      ...mockRequest,
      status: BorrowStatus.APPROVED,
    });

    await expect(
      service.cancelMine(1, 10),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
  });

  it('should cancel the owner pending request', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock)
      .mockResolvedValueOnce(mockRequest)
      .mockResolvedValueOnce({
        ...mockRequest,
        status: BorrowStatus.CANCELLED,
      });

    (prisma.borrowRequest.updateMany as jest.Mock).mockResolvedValue({
      count: 1,
    });

    const result = await service.cancelMine(1, 10);

    expect(prisma.borrowRequest.updateMany).toHaveBeenCalledWith({
      where: {
        id: 1,
        userId: 10,
        status: BorrowStatus.REQUESTED,
      },
      data: {
        status: BorrowStatus.CANCELLED,
      },
    });

    expect(result?.status).toBe(BorrowStatus.CANCELLED);
  });

  it('should reject a request when its due date is in the past', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue(
      mockRequest,
    );

    await expect(
      service.updateStatus(1, {
        status: BorrowStatus.APPROVED,
        dueDate: '2020-01-01T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should approve a request and reserve one available copy', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue(
      mockRequest,
    );

    tx.borrowRequest.updateMany.mockResolvedValue({ count: 1 });
    tx.book.updateMany.mockResolvedValue({ count: 1 });
    tx.borrowRequest.findUnique.mockResolvedValue({
      ...mockRequest,
      status: BorrowStatus.APPROVED,
      book: { id: 5, title: 'Clean Code' },
    });

    const result = await service.updateStatus(1, {
      status: BorrowStatus.APPROVED,
    });

    expect(tx.borrowRequest.updateMany).toHaveBeenCalled();
    expect(tx.book.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 5,
          availableCopies: { gt: 0 },
        },
        data: {
          availableCopies: { decrement: 1 },
        },
      }),
    );

    expect(result?.status).toBe(BorrowStatus.APPROVED);
  });

  it('should reject approval when no copies remain', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue(
      mockRequest,
    );

    tx.borrowRequest.updateMany.mockResolvedValue({ count: 1 });
    tx.book.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateStatus(1, {
        status: BorrowStatus.APPROVED,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should reject a borrow request', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock)
      .mockResolvedValueOnce(mockRequest)
      .mockResolvedValueOnce({
        ...mockRequest,
        status: BorrowStatus.REJECTED,
      });

    (prisma.borrowRequest.updateMany as jest.Mock).mockResolvedValue({
      count: 1,
    });

    const result = await service.updateStatus(1, {
      status: BorrowStatus.REJECTED,
    });

    expect(result?.status).toBe(BorrowStatus.REJECTED);
  });

  it('should reject marking a request as borrowed before approval', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue(
      mockRequest,
    );

    await expect(
      service.updateStatus(1, {
        status: BorrowStatus.BORROWED,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
  });

  it('should mark an approved request as borrowed', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        ...mockRequest,
        status: BorrowStatus.APPROVED,
      })
      .mockResolvedValueOnce({
        ...mockRequest,
        status: BorrowStatus.BORROWED,
      });

    (prisma.borrowRequest.updateMany as jest.Mock).mockResolvedValue({
      count: 1,
    });

    const result = await service.updateStatus(1, {
      status: BorrowStatus.BORROWED,
    });

    expect(result?.status).toBe(BorrowStatus.BORROWED);
  });

  it('should reject marking a request overdue before its due date', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue({
      ...mockRequest,
      status: BorrowStatus.BORROWED,
      dueDate: new Date(Date.now() + 86400000),
    });

    await expect(
      service.updateStatus(1, {
        status: BorrowStatus.OVERDUE,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should return a borrowed book and restore one available copy', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValueOnce({
      ...mockRequest,
      status: BorrowStatus.BORROWED,
      dueDate: new Date(Date.now() + 86400000),
    });

    tx.borrowRequest.updateMany.mockResolvedValue({ count: 1 });
    tx.book.update.mockResolvedValue({});
    tx.borrowRequest.findUnique.mockResolvedValue({
      ...mockRequest,
      status: BorrowStatus.RETURNED,
      book: { id: 5, title: 'Clean Code' },
    });

    const result = await service.updateStatus(1, {
      status: BorrowStatus.RETURNED,
    });

    expect(tx.book.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: {
        availableCopies: { increment: 1 },
      },
    });

    expect(result?.status).toBe(BorrowStatus.RETURNED);
  });

  it('should reject returning a request without a due date', async () => {
    (prisma.borrowRequest.findUnique as jest.Mock).mockResolvedValue({
      ...mockRequest,
      status: BorrowStatus.BORROWED,
      dueDate: null,
    });

    await expect(
      service.updateStatus(1, {
        status: BorrowStatus.RETURNED,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
