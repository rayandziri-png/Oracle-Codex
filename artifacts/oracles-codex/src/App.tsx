import { useState, useEffect, useCallback, useRef } from "react";
import "./index.css";

const QUOTES = [
  { text: "The obstacle is the path.", author: "Zen Proverb" },
  { text: "What you resist, persists. What you accept, transforms.", author: "Carl Jung" },
  { text: "Do not go where the path may lead. Go instead where there is no path and leave a trail.", author: "Ralph Waldo Emerson" },
  { text: "The cave you fear to enter holds the treasure you seek.", author: "Joseph Campbell" },
  { text: "It is not the mountain we conquer, but ourselves.", author: "Edmund Hillary" },
  { text: "He who has a why to live can bear almost any how.", author: "Friedrich Nietzsche" },
  { text: "You must be the change you wish to see in the world.", author: "Mahatma Gandhi" },
  { text: "The wound is the place where the Light enters you.", author: "Rumi" },
  { text: "Out of suffering have emerged the strongest souls; the most massive characters are seared with scars.", author: "Kahlil Gibran" },
  { text: "The only way out is through.", author: "Robert Frost" },
  { text: "Courage is not the absence of fear, but the triumph over it.", author: "Nelson Mandela" },
  { text: "What lies behind us and what lies before us are tiny matters compared to what lies within us.", author: "Ralph Waldo Emerson" },
  { text: "You are braver than you believe, stronger than you seem, and smarter than you think.", author: "A.A. Milne" },
  { text: "Stars cannot shine without darkness.", author: "Ancient Proverb" },
  { text: "The darker the night, the brighter the stars.", author: "Fyodor Dostoevsky" },
  { text: "Even the darkest night will end and the sun will rise.", author: "Victor Hugo" },
  { text: "Fall seven times, stand up eight.", author: "Japanese Proverb" },
  { text: "In the middle of every difficulty lies opportunity.", author: "Albert Einstein" },
  { text: "Be who you are and say what you feel, because those who mind don't matter, and those who matter don't mind.", author: "Bernard M. Baruch" },
  { text: "The most courageous act is still to think for yourself. Aloud.", author: "Coco Chanel" },
  { text: "Do not be afraid of your own strength.", author: "Ancient Maxim" },
  { text: "A river cuts through rock not because of its power, but because of its persistence.", author: "James N. Watkins" },
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "Well-behaved women seldom make history.", author: "Laurel Thatcher Ulrich" },
  { text: "Fortune favors the bold.", author: "Virgil" },
  { text: "What we fear doing most is usually what we most need to do.", author: "Tim Ferriss" },
  { text: "Pain is inevitable. Suffering is optional.", author: "Haruki Murakami" },
  { text: "You were born with wings. Why prefer to crawl through life?", author: "Rumi" },
  { text: "Silence is the sleep that nourishes wisdom.", author: "Francis Bacon" },
  { text: "To live is the rarest thing in the world. Most people exist, that is all.", author: "Oscar Wilde" },
  { text: "One must still have chaos in oneself to be able to give birth to a dancing star.", author: "Friedrich Nietzsche" },
  { text: "The quieter you become, the more you are able to hear.", author: "Ram Dass" },
  { text: "Where there is no struggle, there is no strength.", author: "Oprah Winfrey" },
  { text: "Knowing yourself is the beginning of all wisdom.", author: "Aristotle" },
];

function getDailyIndex(): number {
  const now = new Date();
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000
  );
  return dayOfYear % QUOTES.length;
}

function shuffleExcluding(length: number, exclude: number): number[] {
  const indices = Array.from({ length }, (_, i) => i).filter((i) => i !== exclude);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

type Phase = "visible" | "fading";

export default function App() {
  const dailyIndex = getDailyIndex();

  const [currentIndex, setCurrentIndex] = useState<number>(dailyIndex);
  const [phase, setPhase] = useState<Phase>("visible");
  const [isDaily, setIsDaily] = useState<boolean>(true);
  const [copied, setCopied] = useState(false);
  const [seenCount, setSeenCount] = useState<number>(1);

  const queueRef = useRef<number[]>(shuffleExcluding(QUOTES.length, dailyIndex));
  const queuePosRef = useRef<number>(0);
  const seenRef = useRef<Set<number>>(new Set([dailyIndex]));

  const nextQuote = useCallback(() => {
    setPhase("fading");
    setTimeout(() => {
      setIsDaily(false);

      if (queuePosRef.current >= queueRef.current.length) {
        queueRef.current = shuffleExcluding(QUOTES.length, currentIndex);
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
      <div className="codex-inner">

        <h1 className="codex-title">The Oracle's Codex</h1>
        <p className="codex-subtitle">Open it. Receive what you need.</p>

        {isDaily && (
          <div className="daily-badge">✦ &nbsp; Today's Decree &nbsp; ✦</div>
        )}

        <div className="ornament">
          <div className="ornament-line" />
          <span className="ornament-glyph">❧</span>
          <div className="ornament-line" />
        </div>

        <div className="quote-container">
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

        <p className="quote-counter">
          {seenCount} of {QUOTES.length} decrees consulted
        </p>

        <button
          className="receive-btn"
          onClick={nextQuote}
          disabled={phase === "fading"}
        >
          Receive Wisdom
        </button>

        <p className="codex-footer">
          The Oracle's Codex &nbsp;·&nbsp; Speak not of what you find here
        </p>
      </div>
    </div>
  );
}
