import { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import {
  startOfDay,
  endOfDay,
  startOfYear,
  endOfYear,
  parseISO,
} from "date-fns";

export const getSuperadminStats = async (req: Request, res: Response) => {
  try {
    const { from, to, year } = req.query;

    let startDate: Date;
    let endDate: Date;

    // 1. LOGIKA FILTER
    if (from && to) {
      // Filter Rentang Tanggal (Custom Range)
      startDate = startOfDay(parseISO(from as string));
      endDate = endOfDay(parseISO(to as string));
    } else if (year) {
      // Filter Per Tahun
      const targetYear = parseInt(year as string);
      startDate = startOfYear(new Date(targetYear, 0, 1));
      endDate = endOfYear(new Date(targetYear, 0, 1));
    } else {
      // Default: Hari Ini
      startDate = startOfDay(new Date());
      endDate = endOfDay(new Date());
    }

    // 2. QUERY DATA (Tetap menggunakan variabel startDate & endDate)
    const [
      totalUsers,
      newUsers,
      revenueData,
      totalOrders,
      activeTickets,
      recentLogs,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({
        where: { createdAt: { gte: startDate, lte: endDate } },
      }),
      prisma.topupHistory.aggregate({
        where: {
          status: "SUCCESS",
          createdAt: { gte: startDate, lte: endDate },
        },
        _sum: { amountIdr: true },
      }),
      prisma.serviceOrder.count({
        where: { createdAt: { gte: startDate, lte: endDate } },
      }),
      prisma.ticket.count({ where: { status: "OPEN" } }),
      prisma.serviceLog.findMany({
        take: 5,
        orderBy: { createdAt: "desc" },
        include: { performedBy: { select: { fullName: true } } },
      }),
    ]);

    res.json({
      success: true,
      data: {
        range: { start: startDate, end: endDate },
        stats: {
          totalUsers,
          newUsers,
          revenue: revenueData._sum.amountIdr || 0,
          totalOrders,
          activeTickets,
        },
        recentLogs,
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil data statistik" });
  }
};
