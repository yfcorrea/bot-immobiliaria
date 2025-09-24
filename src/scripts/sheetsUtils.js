import { google } from 'googleapis';
// Initializes the Google APIs client library and sets up the authentication using service account credentials.
const auth = new google.auth.GoogleAuth({
    keyFile: './googlesheets.json',  // Path to your service account key file.
    scopes: ['https://www.googleapis.com/auth/spreadsheets']  // Scope for Google Sheets API.
});


const spreadsheetId = '1sXzUu8f3X-n1PbLkUpP0IwE8jm7-JhPjOuYuIgPZZ8o'; 


async function readSheet() {
  const DEFAULT_RANGE_PROPS = "PROP!A2:L"; // define el rango exacto que necesitas
  const sheets = google.sheets({
    version: 'v4',
    auth
  });

  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: DEFAULT_RANGE_PROPS  // 👈 el parámetro correcto es `range`
    });
    const rows = response.data.values || [];
    return rows;
  } catch (error) {
    console.error('❌ Error en readSheet:', error);
    return [];
  }
}

// ...tu código actual de sheetsUtils.js

function formatearPropiedad(row) {
  const [
    id,
    titulo,
    ubicacion,
    precio,
    habitaciones,
    baños,
    area,
    tipo,
    descripcion,
    estilo,
    imagen,
    id_folder
  ] = row;

  let texto = `
➡️ [ID:${id}]
🏡 *${titulo}*  
📍 ${ubicacion}  
💰 *Precio:* ${precio}  
🛏️ Habitaciones: ${habitaciones}  
🛁 Baños: ${baños}  
📐 Área: ${area}  
🏷️ Tipo: ${tipo}  
✨ Estilo: ${estilo}  

📝 ${descripcion}

${imagen}  
`.trim();

  return texto;
}


async function createSheetEntry(dateChat, fecha, hora, nextAction, status, name, email, phone) {
  const rawValues = [dateChat, fecha, hora, nextAction, status, name, email, phone];
  const values = [rawValues.map(val => (val !== undefined && val !== null) ? String(val) : '')];

  console.log("📤 Enviando a Sheets:", JSON.stringify(values, null, 2));
  return await appendToSheet(values);
}

// 👉 Agregar fila a la hoja
async function appendToSheet(values) {
  const sheets = google.sheets({ version: 'v4', auth });
  const range = 'Action Prop!A1';
  const valueInputOption = 'USER_ENTERED';
  const resource = { values: values };

  try {
    const res = await sheets.spreadsheets.values.append({
      spreadsheetId,
      range,
      valueInputOption,
      resource,
    });
    return res;
  } catch (error) {
    console.error('❌ Error al agregar fila:', error);
  }
}


// 👉 Buscar fila por teléfono (ajustado a 8 columnas)
async function findRowByPhone(phone) {
  const rows = await readSheet('Action Prop!A2:H'); // 8 columnas
  for (let i = 0; i < rows.length; i++) {
    if (rows[i][7] === phone) { // teléfono ahora está en la columna H
      return {
        rowIndex: i + 2,
        rowData: rows[i],
      };
    }
  }
  return null;
}

// 👉 Actualizar datos por teléfono (ajustado a 8 columnas)
async function updateSheetEntryByPhone(phone, updatedData) {
  const sheets = google.sheets({ version: 'v4', auth });
  const found = await findRowByPhone(phone);
  if (!found) return null;

  const { rowIndex, rowData } = found;

  const updatedRow = [
    updatedData.dateChat   ?? rowData[0] ?? '',
    updatedData.fecha      ?? rowData[1] ?? '',
    updatedData.hora       ?? rowData[2] ?? '',
    updatedData.nextAction ?? rowData[3] ?? '',
    updatedData.status     ?? rowData[4] ?? '',
    updatedData.name       ?? rowData[5] ?? '',
    updatedData.email      ?? rowData[6] ?? '',
    updatedData.phone      ?? rowData[7] ?? '',
  ];

  const range = `Action Prop!A${rowIndex}:H${rowIndex}`;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: 'USER_ENTERED',
    resource: { values: [updatedRow] },
  });

  console.log(`♻️ Fila actualizada para teléfono ${phone}`);
  return true;
}

// 👉 Cancelar cita por teléfono (solo cambia estado, ajustado a 8 columnas)
async function cancelSheetEntryByPhone(phone) {
  const sheets = google.sheets({ version: 'v4', auth });
  const found = await findRowByPhone(phone);
  if (!found) return null;

  const { rowIndex, rowData } = found;

  const updatedRow = [
    rowData[0] ?? '',
    rowData[1] ?? '',
    rowData[2] ?? '',
    rowData[3] ?? '',
    'Cancelada', // Solo cambia el estado
    rowData[5] ?? '',
    rowData[6] ?? '',
    rowData[7] ?? '',
  ];

  const range = `Action Prop!A${rowIndex}:H${rowIndex}`;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: 'USER_ENTERED',
    resource: { values: [updatedRow] },
  });

  console.log(`🛑 Cita cancelada para teléfono ${phone}`);
  return true;
}

export {
  appendToSheet,
  readSheet,
  createSheetEntry,
  findRowByPhone,
  updateSheetEntryByPhone,
  cancelSheetEntryByPhone,
  formatearPropiedad
};
