const createError = require('http-errors');

function toPositiveInt(value, fallback, name) {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1) {
        throw createError(400, `${name} must be a positive integer`);
    }
    return Number(value);
}

function parsePagination(query, { defaultLimit = 20, maxLimit = 100, maxPage = 1000 } = {}) {
    const page = toPositiveInt(query.page, 1, 'page');
    if (page > maxPage) throw createError(400, `page must be at most ${maxPage}`);
    const limit = Math.min(toPositiveInt(query.limit, defaultLimit, 'limit'), maxLimit);
    return { page, limit, skip: (page - 1) * limit };
}

module.exports = { parsePagination }