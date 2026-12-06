import {
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GenresService } from './genres.service';

describe('GenresService', () => {
  let service: GenresService;
  let prisma: PrismaService;

  const mockGenre = {
    id: 1,
    name: 'Technology',
    description: 'Technology-related books',
  };

  const prismaError = (code: string) =>
    new Prisma.PrismaClientKnownRequestError(
      'Database constraint error',
      {
        code,
        clientVersion: '6.19.3',
      },
    );

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      genre: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    } as unknown as PrismaService;

    service = new GenresService(prisma);
  });

  it('should create a genre and trim its name', async () => {
    (prisma.genre.create as jest.Mock).mockResolvedValue(mockGenre);

    const result = await service.create({
      name: ' Technology ',
      description: 'Technology-related books',
    });

    expect(prisma.genre.create).toHaveBeenCalledWith({
      data: {
        name: 'Technology',
        description: 'Technology-related books',
      },
    });

    expect(result).toEqual(mockGenre);
  });

  it('should reject creating a genre with a duplicate name', async () => {
    (prisma.genre.create as jest.Mock).mockRejectedValue(
      prismaError('P2002'),
    );

    await expect(
      service.create({ name: 'Technology' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should return all genres with book counts in alphabetical order', async () => {
    const genres = [
      { ...mockGenre, _count: { books: 3 } },
    ];

    (prisma.genre.findMany as jest.Mock).mockResolvedValue(genres);

    const result = await service.findAll();

    expect(prisma.genre.findMany).toHaveBeenCalledWith({
      include: {
        _count: {
          select: { books: true },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    expect(result).toEqual(genres);
  });

  it('should return a genre by ID with its books', async () => {
    const genre = { ...mockGenre, books: [] };

    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(genre);

    const result = await service.findOne(1);

    expect(prisma.genre.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      include: { books: true },
    });

    expect(result).toEqual(genre);
  });

  it('should throw NotFoundException when a genre does not exist', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.findOne(999)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('should update a genre and trim its name', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(mockGenre);
    (prisma.genre.update as jest.Mock).mockResolvedValue({
      ...mockGenre,
      name: 'Science',
    });

    const result = await service.update(1, {
      name: ' Science ',
    });

    expect(prisma.genre.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { name: 'Science' },
    });

    expect(result.name).toBe('Science');
  });

  it('should reject updating a genre that does not exist', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.update(999, { name: 'Science' }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.genre.update).not.toHaveBeenCalled();
  });

  it('should reject updating to an existing genre name', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(mockGenre);
    (prisma.genre.update as jest.Mock).mockRejectedValue(
      prismaError('P2002'),
    );

    await expect(
      service.update(1, { name: 'Science' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should delete an existing genre', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(mockGenre);
    (prisma.genre.delete as jest.Mock).mockResolvedValue(mockGenre);

    const result = await service.remove(1);

    expect(prisma.genre.delete).toHaveBeenCalledWith({
      where: { id: 1 },
    });

    expect(result).toEqual(mockGenre);
  });

  it('should prevent deleting a genre associated with books', async () => {
    (prisma.genre.findUnique as jest.Mock).mockResolvedValue(mockGenre);
    (prisma.genre.delete as jest.Mock).mockRejectedValue(
      prismaError('P2003'),
    );

    await expect(service.remove(1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
