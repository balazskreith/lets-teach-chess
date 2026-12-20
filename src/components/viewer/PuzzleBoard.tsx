import React, { useCallback, useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import PuzzleFilter, { PuzzleFilters } from "./PuzzleFilter";
import { Chessboard } from "react-chessboard";
import type { SquareHandlerArgs } from "react-chessboard";

interface PuzzleData {
  pgn: string;
  id: string;
  title?: string;
  fen?: string;
}

interface PuzzleState {
  id: string;
  startFen: string;
  puzzleFen: string;
  currentFen: string;
  solutionMoves: string[];
  writtenSan: string[];
  blindLine: { prefix: string; reply: string | null }[];
  startMoveIndex: number;
  currentMoveIndex: number;
  error: string | null;
  title: string;
  completed: boolean;
  showIncorrect: boolean;
  boardOrientation: "white" | "black";
  triggerSquares: { from: string; to: string } | null;
  blindMoves: { from: string; to: string }[];
  blindSelected: string | null;
  blindResult: { correct: boolean[]; solved: boolean } | null;
  lastMove: { from: string; to: string } | null;
}

interface CachedPuzzlePage {
  pageStates: PuzzleState[];
  total?: number;
  nextCursor?: string;
}

const PUZZLES_PER_PAGE = 6;

interface PuzzleBoardProps {
  blindMode: boolean;
}

function getPlayerMoveIndices(startMoveIndex: number, totalMoves: number): number[] {
  const indices: number[] = [];
  for (let index = startMoveIndex; index < totalMoves; index += 2) indices.push(index);
  return indices;
}

function getWrittenSan(puzzleFen: string, solutionMoves: string[], startMoveIndex: number, fullMoves: number): string[] {
  const game = new Chess(puzzleFen);
  const writtenSan: string[] = [];
  const endMoveIndex = Math.min(solutionMoves.length, startMoveIndex + fullMoves * 2);

  try {
    for (let moveIndex = startMoveIndex; moveIndex < endMoveIndex; moveIndex += 1) {
      const isWhiteMove = game.turn() === "w";
      const moveNumber = game.moveNumber();
      const move = game.move(solutionMoves[moveIndex]);
      const prefix = isWhiteMove ? `${moveNumber}. ` : moveIndex === startMoveIndex ? `${moveNumber}... ` : "";
      writtenSan.push(`${prefix}${move.san}`);
    }
  } catch {
    return [];
  }

  return writtenSan;
}

function getBlindLine(puzzleFen: string, solutionMoves: string[], startMoveIndex: number): { prefix: string; reply: string | null }[] {
  const game = new Chess(puzzleFen);
  const blindLine: { prefix: string; reply: string | null }[] = [];

  try {
    for (let moveIndex = 1; moveIndex < startMoveIndex; moveIndex += 1) {
      game.move(solutionMoves[moveIndex]);
    }

    for (let moveIndex = startMoveIndex; moveIndex < solutionMoves.length; moveIndex += 2) {
      const isWhiteMove = game.turn() === "w";
      const moveNumber = game.moveNumber();
      const prefix = isWhiteMove ? `${moveNumber}.` : `${moveNumber}...`;
      game.move(solutionMoves[moveIndex]);

      let reply: string | null = null;
      if (moveIndex + 1 < solutionMoves.length) {
        const isWhiteReply = game.turn() === "w";
        const replyNumber = game.moveNumber();
        const replyPrefix = isWhiteReply ? `${replyNumber}.` : `${replyNumber}...`;
        const replyMove = game.move(solutionMoves[moveIndex + 1]);
        reply = `${replyPrefix} ${replyMove.san}`;
      }

      blindLine.push({ prefix, reply });
    }
  } catch {
    return [];
  }

  return blindLine;
}

function parsePuzzle(puzzle: PuzzleData, index: number, writtenFullMoves = 0): PuzzleState {
  try {
    let startFen: string | undefined;
    let solutionMoves: string[] = [];

    if (puzzle.fen && !puzzle.pgn) {
      startFen = puzzle.fen;
    } else {
      const fenMatch = puzzle.pgn.match(/\[FEN\s+"([^"]+)"]/);
      startFen = fenMatch ? fenMatch[1] : puzzle.fen;

      if (puzzle.pgn) {
        const game = new Chess(startFen);
        game.loadPgn(puzzle.pgn);
        solutionMoves = game.history();
      }
    }

    const fenToUse = startFen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    // Apply the opponent's trigger move (solutionMoves[0]) and record its squares.
    let currentFen = fenToUse;
    let currentMoveIndex = 0;
    let triggerSquares: { from: string; to: string } | null = null;
    if (solutionMoves.length > 0) {
      try {
        const triggerGame = new Chess(fenToUse);
        const move = triggerGame.move(solutionMoves[0]);
        currentFen = triggerGame.fen();
        currentMoveIndex = 1;
        triggerSquares = { from: move.from, to: move.to };
      } catch {
        // leave currentFen / currentMoveIndex as-is if trigger move fails
      }
    }

    // Board orientation: solver is whoever is active after the trigger move.
    const boardOrientation: "white" | "black" = currentFen.split(" ")[1] === "b" ? "black" : "white";
    const boardMoveIndex = Math.min(solutionMoves.length, currentMoveIndex + writtenFullMoves * 2);
    const writtenSan = getWrittenSan(currentFen, solutionMoves, currentMoveIndex, writtenFullMoves);
    const blindLine = getBlindLine(currentFen, solutionMoves, boardMoveIndex);

    return {
      id: puzzle.id,
      startFen: fenToUse,
      puzzleFen: currentFen,
      currentFen,
      solutionMoves,
      writtenSan,
      blindLine,
      startMoveIndex: boardMoveIndex,
      currentMoveIndex: boardMoveIndex,
      error: null,
      title: puzzle.title || `Puzzle ${index + 1}`,
      completed: false,
      showIncorrect: false,
      boardOrientation,
      triggerSquares,
      blindMoves: [],
      blindSelected: null,
      blindResult: null,
      lastMove: null,
    };
  } catch (err) {
    return {
      id: puzzle.id,
      startFen: "start",
      puzzleFen: "start",
      currentFen: "start",
      solutionMoves: [],
      writtenSan: [],
      blindLine: [],
      startMoveIndex: 0,
      currentMoveIndex: 0,
      error: err instanceof Error ? err.message : "Failed to load puzzle",
      title: puzzle.title || `Puzzle ${index + 1}`,
      completed: false,
      showIncorrect: false,
      boardOrientation: "white",
      triggerSquares: null,
      blindMoves: [],
      blindSelected: null,
      blindResult: null,
      lastMove: null,
    };
  }
}

export default function PuzzleBoard({ blindMode }: PuzzleBoardProps) {
  const [pageStates, setPageStates] = useState<PuzzleState[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [writtenFullMoves, setWrittenFullMoves] = useState(0);
  const [totalPuzzles, setTotalPuzzles] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [filters, setFilters] = useState<PuzzleFilters>(() => ({
    minRating: null,
    maxRating: null,
    themes: [],
    excludeThemes: [],
  }));
  const pageCache = useRef(new Map<number, CachedPuzzlePage>());
  const pageCursors = useRef(new Map<number, string>());
  const inFlightPages = useRef(new Map<number, Promise<CachedPuzzlePage>>());
  const generation = useRef(0);
  const displayRequest = useRef(0);
  const pageStatesRef = useRef(pageStates);
  const currentPageRef = useRef(currentPage);
  const blindAnimationToken = useRef(0);
  const totalPages = Math.ceil(totalPuzzles / PUZZLES_PER_PAGE);

  useEffect(() => {
    pageStatesRef.current = pageStates;
    currentPageRef.current = currentPage;
  }, [pageStates, currentPage]);

  const requestPage = useCallback((page: number, requestGeneration: number): Promise<CachedPuzzlePage> => {
    const cachedPage = pageCache.current.get(page);
    if (cachedPage) return Promise.resolve(cachedPage);

    const inFlight = inFlightPages.current.get(page);
    if (inFlight) return inFlight;

    const cursor = pageCursors.current.get(page);
    if (page > 0 && !cursor) {
      return Promise.reject(new Error("No next page available"));
    }

    const params = new URLSearchParams({ page: String(page), limit: String(PUZZLES_PER_PAGE) });
    if (page === 0) {
      params.set("withTotal", "1");
      params.set("random", "1");
    }
    if (cursor) params.set("cursor", cursor);
    if (filters.minRating !== null) params.set("minRating", String(filters.minRating));
    if (filters.maxRating !== null) params.set("maxRating", String(filters.maxRating));
    if (blindMode) params.set("minMoves", String(writtenFullMoves + 2));
    filters.themes.forEach((theme) => params.append("theme", theme));
    filters.excludeThemes.forEach((theme) => params.append("excludeTheme", theme));

    const request = (async (): Promise<CachedPuzzlePage> => {
      const response = await fetch(`/api/puzzles?${params}`);
      if (!response.ok) throw new Error(`Failed to fetch: ${response.status}`);
      const data = await response.json();
      const puzzles: PuzzleData[] = data.puzzles.map((p: any, index: number) => ({
        pgn: p.pgn || "",
        id: p._id,
        title: p.tags?.length > 0 ? p.tags.join(", ") : `Puzzle ${page * PUZZLES_PER_PAGE + index + 1}`,
        fen: p.fen,
      }));
      const result: CachedPuzzlePage = {
        pageStates: puzzles.map((puzzle, index) => parsePuzzle(
          puzzle,
          page * PUZZLES_PER_PAGE + index,
          blindMode ? writtenFullMoves : 0
        )),
        total: typeof data.total === "number" ? data.total : undefined,
        nextCursor: typeof data.nextCursor === "string" ? data.nextCursor : undefined,
      };

      if (generation.current === requestGeneration) {
        pageCache.current.set(page, result);
        if (result.nextCursor) pageCursors.current.set(page + 1, result.nextCursor);
      }
      return result;
    })();

    inFlightPages.current.set(page, request);
    void request.finally(() => {
      if (inFlightPages.current.get(page) === request) inFlightPages.current.delete(page);
    }).catch(() => {});
    return request;
  }, [blindMode, filters, writtenFullMoves]);

  const loadPage = useCallback(async (page: number, displayRequestId: number) => {
    const requestGeneration = generation.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await requestPage(page, requestGeneration);
      if (generation.current !== requestGeneration || displayRequest.current !== displayRequestId) return;
      if (page === 0 && result.total !== undefined) setTotalPuzzles(result.total);
      setPageStates(result.pageStates);
      setHasNextPage(Boolean(result.nextCursor));
      if (page === 0 && result.pageStates.length === 0) {
        setLoadError("No puzzles found");
      }
      if (result.nextCursor) {
        pageCursors.current.set(page + 1, result.nextCursor);
        void requestPage(page + 1, requestGeneration).catch(() => {});
      }
    } catch (err) {
      if (generation.current === requestGeneration && displayRequest.current === displayRequestId) {
        setLoadError(err instanceof Error ? err.message : "Failed to load puzzles");
      }
    } finally {
      if (generation.current === requestGeneration && displayRequest.current === displayRequestId) setLoading(false);
    }
  }, [requestPage]);

  useEffect(() => {
    const requestId = ++displayRequest.current;
    void Promise.resolve().then(() => {
      if (displayRequest.current === requestId) return loadPage(currentPage, requestId);
    });
    return () => {
      if (displayRequest.current === requestId) displayRequest.current += 1;
    };
  }, [currentPage, loadPage]);

  const handleFilterApply = (newFilters: PuzzleFilters) => {
    blindAnimationToken.current += 1;
    generation.current += 1;
    pageCache.current.clear();
    pageCursors.current.clear();
    inFlightPages.current.clear();
    setPageStates([]);
    setTotalPuzzles(0);
    setHasNextPage(false);
    setLoadError(null);
    setFilters(newFilters);
    setCurrentPage(0);
  };

  const handleWrittenMovesChange = (value: number) => {
    blindAnimationToken.current += 1;
    generation.current += 1;
    pageCache.current.clear();
    pageCursors.current.clear();
    inFlightPages.current.clear();
    setPageStates([]);
    setTotalPuzzles(0);
    setHasNextPage(false);
    setLoadError(null);
    setWrittenFullMoves(value);
    setCurrentPage(0);
  };


  const handleBlindMove = (puzzleIndex: number, from: string, to: string) => {
    const puzzleState = pageStates[puzzleIndex];
    if (!puzzleState || puzzleState.blindResult) return;

    const moveLimit = getPlayerMoveIndices(puzzleState.startMoveIndex, puzzleState.solutionMoves.length).length;
    setPageStates((prev) => {
      const current = prev[puzzleIndex];
      if (!current || current.id !== puzzleState.id || current.blindResult || current.blindMoves.length >= moveLimit) return prev;
      const next = [...prev];
      next[puzzleIndex] = {
        ...current,
        blindMoves: [...current.blindMoves, { from, to }],
        blindSelected: null,
      };
      return next;
    });
  };

  const handleBlindSquareClick = (puzzleIndex: number, square: string) => {
    const puzzleState = pageStates[puzzleIndex];
    if (!puzzleState || puzzleState.completed || puzzleState.error || puzzleState.blindResult) return;
    const moveLimit = getPlayerMoveIndices(puzzleState.startMoveIndex, puzzleState.solutionMoves.length).length;
    if (puzzleState.blindMoves.length >= moveLimit && puzzleState.blindSelected === null) return;

    if (puzzleState.blindSelected === null) {
      setPageStates((prev) => {
        const next = [...prev];
        if (next[puzzleIndex]?.id === puzzleState.id) next[puzzleIndex] = { ...next[puzzleIndex], blindSelected: square };
        return next;
      });
    } else if (puzzleState.blindSelected === square) {
      setPageStates((prev) => {
        const next = [...prev];
        if (next[puzzleIndex]?.id === puzzleState.id) next[puzzleIndex] = { ...next[puzzleIndex], blindSelected: null };
        return next;
      });
    } else {
      handleBlindMove(puzzleIndex, puzzleState.blindSelected, square);
    }
  };

  const handleBlindCheck = (puzzleIndex: number) => {
    const puzzleState = pageStates[puzzleIndex];
    if (!puzzleState || puzzleState.blindResult) return;

    const playerMoveIndices = getPlayerMoveIndices(puzzleState.startMoveIndex, puzzleState.solutionMoves.length);
    if (playerMoveIndices.length === 0 || puzzleState.blindMoves.length !== playerMoveIndices.length) return;

    const solutionGame = new Chess(puzzleState.puzzleFen);
    const correct: boolean[] = [];
    let playerMoveIndex = 0;
    let boardFen: string;
    try {
      for (let moveIndex = 1; moveIndex < puzzleState.startMoveIndex; moveIndex += 1) {
        solutionGame.move(puzzleState.solutionMoves[moveIndex]);
      }
      boardFen = solutionGame.fen();
      for (let moveIndex = puzzleState.startMoveIndex; moveIndex < puzzleState.solutionMoves.length; moveIndex += 1) {
        const solutionMove = solutionGame.move(puzzleState.solutionMoves[moveIndex]);
        if (moveIndex === playerMoveIndices[playerMoveIndex]) {
          const enteredMove = puzzleState.blindMoves[playerMoveIndex];
          correct.push(solutionMove.from === enteredMove.from && solutionMove.to === enteredMove.to);
          playerMoveIndex += 1;
        }
      }
    } catch {
      return;
    }

    const solved = correct.length === playerMoveIndices.length && correct.every(Boolean);
    const puzzleId = puzzleState.id;
    const puzzlePage = currentPage;
    const animationToken = ++blindAnimationToken.current;
    setPageStates((prev) => {
      const current = prev[puzzleIndex];
      if (!current || current.id !== puzzleId) return prev;
      const next = [...prev];
      next[puzzleIndex] = {
        ...current,
        blindResult: { correct, solved },
        completed: solved,
        currentFen: boardFen,
        currentMoveIndex: puzzleState.startMoveIndex,
        lastMove: null,
      };
      return next;
    });

    const animateSolution = (moveIndex: number, fen: string) => {
      if (moveIndex >= puzzleState.solutionMoves.length) return;
      setTimeout(() => {
        if (
          blindAnimationToken.current !== animationToken ||
          currentPageRef.current !== puzzlePage ||
          pageStatesRef.current[puzzleIndex]?.id !== puzzleId ||
          !pageStatesRef.current[puzzleIndex]?.blindResult
        ) return;

        const game = new Chess(fen);
        try {
          const move = game.move(puzzleState.solutionMoves[moveIndex]);
          setPageStates((prev) => {
            const current = prev[puzzleIndex];
            if (
              blindAnimationToken.current !== animationToken ||
              currentPageRef.current !== puzzlePage ||
              !current || current.id !== puzzleId || !current.blindResult
            ) return prev;
            const next = [...prev];
            next[puzzleIndex] = {
              ...current,
              currentFen: game.fen(),
              currentMoveIndex: moveIndex + 1,
              lastMove: { from: move.from, to: move.to },
            };
            return next;
          });
          animateSolution(moveIndex + 1, game.fen());
        } catch {
          return;
        }
      }, 500);
    };

    animateSolution(puzzleState.startMoveIndex, boardFen);
  };

  const handlePieceDrop = (puzzleIndex: number, sourceSquare: string, targetSquare: string) => {
    const puzzleState = pageStates[puzzleIndex];
    if (!puzzleState || puzzleState.completed || puzzleState.error) return false;

    if (blindMode) {
      if (!puzzleState.blindResult) handleBlindMove(puzzleIndex, sourceSquare, targetSquare);
      return false;
    }

    const game = new Chess(puzzleState.currentFen);
    const move = game.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
    if (!move) return false;

    const expectedMove = puzzleState.solutionMoves[puzzleState.currentMoveIndex];

    if (move.san === expectedMove) {
      const newMoveIndex = puzzleState.currentMoveIndex + 1;
      const completed = newMoveIndex >= puzzleState.solutionMoves.length;

      setPageStates((prev) => {
        const next = [...prev];
        next[puzzleIndex] = { ...puzzleState, currentFen: game.fen(), currentMoveIndex: newMoveIndex, completed, showIncorrect: false };
        return next;
      });

      if (!completed && newMoveIndex < puzzleState.solutionMoves.length) {
        const puzzlePage = currentPage;
        setTimeout(() => {
          if (
            currentPageRef.current !== puzzlePage ||
            pageStatesRef.current[puzzleIndex]?.id !== puzzleState.id ||
            pageStatesRef.current[puzzleIndex]?.currentMoveIndex !== newMoveIndex
          ) return;
          const opponentMove = puzzleState.solutionMoves[newMoveIndex];
          const opponentGame = new Chess(game.fen());
          try {
            opponentGame.move(opponentMove);
            const nextMoveIndex = newMoveIndex + 1;
            setPageStates((prev) => {
              const current = prev[puzzleIndex];
              if (!current || current.id !== puzzleState.id || current.currentMoveIndex !== newMoveIndex) return prev;
              const next = [...prev];
              next[puzzleIndex] = {
                ...current,
                currentFen: opponentGame.fen(),
                currentMoveIndex: nextMoveIndex,
                completed: nextMoveIndex >= puzzleState.solutionMoves.length,
              };
              return next;
            });
          } catch {}
        }, 500);
      }
      return true;
    } else {
      setPageStates((prev) => {
        const next = [...prev];
        next[puzzleIndex] = { ...puzzleState, showIncorrect: true };
        return next;
      });
      const puzzlePage = currentPage;
      setTimeout(() => {
        if (currentPageRef.current !== puzzlePage || pageStatesRef.current[puzzleIndex]?.id !== puzzleState.id) return;
        setPageStates((prev) => {
          const current = prev[puzzleIndex];
          if (!current || current.id !== puzzleState.id) return prev;
          const next = [...prev];
          next[puzzleIndex] = { ...current, showIncorrect: false };
          return next;
        });
      }, 1500);
      return false;
    }
  };

  const writtenMovesSelector = blindMode ? (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "8px", marginBottom: "18px", color: "var(--text-muted)", fontSize: "14px" }}>
      <label htmlFor="blind-written-moves">Written moves:</label>
      <select
        id="blind-written-moves"
        value={writtenFullMoves}
        onChange={(event) => handleWrittenMovesChange(Number(event.target.value))}
        style={{ padding: "6px 10px", borderRadius: "6px", background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
      >
        {[0, 1, 2, 3, 4, 5].map((moves) => <option key={moves} value={moves}>{moves}</option>)}
      </select>
    </div>
  ) : null;

  if (loadError && pageStates.length === 0) {
    return (
      <div style={{ width: "100%" }}>
        <PuzzleFilter onApply={handleFilterApply} />
        {writtenMovesSelector}
        <div style={{ color: "var(--error)", padding: "20px" }}>Error loading puzzles: {loadError}</div>
      </div>
    );
  }

  return (
    <div style={{ width: "100%" }}>
      <PuzzleFilter onApply={handleFilterApply} />
      {writtenMovesSelector}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6" style={{ maxWidth: "1400px", width: "100%", marginBottom: "20px" }}>
        {pageStates.map((state, index) => (
          <div
            key={state.id}
            className="flex flex-col gap-2 p-4 rounded"
            style={{ background: "var(--surface)", border: "1px solid var(--border)", position: "relative" }}
          >
            <div
              style={{
                color: "var(--text)",
                fontWeight: "500",
                fontSize: "14px",
                marginBottom: "8px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>{state.title}</span>
              {state.completed && <span style={{ fontSize: "12px", color: "#22c55e", fontWeight: "600" }}>✓ Solved</span>}
              {state.showIncorrect && <span style={{ fontSize: "12px", color: "#ef4444", fontWeight: "600" }}>✗ Wrong move</span>}
            </div>

            <div style={{ width: "100%", aspectRatio: "1/1" }}>
              {state.error ? (
                <div
                  style={{
                    color: "var(--error)",
                    padding: "12px",
                    background: "rgba(239,68,68,0.1)",
                    border: "1px solid rgba(239,68,68,0.3)",
                    borderRadius: "6px",
                    fontSize: "13px",
                  }}
                >
                  Error: {state.error}
                </div>
              ) : (
                <Chessboard
                  options={{
                    position: state.currentFen,
                    boardOrientation: state.boardOrientation,
                    squareStyles: {
                      ...(state.triggerSquares ? {
                        [state.triggerSquares.from]: { background: "rgba(255, 170, 0, 0.45)" },
                        [state.triggerSquares.to]: { background: "rgba(255, 170, 0, 0.65)" },
                      } : {}),
                      ...(state.lastMove ? {
                        [state.lastMove.from]: { background: "rgba(34, 197, 94, 0.35)" },
                        [state.lastMove.to]: { background: "rgba(34, 197, 94, 0.6)" },
                      } : {}),
                      ...(blindMode && state.blindSelected ? {
                        [state.blindSelected]: { background: "rgba(255, 255, 0, 0.5)" },
                      } : {}),
                    },
                    onSquareClick: ({ square }: SquareHandlerArgs) => {
                      if (blindMode) handleBlindSquareClick(index, square);
                    },
                    onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
                      if (!targetSquare) return false;
                      return handlePieceDrop(index, sourceSquare, targetSquare);
                    },
                  }}
                />
              )}
            </div>

            {blindMode && !state.error && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", color: "var(--text)", fontSize: "13px" }}>
                {state.writtenSan.length > 0 && (
                  <div><strong>Written moves:</strong> {state.writtenSan.join(" ")}</div>
                )}
                <div>
                  Your moves ({state.blindMoves.length}/{getPlayerMoveIndices(state.startMoveIndex, state.solutionMoves.length).length}):
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px" }}>
                  {state.blindMoves.map((move, moveIndex) => (
                    <span key={`${move.from}-${move.to}-${moveIndex}`} style={{ whiteSpace: "nowrap" }}>
                      {state.blindLine[moveIndex]?.prefix ?? `${moveIndex + 1}.`} {move.from}→{move.to}
                      {state.blindResult && (state.blindResult.correct[moveIndex] ? " ✓" : " ✗")}
                      {state.blindLine[moveIndex]?.reply && <span style={{ marginLeft: "6px" }}>{state.blindLine[moveIndex].reply}</span>}
                    </span>
                  ))}
                  {!state.blindResult && state.blindMoves.length < getPlayerMoveIndices(state.startMoveIndex, state.solutionMoves.length).length && (
                    <strong style={{ color: "var(--text-muted)" }}>Your move</strong>
                  )}
                </div>

                {!state.blindResult ? (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      onClick={() => setPageStates((prev) => {
                        const next = [...prev];
                        if (next[index]?.id === state.id) {
                          next[index] = { ...next[index], blindMoves: next[index].blindMoves.slice(0, -1), blindSelected: null };
                        }
                        return next;
                      })}
                      disabled={state.blindMoves.length === 0}
                      style={{ padding: "6px 10px", borderRadius: "5px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", opacity: state.blindMoves.length === 0 ? 0.5 : 1 }}
                    >
                      Undo
                    </button>
                    <button
                      onClick={() => setPageStates((prev) => {
                        const next = [...prev];
                        if (next[index]?.id === state.id) next[index] = { ...next[index], blindMoves: [], blindSelected: null };
                        return next;
                      })}
                      disabled={state.blindMoves.length === 0 && state.blindSelected === null}
                      style={{ padding: "6px 10px", borderRadius: "5px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", opacity: state.blindMoves.length === 0 && state.blindSelected === null ? 0.5 : 1 }}
                    >
                      Clear
                    </button>
                    <button
                      onClick={() => handleBlindCheck(index)}
                      disabled={
                        state.blindMoves.length !== getPlayerMoveIndices(state.startMoveIndex, state.solutionMoves.length).length ||
                        state.blindMoves.length === 0
                      }
                      style={{ padding: "6px 10px", borderRadius: "5px", border: "1px solid var(--border)", background: "var(--primary-brand)", color: "#fff", opacity: state.blindMoves.length === getPlayerMoveIndices(state.startMoveIndex, state.solutionMoves.length).length && state.blindMoves.length > 0 ? 1 : 0.5 }}
                    >
                      Check
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontWeight: "600", color: state.blindResult.solved ? "#22c55e" : "#ef4444" }}>
                      {state.blindResult.solved ? "All moves correct" : "Solution revealed"}
                    </div>
                    <div>Solution: {state.solutionMoves.slice(state.startMoveIndex).join(" ")}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Pagination controls */}
      {totalPages > 1 && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "10px", marginTop: "20px" }}>
          <button
            onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
            disabled={currentPage === 0 || loading}
            style={{
              padding: "8px 16px",
              borderRadius: "6px",
              background: currentPage === 0 ? "var(--surface)" : "var(--primary-brand)",
              color: currentPage === 0 ? "var(--text-muted)" : "#fff",
              border: "1px solid var(--border)",
              cursor: currentPage === 0 || loading ? "not-allowed" : "pointer",
              opacity: currentPage === 0 ? 0.5 : 1,
            }}
          >
            Previous
          </button>

          <span style={{ color: "var(--text)", fontSize: "14px" }}>
            Page {currentPage + 1} of {totalPages} ({totalPuzzles} puzzles)
          </span>

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={!hasNextPage || currentPage === totalPages - 1 || loading}
            style={{
              padding: "8px 16px",
              borderRadius: "6px",
              background: !hasNextPage || currentPage === totalPages - 1 ? "var(--surface)" : "var(--primary-brand)",
              color: !hasNextPage || currentPage === totalPages - 1 ? "var(--text-muted)" : "#fff",
              border: "1px solid var(--border)",
              cursor: !hasNextPage || currentPage === totalPages - 1 || loading ? "not-allowed" : "pointer",
              opacity: !hasNextPage || currentPage === totalPages - 1 ? 0.5 : 1,
            }}
          >
            Next
          </button>
        </div>
      )}

      {loading && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: "10px" }}>
          <span style={{ color: "var(--text-muted)", fontSize: "14px" }}>Loading puzzles...</span>
        </div>
      )}
    </div>
  );
}
