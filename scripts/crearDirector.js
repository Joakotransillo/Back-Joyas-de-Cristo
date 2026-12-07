// Crea la cuenta de un director con una contraseña temporal, que se muestra una sola vez en esta consola.
// Al entrar, el director la cambia desde Configuración.
//
//   npm run crear-director -- "Nombre Apellido" correo@ejemplo.com
require('dotenv').config();
const mysql = require('mysql2/promise');
const { hashPassword, generarContrasenaTemporal } = require('../src/utils/passwordHelper');

const [nombre, email] = process.argv.slice(2).map((valor) => (valor || '').trim());

(async () => {
  if (!nombre || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Uso: npm run crear-director -- "Nombre Apellido" correo@ejemplo.com');
    process.exit(1);
  }
  const conexion = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4'
  });
  try {
    const [existe] = await conexion.execute('SELECT id FROM usuarios WHERE email = ?', [email.toLowerCase()]);
    if (existe.length > 0) {
      console.error('Ya hay una cuenta con ese correo.');
      process.exit(1);
    }
    const temporal = generarContrasenaTemporal();
    await conexion.execute(
      "INSERT INTO usuarios (nombre_completo, email, password_hash, rol, estado) VALUES (?, ?, ?, 'DIRECTOR', 'ACTIVO')",
      [nombre, email.toLowerCase(), await hashPassword(temporal)]
    );
    console.log(`Listo: ${nombre} ya es director.`);
    console.log(`Contraseña temporal (se muestra una sola vez): ${temporal}`);
    console.log('Entrá con ella y cambiala en Configuración.');
  } finally {
    await conexion.end();
  }
})().catch((error) => {
  console.error('No se pudo crear el director:', error.code || '', error.sqlMessage || error.message);
  process.exit(1);
});
