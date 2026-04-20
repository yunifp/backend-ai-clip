import OpenAI from "openai";
import fs from "fs";

const maiaClient = new OpenAI({
  apiKey: process.env.MAIA_API_KEY,
  baseURL: "https://api.maiarouter.ai/v1",
});

export const maia = {
  transcribeAudio: async (audioFilePath: string) => {
    const response = await maiaClient.audio.transcriptions.create({
      file: fs.createReadStream(audioFilePath),
      model: "openai/whisper-1",
      response_format: "verbose_json",
    });

    return (response as any).segments.map((s: any) => ({
      start: Math.floor(s.start),
      text: s.text,
    }));
  },

  analyzeVideo: async (
    videoTitle: string,
    duration: number,
    numClips: number,
    transcriptText: string = "",
  ) => {
    const prompt = `Analisis video "${videoTitle}" durasi ${duration}s. 
    Gunakan transkrip ini: ${transcriptText.substring(0, 10000)}...
    Identifikasi ${numClips} momen paling viral dan menarik (usahakan berdurasi 30-60 detik per segmen).
    Format JSON: { "segments": [{ "start": number, "end": number, "reason": string }] }`;

    const res = await maiaClient.chat.completions.create({
      model: "maia/gemini-2.5-flash",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    });

    return JSON.parse(res.choices[0].message.content || '{"segments":[]}');
  },

  generateUniqueMeta: async (segmentReason: string) => {
    const prompt = `Buat Judul Clickbait dan Caption Viral (beserta hashtag relevan) untuk segmen: "${segmentReason}". 
    Format JSON: { "title": string, "caption": string }`;
    const res = await maiaClient.chat.completions.create({
      model: "maia/gemini-2.5-flash",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    });
    return JSON.parse(
      res.choices[0].message.content || '{"title":"","caption":""}',
    );
  },
};
