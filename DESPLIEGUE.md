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

## 4. Después

- **Actualizaciones:** cada vez que se mergea algo a `main`, Railway y Vercel publican solos la versión nueva.
- **Cambios en la base:** si un PR trae un archivo nuevo en `database/migrations`, hay que correrlo en la base de producción antes o junto con publicar ese código.
- **Copias de seguridad:** la base guarda las planillas médicas de los chicos y la plata del club. Revisá qué copias automáticas incluye tu plan de Railway y, además, bajá una copia de vez en cuando.
