import { google } from 'googleapis';


const auth = new google.auth.GoogleAuth({
  keyFile: './google2.json',
  scopes: ["https://www.googleapis.com/auth/calendar"],
  clientOptions: {
    subject: "agente@agenttecom.com"  // Email de un usuario real del dominio
  }
});
const calendar = google.calendar({ version: "v3", auth });
const calendarID = 'agente@agenttecom.com';
const timeZone = 'America/Bogota';
//'Europe/London';
// Ejemplos de zonas horarias:
// UTC: 'Etc/UTC'
// Argentina: America/Argentina/Buenos_Aires'
// Colombia: 'America/Bogota'
// México: 'America/Mexico_City'
// Perú: 'America/Lima'
// Uruguay: 'America/Montevideo'
// El Salvador: 'America/El_Salvador'
function obtenerRangoPorDia(diaSemana) {
  // Domingo = 0, Lunes = 1, ..., Sábado = 6
  if (diaSemana >= 1 && diaSemana <= 5) {
    return { startHour: 8, endHour: 18 }; // Lunes a viernes
  } else if (diaSemana === 6) {
    return { startHour: 8, endHour: 18 }; // Sábado
  }
  return null; // Domingo u otro no permitido
}
const standardDuration = 1; // Duración por defecto de las citas (1 hora)


const rangeDias = 180; // hasta 6 meses atrás y adelante

/**
 * Crea un evento en el calendario.
 * @param {string} eventName - Nombre del evento.
 * @param {string} description - Descripción del evento.
 * @param {string} date - Fecha y hora de inicio del evento en formato ISO (e.g., '2024-06-01T10:00:00-07:00').
 * @param {number} [duration=standardDuration] - Duración del evento en horas. Default es 1 hora.
 * @returns {string} - URL de la invitación al evento.
 */
async function createEvent(eventName, description, email, phone, date, duration = standardDuration) {
    try {
        // Autenticación
        const authClient = await auth.getClient();
        google.options({ auth: authClient });

        // Fecha y hora de inicio del evento
        const startDateTime = new Date(date);
        // Fecha y hora de fin del evento
        const endDateTime = new Date(startDateTime);
        endDateTime.setHours(startDateTime.getHours() + duration);

        const event = {
            summary: eventName,
            description: `Descripción: ${description} | Teléfono: ${phone} `,
            start: {
                dateTime: startDateTime.toISOString(),
                timeZone: timeZone,
            },
            end: {
                dateTime: endDateTime.toISOString(),
                timeZone: timeZone,
            },
            attendees: [
                { email }
              ],
              reminders: {
                useDefault: true
              },
            colorId: '2' // El ID del color verde en Google Calendar es '11'
        };

        const response = await calendar.events.insert({
            calendarId: calendarID,
            resource: event,
        });

        // Generar la URL de la invitación
        const eventId = response.data.id;
        console.log('Evento creado con éxito');
        return eventId;
    } catch (err) {
        console.error('Hubo un error al crear el evento en el servicio de Calendar:', err);
        throw err;
    }
}


// Función para obtener los eventos dentro del rango especificado por dateLimit
/**
 * Obtiene los próximos eventos dentro del rango especificado por dateLimit.
 * @param {number} [dateLimit=dateLimit] - Máximo de días en adelante para buscar eventos. Default es el valor de la constante dateLimit.
 * @returns {Array} - Lista de eventos dentro del rango especificado.
 */


/**
 * Lista los slots disponibles entre las fechas dadas.
 * @param {Date} [startDate=new Date()] - Fecha de inicio para buscar slots disponibles. Default es la fecha actual.
 * @param {Date} [endDate] - Fecha de fin para buscar slots disponibles. Default es el máximo definido por dateLimit.
 * @returns {Array} - Lista de slots disponibles.
 */
export async function updateEvent(eventId, nuevaFechaISO) {
  try {
    const authClient = await auth.getClient();
    google.options({ auth: authClient });

    const startDateTime = new Date(nuevaFechaISO);
    const endDateTime = new Date(startDateTime);
    endDateTime.setHours(startDateTime.getHours() + 1);

    const response = await calendar.events.patch({
      calendarId: calendarID,
      eventId,
      requestBody: {
        start: {
          dateTime: startDateTime.toISOString(),
          timeZone
        },
        end: {
          dateTime: endDateTime.toISOString(),
          timeZone
        }
      }
    });

    console.log('♻️ Evento actualizado');
    return response.data;
  } catch (err) {
    console.error('❌ Error al actualizar evento:', err);
    throw err;
  }
}

