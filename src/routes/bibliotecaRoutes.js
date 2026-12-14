const express = require('express');
const { requireAuth, requireDireccionOSecretario } = require('../middlewares/authMiddleware');
const {
  obtenerBiblioteca,
  verArchivoLibro,
  verPortadaLibro,
  cambiarPortadaLibro,
  quitarPortadaLibro,
  subirLibro,
  editarLibro,
  borrarLibro,
  agregarVideo,
  editarVideo,
  borrarVideo,
  crearCategoria,
  renombrarCategoria,
  borrarCategoria
} = require('../controllers/bibliotecaController');

const router = express.Router();

// El PDF llega crudo. Si pasa el tope, se responde en JSON como el resto de la API.
const parserPdf = express.raw({ type: 'application/pdf', limit: '16mb' });
const leerPdf = (req, res, next) => parserPdf(req, res, (error) => {
  if (!error) return next();
  if (error.status === 413 || error.type === 'entity.too.large') {
    return res.status(413).json({ mensaje: 'El PDF pesa más de 15 MB. Probá con una versión comprimida.' });
  }
  return res.status(400).json({ mensaje: 'No pudimos leer el archivo' });
});

// La portada llega cruda (el front la achica antes de mandarla).
const parserImagen = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '1mb' });
const leerImagen = (req, res, next) => parserImagen(req, res, (error) => {
  if (!error) return next();
  if (error.status === 413 || error.type === 'entity.too.large') {
    return res.status(413).json({ mensaje: 'La portada pesa más de 1 MB' });
  }
  return res.status(400).json({ mensaje: 'No pudimos leer la imagen' });
});

// Lo ve cualquiera del club con cuenta.
router.get('/', requireAuth, obtenerBiblioteca);
router.get('/libros/:id/archivo', requireAuth, verArchivoLibro);
router.get('/libros/:id/portada', requireAuth, verPortadaLibro);

// Cargan, editan y borran la dirección y el secretario.
const soloEditores = [requireAuth, requireDireccionOSecretario];
router.post('/libros', ...soloEditores, leerPdf, subirLibro);
router.patch('/libros/:id', ...soloEditores, editarLibro);
router.delete('/libros/:id', ...soloEditores, borrarLibro);
router.put('/libros/:id/portada', ...soloEditores, leerImagen, cambiarPortadaLibro);
router.delete('/libros/:id/portada', ...soloEditores, quitarPortadaLibro);
router.post('/videos', ...soloEditores, agregarVideo);
router.patch('/videos/:id', ...soloEditores, editarVideo);
router.delete('/videos/:id', ...soloEditores, borrarVideo);
router.post('/categorias', ...soloEditores, crearCategoria);
router.patch('/categorias/:id', ...soloEditores, renombrarCategoria);
router.delete('/categorias/:id', ...soloEditores, borrarCategoria);

module.exports = router;
