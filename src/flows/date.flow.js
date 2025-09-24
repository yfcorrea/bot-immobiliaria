import 'dotenv/config';
import {  addKeyword, EVENTS } from '@builderbot/bot';
import { toAsk } from '@builderbot-plugins/openai-assistants';
import {
  buscarEventosPorTelefono,
  updateEvent
} from '../scripts/calendar.js';
import { obtenerHorariosDisponibles } from '../scripts/calendar.js';
import {
  updateSheetEntryByPhone,
  findRowByPhone
} from '../scripts/sheetsUtils.js';


import { userLocks, userQueues } from '../utils/userQueueManager.js';
import { typing } from '../utils/performarce.js';
import { welcomeFlow } from '../app.js';
import { registrarMensaje } from '../scripts/conversacionStore.js';
import { createEvent } from '../scripts/calendar.js';
import { obtenerResumenDesdeCache } from '../scripts/resumenHandler.js';
import { sendTypingIndicatorMeta } from '../utils/metaTyping.js';
import { handlerAI } from '../scripts/whisper.js';




const MetaToken = process.env.TOKEN_META;
const NUMBER_ID = process.env.NUMBER_ID;
const ASSISTANT_ID_CALENDAR = process.env.ASSISTANT_ID_CALENDAR ?? '';

 
export const processDateMessage = async (ctx, { flowDynamic, provider, state, gotoFlow }) => {
  await typing(ctx, provider);
  await sendTypingIndicatorMeta({
    phoneNumberId: NUMBER_ID,
    messageId: ctx.message_id,
    token: MetaToken
  });

  const now = new Date();
  const lastState = await state.getMyState();

  // si no hay estado, mandar a welcomeFlow
  if (!lastState?.flujoActivo && !lastState?.date) {
    return gotoFlow(welcomeFlow);
  }

  const userInput = ctx.body?.trim();

  // ---- detectar fecha desde texto (lo mismo que tenías en handleQueue) ----
   function obtenerFechaDesdeTexto(userInput, lastState) {
  const dias = {
    'domingo': 0, 'lunes': 1, 'martes': 2, 'miércoles': 3, 'miercoles': 3,
    'jueves': 4, 'viernes': 5, 'sábado': 6, 'sabado': 6
  };

  const meses = {
    'enero': 0, 'febrero': 1, 'marzo': 2, 'abril': 3, 'mayo': 4,
    'junio': 5, 'julio': 6, 'agosto': 7, 'septiembre': 8, 'setiembre': 8,
    'octubre': 9, 'noviembre': 10, 'diciembre': 11,
    'ene': 0, 'feb': 1, 'mar': 2, 'abr': 3, 'may': 4, 'jun': 5,
    'jul': 6, 'ago': 7, 'sep': 8, 'oct': 9, 'nov': 10, 'dic': 11
  };

  const texto = userInput.toLowerCase();
  const hoy = new Date();
  let fechaBase = null;

  // --- Frases relativas ---
  if (texto.includes("hoy")) {
    fechaBase = new Date(hoy);
  }
  if (texto.includes("pasado mañana")) {
    const tmp = new Date(hoy);
    tmp.setDate(hoy.getDate() + 2);
    fechaBase = tmp;
  }
if (texto.includes("mañana") && !fechaBase){
    const tmp = new Date(hoy);
    tmp.setDate(hoy.getDate() + 1);
    fechaBase = tmp;
  }

  // --- Día de la semana ---
  for (const dia in dias) {
    if (texto.includes(dia)) {
      const target = dias[dia];
      const hoyDia = hoy.getDay();
      let diferencia = (target - hoyDia + 7) % 7;
      if (diferencia === 0) diferencia = 7;
      const tmp = new Date(hoy);
      tmp.setDate(hoy.getDate() + diferencia);
      fechaBase = tmp;
    }
  }

  // --- Fecha tipo "2 de agosto" ---
  const regexFecha = /(?:el\s*)?(\d{1,2})\s*(?:de)?\s*(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)(?:\s+de\s+(\d{4}))?/i;
  const match = texto.match(regexFecha);
  if (match) {
    const dia = parseInt(match[1], 10);
    const mesTexto = match[2].toLowerCase();
    const anio = match[3] ? parseInt(match[3], 10) : hoy.getFullYear();
    const mes = meses[mesTexto];
    if (mes !== undefined) {
      const tmp = new Date(anio, mes, dia);
      if (!isNaN(tmp)) fechaBase = tmp;
    }
  }

  // --- Fecha numérica tipo 02/08/2025 (DD/MM/YYYY) ---
  const regexNumerico = /(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{4}))?/;
  const matchNum = texto.match(regexNumerico);
  if (matchNum) {
    const dia = parseInt(matchNum[1], 10);
    const mes = parseInt(matchNum[2], 10) - 1; // formato colombiano DD/MM
    const anio = matchNum[3] ? parseInt(matchNum[3], 10) : hoy.getFullYear();
    const tmp = new Date(anio, mes, dia);
    if (!isNaN(tmp)) fechaBase = tmp;
  }

  // --- Si no se detectó nueva fecha, mantener la última ---
  if (!fechaBase && lastState?.date) {
    fechaBase = new Date(lastState.date);
  }

  // --- Validación de domingo ---
  if (fechaBase && fechaBase.getDay() === 0) {
    console.log("⛔ Se solicitó un domingo, no laboral.");
    return null;
  }

  return fechaBase;
}

