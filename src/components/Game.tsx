"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ThemeToggle from "./ThemeToggle";
import { PRESET_BOARDS, itemsAt, shuffleBoard, tiersOf } from "@/lib/boards";
import { isComplete, spent, togglePick } from "@/lib/rules";
import { DEFAULT_SETTINGS, TEAM_SIZE, type Board, type Item, type Settings } from "@/lib/types";
import { gradeTeam, judgeTeams } from "@/lib/api-client";
import { addEntry, baseFor, loadSaved, removeEntry, storeSaved, type SavedEntry } from "@/lib/saved-teams";
import CreditsModal from "./CreditsModal";
import MyTeamsModal from "./MyTeamsModal";
import GradeModal, { type GradeState } from "./GradeModal";
import JudgeModal, { type JudgeState } from "./JudgeModal";
import ItemImage from "./ItemImage";
import MakeBoardModal from "./MakeBoardModal";
import SettingsModal from "./SettingsModal";

type Notice = { itemId: string; text: string; key: number };

export default function Game() {
  const [board, setBoard] = useState<Board>(PRESET_BOARDS[0]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [picks, setPicks] = useState<Item[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingBoard, setPendingBoard] = useState<Board | null>(null);
  const [customBoard, setCustomBoard] = useState<Board | null>(null);
  const [makeOpen, setMakeOpen] = useState(false);
  const [grade, setGrade] = useState<{ key: string; state: GradeState } | null>(null);
  const [gradeOpen, setGradeOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [team1, setTeam1] = useState<Item[] | null>(null);
  const [handoff, setHandoff] = useState(false);
  const [judge, setJudge] = useState<{ team2: Item[]; state: JudgeState } | null>(null);
  const judgeAbort = useRef<AbortController | null>(null);
  const [saved, setSaved] = useState<SavedEntry[]>([]);
  const [myTeamsOpen, setMyTeamsOpen] = useState(false);
  const [savedKeys, setSavedKeys] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => setSaved(loadSaved()), []);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const gradeAbort = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      clearTimeout(noticeTimer.current);
      clearTimeout(toastTimer.current);
      gradeAbort.current?.abort();
      judgeAbort.current?.abort();
    },
    [],
  );

  const left = settings.budget - spent(picks);
  const complete = isComplete(settings, picks);
  const tiers = tiersOf(board);
  const teamKey = `${board.id}|${settings.budget}|${picks.map((p) => p.id).sort().join(",")}`;
  const currentGrade = grade?.key === teamKey ? grade.state : null;
  const boardTabs = customBoard ? [...PRESET_BOARDS, customBoard] : PRESET_BOARDS;

  const runGrade = useCallback(async () => {
    gradeAbort.current?.abort();
    const ctrl = new AbortController();
    gradeAbort.current = ctrl;
    const key = teamKey;
    setGrade({ key, state: { status: "loading" } });
    setGradeOpen(true);
    const r = await gradeTeam(board, settings.budget, picks, ctrl.signal);
    if (ctrl.signal.aborted) return;
    setGrade({ key, state: r.ok ? { status: "done", grade: r.data } : { status: "error", message: r.message } });
  }, [board, settings.budget, picks, teamKey]);

  const openGrade = () => {
    if (currentGrade && currentGrade.status !== "error") setGradeOpen(true);
    else runGrade();
  };

  const autoGradedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!complete || settings.players !== 1 || !settings.autoGrade) return;
    if (autoGradedKey.current === teamKey) return;
    autoGradedKey.current = teamKey;
    runGrade();
  }, [complete, settings.players, settings.autoGrade, teamKey, runGrade]);

  const closeGrade = useCallback(() => setGradeOpen(false), []);

  const showToast = (text: string) => {
    clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  const persist = (update: (list: SavedEntry[]) => SavedEntry[]) => {
    setSaved((prev) => {
      const next = update(prev);
      if (!storeSaved(next)) showToast("Couldn't save. Your browser is blocking storage.");
      return next;
    });
  };

  const saveTeam = () => {
    const entry: SavedEntry = {
      ...baseFor(board, settings.budget, settings.rule),
      kind: "team",
      picks,
      grade: currentGrade?.status === "done" ? currentGrade.grade : undefined,
    };
    persist((list) => addEntry(list, entry));
    setSavedKeys((k) => ({ ...k, [teamKey]: entry.id }));
    showToast("Saved to My teams");
  };

  useEffect(() => {
    if (grade?.state.status !== "done") return;
    const id = savedKeys[grade.key];
    if (!id) return;
    const g = grade.state.grade;
    persist((list) => list.map((e) => (e.id === id && e.kind === "team" && !e.grade ? { ...e, grade: g } : e)));
  }, [grade]);

  const matchupKey = judge && team1 ? `m|${teamKey}|${team1.map((p) => p.id).sort().join(",")}` : "";

  const saveMatchup = () => {
    if (!judge || !team1) return;
    const entry: SavedEntry = {
      ...baseFor(board, settings.budget, settings.rule),
      kind: "matchup",
      team1,
      team2: judge.team2,
      judgement: judge.state.status === "done" ? judge.state.judgement : undefined,
    };
    persist((list) => addEntry(list, entry));
    setSavedKeys((k) => ({ ...k, [matchupKey]: entry.id }));
  };

  const closeMyTeams = useCallback(() => setMyTeamsOpen(false), []);

  const twoPlayer = settings.players === 2;
  const turn: 1 | 2 = twoPlayer && team1 ? 2 : 1;

  const resetRound = () => {
    judgeAbort.current?.abort();
    setPicks([]);
    setTeam1(null);
    setHandoff(false);
    setJudge(null);
  };

  const runJudge = async (t1: Item[], t2: Item[]) => {
    judgeAbort.current?.abort();
    const ctrl = new AbortController();
    judgeAbort.current = ctrl;
    setJudge({ team2: t2, state: { status: "loading" } });
    const r = await judgeTeams(board, settings.budget, t1, t2, ctrl.signal);
    if (ctrl.signal.aborted) return;
    setJudge({ team2: t2, state: r.ok ? { status: "done", judgement: r.data } : { status: "error", message: r.message } });
  };

  const lockIn = () => {
    if (turn === 1) {
      setTeam1(picks);
      setPicks([]);
      setHandoff(true);
    } else if (team1) {
      runJudge(team1, picks);
    }
  };
  const closeCredits = useCallback(() => setCreditsOpen(false), []);

  const onTap = (item: Item) => {
    const result = togglePick(settings, picks, item);
    if (result.ok) {
      setPicks(result.picks);
      setNotice(null);
      return;
    }
    clearTimeout(noticeTimer.current);
    setNotice({ itemId: item.id, text: result.reason, key: Date.now() });
    noticeTimer.current = setTimeout(() => setNotice(null), 2200);
  };

  const switchBoard = (b: Board) => {
    if (b.id === board.id) return;
    if (picks.length || team1) setPendingBoard(b);
    else setBoard(b);
  };

  const shuffle = () => {
    const next = shuffleBoard(board);
    if (picks.length) setPendingBoard(next);
    else setBoard(next);
  };

  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  const blockedReason = (item: Item): string | null => {
    if (picks.some((p) => p.id === item.id)) return null;
    if (settings.rule === "onePerColumn") {
      const existing = picks.find((p) => p.column === item.column);
      if (existing) return item.price - existing.price > left ? "over" : null;
    }
    if (picks.length >= TEAM_SIZE) return "full";
    if (item.price > left) return "over";
    return null;
  };

  return (
    <div className="page">
      <header className="masthead">
        <div className="masthead-row">
          <div className="board-tabs" role="tablist" aria-label="Choose a board">
            {boardTabs.map((b) => (
              <button
                key={b.id}
                role="tab"
                aria-selected={b.id === board.id}
                className={`chip ${b.id === board.id ? "active" : ""}`}
                onClick={() => switchBoard(b)}
              >
                {b.title}
              </button>
            ))}
            <button className="chip make" onClick={() => setMakeOpen(true)}>
              + Make your own
            </button>
          </div>
          <div className="masthead-actions">
          {board.pool && (
            <button
              className="chip shuffle"
              onClick={shuffle}
              disabled={turn === 2}
              title={turn === 2 ? "Player 2 drafts from the same board as Player 1" : "Draw a new lineup for this board"}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"
                />
              </svg>
              Shuffle
            </button>
          )}
          <button className="chip" onClick={() => setMyTeamsOpen(true)}>
            My teams{saved.length ? ` (${saved.length})` : ""}
          </button>
          <ThemeToggle />
          <button className="icon-btn gear" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path
                fill="currentColor"
                d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1L11 21h4l.4-2.9a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
                transform="translate(-1 0)"
              />
            </svg>
          </button>
          </div>
        </div>
        <h1 className="headline">
          {twoPlayer && <span className="turn-tag">Player {turn}</span>}
          Build a {board.noun} with ${settings.budget}
        </h1>
        <p className="edition">
          <span>{settings.rule === "onePerColumn" ? "One from each column" : "Free select"}</span>
        </p>
      </header>

      <main className="board-wrap">
        <div className="board-fit">
        <div
          className={`board ${board.source === "generated" ? "text-board" : ""}`}
          style={
            {
              gridTemplateColumns: `var(--price-col) repeat(${board.columns.length}, minmax(0, 1fr))`,
              "--cols": board.columns.length,
              "--rows": tiers.length,
            } as React.CSSProperties
          }
        >
          <div className="corner" />
          {board.columns.map((c) => (
            <div key={c.id} className="col-head">
              {c.label}
            </div>
          ))}
          {tiers.map((price) => (
            <Row
              key={price}
              price={price}
              board={board}
              picks={picks}
              notice={notice}
              blockedReason={blockedReason}
              onTap={onTap}
            />
          ))}
        </div>
        </div>
        {board.source === "preset" && (
          <p className="board-foot">
            <button className="link-btn" onClick={() => setCreditsOpen(true)}>
              Photo credits
            </button>
          </p>
        )}
      </main>

      <footer className="teambar" aria-live="polite">
        <div className="teambar-inner">
          <h2 className="team-title">Your {board.noun}</h2>
          <div className="slots">
            {Array.from({ length: TEAM_SIZE }, (_, i) => picks[i]).map((p, i) =>
              p ? (
                <button key={p.id} className="slot filled" onClick={() => onTap(p)} aria-label={`Remove ${p.name}`}>
                  <ItemImage name={p.name} src={p.image} />
                  <span className="slot-price">${p.price}</span>
                  <span className="slot-name">{p.name}</span>
                </button>
              ) : (
                <span key={`empty-${i}`} className="slot" aria-hidden="true">
                  <span className="slot-name">Pick {i + 1}</span>
                </span>
              ),
            )}
          </div>
          <div className={`teambar-meta ${complete ? "complete" : ""}`}>
            <div className={`money ${left === 0 ? "zero" : ""}`}>
              <span className="money-num">${left}</span>
              <span className="money-label">left</span>
            </div>
            <div className="teambar-status">
              {complete ? "Team complete" : `${picks.length} of ${TEAM_SIZE} picked`}
            </div>
            {complete && twoPlayer && (
              <button className="btn primary small" onClick={lockIn}>
                {turn === 1 ? (
                  "Lock in"
                ) : (
                  <>
                    <span className="wide-only">Lock in and judge</span>
                    <span className="narrow-only">Judge</span>
                  </>
                )}
              </button>
            )}
            {complete && !twoPlayer && (
              <button className="btn ghost small" onClick={saveTeam} disabled={Boolean(savedKeys[teamKey])}>
                {savedKeys[teamKey] ? "Saved" : "Save"}
              </button>
            )}
            {complete && !twoPlayer && (
              <button className="btn primary small" onClick={openGrade}>
                {currentGrade?.status === "done" ? (
                  "See grade"
                ) : (
                  <>
                    Grade<span className="wide-only"> my team</span>
                  </>
                )}
              </button>
            )}
            <button className="btn ghost small" onClick={() => setPicks([])} disabled={!picks.length}>
              Clear
            </button>
          </div>
        </div>
      </footer>

      {settingsOpen && (
        <SettingsModal
          board={board}
          settings={settings}
          hasPicks={picks.length > 0 || team1 !== null}
          onClose={closeSettings}
          onSave={(s) => {
            if (s.budget !== settings.budget || s.rule !== settings.rule || s.players !== settings.players) resetRound();
            setSettings(s);
            setSettingsOpen(false);
          }}
        />
      )}

      {makeOpen && (
        <MakeBoardModal
          hasPicks={picks.length > 0 || team1 !== null}
          onClose={() => setMakeOpen(false)}
          onBoard={(b) => {
            setCustomBoard(b);
            setBoard(b);
            resetRound();
            setMakeOpen(false);
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {myTeamsOpen && (
        <MyTeamsModal
          entries={saved}
          onClose={closeMyTeams}
          onDelete={(id) => persist((list) => removeEntry(list, id))}
          onOpenBoard={(b) => {
            setMyTeamsOpen(false);
            setCustomBoard(b);
            if (b.id !== board.id || picks.length || team1) {
              setBoard(b);
              resetRound();
            }
          }}
        />
      )}

      {creditsOpen && <CreditsModal board={board} onClose={closeCredits} />}

      {gradeOpen && currentGrade && <GradeModal state={currentGrade} onRetry={runGrade} onClose={closeGrade} />}

      {handoff && (
        <div className="modal-backdrop handoff">
          <div className="modal small" role="dialog" aria-modal="true" aria-labelledby="handoff-title">
            <h2 id="handoff-title">Pass to Player 2</h2>
            <p>Player 1&apos;s {board.noun} is locked in and hidden. Same board, same ${settings.budget}.</p>
            <div className="modal-actions">
              <button className="btn primary" autoFocus onClick={() => setHandoff(false)}>
                I&apos;m Player 2, start
              </button>
            </div>
          </div>
        </div>
      )}

      {judge && team1 && (
        <JudgeModal
          state={judge.state}
          team1={team1}
          team2={judge.team2}
          textOnly={board.source === "generated"}
          onRetry={() => runJudge(team1, judge.team2)}
          onPlayAgain={resetRound}
          onSave={saveMatchup}
          saved={Boolean(savedKeys[matchupKey])}
        />
      )}

      {pendingBoard && (
        <div className="modal-backdrop" onClick={() => setPendingBoard(null)}>
          <div className="modal small" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>{pendingBoard.id === board.id ? "Shuffle the board?" : `Switch to ${pendingBoard.title}?`}</h2>
            <p>Your current picks will be cleared.</p>
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => setPendingBoard(null)}>
                Keep picking
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setBoard(pendingBoard);
                  resetRound();
                  setPendingBoard(null);
                }}
              >
                {pendingBoard.id === board.id ? "Shuffle" : "Switch board"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type RowProps = {
  price: number;
  board: Board;
  picks: Item[];
  notice: Notice | null;
  blockedReason: (item: Item) => string | null;
  onTap: (item: Item) => void;
};

function Row({ price, board, picks, notice, blockedReason, onTap }: RowProps) {
  return (
    <>
      <div className="price-label">${price}</div>
      {board.columns.map((col) => {
        const [item] = itemsAt(board, col.id, price);
        if (!item) return <div key={col.id} className="cell empty" />;
        const picked = picks.some((p) => p.id === item.id);
        const blocked = blockedReason(item);
        const shaking = notice?.itemId === item.id;
        return (
          <button
            key={col.id}
            className={`cell ${picked ? "picked" : ""} ${blocked ? "blocked" : ""} ${shaking ? "shake" : ""}`}
            onClick={() => onTap(item)}
            aria-pressed={picked}
            aria-label={`${item.name}, ${col.label}, $${item.price}`}
          >
            <span className="tile">
              {board.source === "generated" ? (
                <span className="tile-text">{item.name}</span>
              ) : (
                <ItemImage name={item.name} src={item.image} />
              )}
              {picked && <span className="check">✓</span>}
            </span>
            <span className="cell-name">{item.name}</span>
            {shaking && (
              <span key={notice.key} className="bubble" role="status">
                {notice.text}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}
