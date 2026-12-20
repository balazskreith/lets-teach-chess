import { Collection, Document, ObjectId } from 'mongodb';
import { Chess } from 'chess.js';
import { connectToDatabase } from '@/services/mongodb';

export interface PuzzleQuery {
  tag?: string;
  themes?: string[];
  excludeThemes?: string[];
  minRating?: number | null;
  maxRating?: number | null;
  minSolverMoves?: number;
}

export interface ThemeOption {
  slug: string;
  label: string;
}

export interface PuzzleDocument {
  fen: string;
  pgn: string;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
  solverMoves?: number;
}

export interface PuzzleCursor {
  r: number | null;
  id: string;
  oid: boolean;
}

interface CachedCount {
  total: number;
  expiresAt: number;
}

const COUNT_CACHE_TTL_MS = 10 * 60 * 1000;
const COUNT_CACHE_MAX_SIZE = 500;

declare global {
  var _puzzleCountCache: Map<string, CachedCount> | undefined;
}

function debugLog(message: string): void {
  if (process.env.NODE_ENV === 'development') {
    console.log(message);
  }
}

function buildMongoQuery(filter: PuzzleQuery): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filter.tag) query.tags = filter.tag;
  if ((filter.themes && filter.themes.length > 0) || (filter.excludeThemes && filter.excludeThemes.length > 0)) {
    const themeFilter: Record<string, unknown> = {};
    if (filter.themes && filter.themes.length > 0) themeFilter.$all = filter.themes;
    if (filter.excludeThemes && filter.excludeThemes.length > 0) themeFilter.$nin = filter.excludeThemes;
    query['themes.slug'] = themeFilter;
  }
  if (filter.minRating != null || filter.maxRating != null) {
    const ratingFilter: Record<string, number> = {};
    if (filter.minRating != null) ratingFilter.$gte = filter.minRating;
    if (filter.maxRating != null) ratingFilter.$lte = filter.maxRating;
    query.rating = ratingFilter;
  }
  if (filter.minSolverMoves != null) query.solverMoves = { $gte: filter.minSolverMoves };
  return query;
}

function getSolverMovesExpression(): Document {
  const pgnText = {
    $cond: [
      { $eq: [{ $type: '$pgn' }, 'string'] },
      '$pgn',
      '',
    ],
  };
  const movetextLines = {
    $filter: {
      input: { $split: [pgnText, '\n'] },
      as: 'line',
      cond: { $not: [{ $regexMatch: { input: '$$line', regex: '^\\s*\\[' } }] },
    },
  };
  const movetext = {
    $reduce: {
      input: movetextLines,
      initialValue: '',
      in: { $concat: ['$$value', ' ', '$$this'] },
    },
  };
  const tokens = {
    $map: {
      input: { $regexFindAll: { input: movetext, regex: '\\S+' } },
      as: 'token',
      in: '$$token.match',
    },
  };
  const moveTokens = {
    $filter: {
      input: tokens,
      as: 'token',
      cond: {
        $and: [
          { $not: [{ $regexMatch: { input: '$$token', regex: '^\\d+\\.{1,3}$' } }] },
          { $not: [{ $regexMatch: { input: '$$token', regex: '^(1-0|0-1|1/2-1/2|\\*)$' } }] },
          { $not: [{ $regexMatch: { input: '$$token', regex: '^\\$\\d+$' } }] },
        ],
      },
    },
  };

  return { $floor: { $divide: [{ $size: moveTokens }, 2] } };
}

function calculateSolverMoves(pgn: string, fen: string): number {
  try {
    const game = new Chess(fen);
    game.loadPgn(pgn);
    return Math.floor(game.history().length / 2);
  } catch {
    return 0;
  }
}

function getCursorId(cursor: PuzzleCursor): string | ObjectId {
  return cursor.oid ? new ObjectId(cursor.id) : cursor.id;
}

function buildCursorQuery(cursor: PuzzleCursor): Record<string, unknown> {
  const id = getCursorId(cursor);
  if (cursor.r === null) {
    return {
      $or: [
        { rating: null, _id: { $gt: id } },
        { rating: { $type: 'number' } },
      ],
    };
  }

  return {
    $or: [
      { rating: cursor.r, _id: { $gt: id } },
      { rating: { $gt: cursor.r } },
    ],
  };
}

