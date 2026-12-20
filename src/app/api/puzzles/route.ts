import { NextRequest, NextResponse } from 'next/server';
import { findPuzzles, getDistinctThemes, insertPuzzle, PuzzleCursor } from '@/components/common/puzzleRepository';

// FEN: piece placement / active color / castling / en passant / halfmove / fullmove
const FEN_REGEX = /^[rnbqkpRNBQKP1-8\/]{1,71}\s[bw]\s[KQkq\-]{1,4}\s[a-h1-8\-]{1,2}\s\d{1,3}\s\d{1,4}$/;
// Allow only plain alphanumeric tag strings (no operators, no special chars)
const TAG_REGEX = /^[a-zA-Z0-9_\-]{1,50}$/;

const MAX_PGN_LENGTH = 10_000;
const MAX_TAGS = 20;
const MAX_BODY_BYTES = 50_000;
const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 6;
const MAX_CURSOR_LENGTH = 512;

function isPlainString(value: unknown): value is string {
  return typeof value === 'string';
}

/** Reject any string that starts with $ (MongoDB operator injection guard) */
function isSafeString(value: string): boolean {
  return !value.trimStart().startsWith('$');
}

function parseCursor(value: string | null): PuzzleCursor | undefined | null {
  if (value === null) return undefined;
  if (value.length === 0 || value.length > MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const cursor = parsed as Record<string, unknown>;
    if (
      (cursor.r !== null && (typeof cursor.r !== 'number' || !Number.isFinite(cursor.r))) ||
      typeof cursor.id !== 'string' || cursor.id.length === 0 || cursor.id.length > 100 ||
      typeof cursor.oid !== 'boolean'
    ) {
      return null;
    }
    if (cursor.oid && !/^[a-fA-F0-9]{24}$/.test(cursor.id)) return null;
    return { r: cursor.r as number | null, id: cursor.id, oid: cursor.oid };
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const contentLength = request.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const { fen, pgn, tags } = body as Record<string, unknown>;

    if (!isPlainString(fen) || !isSafeString(fen) || !FEN_REGEX.test(fen)) {
      return NextResponse.json({ error: 'Invalid or missing FEN position' }, { status: 400 });
    }

    const safePgn = pgn === undefined ? '' : pgn;
    if (!isPlainString(safePgn) || !isSafeString(safePgn) || safePgn.length > MAX_PGN_LENGTH) {
      return NextResponse.json({ error: 'Invalid PGN value' }, { status: 400 });
    }

    const rawTags = tags === undefined ? [] : tags;
    if (!Array.isArray(rawTags) || rawTags.length > MAX_TAGS) {
      return NextResponse.json({ error: 'Tags must be an array with at most 20 entries' }, { status: 400 });
    }
    for (const t of rawTags) {
      if (!isPlainString(t) || !TAG_REGEX.test(t)) {
        return NextResponse.json(
          { error: 'Each tag must be a plain alphanumeric string (max 50 chars)' },
          { status: 400 }
        );
      }
    }

    const result = await insertPuzzle({
      fen: fen.trim(),
      pgn: safePgn.trim(),
      tags: rawTags as string[],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    return NextResponse.json(
      { success: true, id: result.insertedId, message: 'Puzzle saved successfully' },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error saving puzzle:', error);
    return NextResponse.json({ error: 'Failed to save puzzle' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    if (searchParams.get('distinctThemes') === 'true') {
      const themes = await getDistinctThemes();
      return NextResponse.json({ success: true, themes }, { status: 200 });
    }

    const tag = searchParams.get('tag');
    const themes = searchParams.getAll('theme').filter(Boolean);
    const excludeThemes = searchParams.getAll('excludeTheme').filter(Boolean);
    if (process.env.NODE_ENV === 'development') {
      console.log('[GET /api/puzzles] url:', request.url, 'themes:', themes);
    }

    if (tag !== null && !TAG_REGEX.test(tag)) {
      return NextResponse.json({ error: 'Invalid tag parameter' }, { status: 400 });
    }
    for (const t of themes) {
      if (!TAG_REGEX.test(t)) {
        return NextResponse.json({ error: 'Invalid theme parameter' }, { status: 400 });
      }
    }
    if (excludeThemes.length > MAX_TAGS || excludeThemes.some((theme) => !TAG_REGEX.test(theme))) {
      return NextResponse.json({ error: 'Invalid excludeTheme parameter' }, { status: 400 });
    }

    const rawMinRating = searchParams.get('minRating');
    const rawMaxRating = searchParams.get('maxRating');
    const rawMinMoves = searchParams.get('minMoves');
    const minRating = rawMinRating !== null ? parseInt(rawMinRating, 10) : null;
    const maxRating = rawMaxRating !== null ? parseInt(rawMaxRating, 10) : null;
    const minMoves = rawMinMoves !== null && /^\d+$/.test(rawMinMoves) ? Number(rawMinMoves) : null;

    if (minRating !== null && !Number.isFinite(minRating)) {
      return NextResponse.json({ error: 'Invalid minRating parameter' }, { status: 400 });
    }
    if (maxRating !== null && !Number.isFinite(maxRating)) {
      return NextResponse.json({ error: 'Invalid maxRating parameter' }, { status: 400 });
    }
    if (rawMinMoves !== null && (minMoves === null || minMoves < 1 || minMoves > 30)) {
      return NextResponse.json({ error: 'Invalid minMoves parameter' }, { status: 400 });
    }

    const rawPage = parseInt(searchParams.get('page') ?? '0', 10);
    const rawLimit = parseInt(searchParams.get('limit') ?? String(DEFAULT_LIMIT), 10);
    const page = Number.isFinite(rawPage) && rawPage >= 0 ? rawPage : 0;
    const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, MAX_LIMIT) : DEFAULT_LIMIT;
    const cursor = parseCursor(searchParams.get('cursor'));
    if (cursor === null) {
      return NextResponse.json({ error: 'Invalid cursor parameter' }, { status: 400 });
    }
    const withTotal = searchParams.get('withTotal') === '1';
    const random = searchParams.get('random') === '1';

    const { puzzles, total, nextCursor } = await findPuzzles(
      {
        tag: tag ?? undefined,
        themes: themes.length > 0 ? themes : undefined,
        excludeThemes: excludeThemes.length > 0 ? excludeThemes : undefined,
        minRating,
        maxRating,
        minSolverMoves: minMoves ?? undefined,
      },
      page,
      limit,
      cursor ?? undefined,
      withTotal,
      random
    );

    return NextResponse.json({ success: true, puzzles, total, nextCursor, page, limit }, { status: 200 });
  } catch (error) {
    console.error('Error fetching puzzles:', error);
    return NextResponse.json({ error: 'Failed to fetch puzzles' }, { status: 500 });
  }
}