/**
 * Elimina un evento de Calendar.
 */
export async function deleteEvent(eventId) {
  try {
    const authClient = await auth.getClient();
    google.options({ auth: authClient });

    await calendar.events.delete({
      calendarId: calendarID,
      eventId
    });

    console.log('🗑️ Evento eliminado con éxito');
  } catch (err) {
    console.error('❌ Error al eliminar evento:', err);
    throw err;
  }
}

/**
 * Busca todos los eventos asociados a un número de teléfono.
 */
export async function buscarEventosPorTelefono(phone) {
  try {
    const authClient = await auth.getClient();
    google.options({ auth: authClient });

    const timeMin = new Date(Date.now() - rangeDias * 24 * 60 * 60 * 1000).toISOString();
    const timeMax = new Date(Date.now() + rangeDias * 24 * 60 * 60 * 1000).toISOString();

    const response = await calendar.events.list({
      calendarId: calendarID,
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: 'startTime'
    });

    const eventos = response.data.items.filter(ev =>
      ev.description && ev.description.includes(phone)
    );

    return eventos;
  } catch (err) {
    console.error('❌ Error al buscar eventos por teléfono:', err);
    throw err;
  }
}

export async function obtenerHorariosDisponibles(fecha) {
  const authClient = await auth.getClient();
  google.options({ auth: authClient });

  const baseDate = new Date(fecha);
  if (isNaN(baseDate)) throw new Error("⛔ Fecha no válida.");

  const diaSemana = baseDate.getDay();
  const rangoDia = obtenerRangoPorDia(diaSemana);
  if (!rangoDia) {
    console.log('⛔ Día no permitido:', diaSemana);
    return [];
  }

  const baseDateBogotaStr = new Date(baseDate).toLocaleString('en-US', { timeZone: 'America/Bogota' });
  const baseDateBogota = new Date(baseDateBogotaStr);

  const startOfDayStr = new Date(baseDateBogota.setHours(0, 0, 0, 0)).toLocaleString('en-US', { timeZone: 'America/Bogota' });
  const endOfDayStr = new Date(baseDateBogota.setHours(23, 59, 59, 999)).toLocaleString('en-US', { timeZone: 'America/Bogota' });

  const timeMin = new Date(startOfDayStr);
  const timeMax = new Date(endOfDayStr);

  console.log('📆 Generando horarios para:', timeMin.toISOString());

  const response = await calendar.events.list({
    calendarId: calendarID,
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    timeZone: 'America/Bogota',
    singleEvents: true,
    orderBy: 'startTime'
  });

  const eventos = response.data.items || [];
  console.log(`📌 Eventos encontrados: ${eventos.length}`);

  const disponibles = [];

  const hoyBogotaStr = new Date().toLocaleString('en-US', { timeZone: 'America/Bogota' });
  const ahoraBogota = new Date(hoyBogotaStr);

  const esHoy = ahoraBogota.toDateString() === baseDateBogota.toDateString();

  // Inicio del recorrido desde la hora mínima del día
  const startHour = rangoDia.startHour;
  const endHour = rangoDia.endHour;

  for (let hora = startHour; hora < endHour; hora++) {
    for (let minuto = 0; minuto < 60; minuto += 30) {
      const slotInicio = new Date(baseDateBogota);
      slotInicio.setHours(hora, minuto, 0, 0);

      const slotFin = new Date(slotInicio);
      slotFin.setMinutes(slotFin.getMinutes() + standardDuration); // 30 minutos

      if (esHoy && slotInicio <= ahoraBogota) {
        console.log('⏩ Ignorando slot pasado:', slotInicio.toISOString());
        continue;
      }

      const ocupado = eventos.some(evento => {
        const evInicio = new Date(evento.start.dateTime || evento.start.date);
        const evFin = new Date(evento.end.dateTime || evento.end.date);
        return slotInicio < evFin && slotFin > evInicio;
      });

      if (!ocupado) {
        disponibles.push({ start: slotInicio, end: slotFin });
        console.log('✅ Slot disponible:', slotInicio.toLocaleString('es-CO', { timeZone: 'America/Bogota' }));
      } else {
        console.log('❌ Slot ocupado:', slotInicio.toLocaleString('es-CO', { timeZone: 'America/Bogota' }));
      }
    }
  }

  return {
    diaNombre: baseDateBogota.toLocaleDateString('es-CO', { weekday: 'long' }),
    fecha: baseDateBogota,
    slots: disponibles
  };
}

export {  createEvent, };