// --- Nuevo cálculo de la fecha solicitada ---
let nuevaFecha = obtenerFechaDesdeTexto(userInput, lastState);

let solicitada;
if (nuevaFecha) {
  // si detectamos nueva fecha -> actualizamos estado
  solicitada = nuevaFecha;
  await state.update({ date: solicitada });
  console.log("📌 Nueva fecha detectada:", solicitada.toLocaleDateString("es-CO"));
} else if (lastState?.date) {
  // si no detectamos fecha, usamos la previa guardada
  solicitada = new Date(lastState.date);
  console.log("📌 Reutilizando fecha previa:", solicitada.toLocaleDateString("es-CO"));
} else {
  // fallback: hoy
  solicitada = now;
  console.log("📌 Usando fecha por defecto (hoy):", solicitada.toLocaleDateString("es-CO"));
}
console.log("📅 Fecha solicitada:", solicitada.toLocaleDateString("es-CO"));

        let resultado = await obtenerHorariosDisponibles(solicitada);
        let horarios = resultado.slots;
        let diaNombre = resultado.diaNombre;

        const horariosDisponibles = horarios;

        if (!horariosDisponibles.length) {
          const msg = "😔 No hay turnos disponibles por ahora. Intenta más tarde.";
          await flowDynamic(msg);
           return;
        }

      const horariosDisponiblesText = horariosDisponibles.map(slot => {
  const d = new Date(slot.start);
  let horas = d.getHours();
  let minutos = d.getMinutes().toString().padStart(2, '0');

  let sufijo = horas >= 12 ? "p. m." : "a. m.";
  horas = horas % 12 || 12; // convierte 0 → 12, 13 → 1, etc.

  return `${horas}:${minutos} ${sufijo}`;
});

console.log(horariosDisponiblesText);

        const prompt = `
📅 CONTEXTO DEL ASISTENTE:
- Hoy es: ${now.toLocaleString('es-CO')}
- Horarios disponibles para esa fecha: ${horariosDisponiblesText.join(', ')}
- Última fecha referida por el usuario:  ${solicitada.toLocaleDateString('es-CO')} (${diaNombre})
- Mensaje del usuario: "${userInput}"
`.trim();

let respuesta
let retries = 0
const maxRetries = 2 // total 3 intentos: original + 2 reintentos

while (retries <= maxRetries) {
  try {
    respuesta = await toAsk(ASSISTANT_ID_CALENDAR, prompt, state)
    break // ✅ éxito → salimos del bucle
  } catch (err) {
    console.error(`❌ Error al consultar OpenAI (intento ${retries + 1}):`, err)

    if (retries === maxRetries) {
      await flowDynamic([
        { body: "⚠️ Tuvimos un problema al procesar tu mensaje. ¿Podés intentarlo de nuevo en un momento? 🙏" }
      ])
      return
    }

    // espera con backoff: 1s, 2s, 4s...
    const delay = 1000 * Math.pow(2, retries)
    await new Promise(res => setTimeout(res, delay))

    retries++
  }
}
// 🔁 Si NO ha elegido un servicio, verificamos si viene desde 'reagendar'
    // 👉 Guardamos conversación real: usuario + IA
    registrarMensaje(ctx.from, ctx.body, respuesta);
