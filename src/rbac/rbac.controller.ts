import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsString, Length, MaxLength } from 'class-validator';
import { CurrentUser, RequirePermission } from '../common/decorators';
import { User } from '../entities';
import { RbacService } from './rbac.service';

export class RolePermissionsDto {
  @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(80, { each: true }) permissions!: string[];
}
export class UserRoleDto { @IsString() @Length(2, 40) role!: string }

@Controller('admin/rbac')
export class RbacController {
  constructor(private readonly rbac: RbacService) {}

  /** Peran dan izin akun yang sedang masuk. Dipakai panel admin untuk menampilkan menu yang boleh dibuka. */
  @Get('me') async me(@CurrentUser() u: User) {
    return { role: u.role, permissions: await this.rbac.permissionsOf(u.role) };
  }

  @RequirePermission('rbac.view') @Get('roles') roles() { return this.rbac.roles(); }
  @RequirePermission('rbac.view') @Get('permissions') permissions() { return this.rbac.permissions(); }

  @RequirePermission('rbac.manage') @Put('roles/:id/permissions')
  setPerms(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RolePermissionsDto) {
    return this.rbac.setRolePermissions(id, dto.permissions);
  }

  @RequirePermission('rbac.manage') @Patch('users/:id/role')
  setRole(@CurrentUser() actor: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UserRoleDto) {
    return this.rbac.setUserRole(actor.id, id, dto.role);
  }
}