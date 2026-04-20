import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { maia } from "../lib/maia";
import ytdl from "@distube/ytdl-core";
import youtubedl from "youtube-dl-exec";
import ffmpeg from "ffmpeg-static";
import fs from "fs";
import path from "path";
import util from "util";
import { exec } from "child_process";

const execPromise = util.promisify(exec);

const extractYoutubeId = (url: string) => {
  const regExp =
    /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[7].length === 11 ? match[7] : null;
};

const hexToAssColor = (hex: string) => {
  hex = hex.replace("#", "");
  if (hex.length === 3)
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  const r = hex.substring(0, 2);
  const g = hex.substring(2, 4);
  const b = hex.substring(4, 6);
  return `&H00${b}${g}${r}`; // Format warna ASS adalah Alpha-Blue-Green-Red
};

const formatAssTime = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}.${cs.toString().padStart(2, "0")}`;
};

export const generateClipperAction = async (req: Request, res: Response) => {
  try {
    const { youtubeUrl, numClips } = req.body;
    const userId = (req as any).user.id;

    console.log(
      `\n🚀 [INIT] Permintaan Generate Klip diterima dari User: ${userId}`,
    );

    const service = await prisma.service.findUnique({
      where: { code: "VIDEO_CLIPPER_GENERATOR" },
    });
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || user.tokenBalance < (service?.tokenPrice || 0)) {
      console.log(`❌ [FAILED] Saldo tidak cukup untuk User: ${userId}`);
      return res
        .status(400)
        .json({ success: false, message: "Token tidak cukup." });
    }

    const videoId = extractYoutubeId(youtubeUrl);
    if (!videoId) {
      console.log(`❌ [FAILED] URL YouTube tidak valid: ${youtubeUrl}`);
      return res
        .status(400)
        .json({ success: false, message: "URL tidak valid." });
    }

    const orderId = `ORD-GEN-${Date.now()}`;

    // Buat order dengan status PROCESS
    await prisma.serviceOrder.create({
      data: {
        orderId,
        userId: userId,
        serviceId: service!.id,
        tokenCost: service?.tokenPrice || 0,
        status: "PROCESS",
        resultUrl: youtubeUrl,
      },
    });

    console.log(`✅ [ORDER CREATED] Order ID: ${orderId} status PROCESS.`);

    // Jalankan Background Process secara mandiri
    processVideoInBackground(
      userId,
      youtubeUrl,
      videoId,
      numClips,
      orderId,
      service!.tokenPrice,
    );

    res.json({
      success: true,
      message:
        "Proses analisis AI dan Download Segmen dimulai di latar belakang.",
      orderId,
    });
  } catch (error: any) {
    console.error("❌ [CRITICAL ERROR]:", error.message);
    res
      .status(500)
      .json({ success: false, message: "Gagal memulai proses AI." });
  }
};

async function processVideoInBackground(
  userId: string,
  youtubeUrl: string,
  videoId: string,
  numClips: number,
  orderId: string,
  tokenPrice: number,
) {
  console.log(`⏳ [BACKGROUND] Memulai proses untuk Order: ${orderId}`);
  const tempAudioPath = path.join(
    __dirname,
    `../../temps/temp-${Date.now()}.mp3`,
  );

  // Pastikan folder public/segments tersedia untuk menyimpan video klip
  const publicSegmentsDir = path.join(__dirname, `../public/segments`);
  if (!fs.existsSync(publicSegmentsDir)) {
    fs.mkdirSync(publicSegmentsDir, { recursive: true });
  }

  try {
    let sourceVideo = await prisma.sourceVideo.findUnique({
      where: { youtubeUrl },
    });
    let fullTranscriptData: any[] = [];

    // FASE 1: TRANSKRIPSI & ANALISIS
    if (!sourceVideo) {
      console.log(`🔍 [BACKGROUND] Mengambil Metadata Dasar YouTube...`);
      const info = await ytdl.getBasicInfo(youtubeUrl);
      const videoTitle = info.videoDetails.title;
      const videoDuration = parseInt(info.videoDetails.lengthSeconds);

      try {
        console.log(
          `📥 [BACKGROUND] MENDOWNLOAD AUDIO MP3 & KOMPRESI EKSTREM (ANTI LIMIT OPENAI)...`,
        );
        await youtubedl(youtubeUrl, {
          extractAudio: true,
          audioFormat: "mp3",
          audioQuality: 9,
          format: "worstaudio",
          output: tempAudioPath,
          noCheckCertificates: true,
          noWarnings: true,
          addHeader: [
            "referer:youtube.com",
            "user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
          ],
          ffmpegLocation: ffmpeg || undefined,
        });

        console.log(
          `🤖 [BACKGROUND] Audio MP3 dibuat. Mengirim ke MAIA Whisper-1...`,
        );
        fullTranscriptData = await maia.transcribeAudio(tempAudioPath);

        if (fs.existsSync(tempAudioPath)) fs.unlinkSync(tempAudioPath);
        console.log(`✅ [BACKGROUND] Transkripsi AI Whisper-1 Selesai.`);
      } catch (e: any) {
        console.log(`❌ [DOWNLOAD/TRANSKRIBE ERROR] ${e.message}`);
        throw new Error(
          "Gagal memproses audio dari YouTube untuk proses transkripsi.",
        );
      }

      console.log(
        `🤖 [BACKGROUND] Menganalisis Momen Viral dengan Gemini-2.5-Flash...`,
      );
      const transcriptString = fullTranscriptData.map((t) => t.text).join(" ");
      const aiResult = await maia.analyzeVideo(
        videoTitle,
        videoDuration,
        numClips,
        transcriptString,
      );
      console.log(
        `✅ [BACKGROUND] Ditemukan ${aiResult.segments?.length || 0} Segmen Viral.`,
      );

      sourceVideo = await prisma.sourceVideo.create({
        data: {
          youtubeUrl,
          youtubeId: videoId,
          title: videoTitle,
          duration: videoDuration,
          segmentsData: aiResult.segments,
          fullTranscript: fullTranscriptData,
        },
      });
    } else {
      console.log(
        `⚡ [BACKGROUND] Menggunakan Data Cache Transkrip Asli untuk video ini.`,
      );
      fullTranscriptData = sourceVideo.fullTranscript as any[];
    }

    // FASE 2: DOWNLOAD VIDEO SEGMENT & GENERATE META (PARALLEL PROCESSING = SATSET)
    console.log(
      `🚀 [BACKGROUND] Mendownload Segmen Video High Quality & Generate Meta...`,
    );
    const segments = sourceVideo!.segmentsData as any[];

    const clipsData = await Promise.all(
      segments.slice(0, numClips).map(async (seg, index) => {
        // 1. Generate Title & Caption secara parallel
        const metaPromise = maia.generateUniqueMeta(seg.reason);

        // 2. Download spesifik potongannya saja (Start ke End) kualitas MP4 Terbaik
        const segmentFileName = `clip-${sourceVideo!.id}-${index}-${Date.now()}.mp4`;
        const segmentFilePath = path.join(publicSegmentsDir, segmentFileName);

        console.log(
          `   ⬇️ Downloading Segment ${index + 1}: ${seg.start}s - ${seg.end}s ...`,
        );
        const downloadPromise = youtubedl(youtubeUrl, {
          format: "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best", // Kualitas HD
          downloadSections: `*${seg.start}-${seg.end}`, // TRIK SAKTI: Download spesifik detiknya saja
          output: segmentFilePath,
          noCheckCertificates: true,
          noWarnings: true,
          addHeader: [
            "referer:youtube.com",
            "user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
          ],
          ffmpegLocation: ffmpeg || undefined,
        }).catch((err) => {
          console.error(
            `   ❌ Gagal download segmen ${index + 1}:`,
            err.message,
          );
          return null; // Lanjutkan walaupun gagal (fallback url)
        });

        // Tunggu Meta dan Video Download selesai bersamaan
        const [meta] = await Promise.all([metaPromise, downloadPromise]);

        // Filter subtitle spesifik rentang waktu klip ini
        const filteredSubtitle = fullTranscriptData.filter(
          (t) => t.start >= seg.start && t.start <= seg.end,
        );

        return {
          ...seg,
          aiTitle: meta.title,
          aiCaption: meta.caption,
          subtitleData: filteredSubtitle,
          localPreviewUrl: `/segments/${segmentFileName}`, // URL yang bisa diakses frontend
        };
      }),
    );

    // FASE 3: FINALISASI DATABASE
    console.log(`💾 [BACKGROUND] Menyimpan ke Database & Memotong Saldo...`);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { tokenBalance: { decrement: tokenPrice } },
      });

      await Promise.all(
        clipsData.map((clip) =>
          tx.videoClip.create({
            data: {
              sourceVideoId: sourceVideo!.id,
              userId,
              startTime: clip.start,
              endTime: clip.end,
              aiTitle: clip.aiTitle,
              aiCaption: clip.aiCaption,
              subtitleData: clip.subtitleData,
              // Kita simpan URL file video lokal di kolom preferences agar bisa dipanggil di Frontend
              preferences: { previewUrl: clip.localPreviewUrl },
              status: "COMPLETED",
            },
          }),
        ),
      );

      await tx.serviceOrder.update({
        where: { orderId },
        data: { status: "COMPLETED" },
      });
      await tx.serviceLog.create({
        data: {
          orderId: orderId,
          action: "GENERATE_CLIPS",
          performedById: userId,
          notes: `Analisis & Download Segmen Lokal selesai: ${sourceVideo!.title}`,
        },
      });
      await tx.notification.create({
        data: {
          userId,
          title: "Klip & Video Siap!",
          message: `Video "${sourceVideo!.title}" beserta potongannya sudah diunduh ke lokal.`,
        },
      });
    });

    console.log(`🎉 [BACKGROUND SUCCESS] Order ${orderId} Selesai!\n`);
  } catch (error: any) {
    if (fs.existsSync(tempAudioPath)) fs.unlinkSync(tempAudioPath);
    console.error(
      `❌ [BACKGROUND ERROR] Order ${orderId} Gagal:`,
      error.message,
    );

    await prisma.serviceOrder.update({
      where: { orderId },
      data: { status: "FAILED", errorMessage: error.message },
    });
  }
}

// === DOWNLOAD DAN RIWAYAT ===

export const downloadClipAction = async (req: Request, res: Response) => {
  const tempDir = path.join(__dirname, "../../temp_renders");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const { clipId, preferences, title, caption, customSubtitleData } = req.body;
  const userId = (req as any).user.id;

  const assFilename = `sub-${clipId}-${Date.now()}.ass`;
  const wmFilename = `wm-${clipId}-${Date.now()}.png`;
  const assPath = path.join(tempDir, assFilename);
  const wmPath = path.join(tempDir, wmFilename);

  try {
    const dlService = await prisma.service.findUnique({
      where: { code: "CLIP_DOWNLOAD" },
    });
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const clipData = await prisma.videoClip.findUnique({
      where: { id: clipId },
    });

    if (!user || user.tokenBalance < (dlService?.tokenPrice || 0)) {
      return res
        .status(400)
        .json({ success: false, message: "Token tidak cukup." });
    }

    // FIX 1: Ambil previewUrl dari data lama agar tidak hilang saat re-download
    const oldPrefs = clipData?.preferences as any;
    const previewUrl = oldPrefs?.previewUrl;

    if (!clipData || !previewUrl) {
      return res.status(400).json({
        success: false,
        message: "Video sumber lokal tidak ditemukan.",
      });
    }

    const publicRendersDir = path.join(
      process.cwd(),
      `./src/public/renders/${userId}`,
    );
    if (!fs.existsSync(publicRendersDir))
      fs.mkdirSync(publicRendersDir, { recursive: true });

    // Gunakan process.cwd() agar path lebih stabil di Windows/Linux
    const inputVideoPath = path.join(process.cwd(), `./src/public`, previewUrl);
    const outputFilename = `render-${clipId}-${Date.now()}.mp4`;
    const outputVideoPath = path.join(publicRendersDir, outputFilename);

    if (!fs.existsSync(inputVideoPath)) {
      return res.status(400).json({
        success: false,
        message: "File fisik video sumber hilang di server.",
      });
    }

    console.log(`\n🎬 [RENDER START] Memproses ulang Klip ID: ${clipId}`);

    // --- A. GENERATE FILE SUBTITLE (.ASS) DENGAN SINKRONISASI AKURAT ---
    if (
      preferences.showSubtitle &&
      customSubtitleData &&
      customSubtitleData.length > 0
    ) {
      const playResX = preferences.ratio === "9:16" ? 1080 : 1920;
      const playResY = preferences.ratio === "9:16" ? 1920 : 1080;
      const primaryColor = hexToAssColor(preferences.fontColor || "#FFD700");
      const bold =
        preferences.fontWeight === "font-bold" ||
        preferences.fontWeight === "font-black"
          ? -1
          : 0;
      const fontSize = (preferences.fontSize || 28) * 2.5;

      let alignment = 2; // Bottom Center
      if (preferences.position === "top") alignment = 8;
      if (preferences.position === "middle") alignment = 5;

      let fontName = "Arial";
      if (preferences.fontFamily === "font-serif") fontName = "Times New Roman";
      if (preferences.fontFamily === "font-mono") fontName = "Courier New";

      let ass = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${playResX}\nPlayResY: ${playResY}\nScaledBorderAndShadow: yes\n\n`;
      ass += `[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n`;
      ass += `Style: Default,${fontName},${fontSize},${primaryColor},&H000000FF,&H00000000,&H80000000,${bold},0,0,0,100,100,0,0,1,2,3,${alignment},60,60,120,1\n\n`;
      ass += `[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;

      for (let i = 0; i < customSubtitleData.length; i++) {
        const current = customSubtitleData[i];

        // FIX SINKRONISASI: Video klip lokal selalu dimulai dari detik 0.
        // Maka waktu di subtitle harus dikurangi startTime aslinya.
        let relStart = current.start - clipData.startTime;
        if (relStart < 0) relStart = 0;

        let relEnd = relStart + 2.0; // Default durasi teks 2 detik
        if (customSubtitleData[i + 1]) {
          const nextStart =
            customSubtitleData[i + 1].start - clipData.startTime;
          if (nextStart > relStart) relEnd = nextStart;
        }

        let text = current.text.trim();
        if (preferences.textCase === "uppercase") text = text.toUpperCase();

        ass += `Dialogue: 0,${formatAssTime(relStart)},${formatAssTime(relEnd)},Default,,0,0,0,,${text}\n`;
      }
      fs.writeFileSync(assPath, ass, "utf-8");
    }

    // --- B. BUILD FFMPEG FILTER COMMAND ---
    let filterComplex = "";
    let currentStream = "[0:v]";
    let inputs = `-i "${inputVideoPath}"`;

    if (preferences.ratio === "9:16") {
      filterComplex += `${currentStream}crop=ih*(9/16):ih,scale=1080:1920[scaled]; `;
    } else {
      filterComplex += `${currentStream}scale=1920:1080[scaled]; `;
    }
    currentStream = "[scaled]";

    if (preferences.showSubtitle && customSubtitleData?.length > 0) {
      filterComplex += `${currentStream}subtitles='${assFilename}'[subbed]; `;
      currentStream = "[subbed]";
    }

    // Watermark Logic (Image/Text)
    if (preferences.watermarkType === "image" && preferences.watermarkImage) {
      const base64Data = preferences.watermarkImage.replace(
        /^data:image\/\w+;base64,/,
        "",
      );
      fs.writeFileSync(wmPath, base64Data, "base64");
      inputs += ` -i "${wmFilename}"`;
      const wmHeight = (preferences.watermarkSize || 16) * 4;
      filterComplex += `[1:v]scale=-1:${wmHeight},colorchannelmixer=aa=${preferences.watermarkOpacity || 0.6}[wm]; `;
      let ox = "40",
        oy = "40";
      if (preferences.watermarkPosition === "top-right") {
        ox = "W-w-40";
        oy = "40";
      } else if (preferences.watermarkPosition === "bottom-right") {
        ox = "W-w-40";
        oy = "H-h-40";
      } else if (preferences.watermarkPosition === "bottom-left") {
        ox = "40";
        oy = "H-h-40";
      }
      filterComplex += `${currentStream}[wm]overlay=${ox}:${oy}[watermarked]; `;
      currentStream = "[watermarked]";
    }

    filterComplex = filterComplex.trim().replace(/;$/, "");

    const ffmpegCmd = `"${ffmpeg}" ${inputs} -filter_complex "${filterComplex}" -map "${currentStream}" -map 0:a -c:v libx264 -preset fast -crf 22 -c:a aac -b:a 192k "${outputVideoPath}"`;

    await execPromise(ffmpegCmd, { cwd: tempDir });

    // --- C. FINALISASI DATA ---
    const storagePath = `/renders/${userId}/${outputFilename}`;

    await prisma.videoClip.update({
      where: { id: clipId },
      data: {
        // FIX 2: Simpan PREVIEW_URL kembali ke kolom preferences agar tidak hilang untuk download berikutnya
        preferences: {
          ...preferences,
          previewUrl: previewUrl,
        },
        aiTitle: title,
        aiCaption: caption,
        subtitleData: customSubtitleData,
        isDownloaded: true,
        downloadUrl: storagePath,
      },
    });

    const newOrderId = `ORD-DL-${Date.now()}`;
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { tokenBalance: { decrement: dlService?.tokenPrice || 0 } },
      }),
      prisma.serviceOrder.create({
        data: {
          orderId: newOrderId,
          userId,
          serviceId: dlService!.id,
          tokenCost: dlService?.tokenPrice || 0,
          status: "COMPLETED",
          resultUrl: storagePath,
        },
      }),
      prisma.serviceLog.create({
        data: {
          orderId: newOrderId,
          action: "DOWNLOAD_CLIP",
          performedById: userId,
          notes: `Render Klip ID: ${clipId}`,
        },
      }),
    ]);

    res.json({ success: true, downloadUrl: storagePath });
  } catch (error: any) {
    console.error("❌ [RENDER ERROR]:", error);
    res.status(500).json({
      success: false,
      message: "Gagal render video: " + error.message,
    });
  } finally {
    if (fs.existsSync(assPath)) fs.unlinkSync(assPath);
    if (fs.existsSync(wmPath)) fs.unlinkSync(wmPath);
  }
};

export const getMyProcessedVideos = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;

    const activeOrders = await prisma.serviceOrder.findMany({
      where: {
        userId,
        service: { code: "VIDEO_CLIPPER_GENERATOR" },
        status: "PROCESS",
      },
      orderBy: { createdAt: "desc" },
    });

    const processedVideos = await prisma.sourceVideo.findMany({
      where: { clips: { some: { userId: userId } } },
      include: { clips: { where: { userId: userId } } },
      orderBy: { createdAt: "desc" },
    });

    res.json({ success: true, data: { activeOrders, processedVideos } });
  } catch (error: any) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil riwayat video." });
  }
};

export const getClipsBySourceId = async (req: Request, res: Response) => {
  try {
    const { sourceId } = req.params;
    const userId = (req as any).user.id;
    const clips = await prisma.videoClip.findMany({
      where: { sourceVideoId: String(sourceId), userId: userId },
    });
    res.json({ success: true, data: clips });
  } catch (error: any) {
    res.status(500).json({ success: false, message: "Gagal memuat klip." });
  }
};
