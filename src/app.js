require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { swaggerUi, swaggerDocument } = require('./swagger');
const db = require('./config/db');

// Rutas
const authRoutes = require('./routes/authRoutes');
const conquisRoutes = require('./routes/conquisRoutes');
const consejeroRoutes = require('./routes/consejeroRoutes');
const especialidadesRoutes = require('./routes/especialidadesRoutes');
const consejeroCuadernilloRoutes = require('./routes/consejeroCuadernilloRoutes');
const avisosRoutes = require('./routes/avisosRoutes');
const consejeroEspecialidadesRoutes = require('./routes/consejeroEspecialidadesRoutes');
const directorRoutes = require('./routes/directorRoutes');
const asistenciaRoutes = require('./routes/asistenciaRoutes');
const puntosRoutes = require('./routes/puntosRoutes');
const usuariosRoutes = require('./routes/usuariosRoutes');
const eventosRoutes = require('./routes/eventosRoutes');
const perfilRoutes = require('./routes/perfilRoutes');
const bibliotecaRoutes = require('./routes/bibliotecaRoutes');

const app = express();
// En producción el servidor está detrás del proxy del hosting (para leer bien la IP de quien pide).
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// CORS: solo las páginas de CORS_ORIGINS (separadas por coma) pueden usar la API desde el navegador.
// Sin CORS_ORIGINS: en desarrollo se acepta el front local; en producción, ninguna.
const origenesPermitidos = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origen) => origen.trim().replace(/\/+$/, ''))
  .filter(Boolean);
if (origenesPermitidos.length === 0) {
  if (process.env.NODE_ENV === 'production') {
    console.error('⚠️  Falta CORS_ORIGINS: el front no va a poder usar la API.');
  } else {
    origenesPermitidos.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }
}
app.use(cors({ origin: origenesPermitidos }));
app.use(express.json());

// Chequeo de salud para el hosting: responde 200 si la API y la base andan.
app.get('/api/salud', async (req, res) => {
  try {
    await db.query('SELECT 1');
    return res.json({ estado: 'ok' });
  } catch (error) {
    console.error('Chequeo de salud: la base no responde:', error.message);
    return res.status(503).json({ estado: 'sin base' });
  }
});

// Documentación
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Endpoints
app.use('/api/auth', authRoutes);
app.use('/api/conquis', conquisRoutes);
app.use('/api/consejero', consejeroRoutes);
app.use('/api/consejero', consejeroCuadernilloRoutes);
app.use('/api/consejero', avisosRoutes);
app.use('/api/consejero', consejeroEspecialidadesRoutes);
app.use('/api/director', directorRoutes);
app.use('/api/secretaria', asistenciaRoutes);
app.use('/api/puntos', puntosRoutes);
app.use('/api/especialidades', especialidadesRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/eventos', eventosRoutes);
app.use('/api/perfiles', perfilRoutes);
app.use('/api/biblioteca', bibliotecaRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Servidor en http://localhost:${PORT}`);
  console.log(`📄 Swagger en http://localhost:${PORT}/api/docs`);
});
