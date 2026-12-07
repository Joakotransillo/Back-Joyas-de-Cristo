// src/utils/passwordHelper.js
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// Letras y números fáciles de dictar o copiar: sin 0/O, 1/l/I.
const ALFABETO = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Contraseña temporal legible, por ejemplo "Joyas-k7Qm-p4Xz". */
const generarContrasenaTemporal = () => {
  const bloque = () => Array.from(crypto.randomBytes(4), (byte) => ALFABETO[byte % ALFABETO.length]).join('');
  return `Joyas-${bloque()}-${bloque()}`;
};

/**
 * Genera un hash seguro para una contraseña en texto plano
 */
const hashPassword = async (password) => {
  const salt = await bcrypt.genSalt(10);
  return await bcrypt.hash(password, salt);
};

/**
 * Compara una contraseña ingresada contra el hash almacenado
 */
const comparePassword = async (password, storedHash) => {
  return await bcrypt.compare(password, storedHash);
};

module.exports = {
  hashPassword,
  comparePassword,
  generarContrasenaTemporal
};