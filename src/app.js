import 'dotenv/config'
import {
  createBot,
  createProvider,
  createFlow,
  addKeyword,
  EVENTS
} from '@builderbot/bot'
import { MemoryDB as Database } from '@builderbot/bot'
import { MetaProvider as Provider } from '@builderbot/provider-meta'
import { toAsk, httpInject, } from '@builderbot-plugins/openai-assistants'
import { typing } from './utils/performarce.js'
import { handlerAI } from './scripts/whisper.js'
// NUEVO: importación de búsqueda vectorial
import { buscarPropiedadesRelevantes, extraerCriteriosCliente } from './scripts/vectorSearch.js'
import { sendTypingIndicatorMeta } from './utils/metaTyping.js'
import {  enviarImagenesDePropiedad, } from './scripts/driveUtils.js'
import { iaAssistantFlow, preguntaFechaFlow } from './flows/date.flow.js'
import { image2text } from './scripts/gemini.js'
 import fs from 'fs'
import { userLocks, userQueues } from './utils/userQueueManager.js'




const PORT = process.env.PORT || 3002
const ASSISTANT_ID = process.env.ASSISTANT_ID || ''
const MetaToken = process.env.TOKEN_META
const NUMBER_ID=process.env.NUMBER_ID

export const processUserMessage = async (ctx, { gotoFlow, flowDynamic, state, provider  }) => {
  await typing(ctx, provider)
  await sendTypingIndicatorMeta({
    phoneNumberId: NUMBER_ID,
    messageId: ctx.message_id,
    token: MetaToken
  })

  
   const current = await state.getMyState();
// 🔁 Si NO ha elegido un servicio, verificamos si viene desde 'reagendar'

  if (current?.flujoActivo === 'reagendar' || current?.flujoActivo === 'Agendando'  ) {
     gotoFlow(iaAssistantFlow);
    return; // 👈 Esto corta la ejecución y evita que siga el flujo anterior
  }


  await new Promise(resolve => setTimeout(resolve, 2000))
const userId = ctx.from;
const userMessage = ctx.body;

let criterios = state.get("criterios") || {
  tipo: null,
  ubicacion: null,
  habitaciones: null,
  baños: null,
  precioMaximo: null,
  titulo: null,
  descripcion: null,
  estilo: null
};

// Extraer criterios nuevos
const nuevos = await extraerCriteriosCliente(userId, userMessage);

// Merge criterios
criterios = {
  ...criterios,
  ...Object.fromEntries(Object.entries(nuevos).filter(([k, v]) => v !== null))
};

// Guardar en state
await state.update({ criterios });

// 🚀 Ya no armamos query manual
const propiedadesTexto = (await buscarPropiedadesRelevantes(criterios, 5)).join('\n\n');

const prompt = `
📝 Mensaje del cliente: "${userMessage}"

${propiedadesTexto 
  ? `🏡 Propiedades encontradas:\n${propiedadesTexto}` 
  : 'Actualmente no hay coincidencias claras.'}
`;

  let response
  let retries = 0
  const maxRetries = 1

  while (retries <= maxRetries) {
    try {
      response = await toAsk(ASSISTANT_ID, prompt, state)
      break
    } catch (err) {
      console.error(`❌ Error al consultar OpenAI (intento ${retries + 1}):`, err)
      if (retries === maxRetries) {
        await flowDynamic([{ body: "⚠️ Tuvimos un problema al procesar tu mensaje. ¿Podés intentarlo de nuevo en un momento? 🙏" }])
        return
      }
      retries++
    }
  }

  //////////////////////////
// ... código de limpieza y armado de mensaje

// ✅ Primero mandamos el texto al cliente


  // ✂️ Limpiar respuesta
  let cleanedChunks = response
    .split(/\n\n+/)
    .map(chunk => chunk.trim().replace(/【.*?】[ ] /g, ''))

  let cleanedMessage = cleanedChunks.join('\n\n') || 'Aquí tienes la información solicitada.'

  // 📸 Extraer imágenes (links, no Drive)
  const imagesFromGPT = [...cleanedMessage.matchAll(/https?:\/\/[^\s)]+/gi)]
    .map(m => m[0])
    .filter(url => /\.(jpg|jpeg|png|webp)(\?.*)?$|tbn0\.gstatic\.com/.test(url))

  const allImages = Array.from(new Set(imagesFromGPT))

  // ✅ Detectar si incluye {{AGENDAR_BTN}}
  const includesAgendaBtn = cleanedMessage.includes('{{AGENDAR_BTN}}')

// 🧼 Limpiar texto
cleanedMessage = cleanedMessage
  .replace(/(https?:\/\/[^\s)]+\.pdf(\?[^\s)]*)?)/gi, '[[PDF_LINK:$1]]')
  
  // 🧼 Eliminar solo los tokens [ID:xxxx], sin tocar lo demás
