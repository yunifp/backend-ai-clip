import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { prisma } from "../lib/prisma";
import { sendEmail, generateOTP } from "../lib/mailer";

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const generateToken = (userId: string, role: string) => {
  return jwt.sign({ id: userId, role }, process.env.JWT_SECRET as string, { expiresIn: "7d" });
};

export const authController = {
  // 1. REGISTER MANUAL (Minta OTP)
  register: async (req: Request, res: Response): Promise<any> => {
    try {
      const { email, password, fullName } = req.body;

      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        if (existingUser.isVerified) return res.status(400).json({ message: "Email sudah terdaftar." });
        // Jika belum verified, hapus yang lama agar bisa daftar ulang
        await prisma.user.delete({ where: { email } });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: { email, password: hashedPassword, fullName, isVerified: false },
      });

      const otp = generateOTP();
      await prisma.otpCode.create({
        data: { email, code: otp, type: "REGISTER", expiresAt: new Date(Date.now() + 10 * 60000) }, // 10 Menit
      });

      await sendEmail(email, "Kode Verifikasi Pendaftaran", `Kode OTP Anda adalah: ${otp}. Berlaku selama 10 menit.`);

      res.status(201).json({ message: "Registrasi berhasil. Silakan cek email Anda untuk kode OTP." });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan pada server." });
    }
  },

  // 2. VERIFIKASI OTP REGISTRASI
  verifyRegisterOtp: async (req: Request, res: Response): Promise<any> => {
    try {
      const { email, otp } = req.body;

      const validOtp = await prisma.otpCode.findFirst({
        where: { email, code: otp, type: "REGISTER", expiresAt: { gt: new Date() } },
      });

      if (!validOtp) return res.status(400).json({ message: "OTP tidak valid atau sudah kadaluarsa." });

      const user = await prisma.user.update({
        where: { email },
        data: { isVerified: true },
      });

      await prisma.otpCode.deleteMany({ where: { email, type: "REGISTER" } });

      const token = generateToken(user.id, user.role);
      res.status(200).json({ message: "Email berhasil diverifikasi.", token, user });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  },

  // 3. LOGIN MANUAL
  login: async (req: Request, res: Response): Promise<any> => {
    try {
      const { email, password } = req.body;
      const user = await prisma.user.findUnique({ where: { email } });

      if (!user) return res.status(404).json({ message: "Akun tidak ditemukan." });
      if (!user.isActive) return res.status(403).json({ message: "Akun Anda ditangguhkan." });
      if (!user.isVerified) return res.status(403).json({ message: "Akun belum diverifikasi OTP." });
      if (!user.password) return res.status(400).json({ message: "Akun ini terdaftar via Google. Silakan login dengan Google." });

      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) return res.status(401).json({ message: "Password salah." });

      const token = generateToken(user.id, user.role);
      res.status(200).json({ message: "Login berhasil", token, user });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  },

  // 4. GOOGLE AUTH (Cek status)
  googleAuth: async (req: Request, res: Response): Promise<any> => {
    try {
      const { credential } = req.body;
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
      const payload = ticket.getPayload();
      
      if (!payload?.email) return res.status(400).json({ message: "Email tidak didapatkan dari Google." });

      const { sub: googleId, email, name: fullName, picture: avatarUrl } = payload;
      let user = await prisma.user.findUnique({ where: { email } });

      if (user) {
        if (!user.isActive) return res.status(403).json({ message: "Akun Anda ditangguhkan." });
        if (!user.password) {
            // JIKA BELUM SET PASSWORD (kasus terputus di tengah jalan sebelumnya)
            return res.status(202).json({
                message: "Silakan set password Anda untuk menyelesaikan registrasi Google.",
                requirePassword: true,
                googleData: { email, googleId, fullName, avatarUrl }
            });
        }
        
        // Login normal
        if (!user.googleId || user.avatarUrl !== avatarUrl) {
          user = await prisma.user.update({ where: { email }, data: { googleId, avatarUrl } });
        }
        const token = generateToken(user.id, user.role);
        return res.status(200).json({ message: "Google Login berhasil", token, user });
      }

      // JIKA USER BARU
      res.status(202).json({
        message: "Akun baru. Silakan set password Anda untuk menyelesaikan registrasi Google.",
        requirePassword: true,
        googleData: { email, googleId, fullName, avatarUrl }
      });
    } catch (error) {
      res.status(500).json({ message: "Gagal autentikasi dengan Google." });
    }
  },

  // 5. PENYELESAIAN GOOGLE (Set Password)
  googleCompleteRegistration: async (req: Request, res: Response): Promise<any> => {
    try {
      const { email, googleId, fullName, avatarUrl, password } = req.body;
      
      const existingUser = await prisma.user.findUnique({ where: { email } });
      const hashedPassword = await bcrypt.hash(password, 10);

      let user;
      if (existingUser) {
          user = await prisma.user.update({
              where: { email },
              data: { password: hashedPassword, googleId, avatarUrl, isVerified: true }
          });
      } else {
          user = await prisma.user.create({
            data: { email, googleId, fullName, avatarUrl, password: hashedPassword, isVerified: true },
          });
      }

      const token = generateToken(user.id, user.role);
      res.status(201).json({ message: "Registrasi Google selesai", token, user });
    } catch (error) {
      res.status(500).json({ message: "Gagal menyelesaikan registrasi." });
    }
  },

  // 6. FORGOT PASSWORD (Minta OTP)
  forgotPassword: async (req: Request, res: Response): Promise<any> => {
    try {
      const { email } = req.body;
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) return res.status(404).json({ message: "Email tidak ditemukan." });

      const otp = generateOTP();
      await prisma.otpCode.create({
        data: { email, code: otp, type: "FORGOT_PASSWORD", expiresAt: new Date(Date.now() + 10 * 60000) },
      });

      await sendEmail(email, "Reset Password", `Kode OTP reset password Anda: ${otp}`);
      res.status(200).json({ message: "Kode OTP telah dikirim ke email." });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  },

  // 7. RESET PASSWORD (Verifikasi OTP & Ganti Password)
  resetPassword: async (req: Request, res: Response): Promise<any> => {
    try {
      const { email, otp, newPassword } = req.body;

      const validOtp = await prisma.otpCode.findFirst({
        where: { email, code: otp, type: "FORGOT_PASSWORD", expiresAt: { gt: new Date() } },
      });

      if (!validOtp) return res.status(400).json({ message: "OTP tidak valid atau kadaluarsa." });

      const user = await prisma.user.findUnique({ where: { email } });
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      
      await prisma.user.update({
        where: { email },
        data: { password: hashedPassword },
      });

      await prisma.otpCode.deleteMany({ where: { email, type: "FORGOT_PASSWORD" } });

      // Catat log & Notifikasi
      await prisma.notification.create({
        data: { userId: user?.id, title: "Keamanan Akun", message: "Password Anda berhasil direset menggunakan fitur Lupa Password." }
      });

      res.status(200).json({ message: "Password berhasil diubah. Silakan login." });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  }
};