// ✅ Detectar confirmación
const contieneConfirmacion = respuesta.toLowerCase().includes("#confirmado");

// ✅ Extraer posible ISO
const partes = respuesta.split(/ISO:/i);
const mensajeLimpio = partes[0].trim();
const isoLinea = partes[1]?.trim();

// ✅ Mostrar mensajes sin etiquetas internas
const fragmentos = mensajeLimpio.split(/\n\n+/);
for (const frag of fragmentos) {
  const msg = frag.replace(/#\w+/g, '').trim();
  if (msg) await flowDynamic(msg);
}

// ✅ Parseo de datos
const nombreMatch  = respuesta.match(/Nombre:\s*(.+)/i);
const emailMatch   = respuesta.match(/Correo:\s*(.+)/i);
const phoneMatch   = respuesta.match(/Tel[eé]fono:\s*(.+)/i);

if (nombreMatch)  await state.update({ name: nombreMatch[1].trim() });
if (emailMatch)   await state.update({ email: emailMatch[1].trim() });
if (phoneMatch)   await state.update({ phone: phoneMatch[1].trim() });

// ✅ Guardar fecha ISO
if (isoLinea) {
  const isoMatch = isoLinea.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?/);
  if (isoMatch) {
    const isoDate = new Date(isoMatch[0]);
    if (!isNaN(isoDate)) {
      await state.update({ date: isoDate });
      console.log("📌 Fecha ISO detectada:", isoMatch[0]);
      console.log("fecha de GPT",isoDate)
    } else {
      console.warn("⚠️ Fecha inválida detectada:", isoLinea);
    }
  }
}

// 🔎 Estado actual
const current = await state.getMyState();
console.log("🪪 Estado actual:", current);

