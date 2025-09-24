
import { GoogleGenerativeAI } from '@google/generative-ai'
import fs from 'fs'
import path from 'path'
import dotenv from "dotenv";

// Cargar las variables del .env
dotenv.config();
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })

export async function image2text(prompt, imagePath) {
  // Resuelve y lee la imagen
  const resolvedPath = path.resolve(imagePath)
  const imageBuffer = fs.readFileSync(resolvedPath)

  // Convierte a base64
  const image = {
    inlineData: {
      data: imageBuffer.toString('base64'),
      mimeType: 'image/png', // cámbialo si recibes JPEG
    },
  }

  // Llama a Gemini
  const result = await model.generateContent([prompt, image])

  // Extrae el texto
  const response = result.response.text()
  return response
}