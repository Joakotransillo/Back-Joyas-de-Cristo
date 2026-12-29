const swaggerUi = require('swagger-ui-express');

const swaggerDocument = {
  openapi: '3.0.0',
  info: {
    title: 'API Joyas de Cristo',
    version: '1.0.0',
    description: 'Documentación centralizada del backend del club'
  },
  servers: [
    {
      url: 'http://localhost:5000',
      description: 'Servidor Local de Desarrollo'
    }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
    }
  },
  paths: {
    '/api/auth/olvide-contrasena': {
      post: {
        summary: 'Pedir un enlace por mail para elegir una contraseña nueva',
        description: 'Responde siempre lo mismo, exista o no la cuenta, y manda el mail después de responder. El enlace vence en 60 minutos y sirve una vez. Hasta 3 enlaces por hora por cuenta y 5 pedidos cada 15 minutos por IP.',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } } } }
        },
        responses: {
          200: { description: 'Mensaje genérico' },
          400: { description: 'Correo inválido' },
          429: { description: 'Demasiados pedidos desde la misma IP' }
        }
      }
    },
    '/api/auth/restablecer-contrasena': {
      post: {
        summary: 'Elegir una contraseña nueva con el enlace del mail',
        description: 'Con un enlace vigente y sin usar: cambia la contraseña, invalida los demás enlaces de la cuenta y cierra todas sus sesiones.',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'password'],
                properties: { token: { type: 'string' }, password: { type: 'string', minLength: 8 } }
              }
            }
          }
        },
        responses: {
          200: { description: 'Contraseña cambiada' },
          400: { description: 'Enlace inválido, vencido o usado, o contraseña que no cumple las reglas' }
        }
      }
    },
    '/api/auth/solicitar-cuenta': {
      post: {
        summary: 'Enviar una solicitud pública de alta',
        tags: ['Autenticación'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  nombre_completo: { type: 'string', maxLength: 150, example: 'Joaquín Transillo' },
                  email: { type: 'string', format: 'email', maxLength: 150, example: 'joaquin@ejemplo.com' },
                  fecha_nacimiento: { type: 'string', format: 'date', nullable: true, example: '2005-04-10' },
                  clase_sugerida_id: { type: 'integer', nullable: true, example: 1 },
                  unidad_sugerida_id: { type: 'integer', nullable: true, example: 1 }
                },
                required: ['nombre_completo', 'email']
              }
            }
          }
        },
        responses: {
          201: { description: 'Solicitud creada con estado PENDIENTE' },
          400: { description: 'Datos inválidos o clase/unidad inexistente' },
          409: { description: 'Ya existe una cuenta o solicitud con ese email' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/auth/login': {
      post: {
        summary: 'Autenticar usuario y obtener JWT',
        tags: ['Autenticación'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', example: 'joaquin@ejemplo.com' },
                  password: { type: 'string', example: '123456' }
                },
                required: ['email', 'password']
              }
            }
          }
        },
        responses: {
          200: { description: 'Inicio de sesión exitoso, retorna el JWT y los datos del usuario' },
          400: { description: 'Credenciales inválidas' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/auth/me': {
      get: {
        summary: 'Consultar el perfil del usuario autenticado',
        tags: ['Autenticación'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Perfil, unidad, clase y especialidades' },
          401: { description: 'Token inválido, vencido o sesión cerrada' },
          500: { description: 'Error interno del servidor' }
        }
      },
      patch: {
        summary: 'Actualizar datos personales del usuario autenticado',
        tags: ['Autenticación'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  nombre_completo: { type: 'string', maxLength: 150 },
                  email: { type: 'string', format: 'email', maxLength: 150 },
                  fecha_nacimiento: { type: 'string', format: 'date', nullable: true }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Perfil actualizado' },
          400: { description: 'Datos inválidos o campos no editables' },
          401: { description: 'Token inválido, vencido o sesión cerrada' },
          409: { description: 'El email ya está registrado' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/auth/me/foto': {
      put: {
        summary: 'Subir o reemplazar la foto de perfil propia',
        description: 'El cuerpo es la imagen cruda (JPEG, PNG o WebP) de hasta 300 KB. El front la achica a 320x320 antes de enviarla.',
        tags: ['Autenticación'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } }
          }
        },
        responses: {
          200: { description: 'Foto guardada; devuelve foto_version' },
          400: { description: 'El archivo no es una imagen JPEG, PNG o WebP' },
          401: { description: 'Token inválido, vencido o sesión cerrada' },
          413: { description: 'La foto supera los 300 KB' },
          500: { description: 'Error interno del servidor' }
        }
      },
      delete: {
        summary: 'Quitar la foto de perfil propia',
        tags: ['Autenticación'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Foto eliminada' },
          401: { description: 'Token inválido, vencido o sesión cerrada' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/usuarios/{id}/foto': {
      get: {
        summary: 'Ver la foto de perfil de un integrante',
        description: 'La ven la persona misma, dirección, el secretario y los consejeros de su clase o de su unidad. Sin permiso responde 404, igual que sin foto.',
        tags: ['Autenticación'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'La imagen', content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } },
          400: { description: 'Identificador inválido' },
          401: { description: 'Token inválido, vencido o sesión cerrada' },
          404: { description: 'Sin foto o sin permiso para verla' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/auth/sesiones': {
      delete: {
        summary: 'Cerrar la sesión actual y revocar su JWT',
        tags: ['Autenticación'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Sesión cerrada' },
          401: { description: 'Token inválido, vencido o sesión cerrada' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/mi-clase': {
      get: {
        summary: 'Listar los conquistadores de la clase que guía el consejero y su avance',
        description: 'Chicos de esa clase de cualquier unidad, con avance, última firma, faltas seguidas y sus últimos sábados.',
        tags: ['Consejeros'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Clase del consejero y lista de conquistadores con su avance',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    clase: {
                      type: 'object',
                      properties: {
                        id: { type: 'integer' },
                        nombre: { type: 'string' },
                        color_insignia: { type: 'string' }
                      }
                    },
                    ultima_asistencia: { type: 'string', nullable: true, example: '2026-11-29' },
                    conquistadores: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'integer' },
                          nombre_completo: { type: 'string' },
                          clase: { type: 'object', nullable: true },
                          avance: {
                            type: 'object',
                            properties: {
                              requisitos_completados: { type: 'integer' },
                              total_requisitos: { type: 'integer' },
                              porcentaje: { type: 'integer', minimum: 0, maximum: 100 }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'No se encontró el consejero autenticado' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/anuncios': {
      get: {
        summary: 'Avisos del tablón de la clase del consejero',
        description: 'Los 50 más recientes. propio indica si lo publicó el consejero autenticado.',
        tags: ['Consejero'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Unidad y avisos (id, titulo, contenido, fecha_publicacion, autor, propio)' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      },
      post: {
        summary: 'Publicar un aviso para los chicos de la clase',
        tags: ['Consejero'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['titulo'],
                properties: {
                  titulo: { type: 'string', maxLength: 150, example: 'Salida al parque' },
                  contenido: { type: 'string', maxLength: 2000, example: 'Traer agua y gorra.' }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'Aviso publicado' },
          400: { description: 'Título vacío o demasiado largo, o campos no permitidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/anuncios/{id}': {
      delete: {
        summary: 'Sacar un aviso del tablón de la clase',
        tags: ['Consejero'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Aviso eliminado' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'El aviso no existe o es de otra unidad' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/especialidades/evaluar': {
      post: {
        summary: 'Aprobar una especialidad a conquistadores de la clase',
        description: 'Si alguno ya la tenía, conserva su fecha y evaluador. Si alguno no es de la clase del consejero, no se guarda nada.',
        tags: ['Consejero'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['especialidad_id', 'conquistadores_ids'],
                properties: {
                  especialidad_id: { type: 'integer', example: 3 },
                  conquistadores_ids: { type: 'array', items: { type: 'integer' }, example: [2, 3] }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Aprobadas; devuelve aprobadas y ya_aprobadas' },
          400: { description: 'Cuerpo inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'La especialidad no existe o un conquistador no es de la clase' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/categorias': {
      get: {
        summary: 'Categorías de especialidades del manual',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        description: 'En su orden, con sigla (la del código, EN001), nombre, color característico, total de especialidades y cuántas completó el usuario.',
        responses: {
          200: { description: 'categorias: id, sigla, nombre, color, orden, total, completadas' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades': {
      get: {
        summary: 'Especialidades ordenadas por categoría y código',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'categoria', in: 'query', required: false, schema: { type: 'string', example: 'EN' }, description: 'Sigla de la categoría para traer solo esa' }],
        responses: {
          200: { description: 'categoria (o null) y especialidades: id, nombre, codigo, categoria, categoria_sigla, categoria_color, insignia_url, total_preguntas, completada, fecha_completado' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          404: { description: 'No existe una categoría con esa sigla' },
          500: { description: 'Error interno del servidor' }
        }
      },
      post: {
        summary: 'Crear una especialidad',
        description: 'Los puntos y el parche se cargan después.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: {
          nombre: { type: 'string', maxLength: 100 },
          categoria_id: { type: 'integer' },
          codigo: { type: 'string', nullable: true, example: 'EN001', description: 'La sigla de la categoría y tres números' },
          nivel: { type: 'integer', nullable: true, minimum: 1, maximum: 3 },
          anio: { type: 'integer', nullable: true },
          institucion: { type: 'string', nullable: true, maxLength: 120 },
          nota: { type: 'string', nullable: true, maxLength: 4000 }
        }, required: ['nombre', 'categoria_id'] } } } },
        responses: {
          201: { description: 'La especialidad creada' },
          400: { description: 'Datos inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          409: { description: 'Código o nombre repetido' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/{id}': {
      get: {
        summary: 'Ficha de una especialidad con sus puntos',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        description: 'Incluye nivel y año de la ficha del manual. Cada punto puede traer incisos en líneas que empiezan con "a)", "b)"… El desarrollo solo lo reciben consejeros y dirección.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Especialidad con categoria_sigla, categoria_color, nivel, anio, completada y preguntas' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          404: { description: 'La especialidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      },
      patch: {
        summary: 'Corregir la ficha de una especialidad',
        description: 'Se manda la ficha completa. Los puntos van aparte.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: {
          nombre: { type: 'string', maxLength: 100 },
          categoria_id: { type: 'integer' },
          codigo: { type: 'string', nullable: true, example: 'EN001', description: 'La sigla de la categoría y tres números' },
          nivel: { type: 'integer', nullable: true, minimum: 1, maximum: 3 },
          anio: { type: 'integer', nullable: true },
          institucion: { type: 'string', nullable: true, maxLength: 120 },
          nota: { type: 'string', nullable: true, maxLength: 4000 }
        }, required: ['nombre', 'categoria_id'] } } } },
        responses: {
          200: { description: 'La especialidad completa actualizada' },
          400: { description: 'Datos inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La especialidad no existe' },
          409: { description: 'Código o nombre repetido' },
          500: { description: 'Error interno del servidor' }
        }
      },
      delete: {
        summary: 'Borrar una especialidad',
        description: 'Quienes la tenían aprobada la pierden.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Borrada' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La especialidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/{id}/editar': {
      get: {
        summary: 'La especialidad completa para editarla',
        description: 'Trae aprobadas (cuántas personas la tienen), parche_subido y los puntos con su desarrollo. Los cambios devuelven esta misma respuesta.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'especialidad' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La especialidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/{id}/puntos': {
      post: {
        summary: 'Agregar un punto al final',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { pregunta: { type: 'string', maxLength: 5000 }, desarrollo: { type: 'string', nullable: true, maxLength: 10000 } }, required: ['pregunta'] } } } },
        responses: {
          201: { description: 'La especialidad completa actualizada' },
          400: { description: 'Falta el punto o es muy largo' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La especialidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/puntos/{id}': {
      patch: {
        summary: 'Corregir un punto y su desarrollo',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { pregunta: { type: 'string', maxLength: 5000 }, desarrollo: { type: 'string', nullable: true, maxLength: 10000 } }, required: ['pregunta'] } } } },
        responses: {
          200: { description: 'La especialidad completa actualizada' },
          400: { description: 'Falta el punto o es muy largo' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El punto no existe' },
          500: { description: 'Error interno del servidor' }
        }
      },
      delete: {
        summary: 'Borrar un punto',
        description: 'Los siguientes se renumeran.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'La especialidad completa actualizada' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El punto no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/puntos/{id}/mover': {
      post: {
        summary: 'Subir o bajar un punto un lugar',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { direccion: { type: 'string', enum: ['arriba', 'abajo'] } }, required: ['direccion'] } } } },
        responses: {
          200: { description: 'La especialidad completa actualizada' },
          400: { description: 'Dirección inválida' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El punto no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/especialidades/{id}/parche': {
      get: {
        summary: 'El parche que subió la dirección',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'La imagen' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          404: { description: 'No tiene un parche subido' },
          500: { description: 'Error interno del servidor' }
        }
      },
      put: {
        summary: 'Subir o cambiar el parche',
        description: 'JPG, PNG o WebP, hasta 1 MB. Reemplaza en pantalla al del manual.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } }, 'image/png': { schema: { type: 'string', format: 'binary' } }, 'image/webp': { schema: { type: 'string', format: 'binary' } } } },
        responses: {
          200: { description: 'La especialidad completa actualizada' },
          400: { description: 'No es una imagen válida' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La especialidad no existe' },
          413: { description: 'Pesa más de 1 MB' },
          500: { description: 'Error interno del servidor' }
        }
      },
      delete: {
        summary: 'Quitar el parche subido',
        description: 'Vuelve al parche del manual, si tenía.',
        tags: ['Especialidades'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'La especialidad completa actualizada' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La especialidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/especialidades/{id}': {
      get: {
        summary: 'Quiénes de la clase tienen aprobada una especialidad',
        tags: ['Consejero'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Especialidad, clase y conquistadores (con su unidad) con aprobada, fecha_completado y evaluador_nombre' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'La especialidad no existe' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/especialidades/{id}/conquistadores/{conquistadorId}': {
      delete: {
        summary: 'Quitar una aprobación de especialidad',
        tags: ['Consejero'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'conquistadorId', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: {
          200: { description: 'Aprobación quitada' },
          400: { description: 'Identificadores inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'Ese conquistador de la unidad no la tenía aprobada' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/conquistadores/{id}/ficha': {
      get: {
        summary: 'Ficha de un conquistador de la unidad',
        description: 'Datos básicos (edad, clase, foto), avance, cuadernillo con fecha y evaluador de cada firma, especialidades aprobadas y las últimas 10 asistencias (de la más vieja a la más nueva).',
        tags: ['Consejeros'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'conquistador, avance, cuadernillo (o null con motivo_sin_cuadernillo), especialidades y asistencia' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'El conquistador no es de la clase o no está activo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/conquistadores/{id}/requisitos/{requisitoId}': {
      delete: {
        summary: 'Quitar una firma del cuadernillo',
        description: 'Para corregir una firma puesta por error. Solo sobre conquistadores de la clase del consejero.',
        tags: ['Consejeros'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'requisitoId', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: {
          200: { description: 'Firma quitada' },
          400: { description: 'Identificadores inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'El conquistador no es de la clase o el requisito no estaba firmado' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/consejero/evaluar': {
      post: {
        summary: 'Registrar la aprobación presencial de requisitos',
        description: 'Cada entrada asocia un conquistador con uno o más requisitos aprobados. Se admiten varios conquistadores en una operación para evaluar a la clase; todos deben ser de la clase que guía el consejero y cada requisito debe corresponder a la clase actual del conquistador. La operación es atómica.',
        tags: ['Consejeros'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['evaluaciones'],
                properties: {
                  evaluaciones: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 200,
                    items: {
                      type: 'object',
                      required: ['conquistador_id', 'requisitos_ids'],
                      properties: {
                        conquistador_id: { type: 'integer', minimum: 1 },
                        requisitos_ids: {
                          type: 'array',
                          minItems: 1,
                          maxItems: 100,
                          uniqueItems: true,
                          items: { type: 'integer', minimum: 1 }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        },
        responses: {
          200: {
            description: 'Evaluaciones registradas',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    mensaje: { type: 'string' },
                    conquistadores_evaluados: { type: 'integer' },
                    firmas_creadas: { type: 'integer' },
                    ya_firmados: { type: 'integer' }
                  }
                }
              }
            }
          },
          400: { description: 'Solicitud inválida, requisito inexistente o de otra clase' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no tiene el rol de consejero' },
          404: { description: 'No se encontró el consejero o uno de los conquistadores no es de su clase' },
          409: { description: 'El consejero no tiene una clase a cargo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/usuarios': {
      get: {
        summary: 'Lista de integrantes del club (dirección y secretario)',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'usuarios: todos, activos e inactivos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección y el secretario' }
        }
      },
      post: {
        summary: 'Dar de alta a un integrante (dirección)',
        description: 'Crea la cuenta directamente, con cualquier rol (por ejemplo un consejero, que no puede pedir cuenta). Devuelve una contraseña temporal que se muestra una sola vez. Un conquistador necesita su clase; la dirección no lleva clase.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['nombre_completo', 'email', 'rol'],
                properties: {
                  nombre_completo: { type: 'string', maxLength: 150 },
                  email: { type: 'string', format: 'email', maxLength: 150 },
                  rol: { type: 'string', enum: ['CONQUISTADOR', 'CONSEJERO', 'DIRECTOR'] },
                  fecha_nacimiento: { type: 'string', format: 'date', nullable: true },
                  unidad_id: { type: 'integer', nullable: true },
                  clase_id: { type: 'integer', nullable: true }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'usuario y contrasena_temporal' },
          400: { description: 'Datos inválidos, o falta la clase de un conquistador' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          409: { description: 'Ya hay una cuenta o una solicitud pendiente con ese correo' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/usuarios/{id}': {
      patch: {
        summary: 'Editar un integrante o nombrarlo secretario o tesorero (dirección)',
        description: 'Cambia rol, unidad, clase o estado, o da y saca los permisos de secretario y de tesorero. Cada permiso lo tiene un solo consejero activo: al dárselo a uno se le saca al anterior (se informa en secretario_anterior o tesorero_anterior), y se pierde al dejar de ser consejero o al darse de baja. Secretario y tesorero tienen que ser personas distintas.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  rol: { type: 'string', enum: ['CONQUISTADOR', 'CONSEJERO', 'DIRECTOR'] },
                  unidad_id: { type: 'integer', nullable: true },
                  clase_id: { type: 'integer', nullable: true },
                  estado: { type: 'string', enum: ['ACTIVO', 'INACTIVO'] },
                  es_secretario: { type: 'boolean' },
                  es_tesorero: { type: 'boolean' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'usuario (con es_secretario y es_tesorero), y secretario_anterior o tesorero_anterior si cambió de mano' },
          400: { description: 'Datos inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El usuario no existe' },
          409: { description: 'Cambiarse el propio rol o darse de baja, nombrar secretario o tesorero a quien no es consejero activo, o darle los dos permisos a la misma persona' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/usuarios/{id}/permanente': {
      delete: {
        summary: 'Elimina para siempre a un integrante dado de baja (dirección)',
        description: 'Borra su cuenta y todo lo suyo (foto, planilla médica, cuadernillo, especialidades, asistencia). Lo que hizo por otros queda sin autor. Libera el correo para pedir cuenta nueva. No se puede deshacer.',
        tags: ['Usuarios'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Integrante eliminado' },
          400: { description: 'Identificador inválido' },
          403: { description: 'Solo la dirección' },
          404: { description: 'No existe el integrante' },
          409: { description: 'Es la cuenta propia o todavía está activo (primero hay que darlo de baja)' }
        }
      }
    },
    '/api/director/usuarios/{id}/restablecer-contrasena': {
      post: {
        summary: 'Restablece la contraseña de un integrante (dirección)',
        description: 'Genera una contraseña temporal para quien se la olvidó. No sirve para la propia: esa se cambia en PATCH /api/auth/me.',
        tags: ['Contraseñas'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Devuelve { usuario, contrasena_temporal }; la temporal se muestra una sola vez y se cierran las sesiones abiertas' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'No tiene el rol necesario' },
          404: { description: 'No existe el integrante' },
          409: { description: 'Es la cuenta propia' }
        }
      }
    },
    '/api/consejero/conquistadores/{id}/restablecer-contrasena': {
      post: {
        summary: 'Restablece la contraseña de un conquistador de su clase (consejero)',
        tags: ['Contraseñas'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Devuelve { usuario, contrasena_temporal }; la temporal se muestra una sola vez y se cierran las sesiones abiertas' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'No tiene el rol necesario' },
          404: { description: 'No existe el conquistador o no es de su clase' },
          409: { description: 'El consejero no tiene una clase a cargo' }
        }
      }
    },
    '/api/director/especialidades/{id}': {
      get: {
        summary: 'Quiénes del personal tienen aprobada una especialidad',
        description: 'Los consejeros activos y el propio director, que son a quienes les firma la dirección. El director va primero (es_vos).',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'especialidad y personas: id, nombre_completo, rol, es_vos, foto_version, clase, aprobada, fecha_completado, evaluador_nombre' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no es director' },
          404: { description: 'La especialidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/especialidades/evaluar': {
      post: {
        summary: 'Aprobar una especialidad a consejeros o al propio director',
        description: 'Si alguno ya la tenía, conserva su fecha y evaluador. Si alguno no es consejero activo ni el propio director, no se guarda nada.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['especialidad_id', 'usuarios_ids'],
                properties: {
                  especialidad_id: { type: 'integer', example: 3 },
                  usuarios_ids: { type: 'array', items: { type: 'integer' }, example: [1, 4] }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Aprobadas; devuelve aprobadas y ya_aprobadas' },
          400: { description: 'Cuerpo inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no es director' },
          404: { description: 'La especialidad no existe o alguna persona no la firma la dirección' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/especialidades/{id}/usuarios/{usuarioId}': {
      delete: {
        summary: 'Quitar una aprobación de especialidad de un consejero o del director',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'usuarioId', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: {
          200: { description: 'Aprobación quitada' },
          400: { description: 'Identificadores inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'El usuario no es director' },
          404: { description: 'Esa persona no la tenía aprobada o no la firma la dirección' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/eventos': {
      get: {
        summary: 'Calendario del club',
        description: 'Eventos que caen en el rango (también los que empezaron antes y siguen), por fecha. Sin rango, desde hoy hasta dentro de un año. Los borradores los ven la dirección y el secretario. Dice quién es el secretario y si quien pide puede cargar eventos.',
        tags: ['Eventos'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'desde', in: 'query', required: false, schema: { type: 'string', example: '2026-12-01' } },
          { name: 'hasta', in: 'query', required: false, schema: { type: 'string', example: '2026-12-31' }, description: 'Hasta 400 días después de desde' }
        ],
        responses: {
          200: { description: 'desde, hasta, hoy, secretario (o null), puede_cargar y eventos: id, titulo, descripcion, fecha_inicio, fecha_fin, lugar, estado, solo_personal, unidad, autor_nombre' },
          400: { description: 'Rango inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo consejeros y dirección' },
          500: { description: 'Error interno del servidor' }
        }
      },
      post: {
        summary: 'Crear un evento',
        description: 'Lo carga el secretario. La dirección puede solo mientras no haya secretario.',
        tags: ['Eventos'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: {
                type: 'object',
                properties: {
                  titulo: { type: 'string', maxLength: 150, example: 'Campamento de verano' },
                  descripcion: { type: 'string', nullable: true, maxLength: 2000 },
                  fecha_inicio: { type: 'string', example: '2027-01-15T09:00', description: 'Hora de Argentina, AAAA-MM-DDTHH:MM' },
                  fecha_fin: { type: 'string', nullable: true, example: '2027-01-18T18:00' },
                  lugar: { type: 'string', nullable: true, maxLength: 180, example: 'Sierra de la Ventana' },
                  unidad_id: { type: 'integer', nullable: true, description: 'null = todo el club' },
                  solo_personal: { type: 'boolean', description: 'true = no aparece en el inicio de los conquistadores' },
                  estado: { type: 'string', enum: ['BORRADOR', 'PUBLICADO', 'CANCELADO'], description: 'Por defecto PUBLICADO' }
                },
                required: ['titulo', 'fecha_inicio']
              } } }
        },
        responses: {
          201: { description: 'Evento creado' },
          400: { description: 'Datos inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'No es el secretario (o es la dirección y hay secretario)' },
          404: { description: 'La unidad no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/biblioteca': {
      get: {
        summary: 'Biblioteca y videoteca: categorías, libros (sin el PDF) y videos',
        description: 'La ve cualquiera con cuenta. `puede_editar` es true para la dirección y el secretario.',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'puede_editar, categorias, libros y videos' } }
      }
    },
    '/api/biblioteca/libros': {
      post: {
        summary: 'Sube un libro en PDF (dirección y secretario)',
        description: 'El cuerpo es el PDF crudo (Content-Type: application/pdf, hasta 15 MB). Título, categoría y descripción van en la URL.',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'titulo', in: 'query', required: true, schema: { type: 'string', maxLength: 150 } },
          { name: 'categoria_id', in: 'query', required: true, schema: { type: 'integer' } },
          { name: 'descripcion', in: 'query', required: false, schema: { type: 'string', maxLength: 500 } }
        ],
        requestBody: { required: true, content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
        responses: {
          201: { description: 'libro' },
          400: { description: 'Falta el título, la categoría no es de libros o el archivo no es un PDF' },
          403: { description: 'No es la dirección ni el secretario' },
          413: { description: 'El PDF pesa más de 15 MB' }
        }
      }
    },
    '/api/biblioteca/libros/{id}': {
      patch: {
        summary: 'Cambia título, descripción o categoría de un libro',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'libro' }, 400: { description: 'Datos inválidos' }, 404: { description: 'No existe' } }
      },
      delete: {
        summary: 'Borra un libro',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Libro borrado' }, 404: { description: 'No existe' } }
      }
    },
    '/api/biblioteca/libros/{id}/archivo': {
      get: {
        summary: 'El PDF de un libro',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'application/pdf' }, 404: { description: 'No existe' } }
      }
    },
    '/api/biblioteca/libros/{id}/portada': {
      get: {
        summary: 'La portada de un libro',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Imagen JPG, PNG o WebP' }, 404: { description: 'No existe o no tiene portada' } }
      },
      put: {
        summary: 'Cambia la portada (dirección y secretario)',
        description: 'El cuerpo es la imagen cruda (JPG, PNG o WebP, hasta 1 MB). Suma 1 a portada_version.',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'image/jpeg': { schema: { type: 'string', format: 'binary' } } } },
        responses: { 200: { description: 'libro' }, 400: { description: 'No es una imagen' }, 404: { description: 'No existe' }, 413: { description: 'Pesa más de 1 MB' } }
      },
      delete: {
        summary: 'Quita la portada (vuelve a la tapa de color)',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'libro' }, 404: { description: 'No existe' } }
      }
    },
    '/api/biblioteca/videos': {
      post: {
        summary: 'Agrega un video de YouTube (dirección y secretario)',
        description: 'Body: { titulo, categoria_id, url, descripcion? }. Acepta enlaces youtube.com/watch, youtu.be, shorts, live y embed.',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'video' }, 400: { description: 'Enlace o datos inválidos' }, 403: { description: 'Sin permiso' } }
      }
    },
    '/api/biblioteca/videos/{id}': {
      patch: {
        summary: 'Cambia título, descripción, categoría o enlace de un video',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'video' }, 400: { description: 'Datos inválidos' }, 404: { description: 'No existe' } }
      },
      delete: {
        summary: 'Borra un video',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Video borrado' }, 404: { description: 'No existe' } }
      }
    },
    '/api/biblioteca/categorias': {
      post: {
        summary: 'Crea una categoría (dirección y secretario)',
        description: "Body: { seccion: 'LIBROS' | 'VIDEOS', nombre }.",
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'categoria' }, 400: { description: 'Datos inválidos' }, 409: { description: 'Ya existe con ese nombre' } }
      }
    },
    '/api/biblioteca/categorias/{id}': {
      patch: {
        summary: 'Renombra una categoría',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'categoria' }, 404: { description: 'No existe' }, 409: { description: 'Ya existe con ese nombre' } }
      },
      delete: {
        summary: 'Borra una categoría vacía',
        tags: ['Biblioteca'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Categoría borrada' }, 404: { description: 'No existe' }, 409: { description: 'Tiene libros o videos' } }
      }
    },
    '/api/perfiles/{id}': {
      get: {
        summary: 'Perfil de una persona: datos, clases completadas y especialidades',
        description: 'Cada uno ve el suyo; la dirección, el de cualquiera; un consejero, el de los chicos activos de su clase. Sin permiso responde 404. `clases` trae todas las clases con `completada` y `anio`.',
        tags: ['Perfil'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'usuario, es_propio, puede_marcar_clases, clases y especialidades' },
          400: { description: 'Identificador inválido' },
          404: { description: 'No existe o no se puede ver' }
        }
      }
    },
    '/api/perfiles/{id}/clases/{claseId}': {
      put: {
        summary: 'Marca una clase como completada (investidura)',
        description: 'Solo la dirección. Body: { anio } entre 1950 y el año actual. Si ya estaba, corrige el año.',
        tags: ['Perfil'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'claseId', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: {
          200: { description: 'Clase marcada' },
          400: { description: 'Año o identificadores inválidos' },
          403: { description: 'No es la dirección' },
          404: { description: 'No existe la persona o la clase' }
        }
      },
      delete: {
        summary: 'Quita una clase completada',
        tags: ['Perfil'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'claseId', in: 'path', required: true, schema: { type: 'integer' } }
        ],
        responses: {
          200: { description: 'Clase quitada' },
          403: { description: 'No es la dirección' },
          404: { description: 'No existe la persona o la clase' }
        }
      }
    },
    '/api/eventos/{id}': {
      patch: {
        summary: 'Editar, publicar o cancelar un evento',
        description: 'Se mandan solo los campos que cambian.',
        tags: ['Eventos'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: {
                type: 'object',
                properties: {
                  titulo: { type: 'string', maxLength: 150, example: 'Campamento de verano' },
                  descripcion: { type: 'string', nullable: true, maxLength: 2000 },
                  fecha_inicio: { type: 'string', example: '2027-01-15T09:00', description: 'Hora de Argentina, AAAA-MM-DDTHH:MM' },
                  fecha_fin: { type: 'string', nullable: true, example: '2027-01-18T18:00' },
                  lugar: { type: 'string', nullable: true, maxLength: 180, example: 'Sierra de la Ventana' },
                  unidad_id: { type: 'integer', nullable: true, description: 'null = todo el club' },
                  solo_personal: { type: 'boolean', description: 'true = no aparece en el inicio de los conquistadores' },
                  estado: { type: 'string', enum: ['BORRADOR', 'PUBLICADO', 'CANCELADO'], description: 'Por defecto PUBLICADO' }
                }
              } } }
        },
        responses: {
          200: { description: 'Evento actualizado' },
          400: { description: 'Datos inválidos o sin cambios' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'No es el secretario (o es la dirección y hay secretario)' },
          404: { description: 'El evento o la unidad no existen' },
          500: { description: 'Error interno del servidor' }
        }
      },
      delete: {
        summary: 'Borrar un evento',
        tags: ['Eventos'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Evento borrado' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'No es el secretario (o es la dirección y hay secretario)' },
          404: { description: 'El evento no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/cuadernillos': {
      get: {
        summary: 'Cuadernillos de cada clase, para editarlos',
        description: 'Solo la dirección. Cada clase con su cuadernillo regular y avanzado, y cuántas secciones y requisitos tiene cada uno.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'clases [{ id, nombre, color_insignia, cuadernillos [{ id, tipo, secciones, requisitos }] }]' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/cuadernillos/{id}': {
      get: {
        summary: 'Un cuadernillo completo para editarlo',
        description: 'Secciones en orden, con sus requisitos. Cada requisito trae firmas (cuántos chicos lo tienen firmado) y referencias_lectura (los capítulos, si el texto dice "Lectura bíblica: ..."). Todas las rutas de edición devuelven esta misma respuesta.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'cuadernillo { id, tipo, clase, secciones [{ id, nombre, orden, requisitos [{ id, numero_item, descripcion, firmas, referencias_lectura }] }] }' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El cuadernillo no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/cuadernillos/{id}/secciones': {
      post: {
        summary: 'Agregar una sección al final del cuadernillo',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { nombre: { type: 'string', maxLength: 150, example: 'I. Generales' } }, required: ['nombre'] } } } },
        responses: {
          201: { description: 'El cuadernillo actualizado' },
          400: { description: 'Falta el nombre o es muy largo' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El cuadernillo no existe' },
          409: { description: 'Ya hay una sección con ese nombre' }
        }
      }
    },
    '/api/director/cuadernillos/secciones/{id}': {
      patch: {
        summary: 'Renombrar una sección',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { nombre: { type: 'string', maxLength: 150 } }, required: ['nombre'] } } } },
        responses: {
          200: { description: 'El cuadernillo actualizado' },
          400: { description: 'Falta el nombre o es muy largo' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La sección no existe' },
          409: { description: 'Ya hay una sección con ese nombre' }
        }
      },
      delete: {
        summary: 'Borrar una sección con sus requisitos',
        description: 'Las firmas de esos requisitos también se borran. Las secciones siguientes suben un lugar.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'El cuadernillo actualizado' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La sección no existe' }
        }
      }
    },
    '/api/director/cuadernillos/secciones/{id}/mover': {
      post: {
        summary: 'Subir o bajar una sección un lugar',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { direccion: { type: 'string', enum: ['arriba', 'abajo'] } }, required: ['direccion'] } } } },
        responses: {
          200: { description: 'El cuadernillo actualizado (sin cambios si ya estaba en la punta)' },
          400: { description: 'Dirección inválida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La sección no existe' }
        }
      }
    },
    '/api/director/cuadernillos/secciones/{id}/requisitos': {
      post: {
        summary: 'Agregar un requisito al final de la sección',
        description: 'Si el texto dice "Lectura bíblica: Génesis 1; 2. Éxodo 3." los chicos ven la lista de capítulos para tildar.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { descripcion: { type: 'string', maxLength: 2000 } }, required: ['descripcion'] } } } },
        responses: {
          201: { description: 'El cuadernillo actualizado' },
          400: { description: 'Falta el texto o es muy largo' },
          403: { description: 'Solo la dirección' },
          404: { description: 'La sección no existe' }
        }
      }
    },
    '/api/director/cuadernillos/requisitos/{id}': {
      patch: {
        summary: 'Corregir el texto de un requisito',
        description: 'Las firmas que ya tenía se mantienen.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { descripcion: { type: 'string', maxLength: 2000 } }, required: ['descripcion'] } } } },
        responses: {
          200: { description: 'El cuadernillo actualizado' },
          400: { description: 'Falta el texto o es muy largo' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El requisito no existe' }
        }
      },
      delete: {
        summary: 'Borrar un requisito',
        description: 'Los chicos que lo tenían firmado pierden esa firma. Los siguientes se renumeran.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'El cuadernillo actualizado' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El requisito no existe' }
        }
      }
    },
    '/api/director/cuadernillos/requisitos/{id}/mover': {
      post: {
        summary: 'Subir o bajar un requisito un lugar dentro de su sección',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { direccion: { type: 'string', enum: ['arriba', 'abajo'] } }, required: ['direccion'] } } } },
        responses: {
          200: { description: 'El cuadernillo actualizado (sin cambios si ya estaba en la punta)' },
          400: { description: 'Dirección inválida' },
          403: { description: 'Solo la dirección' },
          404: { description: 'El requisito no existe' }
        }
      }
    },
    '/api/director/tesoreria': {
      get: {
        summary: 'Tesorería del club: saldo y movimientos',
        description: 'La ven la dirección y el tesorero. tesorero es el consejero con ese permiso (o null) y puede_cargar dice si quien pide puede cargar. Saldo total, meses con movimientos (con ingresos y egresos), categorías usadas y los movimientos del mes pedido (o todos), del más nuevo al más viejo, cada uno con saldo_despues.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'mes', in: 'query', required: false, schema: { type: 'string', example: '2026-12' }, description: 'AAAA-MM para ver solo ese mes' }],
        responses: {
          200: { description: 'saldo, tesorero, puede_cargar, periodo { mes, ingresos, egresos }, meses, categorias y movimientos' },
          400: { description: 'Mes inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección y el tesorero' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/tesoreria/movimientos': {
      post: {
        summary: 'Cargar un ingreso o un gasto',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  tipo: { type: 'string', enum: ['INGRESO', 'EGRESO'] },
                  monto: { type: 'number', example: 1500.5, description: 'Mayor a cero, hasta dos decimales (también como texto)' },
                  concepto: { type: 'string', maxLength: 160, example: 'Cuotas de diciembre' },
                  categoria: { type: 'string', nullable: true, maxLength: 40, example: 'Cuotas' },
                  fecha: { type: 'string', format: 'date', example: '2026-12-06', description: 'No puede ser futura' }
                },
                required: ['tipo', 'monto', 'concepto', 'fecha']
              }
            }
          }
        },
        responses: {
          201: { description: 'Movimiento cargado' },
          400: { description: 'Datos inválidos' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo el tesorero (la dirección, solo si no hay tesorero)' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/tesoreria/movimientos/{id}': {
      patch: {
        summary: 'Corregir un movimiento',
        description: 'Se mandan solo los campos que cambian.',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  tipo: { type: 'string', enum: ['INGRESO', 'EGRESO'] },
                  monto: { type: 'number', example: 1500.5, description: 'Mayor a cero, hasta dos decimales (también como texto)' },
                  concepto: { type: 'string', maxLength: 160, example: 'Cuotas de diciembre' },
                  categoria: { type: 'string', nullable: true, maxLength: 40, example: 'Cuotas' },
                  fecha: { type: 'string', format: 'date', example: '2026-12-06', description: 'No puede ser futura' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Movimiento actualizado' },
          400: { description: 'Datos inválidos o sin cambios' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo el tesorero (la dirección, solo si no hay tesorero)' },
          404: { description: 'El movimiento no existe' },
          500: { description: 'Error interno del servidor' }
        }
      },
      delete: {
        summary: 'Borrar un movimiento',
        tags: ['Director'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Movimiento borrado' },
          400: { description: 'Identificador inválido' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo el tesorero (la dirección, solo si no hay tesorero)' },
          404: { description: 'El movimiento no existe' },
          500: { description: 'Error interno del servidor' }
        }
      }
    },
    '/api/director/planillas-medicas': {
      get: {
        summary: 'Conquistadores activos con el estado de su planilla médica',
        description: 'Dirección y secretario. planilla es null si no tiene; vencida indica que tiene más de dias_vigencia días.',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Lista de conquistadores con { fecha, vencida, paginas, actualizada_en } o null' },
          401: { description: 'Falta un token válido o la sesión está vencida' },
          403: { description: 'Solo la dirección y el secretario' }
        }
      }
    },
    '/api/director/planillas-medicas/{usuarioId}': {
      parameters: [{ name: 'usuarioId', in: 'path', required: true, schema: { type: 'integer' } }],
      get: {
        summary: 'Planilla médica de un conquistador',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'El conquistador y su planilla (fecha, vencida, subida_por, paginas) o null' },
          403: { description: 'Solo la dirección y el secretario' },
          404: { description: 'No existe el conquistador' }
        }
      },
      patch: {
        summary: 'Corrige la fecha de la planilla',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['fecha'], properties: { fecha: { type: 'string', format: 'date' } } } } }
        },
        responses: {
          200: { description: 'Fecha actualizada' },
          400: { description: 'Fecha inválida o futura' },
          404: { description: 'No existe el conquistador o no tiene planilla' }
        }
      },
      delete: {
        summary: 'Borra la planilla completa',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Planilla borrada' }, 404: { description: 'No existe el conquistador' } }
      }
    },
    '/api/director/planillas-medicas/{usuarioId}/paginas': {
      parameters: [
        { name: 'usuarioId', in: 'path', required: true, schema: { type: 'integer' } },
        { name: 'fecha', in: 'query', required: false, schema: { type: 'string', format: 'date' }, description: 'Obligatoria si la planilla todavía no existe' }
      ],
      post: {
        summary: 'Agrega una página (PDF o foto) a la planilla',
        description: 'El cuerpo es el archivo crudo, hasta 5 MB y 8 páginas. El tipo se verifica por el contenido.',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/pdf': { schema: { type: 'string', format: 'binary' } },
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } }
          }
        },
        responses: {
          201: { description: 'Página agregada; devuelve la planilla actualizada' },
          400: { description: 'Archivo vacío, de otro tipo o falta la fecha' },
          409: { description: 'La planilla ya tiene el máximo de páginas' },
          413: { description: 'El archivo pesa más de 5 MB' }
        }
      }
    },
    '/api/director/planillas-medicas/{usuarioId}/paginas/{paginaId}': {
      parameters: [
        { name: 'usuarioId', in: 'path', required: true, schema: { type: 'integer' } },
        { name: 'paginaId', in: 'path', required: true, schema: { type: 'integer' } }
      ],
      get: {
        summary: 'Archivo de una página (sin caché)',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'El PDF o la imagen' }, 404: { description: 'No existe la página' } }
      },
      delete: {
        summary: 'Quita una página; si era la última, borra la planilla',
        tags: ['Planilla médica'],
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Página quitada' }, 404: { description: 'No existe la página' } }
      }
    },
    '/api/secretaria/asistencia': {
      get: {
        summary: 'Planilla de un sábado con todos los conquistadores activos',
        description: 'La toman la dirección y el secretario. Ordenada por unidad y nombre, con lo ya cargado en `registro` (o null).',
        tags: ['Asistencia'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'fecha', in: 'query', required: true, schema: { type: 'string', example: '2026-12-12' } }],
        responses: {
          200: { description: 'fecha, guardada y conquistadores (id, nombre_completo, foto_version, clase, unidad, registro, cuota_pagada: otro día de ese mes en que ya pagó la cuota, o null)' },
          400: { description: 'Fecha inválida o futura' },
          403: { description: 'No es la dirección ni el secretario' }
        }
      },
      post: {
        summary: 'Guarda o corrige la asistencia de un sábado',
        description: 'Body: { fecha, registros: [{ conquistador_id, presente, biblia, cuota, panuelo }] }. Si no vino, las marcas quedan en falso. La cuota va una vez por mes: si ya la pagó otro día no se marca de nuevo, el resto se guarda y se avisa en cuotas_repetidas.',
        tags: ['Asistencia'],
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'guardados, presentes y cuotas_repetidas (id, nombre_completo, fecha en que ya había pagado)' },
          400: { description: 'Datos inválidos o conquistadores inactivos' },
          403: { description: 'No es la dirección ni el secretario' }
        }
      }
    },
    '/api/consejero/asistencia': {
      get: {
        summary: 'Asistencia de la clase del consejero (solo ver)',
        description: 'Porcentaje del año de cada chico (sobre los sábados en que se le tomó lista) y de la clase, últimos 8 sábados y faltas seguidas.',
        tags: ['Asistencia'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'anio', in: 'query', required: false, schema: { type: 'integer', example: 2026 } }],
        responses: {
          200: { description: 'anio, clase, ultima_fecha, porcentaje_clase (o null) y conquistadores' },
          400: { description: 'El año no es válido' },
          409: { description: 'El consejero todavía no tiene clase' }
        }
      }
    },
    '/api/puntos': {
      get: {
        summary: 'Ranking de puntos de asistencia del año',
        description: 'Presente vale 1 y Biblia y pañuelo valen 0,5 cada una; la cuota vale 0,5 una sola vez por mes. Individual (conquistadores activos, con empates que comparten puesto) y por unidad (promedio por integrante). Dirección y consejeros reciben `individual`; un conquistador recibe `yo` (sus puntos, su puesto y su unidad) y `individual` en null.',
        tags: ['Asistencia'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'anio', in: 'query', required: false, schema: { type: 'integer', example: 2026 }, description: 'Por defecto, el año actual' }],
        responses: {
          200: { description: 'anio, anios (con datos), sabados cargados, valores, unidades, individual o yo' },
          400: { description: 'El año no es válido' },
          401: { description: 'Sin sesión' }
        }
      }
    }
  }
};

module.exports = { swaggerUi, swaggerDocument };
