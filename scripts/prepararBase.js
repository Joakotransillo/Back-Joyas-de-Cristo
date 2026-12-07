// Prepara una base vacía: crea las tablas (init.sql) y carga los datos iniciales del club
// (seed.sql y especialidades.sql). Con --con-pruebas suma las cuentas de prueba (solo desarrollo).
//
//   npm run base:preparar -- --confirmo
//
// init.sql borra y recrea todas las tablas, así que se niega a correr si ya hay usuarios cargados.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const args = process.argv.slice(2);
const conPruebas = args.includes('--con-pruebas');
const archivos = ['init.sql', 'seed.sql', 'especialidades.sql', ...(conPruebas ? ['seed_pruebas.sql'] : [])];

(async () => {
  if (!args.includes('--confirmo')) {
    console.error('Esto crea las tablas desde cero. Si la base está vacía, corré: npm run base:preparar -- --confirmo');
    process.exit(1);
  }
  if (conPruebas && process.env.NODE_ENV === 'production') {
    console.error('Las cuentas de prueba no van en producción.');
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
    const [tablas] = await conexion.query("SHOW TABLES LIKE 'usuarios'");
    if (tablas.length > 0) {
      const [[{ cantidad }]] = await conexion.query('SELECT COUNT(*) AS cantidad FROM usuarios');
      if (cantidad > 0) {
        console.error(`La base ya tiene ${cantidad} usuario(s). No la piso: para cambios usá las migraciones de database/migrations.`);
        process.exit(1);
      }
    }
    for (const archivo of archivos) {
      await conexion.query(fs.readFileSync(path.join(__dirname, '..', 'database', archivo), 'utf8'));
      console.log('✔', archivo);
    }
    console.log('Base lista. Ahora creá el primer director: npm run crear-director -- "Nombre Apellido" correo@ejemplo.com');
  } finally {
    await conexion.end();
  }
})().catch((error) => {
  console.error('No se pudo preparar la base:', error.code || '', error.sqlMessage || error.message);
  process.exit(1);
});
