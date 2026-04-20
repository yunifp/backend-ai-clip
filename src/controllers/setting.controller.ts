import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const settingController = {
  // 1. Ambil semua setting (untuk ditampilkan di tabel/form Admin)
  getAllSettings: async (req: Request, res: Response): Promise<any> => {
    try {
      const settings = await prisma.systemSetting.findMany();
      res.status(200).json(settings);
    } catch (error) {
      res.status(500).json({ message: "Gagal mengambil pengaturan sistem." });
    }
  },

  // 2. Update setting berdasarkan Key
  updateSetting: async (req: Request, res: Response): Promise<any> => {
    try {
      const { key } = req.params;
      const { value, description } = req.body;

      // Cek apakah setting tersebut ada
      const existing = await prisma.systemSetting.findUnique({
        where: { key : String(key) },
      });
      if (!existing) {
        return res
          .status(404)
          .json({ message: `Setting dengan key ${key} tidak ditemukan.` });
      }

      const updated = await prisma.systemSetting.update({
        where: { key : String(key) },
        data: {
          value: value.toString(), // Pastikan disimpan sebagai string sesuai schema
          description,
        },
      });

      res.status(200).json({
        message: `Pengaturan ${key} berhasil diperbarui.`,
        data: updated,
      });
    } catch (error) {
      res.status(500).json({ message: "Gagal memperbarui pengaturan." });
    }
  },
};
