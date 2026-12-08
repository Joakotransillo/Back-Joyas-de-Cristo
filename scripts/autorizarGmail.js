// Autoriza una vez a la cuenta de Gmail del club para mandar mails desde la app.
//
//   npm run gmail:autorizar
//
// Pide el Client ID y el Client secret del proyecto de Google Cloud (ver DESPLIEGUE.md),
// abre el navegador para que entres con la cuenta del club y aceptes, manda un mail de prueba
// a esa misma cuenta y deja en el portapapeles el GMAIL_REFRESH_TOKEN para pegar en Railway.
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const http = require('http');
const readline = require('readline/promises');
const { spawn } = require('child_process');

const PERMISOS = 'openid email https://www.googleapis.com/auth/gmail.send';
const MINUTOS_ESPERA = 5;

const preguntar = async (texto) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(texto)).trim();
  } finally {
    rl.close();
  }
};

const abrirNavegador = (url) => {
  try {
    if (process.platform === 'win32') {
      spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Si no se puede abrir solo, la dirección queda impresa en la terminal.
  }
};

const copiarAlPortapapeles = (texto) => new Promise((resolve) => {
  if (process.platform !== 'win32') return resolve(false);
  try {
    const clip = spawn('clip', [], { stdio: ['pipe', 'ignore', 'ignore'] });
    clip.on('error', () => resolve(false));
    clip.on('close', (codigo) => resolve(codigo === 0));
    clip.stdin.end(texto);
  } catch {
    resolve(false);
  }
});

// Espera a que Google mande de vuelta al navegador con el código de autorización.
const esperarCodigo = (servidor, estado) => new Promise((resolve, reject) => {
  const vencimiento = setTimeout(() => reject(new Error(`pasaron ${MINUTOS_ESPERA} minutos sin respuesta`)), MINUTOS_ESPERA * 60000);
  servidor.on('request', (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname !== '/') {
      res.writeHead(404).end();
      return;
    }
    const error = url.searchParams.get('error');
    const codigo = url.searchParams.get('code');
    const valido = !error && codigo && url.searchParams.get('state') === estado;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><title>Joyas de Cristo</title>
<body style="font-family:sans-serif;max-width:32rem;margin:4rem auto;line-height:1.5">
<h1>${valido ? 'Listo' : 'No se pudo autorizar'}</h1>
<p>${valido ? 'Ya podés cerrar esta pestaña y volver a la terminal.' : 'Volvé a la terminal para ver qué pasó.'}</p></body>`);
    clearTimeout(vencimiento);
    if (valido) resolve(codigo);
    else if (error === 'access_denied') reject(new Error('no aceptaste el permiso en Google'));
    else if (error) reject(new Error(`Google respondió: ${error}`));
    else reject(new Error('la respuesta no corresponde a este pedido. Volvé a correr el comando.'));
  });
});

const correoDelToken = (idToken) => {
  try {
    return JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8')).email || '';
  } catch {
    return '';
  }
};

(async () => {
  const clientId = process.env.GMAIL_CLIENT_ID || await preguntar('Pegá el Client ID: ');
  const clientSecret = process.env.GMAIL_CLIENT_SECRET || await preguntar('Pegá el Client secret: ');
  if (!clientId.endsWith('.apps.googleusercontent.com') || !clientSecret) {
    console.error('El Client ID tiene que terminar en .apps.googleusercontent.com y el Client secret no puede quedar vacío.');
    process.exit(1);
  }

  const servidor = http.createServer();
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const redirectUri = `http://127.0.0.1:${servidor.address().port}`;
  const estado = crypto.randomBytes(16).toString('hex');
  const verificador = crypto.randomBytes(48).toString('base64url');
  const desafio = crypto.createHash('sha256').update(verificador).digest('base64url');

  const urlAutorizacion = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: PERMISOS,
    access_type: 'offline',
    prompt: 'consent',
    state: estado,
    code_challenge: desafio,
    code_challenge_method: 'S256'
  });

  console.log('\nSe va a abrir el navegador. Entrá con la cuenta de Gmail DEL CLUB y aceptá el permiso para mandar mails.');
  console.log('Si no se abre solo, copiá esta dirección en el navegador:\n');
  console.log(urlAutorizacion + '\n');
  abrirNavegador(urlAutorizacion);

  let codigo;
  try {
    codigo = await esperarCodigo(servidor, estado);
  } finally {
    servidor.close();
  }

  const respuesta = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: codigo,
      code_verifier: verificador,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    }),
    signal: AbortSignal.timeout(15000)
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || !datos.refresh_token) {
    console.error('Google no devolvió la autorización:', datos.error_description || datos.error || respuesta.status);
    process.exit(1);
  }

  const cuenta = correoDelToken(datos.id_token);
  console.log(`✔ Autorizada la cuenta ${cuenta || '(no se pudo leer el correo)'}`);

  if (cuenta) {
    process.env.GMAIL_CLIENT_ID = clientId;
    process.env.GMAIL_CLIENT_SECRET = clientSecret;
    process.env.GMAIL_REFRESH_TOKEN = datos.refresh_token;
    process.env.MAIL_REMITENTE = cuenta;
    const { enviarCorreo } = require('../src/utils/correo');
    const salio = await enviarCorreo({
      para: cuenta,
      asunto: 'Prueba de mails - Joyas de Cristo',
      texto: 'Si te llegó este mail, la app ya puede mandar los enlaces para recuperar la contraseña.',
      html: '<p>Si te llegó este mail, la app ya puede mandar los enlaces para recuperar la contraseña.</p>'
    });
    console.log(salio ? `✔ Mandé un mail de prueba a ${cuenta}. Fijate que haya llegado.` : '✖ El mail de prueba no salió (el motivo está arriba).');
  }

  if (await copiarAlPortapapeles(datos.refresh_token)) {
    console.log('\nEl GMAIL_REFRESH_TOKEN quedó copiado en el portapapeles. Pegalo directo en Railway.');
  } else {
    console.log('\nGMAIL_REFRESH_TOKEN (pegalo en Railway y después cerrá esta terminal):\n' + datos.refresh_token);
  }
  if (cuenta) console.log(`MAIL_REMITENTE: ${cuenta}`);
  process.exit(0);
})().catch((error) => {
  console.error('No se pudo autorizar Gmail:', error.message);
  process.exit(1);
});
