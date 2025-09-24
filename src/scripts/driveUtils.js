import { google } from 'googleapis';
import { readFileSync } from 'fs';
import {sendImageById, sendText, uploadToWhatsApp} from './whatsapp.js';
import { readSheet } from './sheetsUtils.js';

// 🔑 Autenticación
const auth = new google.auth.GoogleAuth({
  credentials: JSON.parse(readFileSync('drive.google.json', 'utf-8')),
  scopes: ['https://www.googleapis.com/auth/drive.readonly'],
});
const drive = google.drive({ version: 'v3', auth });

// 📂 Listar imágenes en una carpeta por folderId
export async function listImagesInFolder(folderId) {
  try {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and (mimeType contains 'image/') and trashed=false`,
      fields: 'files(id, name)',
    });

    return (res.data.files || []).map(f => ({
      id: f.id,
      name: f.name,
      url: `https://drive.google.com/uc?id=${f.id}`,
    }));
  } catch (err) {
    console.error('❌ Error listando imágenes:', err.message);
    return [];
  }
}

// 📥 Descargar archivo desde Drive
export async function downloadFile(fileId) {
  const res = await drive.files.get(
    { fileId, alt: 'media' },
    { responseType: 'arraybuffer' }
  );
  return Buffer.from(res.data);
}

// 📸 Enviar imágenes de una propiedad a WhatsApp
export async function enviarImagenesDePropiedad(ctx, propertyId) {
      const data = await readSheet(); 
  // Buscar la propiedad por ID en el Excel
  const propiedad = data.find(row => row[0] === propertyId);

  if (!propiedad) {
    await sendText(ctx.from, `❌ No encontré la propiedad con ID: ${propertyId}`);
    return;
  }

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
    id_folder] = propiedad;

  if (!id_folder) {
    await sendText(ctx.from, `⚠️ Esta propiedad no tiene carpeta de imágenes configurada.`);
    return;
  }

  const images = await listImagesInFolder(id_folder);

  if (!images || images.length === 0) {
    await sendText(ctx.from, '📂 No encontré imágenes en la carpeta de Drive.');
    return;
  }

  const allowedExt = /\.(jpe?g|png|webp)$/i;

  for (const img of images) {
    if (!allowedExt.test(img.name)) {
      console.log(`⏭️ Saltando no soportado: ${img.name}`);
      continue;
    }

    try {
      const buffer = await downloadFile(img.id);
      const mediaId = await uploadToWhatsApp(buffer, img.name);

      await sendImageById(ctx.from, mediaId);
    } catch (err) {
      console.error(`❌ Error enviando ${img.name}:`, err?.response?.data || err.message);
    }
  }
}