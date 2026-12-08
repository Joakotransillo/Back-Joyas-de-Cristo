# Publicar Joyas de Cristo

La app tiene tres partes:

| Parte | Repo | Dónde va |
|---|---|---|
| Base de datos (MySQL) | — | Railway, junto al back |
| Back (esta API) | Back-Joyas-de-Cristo | Railway |
| Front (las pantallas) | Front-Joyas-de-Cristo | Vercel |

Las claves (de la base y `JWT_SECRET`) se cargan solo en el panel de cada servicio. Nunca van en el repo ni en un chat.

## 1. Back y base en Railway

1. Entrá a Railway con tu cuenta de GitHub y creá un proyecto nuevo con **Deploy from GitHub repo** → `Back-Joyas-de-Cristo`.
2. En el mismo proyecto agregá una base **MySQL** (**New → Database → MySQL**).
3. En el servicio del back, abrí **Variables** y cargá:

   | Variable | Valor |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DB_HOST` | `${{MySQL.MYSQLHOST}}` |
   | `DB_PORT` | `${{MySQL.MYSQLPORT}}` |
   | `DB_USER` | `${{MySQL.MYSQLUSER}}` |
   | `DB_PASSWORD` | `${{MySQL.MYSQLPASSWORD}}` |
   | `DB_NAME` | `${{MySQL.MYSQLDATABASE}}` |
   | `JWT_SECRET` | un secreto nuevo (ver abajo) |
   | `CORS_ORIGINS` | la dirección del front en Vercel (paso 3), por ejemplo `https://joyas-de-cristo.vercel.app` |

   Las referencias `${{MySQL.…}}` toman los datos de la base que creaste. Si tu servicio de MySQL tiene otro nombre, cambiá `MySQL` por ese nombre.

   Para generar `JWT_SECRET`, corré esto en tu compu y pegá el resultado directo en Railway:

   ```
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```

   No uses el mismo secreto que tenés en tu `.env` local.

4. En **Settings → Networking**, tocá **Generate Domain**. Esa es la dirección del back, por ejemplo `https://back-joyas.up.railway.app`.
5. En **Settings → Deploy**, poné `/api/salud` como **Healthcheck Path**.
6. Abrí `https://<dirección-del-back>/api/salud`. Tiene que decir `{"estado":"ok"}`.

## 2. Preparar la base (una sola vez)

La base nueva está vacía. Estos comandos crean las tablas, cargan los datos del club (clases, cuadernillos, unidades y especialidades) y crean al primer director. No cargan cuentas de prueba.

Una forma es usar la conexión pública de la base. En Railway, en el servicio MySQL → **Connect**, están el host, el puerto, el usuario, la contraseña y la base. En una terminal de PowerShell, dentro de este repo:

```powershell
$env:DB_HOST = "<host público>"
$env:DB_PORT = "<puerto público>"
$env:DB_USER = "<usuario>"
$env:DB_PASSWORD = "<contraseña>"
$env:DB_NAME = "<base>"
npm run base:preparar -- --confirmo
npm run crear-director -- "Nombre Apellido" correo@del-director.com
```

`crear-director` muestra una contraseña temporal una sola vez. Con ella el director entra y la cambia en **Configuración**. Después carga al resto del club desde la app.

`base:preparar` se niega a correr si la base ya tiene usuarios, para no borrar datos.

Al terminar, cerrá esa terminal: las variables quedan solo en esa ventana.

## 3. Front en Vercel

1. En Vercel, **Add New → Project** e importá `Front-Joyas-de-Cristo`.
2. Vercel detecta Vite solo (`vercel.json` ya tiene la configuración). En **Environment Variables** cargá:

   | Variable | Valor |
   |---|---|
   | `VITE_API_URL` | `https://<dirección-del-back>/api` |

3. **Deploy**. Copiá la dirección que te da Vercel y cargala en `CORS_ORIGINS` del back en Railway (paso 1.3). Railway vuelve a publicar el back solo.
4. Entrá a la dirección del front e iniciá sesión con el director.

Si cambiás `VITE_API_URL`, hay que volver a publicar el front (**Deployments → Redeploy**), porque esa dirección queda fija al compilar.

## 4. Mails para recuperar la contraseña (Gmail)

