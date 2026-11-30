import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { Role } from '@prisma/client';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

import { BorrowRequestsService } from './borrow-requests.service';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { UpdateBorrowRequestStatusDto } from './dto/update-borrow-request-status.dto';

interface AuthenticatedRequest {
  user: {
    id: number;
    name: string;
    email: string;
    role: Role;
  };
}

@Controller('borrow-requests')
export class BorrowRequestsController {
  constructor(
    private readonly borrowRequestsService: BorrowRequestsService,
  ) {}

  // Patron creates a borrow request.
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.PATRON)
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateBorrowRequestDto,
  ) {
    return this.borrowRequestsService.create(
      request.user.id,
      dto,
    );
  }

  // Authenticated user views their own requests.
  @Get('mine')
  @UseGuards(JwtAuthGuard)
  findMine(@Req() request: AuthenticatedRequest) {
    return this.borrowRequestsService.findMine(
      request.user.id,
    );
  }

  // Patron cancels their own pending request.
  @Patch(':id/cancel')
  @UseGuards(JwtAuthGuard)
  cancelMine(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.borrowRequestsService.cancelMine(
      id,
      request.user.id,
    );
  }

  // Librarian views all borrow requests.
  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  findAll() {
    return this.borrowRequestsService.findAll();
  }

  // Librarian views one borrow request.
  @Get('admin/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.borrowRequestsService.findOne(id);
  }

  // Librarian approves, rejects, marks borrowed, overdue, or returned.
  @Patch('admin/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.LIBRARIAN)
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBorrowRequestStatusDto,
  ) {
    return this.borrowRequestsService.updateStatus(
      id,
      dto,
    );
  }
}
