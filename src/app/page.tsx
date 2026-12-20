"use client";

import React, { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import ChessGameBot from "./../components/play/ChessGameBot";
import GameViewer from "../components/greatGames/GameViewer";
import PuzzleBoard from "./../components/viewer/PuzzleBoard";

function App() {
  const [activeTab, setActiveTab] = useState<"play" | "viewer" | "greatGames">("play");
  const [tacticsMode, setTacticsMode] = useState<"normal" | "blind">("normal");
  const [tacticsSession, setTacticsSession] = useState(0);
  const [isTacticsMenuOpen, setIsTacticsMenuOpen] = useState(false);
  const tacticsMenuRef = useRef<HTMLDivElement>(null);
  const tacticsButtonRef = useRef<HTMLButtonElement>(null);
  const t = useTranslations("tabs");

  useEffect(() => {
    if (!isTacticsMenuOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !tacticsMenuRef.current?.contains(event.target)) {
        setIsTacticsMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsTacticsMenuOpen(false);
        tacticsButtonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isTacticsMenuOpen]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-start p-4 pt-8 gap-6">
      {/* Language Switcher - Top Right */}
      {/* <div style={{ position: "absolute", top: "20px", right: "20px", zIndex: 100 }}>
        <LanguageSwitcher currentLocale={currentLocale} onLocaleChange={setLocale} />
      </div> */}

      {/* Title and Navigation */}
      <div className="flex flex-col md:flex-row items-center justify-center gap-6" style={{ paddingRight: "140px" }}>
        <h1
          className="text-5xl font-bold"
          style={{
            color: "var(--text)",
            background: "linear-gradient(135deg, var(--primary-brand), var(--accent-brand))",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}
        >
          ♚
        </h1>
        {/* <p className="text-lg" style={{ color: "var(--text-muted)" }}>
          Play and analyze chess
        </p> */}

        {/* Tab Navigation */}
        <div
          className="flex gap-2 p-1"
          style={{
            background: "rgba(255,255,255,0.03)",
            borderRadius: 10,
            border: "1px solid var(--border)",
          }}
        >
        <button
          onClick={() => { setActiveTab("play"); setIsTacticsMenuOpen(false); }}
          className={`py-3 px-6 rounded-lg transition-all ${activeTab === "play" ? "font-semibold" : ""}`}
          style={{
            background: activeTab === "play" ? "var(--primary-brand)" : "transparent",
            color: activeTab === "play" ? "#fff" : "var(--text-muted)",
            border: "none",
            fontSize: 15,
          }}
        >
          Play vs Stockfish
        </button>
        <div ref={tacticsMenuRef} style={{ position: "relative" }}>
          <button
            ref={tacticsButtonRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={isTacticsMenuOpen}
            aria-controls="tactics-mode-menu"
            onClick={() => setIsTacticsMenuOpen((open) => !open)}
            className={`py-3 px-6 rounded-lg transition-all ${activeTab === "viewer" || isTacticsMenuOpen ? "font-semibold" : ""}`}
            style={{
              background: activeTab === "viewer" || isTacticsMenuOpen ? "var(--primary-brand)" : "transparent",
              color: activeTab === "viewer" || isTacticsMenuOpen ? "#fff" : "var(--text-muted)",
              border: "none",
              fontSize: 15,
            }}
          >
            {t(tacticsMode === "normal" ? "tactics" : "blindTactics")} <span aria-hidden="true">▾</span>
          </button>
          {isTacticsMenuOpen && (
            <div
              id="tactics-mode-menu"
              role="menu"
              aria-label={t("viewer")}
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                left: 0,
                zIndex: 20,
                minWidth: "190px",
                padding: "4px",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                background: "var(--surface)",
                boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
              }}
            >
              {(["normal", "blind"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitem"
                  aria-current={tacticsMode === mode ? "page" : undefined}
                  onClick={() => {
                    setTacticsMode(mode);
                    setTacticsSession((session) => session + 1);
                    setActiveTab("viewer");
                    setIsTacticsMenuOpen(false);
                  }}
                  style={{
                    display: "block",
                    width: "100%",
                    padding: "9px 12px",
                    border: "none",
                    borderRadius: "5px",
                    background: tacticsMode === mode ? "rgba(255,255,255,0.08)" : "transparent",
                    color: "var(--text)",
                    textAlign: "left",
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  {t(mode === "normal" ? "tactics" : "blindTactics")}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          onClick={() => { setActiveTab("greatGames"); setIsTacticsMenuOpen(false); }}
          className={`py-3 px-6 rounded-lg transition-all ${activeTab === "greatGames" ? "font-semibold" : ""}`}
          style={{
            background: activeTab === "greatGames" ? "var(--primary-brand)" : "transparent",
            color: activeTab === "greatGames" ? "#fff" : "var(--text-muted)",
            border: "none",
            fontSize: 15,
          }}
        >
          Great Games
        </button>
        </div>
        <h1
          className="text-5xl font-bold"
          style={{
              color: "var(--text)",
              background: "linear-gradient(135deg, var(--primary-brand), var(--accent-brand))",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
          }}
        >
          ♔
        </h1>
      </div>
      {/* Content */}
      <div
        style={{
          width: activeTab === "viewer" || activeTab === "greatGames" ? "min(1200px, 95vw)" : "min(600px, 90vw)",
          boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
          borderRadius: 8,
        }}
      >
        {activeTab === "play" ? (
          <div>
            <ChessGameBot />
          </div>
        ) : activeTab === "viewer" ? (
          <div style={{ padding: "20px" }}>
            <PuzzleBoard key={`${tacticsMode}-${tacticsSession}`} blindMode={tacticsMode === "blind"} />
          </div>
        ) : (
          <div>
            <GameViewer />
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
