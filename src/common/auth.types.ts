import { Request } from 'express';
import { User } from '../entities';

export interface JwtPayload {
  sub: string;
  tv: number;
  typ: 'access' | 'refresh';
  sid?: string;
  jti?: string;
  exp?: number;
}
export type AuthedRequest = Request & { user: User; sessionId?: string };
