import OpenAI from "openai";
import dotenv from "dotenv";
import { readSheet } from "./sheetsUtils.js";
import { formatearPropiedad } from "./sheetsUtils.js";
import { addToMemory, getMemoryMessages } from "./memory.js";

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
export async function extraerCriteriosCliente(userId, userMessage) {
  // Guardamos el mensaje del usuario en memoria
  addToMemory(userId, "user", userMessage);
const systemPrompt = `
Eres un asistente que extrae criterios de búsqueda de propiedades.
Siempre devuelve un JSON válido con estas claves:

{
  "tipo": "Casa/Apartamento/Finca/etc o null",
  "ubicacion": "ciudad/zona o null",
  "habitaciones": número o null,
  "baños": número o null,
  "precioMaximo": número en COP o null,
  "titulo": "título de la propiedad si lo menciona el usuario o null",
  "descripcion": "texto breve con características o null",
  "estilo": "moderna/lujo/campestre/tradicional/o null"
}

Usa el contexto anterior en la conversación para entender a qué propiedad se refiere.
No inventes datos.
`;
  // Construimos mensajes con memoria + prompt
  const messages = [
    { role: "system", content: systemPrompt },
    ...getMemoryMessages(userId),
    { role: "user", content: userMessage }
  ];

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages
  });

  let raw = completion.choices[0].message.content.trim();
  raw = raw.replace(/```json/gi, '').replace(/```/g, '').trim();

  try {
    // Guardar respuesta del agente también en memoria
    addToMemory(userId, "assistant", raw);
    return JSON.parse(raw);
  } catch (e) {
    console.error("❌ Error parseando criterios:", e, "Raw recibido:", raw);
    return {};
  }
}

// 🗄️ Cache en memoria
let cachedData = null;
let lastFetchTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutos

// 📌 Función para obtener datos con caché
async function getCachedData() {
  const now = Date.now();
  if (!cachedData || now - lastFetchTime > CACHE_TTL) {
    console.log("♻️ Refrescando datos desde Google Sheets...");
    cachedData = await readSheet();
    lastFetchTime = now;
  } else {
    console.log("⚡ Usando datos desde caché");
  }
  return cachedData;
}

// 📐 Función para calcular similitud coseno entre dos vectores
function cosineSimilarity(a, b) {
  const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dotProduct / (magA * magB);
}

/**
 * Buscar propiedades relevantes usando criterios acumulados
 */
export async function buscarPropiedadesRelevantes(criterios, topK = 5) {
  
  console.log("📌 Criterios aplicados en búsqueda:", criterios);
  
  // ✅ Verificar si todos los criterios son null
  const sinCriterios = Object.values(criterios).every(v => v === null);

  if (sinCriterios) {
    console.log("⚠️ No hay criterios de búsqueda, se omite vector search.");
    return []; // devolvemos vacío
  }
  const data = await getCachedData(); 

  // 1. Filtros duros (habitaciones, baños, precio)
  let filtradas = data.filter(row => {
    const [id, titulo, ubicacion, precio, habitaciones, baños] = row;

    const precioNum = parseInt(precio.replace(/[^0-9]/g, '')) || 0;
    const matchHabitaciones = criterios.habitaciones ? parseInt(habitaciones) >= criterios.habitaciones : true;
    const matchBaños = criterios.baños ? parseInt(baños) >= criterios.baños : true;
    const matchPrecio = criterios.precioMaximo ? precioNum <= criterios.precioMaximo : true;

    return matchHabitaciones && matchBaños && matchPrecio;
  });

  if (filtradas.length === 0) {
    filtradas = data;
  }

  // 2. Formatear todas las propiedades filtradas
  const textos = filtradas.map(row => formatearPropiedad(row));

  // 3. Crear embeddings de cada propiedad
  const embeddingResponses = await Promise.all(
    textos.map(text =>
      openai.embeddings.create({
        model: "text-embedding-3-small",
        input: text,
        encoding_format: "float"
      })
    )
  );

  const propiedadesEmbeddings = embeddingResponses.map((res, i) => ({
    texto: textos[i],
    vector: res.data[0].embedding
  }));

  // 4. Embedding de la consulta con todos los criterios
  const consultaTexto = `
Tipo: ${criterios.tipo || 'cualquiera'}
Ubicación: ${criterios.ubicacion || 'cualquiera'}
Habitaciones: ${criterios.habitaciones || 'cualquiera'}
Baños: ${criterios.baños || 'cualquiera'}
Precio máximo: ${criterios.precioMaximo || 'cualquiera'}
Título: ${criterios.titulo || 'cualquiera'}
Descripción: ${criterios.descripcion || 'cualquiera'}
Estilo: ${criterios.estilo || 'cualquiera'}
  `;

  const consulta = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: consultaTexto,
    encoding_format: "float"
  });

  const vectorConsulta = consulta.data[0].embedding;

  // 5. Ranking final
  const topPropiedades = propiedadesEmbeddings
    .map(p => ({
      texto: p.texto,
      score: cosineSimilarity(p.vector, vectorConsulta)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return topPropiedades.map(p => p.texto);
}