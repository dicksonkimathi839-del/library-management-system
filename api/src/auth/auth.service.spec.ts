import {
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let jwtService: JwtService;

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      user: {
        create: jest.fn(),
        findUnique: jest.fn(),
      },
    } as unknown as PrismaService;

    jwtService = {
      signAsync: jest.fn(),
    } as unknown as JwtService;

    service = new AuthService(prisma, jwtService);
  });

  const registerDto = {
    name: ' Test User ',
    email: ' TEST@EXAMPLE.COM ',
    password: 'Password123',
  };

  const mockUser = {
    id: 1,
    name: 'Test User',
    email: 'test@example.com',
    role: 'PATRON',
    createdAt: new Date(),
  };

  it('should register a user and normalize their details', async () => {
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
    (prisma.user.create as jest.Mock).mockResolvedValue(mockUser);

    const result = await service.register(registerDto);

    expect(bcrypt.hash).toHaveBeenCalledWith('Password123', 12);

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Test User',
          email: 'test@example.com',
          password: 'hashed-password',
        },
      }),
    );

    expect(result.user).toEqual(mockUser);
    expect(result.message).toBe('Registration successful.');
  });

  it('should reject registration when the email already exists', async () => {
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');

    const duplicateError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: '6.19.3',
      },
    );

    (prisma.user.create as jest.Mock).mockRejectedValue(duplicateError);

    await expect(
      service.register(registerDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('should find a user and return a JWT after successful login', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      name: 'Test User',
      email: 'test@example.com',
      password: 'hashed-password',
      role: 'PATRON',
    });

    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (jwtService.signAsync as jest.Mock).mockResolvedValue('test-jwt-token');

    const result = await service.login({
      email: ' TEST@EXAMPLE.COM ',
      password: 'Password123',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'test@example.com' },
    });

    expect(bcrypt.compare).toHaveBeenCalledWith(
      'Password123',
      'hashed-password',
    );

    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 1,
      email: 'test@example.com',
    });

    expect(result.access_token).toBe('test-jwt-token');
    expect(result.token_type).toBe('Bearer');
    expect(result.user.email).toBe('test@example.com');
  });

  it('should reject login when the email does not exist', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.login({
        email: 'unknown@example.com',
        password: 'Password123',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(bcrypt.compare).not.toHaveBeenCalled();
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('should reject login when the password is incorrect', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      email: 'test@example.com',
      password: 'hashed-password',
    });

    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    await expect(
      service.login({
        email: 'test@example.com',
        password: 'WrongPassword',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });
});
