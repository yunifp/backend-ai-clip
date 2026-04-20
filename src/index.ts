import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes from "./routes/auth.routes";
import userRoutes from "./routes/user.routes";
import settingRoutes from "./routes/setting.routes";
import serviceRoutes from "./routes/service.routes";
import adminRoutes from "./routes/admin/admin.routes";
import clipperRoutes from "./routes/clipper.routes";
import { prisma } from "./lib/prisma";
import path from 'path';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Basic Health Check (Untuk ngetes server hidup/nggak)
app.get("/ping", (req, res) => {
  res.send("pong");
});
app.use('/segments', express.static(path.join(process.cwd(), './src/public/segments')));
app.use('/renders', express.static(path.join(process.cwd(), './src/public/renders')));
// Routes
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/settings", settingRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/clipper", clipperRoutes);

// FUNGSI UTAMA
async function startServer() {
  try {
    console.log("⏳ Menghubungkan ke database...");
    await prisma.$connect();
    console.log("✅ Database terhubung dengan sukses.");

    const server = app.listen(PORT, () => {
      console.log(
        `🚀 Server SaaS Clipper berjalan di http://localhost:${PORT}`,
      );
    });

    // Mencegah server mati tiba-tiba
    server.on("error", (err) => {
      console.error("❌ Server Error:", err);
    });
  } catch (error) {
    console.error("❌ Gagal menyalakan server:", error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

// JANGAN gunakan .then() atau .finally() di sini yang memanggil $disconnect
startServer();

// Log jika ada proses yang memaksa keluar
process.on("exit", (code) => {
  console.log(`⚠️ Proses keluar dengan code: ${code}`);
});
