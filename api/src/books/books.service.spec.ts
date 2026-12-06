import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BooksService } from './books.service';

describe('BooksService', () => {
  let service: BooksService;
  let prisma: PrismaService;

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      genre: {
        findUnique: jest.fn(),
      },
      book: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn(),
    } as unknown as PrismaService;

    service = new BooksService(prisma);
  });

  const mockBook = {
    id: 1,
    title: ' Clean Code ',
    author: ' Robert Martin ',
    isbn: ' 9780132350884 ',
    totalCopies: 10,
    availableCopies: 10,
    genreId: 1,
    description: 'Software development book',
    publicationYear: 2008,
  };

  it('should create a book when the genre exists', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      name: 'Technology',
    });

    (prisma.book.create as jest.Mock).mockResolvedValue({
      ...mockBook,
      title: 'Clean Code',
      author: 'Robert Martin',
      isbn: '9780132350884',
      genre: { id: 1 },
    });

    const result = await service.create(mockBook);

    expect(prisma.genre.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
    });

    expect(prisma.book.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Clean Code',
          author: 'Robert Martin',
          isbn: '9780132350884',
          totalCopies: 10,
          availableCopies: 10,
          genreId: 1,
        }),
      }),
    );

    expect(result.title).toBe('Clean Code');
  });

  it('should reject book creation when the genre does not exist', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.create(mockBook),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.book.create).not.toHaveBeenCalled();
  });

  it('should return books with search and pagination metadata', async () => {
    const books = [{ id: 1, title: 'Clean Code' }];

    (prisma.book.findMany as jest.Mock).mockResolvedValue(books);
    (prisma.book.count as jest.Mock).mockResolvedValue(25);

    (prisma.$transaction as jest.Mock).mockResolvedValue([
      books,
      25,
    ]);

    const result = await service.findAll(
      2,
      ' Clean ',
      2,
      10,
    );

    expect(prisma.book.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          genreId: 2,
          OR: [
            {
              title: {
                contains: 'Clean',
                mode: 'insensitive',
              },
            },
            {
              author: {
                contains: 'Clean',
                mode: 'insensitive',
              },
            },
          ],
        },
        skip: 10,
        take: 10,
      }),
    );

    expect(result).toEqual({
      data: books,
      meta: {
        total: 25,
        page: 2,
        limit: 10,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true,
      },
    });
  });

  it('should throw NotFoundException when a book does not exist', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.findOne(999),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should reject reducing total copies below the borrowed quantity', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      totalCopies: 10,
      availableCopies: 6,
    });

    await expect(
      service.update(1, { totalCopies: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.book.update).not.toHaveBeenCalled();
  });

  it('should update available copies when total copies change', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      totalCopies: 10,
      availableCopies: 6,
      genre: { id: 1 },
    });

    (prisma.book.update as jest.Mock).mockResolvedValue({
      id: 1,
      totalCopies: 12,
      availableCopies: 8,
    });

    const result = await service.update(1, {
      totalCopies: 12,
    });

    expect(prisma.book.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: {
          totalCopies: 12,
          availableCopies: 8,
        },
      }),
    );

    expect(result.availableCopies).toBe(8);
  });

  it('should delete an existing book', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      title: 'Clean Code',
    });

    (prisma.book.delete as jest.Mock).mockResolvedValue({
      id: 1,
      title: 'Clean Code',
    });

    const result = await service.remove(1);

    expect(prisma.book.delete).toHaveBeenCalledWith({
      where: { id: 1 },
    });

    expect(result.id).toBe(1);
  });


  it('should return an empty result for a blank search on the first page', async () => {
    (prisma.$transaction as jest.Mock).mockResolvedValue([[], 0]);

    const result = await service.findAll(
      undefined,
      '   ',
      1,
      10,
    );

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(result).toEqual({
      data: [],
      meta: {
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
  });

  it('should update a book title and genre when the new genre exists', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      totalCopies: 10,
      availableCopies: 10,
      genre: { id: 1 },
    });

    (prisma.genre.findUnique as jest.Mock).mockResolvedValue({
      id: 2,
      name: 'Programming',
    });

    (prisma.book.update as jest.Mock).mockResolvedValue({
      id: 1,
      title: 'Updated Title',
      genreId: 2,
      genre: { id: 2, name: 'Programming' },
    });

    const result = await service.update(1, {
      title: 'Updated Title',
      genreId: 2,
    });

    expect(prisma.book.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: {
          title: 'Updated Title',
          genre: { connect: { id: 2 } },
        },
        include: { genre: true },
      }),
    );

    expect(result.title).toBe('Updated Title');
  });

  it('should reject updating a book to a genre that does not exist', async () => {
    (prisma.book.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      totalCopies: 10,
      availableCopies: 10,
      genre: { id: 1 },
    });

    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.update(1, { genreId: 999 }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.book.update).not.toHaveBeenCalled();
  });

});