function buildStartQuery(cursor: PuzzleCursor): Record<string, unknown> {
  const id = getCursorId(cursor);
  return {
    $or: [
      { rating: cursor.r, _id: { $gte: id } },
      { rating: { $gt: cursor.r } },
    ],
  };
}

function combineQueries(query: Record<string, unknown>, condition: Record<string, unknown>): Record<string, unknown> {
  return Object.keys(query).length > 0 ? { $and: [query, condition] } : condition;
}

function randomPuzzleId(): string {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  return Array.from({ length: 5 }, () => characters[Math.floor(Math.random() * characters.length)]).join('');
}

async function pickRandomStart(collection: Collection<Document>, query: Record<string, unknown>): Promise<PuzzleCursor | undefined> {
  const ratedQuery = combineQueries(query, { rating: { $type: 'number' } });
  const sampled = await collection.aggregate<Document>([
    { $sample: { size: 200 } },
    { $match: ratedQuery },
    { $limit: 1 },
    { $project: { _id: 1, rating: 1 } },
  ]).next();

  if (sampled && typeof sampled.rating === 'number') {
    const id = sampled._id;
    return {
      r: sampled.rating,
      id: id instanceof ObjectId ? id.toHexString() : String(id),
      oid: id instanceof ObjectId,
    };
  }

  const [minimum, maximum] = await Promise.all([
    collection.find(ratedQuery, { projection: { _id: 1, rating: 1 } }).sort({ rating: 1, _id: 1 }).limit(1).next(),
    collection.find(ratedQuery, { projection: { _id: 1, rating: 1 } }).sort({ rating: -1, _id: -1 }).limit(1).next(),
  ]);
  if (typeof minimum?.rating !== 'number' || typeof maximum?.rating !== 'number') return undefined;

  const rating = Math.floor(Math.random() * (maximum.rating - minimum.rating + 1)) + minimum.rating;
  return { r: rating, id: randomPuzzleId(), oid: false };
}

