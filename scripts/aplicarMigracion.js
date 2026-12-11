// Aplica una migración de database/migrations a la base que indiquen las variables DB_*.
//
//   npm run migracion -- 015_recuperar_contrasena.sql
//
// Sirve para producción: cuando un PR trae un archivo nuevo en database/migrations,
// se corre una vez antes o junto con publicar ese código.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const CARPETA = path.join(__dirname, '..', 'database', 'migrations');

(async () => {
  const nombre = process.argv[2] || '';
  // Solo nombres de archivos de la carpeta de migraciones, nunca rutas.
  if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(nombre) || !fs.existsSync(path.join(CARPETA, nombre))) {
    const disponibles = fs.readdirSync(CARPETA).filter((f) => f.endsWith('.sql')).slice(-5);
    console.error('Indicá el archivo de la migración, por ejemplo: npm run migracion -- 015_recuperar_contrasena.sql');
    console.error('Últimas migraciones:', disponibles.join(', '));
    process.exit(1);
  }
  const conexion = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true,
    charset: 'utf8mb4'
  });
  try {
    await conexion.query(fs.readFileSync(path.join(CARPETA, nombre), 'utf8'));
    console.log('✔ Migración aplicada:', nombre);
  } finally {
    await conexion.end();
  }
})().catch((error) => {
  if (['ER_TABLE_EXISTS_ERROR', 'ER_DUP_FIELDNAME', 'ER_CANT_DROP_FIELD_OR_KEY'].includes(error.code)) {
    console.error('Parece que esta migración ya estaba aplicada:', error.sqlMessage);
  } else {
    console.error('No se pudo aplicar la migración:', error.code || '', error.sqlMessage || error.message);
  }
  process.exit(1);
});
