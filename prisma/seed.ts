/// <reference types="node" />

import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Memulai proses seeding data...");

  // 1. SEED: System Setting (Kurs Topup)
  const settingRate = await prisma.systemSetting.upsert({
    where: { key: "IDR_TO_TOKEN_RATE" },
    update: {},
    create: {
      key: "IDR_TO_TOKEN_RATE",
      value: "100", // 1 Token = Rp 100
      description:
        "Kurs konversi Rupiah ke Token. Nilai 100 berarti Rp 100 untuk 1 Token.",
    },
  });
  console.log(`✅ SystemSetting dibuat/diperbarui: ${settingRate.key}`);

  // 2. SEED: Master Service (Video Clipper)
  const serviceClipper = await prisma.service.upsert({
    where: { code: "VIDEO_CLIPPER" },
    update: {},
    create: {
      code: "VIDEO_CLIPPER",
      name: "Auto Video Clipper",
      description:
        "Layanan pemotongan video otomatis menjadi klip pendek berbasis AI.",
      tokenPrice: 10, 
      isActive: true,
    },
  });
  console.log(`✅ Service dibuat/diperbarui: ${serviceClipper.code}`);

  // 3. SEED: Users (Semua Role)
  // Buat password default untuk semua akun seeder
  const defaultPassword = await bcrypt.hash("Ijinmasuk123#", 10);

  // A. Superadmin
  const superadmin = await prisma.user.upsert({
    where: { email: "superadmin@gmail.com" },
    update: {},
    create: {
      email: "superadmin@gmail.com",
      password: defaultPassword,
      fullName: "Bapak Superadmin",
      role: Role.SUPERADMIN,
      isActive: true,
      isVerified: true, // Langsung verified agar bisa login
    },
  });

  // B. Admin
  const admin = await prisma.user.upsert({
    where: { email: "admin@gmail.com" },
    update: {},
    create: {
      email: "admin@gmail.com",
      password: defaultPassword,
      fullName: "Admin Operasional",
      role: Role.ADMIN,
      isActive: true,
      isVerified: true,
    },
  });

  // C. Customer Service (CS)
  const cs = await prisma.user.upsert({
    where: { email: "cs@gmail.com" },
    update: {},
    create: {
      email: "cs@gmail.com",
      password: defaultPassword,
      fullName: "Tim Support CS",
      role: Role.CUSTOMER_SERVICE,
      isActive: true,
      isVerified: true,
    },
  });

  // D. Customer (User Biasa)
  const customer = await prisma.user.upsert({
    where: { email: "customer@gmail.com" },
    update: {},
    create: {
      email: "customer@gmail.com",
      password: defaultPassword,
      fullName: "Andi Surandi",
      role: Role.CUSTOMER,
      tokenBalance: 50, // Beri saldo awal 50 Token untuk testing fitur
      isActive: true,
      isVerified: true,
    },
  });

  console.log("✅ Users dibuat/diperbarui untuk masing-masing role.");
  console.log("----------------------------------------------------");
  console.log("Semua password akun seeder adalah: password123");
  console.log("Proses seeding selesai!");
}

main()
  .catch((e) => {
    console.error("Terjadi kesalahan saat seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