function encodeCursor(document: Record<string, unknown>): string {
  const id = document._id;
  const rating = document.rating;
  const cursor: PuzzleCursor = {
    r: typeof rating === 'number' ? rating : null,
    id: id instanceof ObjectId ? id.toHexString() : String(id),
    oid: id instanceof ObjectId,
  };
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function getCountCache(): Map<string, CachedCount> {
  global._puzzleCountCache ??= new Map();
  return global._puzzleCountCache;
}

async function getPuzzleCount(collection: Collection<Document>, query: Record<string, unknown>): Promise<number> {
  if (Object.keys(query).length === 0) {
    return collection.estimatedDocumentCount();
  }

  const cache = getCountCache();
  const key = JSON.stringify(query);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.total;
  }
  if (cached) cache.delete(key);

  const total = await collection.countDocuments(query);
  const now = Date.now();
  for (const [cacheKey, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(cacheKey);
  }
  if (cache.size >= COUNT_CACHE_MAX_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { total, expiresAt: now + COUNT_CACHE_TTL_MS });
  return total;
}

export async function findPuzzles(
  filter: PuzzleQuery,
  page: number,
  limit: number,
  cursor?: PuzzleCursor,
  withTotal = false,
  random = false
) {
  const { db } = await connectToDatabase();
  const collection = db.collection('puzzles');
  const query = buildMongoQuery(filter);
  const excludedTheme = filter.excludeThemes?.length === 1 ? filter.excludeThemes[0] : undefined;
  const countWithoutExcludedTheme = excludedTheme
    ? buildMongoQuery({ ...filter, excludeThemes: [] })
    : undefined;
  const shouldRandomize = random && page === 0 && !cursor;
  const randomStart = shouldRandomize
    ? pickRandomStart(collection, query)
    : Promise.resolve(undefined);

  const [documents, total] = await Promise.all([
    (async () => {
      const startCursor = cursor ?? await randomStart;
      const pageQuery = startCursor
        ? combineQueries(query, cursor ? buildCursorQuery(cursor) : buildStartQuery(startCursor))
        : query;
      const skip = startCursor ? 0 : page * limit;
      debugLog(`[mongo] db.puzzles.find(${JSON.stringify(pageQuery)}).sort({rating:1,_id:1}).skip(${skip}).limit(${limit + 1})`);
      let results = await collection.find(pageQuery, {
        projection: { _id: 1, fen: 1, pgn: 1, tags: 1, rating: 1, themes: 1 },
      }).sort({ rating: 1, _id: 1 }).skip(skip).limit(limit + 1).toArray();

      if (shouldRandomize && startCursor && results.length <= limit) {
        debugLog('[mongo] random puzzle start was near the end; falling back to the first page');
        results = await collection.find(query, {
          projection: { _id: 1, fen: 1, pgn: 1, tags: 1, rating: 1, themes: 1 },
        }).sort({ rating: 1, _id: 1 }).limit(limit + 1).toArray();
      }
      return results;
    })(),
    withTotal
      ? excludedTheme && countWithoutExcludedTheme
        ? Promise.all([
          getPuzzleCount(collection, countWithoutExcludedTheme),
          getPuzzleCount(collection, {
            $and: [countWithoutExcludedTheme, { 'themes.slug': excludedTheme }],
          }),
        ]).then(([totalWithoutExcluded, excludedTotal]) => Math.max(0, totalWithoutExcluded - excludedTotal))
        : getPuzzleCount(collection, query)
      : Promise.resolve(undefined),
  ]);

  const hasMore = documents.length > limit;
  const puzzles = hasMore ? documents.slice(0, limit) : documents;
  const nextCursor = hasMore && puzzles.length > 0
    ? encodeCursor(puzzles[puzzles.length - 1] as unknown as Record<string, unknown>)
    : undefined;
  return { puzzles, total, nextCursor };
}

// Store on global so the cache and in-flight fetch survive Next.js hot reloads in dev mode.
declare global {
  var _themesCache: Map<string, ThemeOption> | undefined;
  var _themesFetch: Promise<ThemeOption[]> | undefined;
}

export function getDistinctThemes(): Promise<ThemeOption[]> {
  if (global._themesCache?.size) {
    debugLog('[mongo] getDistinctThemes: cache hit');
    return Promise.resolve(Array.from(global._themesCache.values()));
  }

  if (global._themesFetch) {
    debugLog('[mongo] getDistinctThemes: awaiting in-flight fetch');
    return global._themesFetch;
  }

  global._themesFetch = (async () => {
    const { db } = await connectToDatabase();
    const collection = db.collection('puzzles');
    const slugs = (await collection.distinct('themes.slug'))
      .filter((slug): slug is string => typeof slug === 'string')
      .sort();
    const result = await Promise.all(slugs.map(async (slug): Promise<ThemeOption> => {
      const puzzle = await collection.findOne(
        { 'themes.slug': slug },
        { projection: { themes: 1 } }
      );
      const theme = puzzle?.themes?.find((item: { slug?: string }) => item.slug === slug);
      return { slug, label: typeof theme?.label === 'string' ? theme.label : slug };
    }));
    global._themesCache = new Map(result.map((theme) => [theme.slug, theme]));
    return result;
  })().finally(() => {
    global._themesFetch = undefined;
  });

  return global._themesFetch;
}

export async function insertPuzzle(doc: PuzzleDocument) {
  const { db } = await connectToDatabase();
  const collection = db.collection('puzzles');
  const puzzle = { ...doc, solverMoves: calculateSolverMoves(doc.pgn, doc.fen) };
  debugLog(`[mongo] db.puzzles.insertOne(${JSON.stringify(puzzle)})`);
  const result = await collection.insertOne(puzzle);
  global._puzzleCountCache?.clear();
  return result;
}

export async function ensurePuzzleIndexes(): Promise<void> {
  const { db } = await connectToDatabase();
  const collection = db.collection('puzzles');
  await collection.createIndex({ rating: 1, _id: 1 });
  await collection.createIndex({ 'themes.slug': 1, rating: 1, _id: 1 });
  await collection.createIndex({ solverMoves: 1, rating: 1, _id: 1 });

  const [puzzlesWithSolverMoves, totalPuzzles] = await Promise.all([
    collection.countDocuments(
      { solverMoves: { $exists: true } },
      { hint: { solverMoves: 1, rating: 1, _id: 1 } }
    ),
    collection.estimatedDocumentCount(),
  ]);
  if (puzzlesWithSolverMoves < totalPuzzles) {
    await collection.updateMany(
      { solverMoves: { $exists: false } },
      [{ $set: { solverMoves: getSolverMovesExpression() } }]
    );
  }
}