if (current.date) {
  console.log(
    "📅 Fecha humana:",
    new Date(current.date).toLocaleString("es-CO", {
      timeZone: "America/Bogota",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  );
} else {
  console.log("⚠️ No hay fecha en el estado aún.");
}

// ✅ Confirmación detectada
if (contieneConfirmacion) {
  if (current.flujoActivo === 'reagendar') {
    // 🔁 REAGENDAR: igual que antes
    const fila = await findRowByPhone(current.phone);
    const eventos = await buscarEventosPorTelefono(current.phone);

    if (!fila || eventos.length === 0) {
      const msg = "❌ No se encontró una cita activa para reagendar.";
      await flowDynamic(msg);
      await state.update({ flujoActivo: undefined });
      return;
    }

    const eventId = eventos[0].id;
    const nuevaFecha = new Date(current.date);

    await updateEvent(eventId, nuevaFecha);

const fechaText = nuevaFecha.toLocaleDateString('es-CO', { timeZone: 'America/Bogota' });
const horaText = nuevaFecha.toLocaleTimeString('es-CO', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'America/Bogota'
});

await updateSheetEntryByPhone(current.phone, {
  fecha: fechaText,
  hora: horaText,
  status: 'REAGENDADA' // usa la clave real de tu sheetsUtils.js
});
    const msg = `✅ ¡Listo! Hemos *reagendado* tu cita para el 📅 *${fechaText}* a las 🕐 *${horaText}*. Te esperamos con gusto 😄

🧍 *Nombre:* ${current.name ?? '-'}  
📧 *Correo:* ${current.email ?? '-'}  
📱 *Teléfono:* ${current.telefono ?? current.phone ?? '-'}  
`;
    await flowDynamic(msg);

    await state.update({ flujoActivo: undefined });
    return;
  }

  // 🆕 Crear cita nueva
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const name = current.name;
  const email = current.email;
  const phone = current.phone ?? current.telefono ?? ctx.from;
  const fecha = current.date instanceof Date ? current.date : null;

  const tieneTodo =
    !!fecha && !!name  && !!email && emailRegex.test(email);

  console.log("✅ Datos para validar:", { name,  email, phone, fecha });

  if (tieneTodo) {
  try {
    const localDate = fecha.toLocaleString("es-CO", {
      timeZone: "America/Bogota",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    
    // 👉 Aquí generamos el resumen completo y lo guardamos en Sheets
      // 🔹 Aquí se genera y guarda el resumen
    console.log("📝 Generando resumen y guardando en Sheets…");
     // 👉 Aquí generamos el resumen completo y lo guardamos en Sheets
    const { resumen } = await obtenerResumenDesdeCache(ctx.from, fecha, {
      name,
      email,
      phone
    });

    console.log("🚀 Creando evento en Google Calendar...");
    await createEvent(name, resumen, email, phone, fecha);
    console.log("✅ Evento creado en Calendar.");

   
      const confirmationMessage = `✅ ¡Listo ${name}!

Estos son los datos que registramos:

📅 *Fecha:* ${localDate}
📧 *Correo:* ${email}
📱 *Teléfono:* ${phone}

Te esperamos ese día, ¡gracias por agendar con nosotros!`;

      await flowDynamic(confirmationMessage);
      await state.clear();
       return;
    } catch (err) {
      console.error("❌ Error al crear cita:", err);
      await flowDynamic("⚠️ Hubo un error creando tu cita. Inténtalo nuevamente.");
      return;
    }
  } else {
    console.warn("⚠️ Faltan datos para agendar:", { name,  email, fecha });
  }
}}

/**
 * handleQueue idéntico al de app.js pero para agenda
 */
export const handleQueueDate = async (userId) => {
  const queue = userQueues.get(userId);

  if (userLocks.get(userId)) {
    return; // Si está bloqueado, omite el procesamiento
  }

  while (queue?.length > 0) {
    userLocks.set(userId, true);
    const { ctx, flowDynamic, provider, state, gotoFlow } = queue.shift();
    try {
      await processDateMessage(ctx, { flowDynamic, provider, state, gotoFlow });
    } catch (error) {
      console.error(`Error al procesar el mensaje del usuario ${userId}:`, error);
    } finally {
      userLocks.set(userId, false);
    }
  }

  userLocks.delete(userId);
  userQueues.delete(userId);
};

// flujo pregunta fecha
export const preguntaFechaFlow = addKeyword('📅')
  .addAnswer(
    '🕐 Nuestro horario es de lunes a sábado de 9am a 6pm.\n\n📅 ¿Para qué fecha deseas agendar?\n(Ej: jueves 25 de abril a las 10am)',
    { capture: true },
    async (ctx, { provider, state, gotoFlow }) => {
      await typing(ctx, provider);
      await state.update({ flujoActivo: 'Agendando' });
      await state.update({ phone: ctx.from });
      return gotoFlow(iaAssistantFlow);
    }
  );

export const iaAssistantFlow = addKeyword(EVENTS.WELCOME)
  .addAction(async (ctx, { provider, state, flowDynamic, gotoFlow }) => {
    const userId = ctx.from;

    // por defecto usamos lo que el usuario escribió
    let body = ctx.body;

    // intentamos transcribir siempre
    try {
      const transcript = await handlerAI(ctx, process.env.TOKEN_META);
      if (transcript && transcript !== 'ERROR') {
        // solo si realmente devuelve algo distinto de 'ERROR' usamos transcript
        body = transcript;
      }
    } catch (err) {
      // si handlerAI falla (porque era texto), no hacemos nada, usamos ctx.body
      console.log('No era audio, usando texto plano');
    }

    // meter al queue normal
    if (!userQueues.has(userId)) userQueues.set(userId, []);
    const queue = userQueues.get(userId);

    queue.push({ ctx: { ...ctx, body }, flowDynamic, provider, state, gotoFlow });

    if (!userLocks.get(userId) && queue.length === 1) {
      handleQueueDate(userId); // tu handleQueueDate
    }
  });

// flujo de voz para fechas
