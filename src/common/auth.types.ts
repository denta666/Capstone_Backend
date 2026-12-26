import { Request } from 'express';
import { User } from '../entities';

export interface JwtPayload { sub: string; tv: number; typ: 'access' | 'refresh' }
export type AuthedRequest = Request & { user: User };
