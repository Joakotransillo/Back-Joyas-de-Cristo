// Envío de mails desde una cuenta de Gmail del club, con la API de Gmail (va por HTTPS:
// Railway no deja usar SMTP en el plan Hobby). Es gratis y alcanza para unos 500 mails por día.
//
// Variables (ver DESPLIEGUE.md):
//   GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET  → el cliente OAuth del proyecto de Google Cloud
//   GMAIL_REFRESH_TOKEN                    → se saca una vez con: npm run gmail:autorizar
//   MAIL_REMITENTE                         → la dirección de esa cuenta, por ejemplo joyasdecristo.club@gmail.com
// Sin esas variables, fuera de producción el mail se muestra en la consola para poder probar.

const crypto = require('crypto');

const NOMBRE_REMITENTE = 'Joyas de Cristo';
const URL_TOKEN = 'https://oauth2.googleapis.com/token';
const URL_ENVIO = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

const escaparHtml = (texto) => String(texto)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const configuracion = () => ({
  clientId: process.env.GMAIL_CLIENT_ID,
  clientSecret: process.env.GMAIL_CLIENT_SECRET,
  refreshToken: process.env.GMAIL_REFRESH_TOKEN,
  remitente: (process.env.MAIL_REMITENTE || '').trim()
});

// El permiso de acceso dura una hora: se guarda y se pide otro un minuto antes de que venza.
let accesoGuardado = null;

const pedirAcceso = async ({ clientId, clientSecret, refreshToken }) => {
  if (accesoGuardado && accesoGuardado.venceEn > Date.now()) return accesoGuardado.token;
  const respuesta = await fetch(URL_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    }),
    signal: AbortSignal.timeout(10000)
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || !datos.access_token) {
    const motivo = datos.error === 'invalid_grant'
      ? 'la autorización de Gmail venció o se revocó. Corré de nuevo: npm run gmail:autorizar'
      : `Google respondió ${respuesta.status} ${datos.error || ''}`.trim();
    throw new Error(motivo);
  }
  accesoGuardado = {
    token: datos.access_token,
    venceEn: Date.now() + (Number(datos.expires_in) || 3600) * 1000 - 60000
  };
  return accesoGuardado.token;
};

// Saca saltos de línea para que nadie pueda meter encabezados extra en el mail.
const sinSaltos = (valor) => String(valor).replace(/[\r\n]+/g, ' ').trim();
const encabezadoUtf8 = (valor) => `=?UTF-8?B?${Buffer.from(sinSaltos(valor), 'utf8').toString('base64')}?=`;
const base64EnLineas = (valor) => Buffer.from(valor, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');

// Arma el mail en formato MIME (texto y HTML) y lo codifica como pide la API de Gmail.
const armarMensaje = ({ remitente, para, asunto, html, texto }) => {
  const limite = `joyas_${crypto.randomBytes(12).toString('hex')}`;
  const partes = [
    `From: ${encabezadoUtf8(NOMBRE_REMITENTE)} <${sinSaltos(remitente)}>`,
    `To: <${sinSaltos(para)}>`,
    `Subject: ${encabezadoUtf8(asunto)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`,
    '',
    `--${limite}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64EnLineas(texto),
    `--${limite}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64EnLineas(html),
    `--${limite}--`,
    ''
  ];
  return Buffer.from(partes.join('\r\n'), 'utf8').toString('base64url');
};

const mandarPorGmail = async (config, raw) => {
  const token = await pedirAcceso(config);
  return fetch(URL_ENVIO, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(10000)
  });
};

/**
 * Manda un mail. Devuelve true si salió (o si se mostró en la consola en desarrollo).
 * No tira errores: los registra, para que quien llama responda igual.
 */
const enviarCorreo = async ({ para, asunto, html, texto }) => {
  const config = configuracion();
  if (!config.clientId || !config.clientSecret || !config.refreshToken || !config.remitente) {
    if (process.env.NODE_ENV === 'production') {
      console.error('⚠️  No se mandó un mail: faltan GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN o MAIL_REMITENTE.');
      return false;
    }
    console.log(`\n✉️  [desarrollo] Mail para ${para}: ${asunto}\n${texto}\n`);
    return true;
  }
  try {
    const raw = armarMensaje({ remitente: config.remitente, para, asunto, html, texto });
    let respuesta = await mandarPorGmail(config, raw);
    if (respuesta.status === 401) {
      // El permiso guardado ya no sirve: se pide uno nuevo y se prueba una vez más.
      accesoGuardado = null;
      respuesta = await mandarPorGmail(config, raw);
    }
    if (!respuesta.ok) {
      const detalle = await respuesta.text().catch(() => '');
      console.error(`No se pudo mandar el mail (Gmail ${respuesta.status}):`, detalle.slice(0, 300));
      return false;
    }
    return true;
  } catch (error) {
    console.error('No se pudo mandar el mail:', error.message);
    return false;
  }
};

module.exports = { enviarCorreo, escaparHtml };
