import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthRequest extends Request {
  user?: { id: string; role: string };
}

export const verifyToken = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): any => {
  const token = req.header("Authorization")?.split(" ")[1];
  if (!token)
    return res
      .status(401)
      .json({ message: "Akses ditolak. Token tidak ditemukan." });

  try {
    const verified = jwt.verify(token, process.env.JWT_SECRET as string);
    req.user = verified as { id: string; role: string };
    next();
  } catch (error) {
    res.status(403).json({ message: "Token tidak valid atau kadaluarsa." });
  }
};
