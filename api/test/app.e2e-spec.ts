import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import request = require('supertest');

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Library Management API (E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let passwordHash: string;

  const userRecord = {
    id: 1,
    name: 'Test Patron',
    email: 'patron@example.com',
    password: '',
    role: 'PATRON',
    createdAt: new Date(),
  };

  const prismaMock = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };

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

  async function getPatronToken(): Promise<string> {
    return jwtService.signAsync({
      sub: userRecord.id,
      email: userRecord.email,
    });
  }

  beforeAll(async () => {
    process.env.JWT_SECRET = 'library-e2e-test-secret-2026';

    passwordHash = await bcrypt.hash('StrongPass123!', 4);
    userRecord.password = passwordHash;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();

    app.enableCors();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    jwtService = app.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();

    prismaMock.user.findUnique.mockResolvedValue(userRecord);

    prismaMock.user.create.mockResolvedValue({
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      role: userRecord.role,
      createdAt: userRecord.createdAt,
    });

    transactionMock.$queryRaw.mockResolvedValue([]);

    transactionMock.space.findUnique.mockResolvedValue({
      id: 1,
      name: 'Study Room',
      isActive: true,
    });

    transactionMock.booking.findFirst.mockResolvedValue(null);

    transactionMock.booking.create.mockResolvedValue({
      id: 12,
      userId: userRecord.id,
      spaceId: 1,
      status: 'PENDING',
      space: {
        id: 1,
        name: 'Study Room',
      },
    });

    prismaMock.$transaction.mockImplementation(
      (callback: (tx: typeof transactionMock) => Promise<unknown>) =>
        callback(transactionMock),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Authentication', () => {
    it('POST /auth/register - registers a user', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: 'Test Patron',
          email: 'patron@example.com',
          password: 'StrongPass123!',
        })
        .expect(201);

      expect(response.body.message).toBe('Registration successful.');
      expect(response.body.user.email).toBe('patron@example.com');
      expect(response.body.user).not.toHaveProperty('password');
      expect(prismaMock.user.create).toHaveBeenCalled();
    });

    it('POST /auth/login - returns a JWT for valid credentials', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'patron@example.com',
          password: 'StrongPass123!',
        })
        .expect(200);

      expect(response.body.message).toBe('Login successful.');
      expect(response.body.access_token).toBeDefined();
      expect(response.body.token_type).toBe('Bearer');
    });

    it('POST /auth/login - rejects an incorrect password', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'patron@example.com',
          password: 'WrongPass123!',
        })
        .expect(401);

      expect(response.body.message).toBe('Invalid email or password.');
    });

    it('POST /auth/register - rejects invalid registration data', async () => {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: '',
          email: 'not-an-email',
          password: 'short',
        })
        .expect(400);
    });
  });

  describe('Authorization', () => {
    it('GET /users/profile - rejects unauthenticated requests', async () => {
      await request(app.getHttpServer())
        .get('/users/profile')
        .expect(401);
    });

    it('POST /books - rejects a patron without librarian privileges', async () => {
      const token = await getPatronToken();

      await request(app.getHttpServer())
        .post('/books')
        .set('Authorization', `Bearer ${token}`)
        .send({})
        .expect(403);
    });

    it('GET /users/profile - returns the authenticated user profile', async () => {
      const token = await getPatronToken();

      const response = await request(app.getHttpServer())
        .get('/users/profile')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.user.email).toBe(userRecord.email);
      expect(response.body.user.role).toBe('PATRON');
    });
  });

  describe('Bookings', () => {
    it('POST /bookings - rejects unauthenticated requests', async () => {
      await request(app.getHttpServer())
        .post('/bookings')
        .send({})
        .expect(401);
    });

    it('POST /bookings - rejects an end time before the start time', async () => {
      const token = await getPatronToken();

      const startAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
      const endAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

      await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', `Bearer ${token}`)
        .send({
          spaceId: 1,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
        })
        .expect(400);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it('POST /bookings - rejects an overlapping booking', async () => {
      const token = await getPatronToken();

      transactionMock.booking.findFirst.mockResolvedValue({
        id: 9,
        spaceId: 1,
        status: 'CONFIRMED',
      });

      const startAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
      const endAt = new Date(Date.now() + 4 * 60 * 60 * 1000);

      await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', `Bearer ${token}`)
        .send({
          spaceId: 1,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
        })
        .expect(409);

      expect(transactionMock.$queryRaw).toHaveBeenCalled();
      expect(transactionMock.booking.create).not.toHaveBeenCalled();
    });

    it('POST /bookings - creates a booking when the time is available', async () => {
      const token = await getPatronToken();

      const startAt = new Date(Date.now() + 5 * 60 * 60 * 1000);
      const endAt = new Date(Date.now() + 6 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .post('/bookings')
        .set('Authorization', `Bearer ${token}`)
        .send({
          spaceId: 1,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          notes: 'E2E test booking',
        })
        .expect(201);

      expect(response.body.id).toBe(12);
      expect(transactionMock.$queryRaw).toHaveBeenCalled();
      expect(transactionMock.booking.create).toHaveBeenCalled();
    });
  });
});
