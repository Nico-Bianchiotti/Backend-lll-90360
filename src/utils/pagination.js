import { PAGINATION } from '../constants/index.js';
import { InvalidPaginationError, RequestValidationError } from '../errors/customErrors.js';

// Paginación compartida por todos los listados (?page=2&limit=20).
// Así ningún endpoint devuelve la colección completa sin control.

const INTEGER_PATTERN = /^\d+$/;

const parsePositiveInteger = (value, field, fallback, max = Infinity) => {
  if (value === undefined || value === '') return fallback;
  const text = String(value).trim();
  const number = Number(text);
  if (!INTEGER_PATTERN.test(text) || number < 1 || number > max) {
    throw new InvalidPaginationError(field, value);
  }
  return number;
};

// Lee page y limit del query string y calcula cuántos documentos saltear
export const parsePagination = (query = {}) => {
  const page = parsePositiveInteger(query.page, 'page', PAGINATION.DEFAULT_PAGE);
  const limit = parsePositiveInteger(query.limit, 'limit', PAGINATION.DEFAULT_LIMIT, PAGINATION.MAX_LIMIT);
  return { page, limit, skip: (page - 1) * limit };
};

// Metadatos que acompañan a cada listado
export const buildPagination = ({ page, limit }, totalDocs) => {
  const totalPages = Math.max(1, Math.ceil(totalDocs / limit));
  return {
    page,
    limit,
    totalDocs,
    totalPages,
    hasPrevPage: page > 1,
    hasNextPage: page < totalPages,
    prevPage: page > 1 ? page - 1 : null,
    nextPage: page < totalPages ? page + 1 : null
  };
};

// Devuelve un filtro del query string como texto (o undefined si no vino).
// Si el parámetro se repite (?status=a&status=b), Express lo convierte en lista: se rechaza.
export const readQueryFilter = (query, name) => {
  const value = query?.[name];
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new RequestValidationError(`El parámetro "${name}" se debe enviar una sola vez y como texto`);
  }
  return value.trim();
};