cleanedMessage = cleanedMessage.replace(/\[ID:[A-Za-z0-9_-]+\]/g, "");

  let cleanedText = cleanedMessage
    .replace('{{AGENDAR_BTN}}', '')
    .replace(/^.*📸.*Fotos:.*$/gim, '')
    .replace(/\[(.*?)\]\((https?:\/\/[^\s)]+\.(jpg|jpeg|png|webp)(\?.*)?)\)/gi, '')
    .replace(/https?:\/\/[^\s)]+\.(jpg|jpeg|png|webp)(\?.*)?/gi, '')
    .trim()

  cleanedText = cleanedText.replace(/\[\[PDF_LINK:(.*?)\]\]/g, '$1')

  // ✅ Si hay imágenes (de GPT) → enviar texto + imagen
  if (allImages.length > 0) {
    const splitByProp = cleanedText
      .split(/(?=🏡 )/g)
      .map(chunk => chunk.trim())
      .filter(Boolean)

    const messages = []

    for (let i = 0; i < splitByProp.length; i++) {
      const text = splitByProp[i]
      const image = allImages[i] || null

      if (text) messages.push({ body: text })
      if (image) messages.push({ media: image })
    }


    await flowDynamic(messages)
    return
  }

  // ✅ Si NO hay imágenes, enviar mensaje limpio
  const messagePayload = {
    body: cleanedText.length > 0 ? cleanedText : "🗓️ ¿Querés agendar una cita? Tocá el botón:"
  }

  if (includesAgendaBtn) {
    console.log("👉 Se detectó {{AGENDAR_BTN}} sin imágenes, se añadirá botón")
    gotoFlow(preguntaFechaFlow)
  }

 await flowDynamic([messagePayload]);

// ✅ Después de enviar el mensaje, procesamos imágenes
const idMatches = [...response.matchAll(/\[ID:(.+?)\]/g)].map(m => m[1]);
if (idMatches.length > 0) {
  for (const propertyId of idMatches) {
    await enviarImagenesDePropiedad(ctx, propertyId);
  }
}
}
/**
 * Función para manejar la cola de cada usuario.
 */

const handleQueue = async (userId) => {
    const queue = userQueues.get(userId);

    if (userLocks.get(userId)) {
        return; // Si está bloqueado, omite el procesamiento
    }

while (queue.length > 0) {
  userLocks.set(userId, true);
  const { ctx, gotoFlow, flowDynamic, state, provider  } = queue.shift();
  try {
await processUserMessage(ctx, {
  gotoFlow, flowDynamic, state, provider 
});
  } catch (error) {
    console.error(`Error al procesar el mensaje del usuario ${userId}:`, error);
  } finally {
    userLocks.set(userId, false);
  }
}

    userLocks.delete(userId); // Elimina el bloqueo cuando todos los mensajes han sido procesados
    userQueues.delete(userId); // Elimina la cola cuando todos los mensajes han sido procesados
};



/**
 * Flujo de bienvenida que maneja las respuestas del asistente de IA
 */

// 

export const welcomeFlow = addKeyword(EVENTS.WELCOME)
  .addAction(async (ctx, { gotoFlow, flowDynamic, state, provider  }) => {
    const userId = ctx.from;

   


    if (!userQueues.has(userId)) {
      userQueues.set(userId, []);
    }

    const queue = userQueues.get(userId);
    queue.push({ ctx, gotoFlow, flowDynamic, state, provider  });

    if (!userLocks.get(userId) && queue.length === 1) {
      await handleQueue(userId);
    }
  });

const voiceFlow = addKeyword(EVENTS.VOICE_NOTE)
  .addAnswer('🎤 Escuchando tu nota de voz...', null, async (ctx, { gotoFlow, flowDynamic, state, provider  }) => {
    const userId = ctx.from;

    try {
      const transcript = await handlerAI(ctx, process.env.TOKEN_META);
      if (!transcript || transcript === 'ERROR') {
        await flowDynamic([{ body: '⚠️ No pude entender el audio. ¿Podés intentarlo de nuevo? 🎧' }]);
        return;
      }


      if (!userQueues.has(userId)) {
        userQueues.set(userId, []);
      }

      const queue = userQueues.get(userId);
      queue.push({ ctx: { ...ctx, body: transcript }, gotoFlow, flowDynamic, state, provider  });

      if (!userLocks.get(userId) && queue.length === 1) {
        await handleQueue(userId);
      }
    } catch (err) {
      console.error('🛑 Error en voiceFlow:', err);
      await flowDynamic([{ body: 'Ocurrió un error procesando tu mensaje de voz.' }]);
    }
  });

const imageFlow = addKeyword(EVENTS.MEDIA)
    .addAction(async (ctx, { gotoFlow, flowDynamic, state, provider }) => {

      console.log("📩 Recibí una imagen")

    // Guarda la imagen en ./assets (temporal)
    const localPath = await provider.saveFile(ctx, { path: './assets' })

    // Pide a Gemini que describa la imagen
    const descripcion = await image2text("Describe esta propiedad de manera clara para búsqueda inmobiliaria", localPath)

  
    fs.unlinkSync(localPath)
  
    console.log("Respuesta Gemini:", descripcion)
    
    const userId = ctx.from;

 
    if (!userQueues.has(userId)) {
      userQueues.set(userId, []);
    }

    const queue = userQueues.get(userId);
     queue.push({ ctx: { ...ctx, body: descripcion }, gotoFlow, flowDynamic, state, provider });

    if (!userLocks.get(userId) && queue.length === 1) {
      await handleQueue(userId);
    }
  
    
  })

// 🔧 Inicializar bot
const main = async () => {
  const adapterFlow = createFlow([welcomeFlow, voiceFlow, imageFlow,  preguntaFechaFlow, iaAssistantFlow ])
    const adapterProvider = createProvider(Provider, {
        jwtToken:  process.env.TOKEN_META,
        numberId: NUMBER_ID,
        verifyToken: 'perroY',
        version: 'v23.0'
    })


    const adapterDB = new Database()

    const {  httpServer } = await createBot(
    {
      flow: adapterFlow,
      provider: adapterProvider,
      database: adapterDB 
    },
   
  )


httpInject(adapterProvider.server);

    httpServer(+PORT)
}

main()


