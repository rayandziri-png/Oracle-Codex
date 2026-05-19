import { useState, useCallback, useRef } from "react";
import { Show, useClerk, useUser } from "@clerk/react";
import { useLocation } from "wouter";
import { QUOTES } from "./quotes";
import Game from "./Game";

const LIKED_KEY = "oracles_codex_liked";
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function getDailyIndex(): number {
  const now = new Date();
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000
  );
  return dayOfYear % QUOTES.length;
}

function buildQueue(exclude: number): number[] {
  const indices = Array.from({ length: QUOTES.length }, (_, i) => i).filter(
    (i) => i !== exclude
  );
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function loadLiked(): Set<number> {
  try {
    const raw = localStorage.getItem(LIKED_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as number[]);
  } catch {
    return new Set();
  }
}

function saveLiked(liked: Set<number>) {
  localStorage.setItem(LIKED_KEY, JSON.stringify([...liked]));
}

type Phase = "visible" | "fading";
type Mode = "all" | "liked";

export default function Oracle() {
  const dailyIndex = getDailyIndex();
  const [, setLocation] = useLocation();
  const { signOut } = useClerk();
  const { user } = useUser();

  const [currentIndex, setCurrentIndex] = useState<number>(dailyIndex);
  const [phase, setPhase] = useState<Phase>("visible");
  const [isDaily, setIsDaily] = useState<boolean>(true);
  const [copied, setCopied] = useState(false);
  const [liked, setLiked] = useState<Set<number>>(loadLiked);
  const [likeFlash, setLikeFlash] = useState(false);
  const [seenCount, setSeenCount] = useState<number>(1);
  const [mode, setMode] = useState<Mode>("all");
  const [likedPos, setLikedPos] = useState<number>(0);

  const queueRef = useRef<number[]>(buildQueue(dailyIndex));
  const queuePosRef = useRef<number>(0);
  const seenRef = useRef<Set<number>>(new Set([dailyIndex]));

  const isLiked = liked.has(currentIndex);
  const likedCount = liked.size;

  const toggleLike = useCallback(() => {
    setLiked((prev) => {
      const next = new Set(prev);
      if (next.has(currentIndex)) {
        next.delete(currentIndex);
      } else {
        next.add(currentIndex);
      }
      saveLiked(next);
      return next;
    });
    setLikeFlash(true);
    setTimeout(() => setLikeFlash(false), 400);
  }, [currentIndex]);

  const goToIndex = useCallback((idx: number) => {
    setPhase("fading");
    setTimeout(() => {
      setCurrentIndex(idx);
      setIsDaily(false);
      setPhase("visible");
    }, 500);
  }, []);

  const nextAll = useCallback(() => {
    setPhase("fading");
    setTimeout(() => {
      setIsDaily(false);
      if (queuePosRef.current >= queueRef.current.length) {
        queueRef.current = buildQueue(currentIndex);
        queuePosRef.current = 0;
      }
      const nextIdx = queueRef.current[queuePosRef.current];
      queuePosRef.current += 1;
      seenRef.current.add(nextIdx);
      setCurrentIndex(nextIdx);
      setSeenCount(seenRef.current.size);
      setPhase("visible");
    }, 500);
  }, [currentIndex]);

  const nextLiked = useCallback(() => {
    const likedArr = [...liked];
    if (likedArr.length === 0) return;
    const nextPos = (likedPos + 1) % likedArr.length;
    setLikedPos(nextPos);
    goToIndex(likedArr[nextPos]);
  }, [liked, likedPos, goToIndex]);

  const switchMode = useCallback(
    (newMode: Mode) => {
      if (newMode === mode) return;
      if (newMode === "liked") {
        const likedArr = [...liked];
        if (likedArr.length === 0) return;
        setLikedPos(0);
        setMode("liked");
        goToIndex(likedArr[0]);
      } else {
        setMode("all");
        goToIndex(dailyIndex);
        setIsDaily(false);
      }
    },
    [mode, liked, dailyIndex, goToIndex]
  );

  const handleReceive = mode === "liked" ? nextLiked : nextAll;

  const copyQuote = useCallback(() => {
    const q = QUOTES[currentIndex];
    const text = `"${q.text}" — ${q.author}`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [currentIndex]);

  const quote = QUOTES[currentIndex];

  return (
    <div className="codex-wrapper">
      {/* Auth header */}
      <div className="auth-header">
        <Show when="signed-out">
          <button
            className="auth-link"
            onClick={() => setLocation("/sign-in")}
          >
            Enter the Sanctum
          </button>
        </Show>
        <Show when="signed-in">
          <div className="auth-user">
            <span className="auth-name">
              {user?.firstName || user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] || "Seeker"}
            </span>
            <button
              className="auth-link auth-link--out"
              onClick={() => signOut({ redirectUrl: basePath || "/" })}
            >
              Depart
            </button>
          </div>
        </Show>
      </div>

      <div className="codex-inner">
        <h1 className="codex-title">The Oracle's Codex</h1>
        <p className="codex-subtitle">Open it. Receive what you need.</p>

        {/* Mode toggle */}
        <div className="mode-toggle">
          <button
            className={`mode-btn${mode === "all" ? " active" : ""}`}
            onClick={() => switchMode("all")}
          >
            All Decrees
          </button>
          <span className="mode-divider">·</span>
          <button
            className={`mode-btn${mode === "liked" ? " active" : ""}${likedCount === 0 ? " disabled" : ""}`}
            onClick={() => switchMode("liked")}
            disabled={likedCount === 0}
            title={likedCount === 0 ? "No decrees have been revered yet" : undefined}
          >
            Revered
            {likedCount > 0 && (
              <span className="liked-count">{likedCount}</span>
            )}
          </button>
        </div>

        {isDaily && mode === "all" && (
          <div className="daily-badge">✦ &nbsp; Today's Decree &nbsp; ✦</div>
        )}

        <div className="ornament">
          <div className="ornament-line" />
          <span className="ornament-glyph">❧</span>
          <div className="ornament-line" />
        </div>

        <div className="quote-container">
          <div className="quote-actions">
            <button
              className={`like-btn${isLiked ? " liked" : ""}${likeFlash ? " flash" : ""}`}
              onClick={toggleLike}
              aria-label={isLiked ? "Remove from revered" : "Revere this decree"}
            >
              <svg viewBox="0 0 24 24" fill={isLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>

            <button
              className="copy-btn"
              onClick={copyQuote}
              title="Copy to clipboard"
              aria-label="Copy quote"
            >
              <div className={`copy-toast${copied ? " show" : ""}`}>
                Inscribed.
              </div>
              {copied ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </button>
          </div>

          <p className={`quote-text ${phase}`}>
            &ldquo;{quote.text}&rdquo;
          </p>
          <p className={`quote-attribution ${phase}`}>
            — {quote.author}
          </p>
        </div>

        <div className="ornament">
          <div className="ornament-line" />
          <span className="ornament-glyph">❧</span>
          <div className="ornament-line" />
        </div>

        {mode === "all" ? (
          <p className="quote-counter">
            {seenCount} of {QUOTES.length} decrees consulted
          </p>
        ) : (
          <p className="quote-counter">
            Browsing {likedCount} revered decree{likedCount !== 1 ? "s" : ""}
          </p>
        )}

        <button
          className="receive-btn"
          onClick={handleReceive}
          disabled={phase === "fading" || (mode === "liked" && likedCount === 0)}
        >
          {mode === "liked" ? "Next Revered" : "Receive Wisdom"}
        </button>

        <p className="codex-footer">
          The Oracle's Codex &nbsp;·&nbsp; Speak not of what you find here
        </p>

        <a href="#dungeon" className="dungeon-scroll-hint">
          <span>The Dungeon Awaits</span>
          <span className="dungeon-arrow">↓</span>
        </a>
      </div>

      <section id="dungeon" className="dungeon-section">
        <div className="dungeon-header">
          <div className="dungeon-rule" />
          <span className="dungeon-title">⚔ Ashen Knight ⚔</span>
          <div className="dungeon-rule" />
        </div>
        <p className="dungeon-subtitle">
          Five waves. Five foes. One knight against the eternal dark.
        </p>
        <Game />
        <p className="dungeon-hint">
          WASD / Arrows &nbsp;·&nbsp; Click to strike &nbsp;·&nbsp; Five waves of darkness await
        </p>
      </section>
    </div>
  );
}
