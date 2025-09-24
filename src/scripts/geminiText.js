import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv";

// Cargar las variables del .env
dotenv.config();

// Acceder a la clave de Gemini desde variables de entorno
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

export async function chat(prompt, text) {
    // Elige el modelo que quieres usar
    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

    const formatPrompt = `Sos un asistente virtual. Al final te voy a dar un input que envio el usuario.
    \n\n` + prompt + `\n\nEl input del usuario es el siguiente: ` + text;

    const result = await model.generateContent(formatPrompt);
    const response = result.response;
    const answ = response.candidates[0]?.content?.parts[0]?.text || "Error en la respuesta de Gemini";
    return answ;
}