import { Response } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { sendEmail, generateOTP } from "../lib/mailer";
import { AuthRequest } from "../middleware/auth.middleware";

export const userController = {
  // 1. UPDATE FOTO PROFIL
  updateAvatar: async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const userId = req.user?.id;
      if (!req.file)
        return res
          .status(400)
          .json({ message: "Tidak ada file yang diunggah." });

      const avatarUrl = `/uploads/profiles/${req.file.filename}`; // Di production ganti dengan URL S3/Cloudinary

      const user = await prisma.user.update({
        where: { id: userId },
        data: { avatarUrl },
      });

      res.status(200).json({
        message: "Foto profil berhasil diperbarui.",
        avatarUrl: user.avatarUrl,
      });
    } catch (error) {
      res.status(500).json({ message: "Gagal memperbarui foto profil." });
    }
  },

  // 2. GANTI PASSWORD (Harus tahu password lama)
  changePassword: async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const userId = req.user?.id;
      const { oldPassword, newPassword, confirmNewPassword } = req.body;

      if (newPassword !== confirmNewPassword) {
        return res
          .status(400)
          .json({ message: "Konfirmasi password baru tidak cocok." });
      }

      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user || !user.password)
        return res.status(400).json({ message: "Pengguna tidak valid." });

      const isValid = await bcrypt.compare(oldPassword, user.password);
      if (!isValid)
        return res.status(401).json({ message: "Password lama salah." });

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await prisma.user.update({
        where: { id: userId },
        data: { password: hashedPassword },
      });

      // Catat log & Notifikasi
      await prisma.notification.create({
        data: {
          userId,
          title: "Keamanan Akun",
          message: "Password Anda baru saja diubah melalui halaman profil.",
        },
      });

      res.status(200).json({ message: "Password berhasil diubah." });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  },

  // 3. REQUEST GANTI EMAIL (Kirim OTP ke Email Baru)
  requestEmailChange: async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { newEmail } = req.body;
      const exist = await prisma.user.findUnique({
        where: { email: newEmail },
      });
      if (exist)
        return res
          .status(400)
          .json({ message: "Email sudah digunakan akun lain." });

      const otp = generateOTP();
      await prisma.otpCode.create({
        data: {
          email: newEmail,
          code: otp,
          type: "CHANGE_EMAIL",
          expiresAt: new Date(Date.now() + 10 * 60000),
        },
      });

      await sendEmail(
        newEmail,
        "Verifikasi Email Baru",
        `Kode OTP untuk email baru Anda: ${otp}`,
      );
      res.status(200).json({ message: "OTP telah dikirim ke email baru." });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  },

  // 4. VERIFIKASI GANTI EMAIL
  verifyEmailChange: async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const userId = req.user?.id;
      const { newEmail, otp } = req.body;

      const validOtp = await prisma.otpCode.findFirst({
        where: {
          email: newEmail,
          code: otp,
          type: "CHANGE_EMAIL",
          expiresAt: { gt: new Date() },
        },
      });

      if (!validOtp)
        return res
          .status(400)
          .json({ message: "OTP tidak valid atau kadaluarsa." });

      await prisma.user.update({
        where: { id: userId },
        data: { email: newEmail },
      });
      await prisma.otpCode.deleteMany({
        where: { email: newEmail, type: "CHANGE_EMAIL" },
      });

      res.status(200).json({ message: "Email berhasil diubah." });
    } catch (error) {
      res.status(500).json({ message: "Terjadi kesalahan server." });
    }
  },
};
