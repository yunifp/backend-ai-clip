import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const serviceController = {
  // 1. CREATE: Tambah Layanan Baru
  createService: async (req: Request, res: Response): Promise<any> => {
    try {
      const { code, name, description, tokenPrice, isActive } = req.body;

      const existingCode = await prisma.service.findUnique({ where: { code } });
      if (existingCode) {
        return res
          .status(400)
          .json({ message: `Layanan dengan kode ${code} sudah ada.` });
      }

      const newService = await prisma.service.create({
        data: {
          code: code.toUpperCase(), 
          name,
          description,
          tokenPrice: parseFloat(tokenPrice),
          isActive: isActive ?? true,
        },
      });

      res.status(201).json({
        message: "Layanan baru berhasil ditambahkan.",
        data: newService,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Gagal menambahkan layanan." });
    }
  },

  // 2. READ: Ambil Semua Layanan
  getAllServices: async (req: Request, res: Response): Promise<any> => {
    try {
      const services = await prisma.service.findMany({
        orderBy: { createdAt: "desc" },
      });
      res.status(200).json(services);
    } catch (error) {
      res.status(500).json({ message: "Gagal mengambil data layanan." });
    }
  },

  // 3. READ: Ambil Detail Satu Layanan
  getServiceById: async (req: Request, res: Response): Promise<any> => {
    try {
      const { id } = req.params;
      const service = await prisma.service.findUnique({
        where: { id : String(id) },
        include: {
          _count: {
            select: { orders: true },
          },
        },
      });

      if (!service) {
        return res.status(404).json({ message: "Layanan tidak ditemukan." });
      }

      res.status(200).json(service);
    } catch (error) {
      res.status(500).json({ message: "Gagal mengambil detail layanan." });
    }
  },

  // 4. UPDATE: Ubah Data Layanan
  updateService: async (req: Request, res: Response): Promise<any> => {
    try {
      const { id } = req.params;
      const { name, description, tokenPrice, isActive } = req.body;

      const existingService = await prisma.service.findUnique({
        where: { id : String(id) },
      });
      if (!existingService) {
        return res.status(404).json({ message: "Layanan tidak ditemukan." });
      }

      const updatedService = await prisma.service.update({
        where: { id : String(id) },
        data: {
          name,
          description,
          tokenPrice:
            tokenPrice !== undefined
              ? parseFloat(tokenPrice)
              : existingService.tokenPrice,
          isActive,
        },
      });

      res.status(200).json({
        message: "Layanan berhasil diperbarui.",
        data: updatedService,
      });
    } catch (error) {
      res.status(500).json({ message: "Gagal memperbarui layanan." });
    }
  },

  // 5. DELETE: Hapus Layanan (Safe Delete)
  deleteService: async (req: Request, res: Response): Promise<any> => {
    try {
      const { id } = req.params;

      const service = await prisma.service.findUnique({
        where: { id : String(id) },
        include: {
          _count: {
            select: { orders: true },
          },
        },
      });

      if (!service) {
        return res.status(404).json({ message: "Layanan tidak ditemukan." });
      }

      // Jika layanan sudah pernah diorder, TOLAK PENGHAPUSAN
      if (service._count.orders > 0) {
        return res.status(400).json({
          message:
            "Layanan tidak dapat dihapus permanen karena sudah memiliki riwayat transaksi/order. Silakan nonaktifkan layanan (set isActive = false) melalui fitur Update.",
        });
      }

      await prisma.service.delete({
        where: { id :String(id) },
      });

      res
        .status(200)
        .json({ message: "Layanan berhasil dihapus secara permanen." });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: "Gagal menghapus layanan." });
    }
  },

  getServiceDetail : async (req: Request, res: Response) => {
    try {
      const { code } = req.params;
      const service = await prisma.service.findUnique({
        where: { code: String(code) }
      });

      if (!service) {
        return res.status(404).json({ success: false, message: "Layanan tidak ditemukan" });
      }

      res.json({ success: true, data: service });
    } catch (error) {
      res.status(500).json({ success: false, message: "Gagal mengambil data layanan" });
    }
  },
};
