import type { NextFunction, Request, Response } from 'express';
import type { RoleName } from '../constants/auth.constant';
import { AppError } from '../errors/AppError';

export const requireRole =
  (...roles: RoleName[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    next();
  };
