import axios from "axios";
import { OpenAI } from "openai";
import ffmpegPath from "@ffmpeg-installer/ffmpeg";
import ffmpeg from "fluent-ffmpeg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
// Configurar ffmpeg
ffmpeg.setFfmpegPath(ffmpegPath.path);

// Función para descargar audio desde WhatsApp (META API)
// Ya NO buscamos en Facebook Graph, ya TENEMOS la URL
async function downloadAudio(url, token) {
    try {
      const response = await axios.get(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        responseType: "arraybuffer",
      });
  
      return Buffer.from(response.data, "binary");
    } catch (err) {
      console.error("Error al descargar el audio:", err.message);
      throw err;
    }
  }
  
// Conversión de OGG a MP3
const convertOggToMp3 = (inputPath, outputPath) => {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .audioQuality(96)
      .toFormat("mp3")
      .save(outputPath)
      .on("end", () => resolve(true))
      .on("error", (err) => {
        console.error("Error en FFmpeg:", err);
        reject(err);
      });
  });
};

// Transcripción de voz a texto
const voiceToText = async (path) => {
  if (!fs.existsSync(path)) {
    throw new Error("No se encuentra el archivo");
  }

  try {
    const openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });

    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(path),
      model: "whisper-1",
    });

    return transcription.text;
  } catch (err) {
    console.log(err.response?.data || err.message);
    return "ERROR";
  }
};
const handlerAI = async (ctx, token) => {
    const mediaUrl = ctx.url;
  
    if (!mediaUrl) {
      throw new Error("No se encontró la URL del mensaje de voz");
    }
  
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
  
    const tmpDir = path.join(__dirname, "../tmp");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  
    const timestamp = Date.now();
    const oggPath = path.join(tmpDir, `voice-${timestamp}.ogg`);
    const mp3Path = path.join(tmpDir, `voice-${timestamp}.mp3`);
  
    try {
      // 1) Descarga audio
      const buffer = await downloadAudio(mediaUrl, token);
      await fs.promises.writeFile(oggPath, buffer);
  
      // 2) Conversión
      await convertOggToMp3(oggPath, mp3Path);
  
      // 3) Transcripción
      const text = await voiceToText(mp3Path);
  
      return text;
    } catch (e) {
      console.error("Error en handlerAI:", e);
      return "ERROR: no se pudo procesar el audio.";
    } finally {
      fs.unlink(oggPath, () => {});
      fs.unlink(mp3Path, () => {});
    }
  };

export { handlerAI };