Cuando alguien toca **¿Olvidaste tu contraseña?**, el back le manda un mail con un enlace que dura 1 hora y sirve una sola vez. Los mails salen de una cuenta de Gmail del club, por la API de Gmail. Es gratis y alcanza para unos 500 mails por día. Railway no deja usar SMTP en el plan Hobby, pero la API va por HTTPS, así que funciona.

Se hace una sola vez y lleva unos 15 minutos.

**a. La cuenta del club.** Usá (o creá) una cuenta de Gmail del club, por ejemplo `joyasdecristo.club@gmail.com`. Los mails van a salir desde ahí. Todos los pasos de abajo se hacen con esa cuenta.

**b. Proyecto en Google Cloud.**

1. Entrá a [console.cloud.google.com](https://console.cloud.google.com) con la cuenta del club y aceptá las condiciones.
2. Arriba, en el selector de proyectos, tocá **Proyecto nuevo**, ponele `Joyas de Cristo` y crealo. Fijate que quede seleccionado.
3. En el buscador de arriba escribí **Gmail API**, abrila y tocá **Habilitar**.

**c. Pantalla de permiso.**

1. En el buscador escribí **Google Auth Platform** (o **Pantalla de consentimiento de OAuth**) y tocá **Comenzar**.
2. Nombre de la app: `Joyas de Cristo`. Correo de asistencia: la cuenta del club.
3. Público: **Externo**. Información de contacto: la cuenta del club. Aceptá y tocá **Crear**.
4. Andá a **Público** y tocá **Publicar app** → **Confirmar**, para que quede **En producción**.
   Esto es importante: si queda en **Prueba**, la autorización vence a los 7 días y los mails dejan de salir.

**d. Credenciales.**

1. Andá a **Clientes** → **Crear cliente**.
2. Tipo de aplicación: **App de escritorio**. Nombre: `Back Joyas`. Tocá **Crear**.
3. Te muestra el **ID de cliente** y el **Secreto del cliente**. Dejá esa ventana abierta para el paso siguiente.

**e. Autorizar la cuenta (en tu compu, dentro de este repo).**

```powershell
npm run gmail:autorizar
```

1. Te pide el ID de cliente y el secreto: pegalos.
2. Se abre el navegador. Entrá con la cuenta del club.
3. Google avisa **"Google no verificó esta app"**. Es normal, porque la app es tuya y no está publicada para el público. Tocá **Configuración avanzada** → **Ir a Joyas de Cristo**.
4. Aceptá el permiso para **enviar correos electrónicos en tu nombre**.
5. Volvé a la terminal. Tiene que decir que mandó un mail de prueba a la cuenta del club: revisá que haya llegado. El `GMAIL_REFRESH_TOKEN` queda copiado en el portapapeles.

**f. Variables en Railway.** En el servicio del back, sumá estas variables y tocá **Deploy**:

| Variable | Valor |
|---|---|
| `GMAIL_REFRESH_TOKEN` | lo que quedó en el portapapeles en el paso e (pegalo primero, antes de copiar otra cosa) |
| `GMAIL_CLIENT_ID` | el ID de cliente del paso d |
| `GMAIL_CLIENT_SECRET` | el secreto del cliente del paso d |
| `MAIL_REMITENTE` | la dirección de la cuenta del club |
| `FRONT_URL` | la dirección del front en Vercel, por ejemplo `https://joyas-de-cristo.vercel.app` |

**g. Probalo.** En el login tocá **¿Olvidaste tu contraseña?** con tu propio correo. Si no llega, mirá **Logs** del back en Railway: si dice `la autorización de Gmail venció o se revocó`, repetí el paso e y actualizá `GMAIL_REFRESH_TOKEN`.

Eso pasa si alguien cambia la contraseña de la cuenta del club o le saca el permiso a la app. Mientras tanto la app sigue andando; el director puede seguir generando contraseñas temporales desde **Usuarios**.

## 5. Después

- **Actualizaciones:** cada vez que se mergea algo a `main`, Railway y Vercel publican solos la versión nueva.
- **Cambios en la base:** si un PR trae un archivo nuevo en `database/migrations`, hay que correrlo en la base de producción antes o junto con publicar ese código. Con las mismas variables `DB_*` del paso 2:

  ```powershell
  npm run migracion -- 015_recuperar_contrasena.sql
  ```
- **Copias de seguridad:** la base guarda las planillas médicas de los chicos y la plata del club. Revisá qué copias automáticas incluye tu plan de Railway y, además, bajá una copia de vez en cuando.
