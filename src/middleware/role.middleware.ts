import { Response, NextFunction } from "express";
import { AuthRequest } from "./auth.middleware";

export const isAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): any => {
  const role = req.user?.role;
  if (role !== "ADMIN" && role !== "SUPERADMIN") {
    return res.status(403).json({ message: "Akses ditolak. Khusus Admin." });
  }
  next();
};
