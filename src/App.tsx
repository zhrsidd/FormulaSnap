import { FunnelSimpleIcon } from "@phosphor-icons/react/dist/csr/FunnelSimple";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { isWindows } from "./lib/shortcuts";
import Fuse from "fuse.js";
import {
  Fragment,
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { CollectionTabs, type Collection } from "./components/CollectionTabs";
import { CopyConfirm } from "./components/CopyConfirm";
import { TopicPicker } from "./components/TopicPicker";
import { FormulaEquation } from "./components/FormulaEquation";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { compareExamFormulae, IAL_SPECIFICATION } from "./data/examFormulae";

import "katex/dist/katex.min.css";
import "./App.css";

import { ShortcutSettings } from "./components/ShortcutSettings";
import { AppUpdates } from "./components/AppUpdates";

import { formulas, type Formula } from "./data/formulas";
import { PEARSON_FORMULA_BOOK } from "./data/pearsonFormulas";

const subjects = ["All", "Physics", "Maths", "Further Mathematics"] as const;
type SubjectFilter = typeof subjects[number];

// The same frontend runs in Tauri and in a regular browser.
const isDesktop = isTauri();

const FAVORITES_KEY = "formulasnap-favorites";
const RECENTS_KEY = "formulasnap-recents";
const RECENTS_LIMIT = 10;
type Material = { mode: "glass" | "vibrancy" | "mica" | "acrylic" | "solid"; radius: number };
const GLASS_KEY = "formulasnap-glass-style";
const REDUCE_KEY = "formulasnap-reduce-transparency";

function readSetting(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function saveSetting(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Session-only preferences. */ }
}

const knownIds = new Set(formulas.map((formula) => formula.id));

function readIds(key: string, limit = Infinity): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter((id): id is string =>
      typeof id === "string" && knownIds.has(id)
    ))].slice(0, limit);
  } catch {
    return [];
  }
}

function saveIds(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch (error) {
    console.error("Could not save FormulaSnap history:", error);
  }
}

const PHYSICS_SPECIFICATION = "https://qualifications.pearson.com/content/dam/pdf/International%20Advanced%20Level/Physics/2018/Specification%20and%20Sample%20Assessment/9781446957783_IAL_Physics_Iss3.pdf";

function bookletUrl(formula: Formula) {
  const booklet = formula.booklet!;
  if (booklet.url) return booklet.url;
  return formula.subject === "Physics"
    ? `${PHYSICS_SPECIFICATION}#page=${booklet.page + 4}`
    : `${PEARSON_FORMULA_BOOK}#page=${booklet.page + 6}`;
}

function App() {
  const [showSettings, setShowSettings] = useState(false);
  const [collection, setCollection] = useState<Collection>("all");
  const collectionLabel = collection === "booklet" ? "Formula booklet" : "Exam extras";
  const [reduceTransparency, setReduceTransparency] = useState(() => readSetting(REDUCE_KEY) === "true");
  const [clearGlass, setClearGlass] = useState(() => isDesktop && readSetting(GLASS_KEY) === "clear");
  const [material, setMaterial] = useState<Material>();
  const [inactive, setInactive] = useState(() => isDesktop && !document.hasFocus());
  useEffect(() => {
    saveSetting(REDUCE_KEY, String(reduceTransparency));
    if (!isDesktop) return;
    saveSetting(GLASS_KEY, clearGlass ? "clear" : "regular");
    const media = window.matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
    let revision = 0;
    const apply = async () => {
      const request = ++revision;
      try {
        const result = await invoke<Material>("set_window_material", {
          reduceTransparency: reduceTransparency || media.matches, clear: clearGlass,
        });
        if (request === revision) setMaterial(result);
      } catch (error) {
        console.error("Could not apply window material", error);
        if (request === revision) setMaterial(undefined);
      }
    };
    void apply();
    media.addEventListener("change", apply);
    const focus = () => { setInactive(false); void apply(); };
    const blur = () => setInactive(true);
    window.addEventListener("focus", focus);
    window.addEventListener("blur", blur);
    return () => {
      revision++;
      media.removeEventListener("change", apply);
      window.removeEventListener("focus", focus);
      window.removeEventListener("blur", blur);
    };
  }, [reduceTransparency, clearGlass]);
  const mode = reduceTransparency ? "solid" : isDesktop ? material?.mode ?? "solid" : "web";
  const [browserLimit, setBrowserLimit] = useState(24);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [favoriteIds, setFavoriteIds] = useState(() => readIds(FAVORITES_KEY));
  const [recentIds, setRecentIds] = useState(() => readIds(RECENTS_KEY, RECENTS_LIMIT));
  const [copyError, setCopyError] = useState("");

  useEffect(() => saveIds(FAVORITES_KEY, favoriteIds), [favoriteIds]);
  useEffect(() => saveIds(RECENTS_KEY, recentIds), [recentIds]);

  const toggleFavorite = (id: string) => {
    setFavoriteIds((current) => current.includes(id)
      ? current.filter((savedId) => savedId !== id)
      : [...current, id]);
  };

  const [alwaysOnTop, setAlwaysOnTop] = useState(() => readSetting("formulasnap-always-on-top") !== "false");
  const [selectedSubject, setSelectedSubject] = useState<SubjectFilter>(() => {
    const saved = readSetting("formulasnap-subject");
    return subjects.find(subject => subject === saved) ?? "All";
  });
  const [selectedTopic, setSelectedTopic] = useState(
    () =>
      readSetting("formulasnap-topic")?.replace(/^FPM([123])$/, "Further Pure $1") ??
      "All"
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  const filtered = selectedSubject !== "All" || selectedTopic !== "All";

  useEffect(() => {
    if (!filtersOpen) return;
    const dismiss = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && !filtersRef.current?.contains(target) && !target.closest(".topic-popup")) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [filtersOpen]);

  function closeFilters() {
    setFiltersOpen(false);
    searchRef.current?.focus();
  }

  const resultsRef = useRef<HTMLDivElement>(null);
  const scrollSelection = useRef(isDesktop);
  const [navigationRequest, setNavigationRequest] = useState(0);

  const appWindow = useMemo(
    () => isDesktop ? getCurrentWindow() : null,
    []
  );

  // Reset FormulaSnap whenever opened using global shortcut
  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen("formulasnap-opened", () => {
      if (document.activeElement?.matches("[data-shortcut-recorder]")) return;
      scrollSelection.current = true;
      setNavigationRequest((current) => current + 1);
      setShowSettings(false);
      setFiltersOpen(false);
      setExpandedId(null);
      setQuery("");
      setSelectedIndex(0);

      setTimeout(() => {
        searchRef.current?.focus();
      }, 50);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    }).catch((error) => console.error("Could not listen for app opening:", error));

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Apply and save Always on Top
  useEffect(() => {
    if (!isDesktop) return;
    void invoke("set_always_on_top", { enabled: alwaysOnTop })
      .then(() => saveSetting("formulasnap-always-on-top", String(alwaysOnTop)))
      .catch(error => console.error("Could not change always-on-top:", error));
  }, [alwaysOnTop]);

  useEffect(() => saveSetting("formulasnap-subject", selectedSubject), [selectedSubject]);
  useEffect(() => saveSetting("formulasnap-topic", selectedTopic), [selectedTopic]);

  // Available topics for currently selected subject
  const availableTopics = useMemo(() => {
    return Array.from(
      new Set(
        formulas
          .filter(
            (formula) =>
              selectedSubject === "All" || formula.subject === selectedSubject
          )
          .map((formula) => formula.topic)
          .concat(selectedSubject === "Further Mathematics" || selectedSubject === "All" ? ["Decision 1"] : [])
      )
    );
  }, [selectedSubject]);

  // If saved topic is invalid for selected subject,
  // reset it automatically
  useEffect(() => {
    if (
      selectedTopic !== "All" &&
      !availableTopics.includes(selectedTopic)
    ) {
      setSelectedTopic("All");
    }
  }, [
    selectedSubject,
    selectedTopic,
    availableTopics,
  ]);

  // Filter formulas before search
  const filteredFormulas = useMemo(() => {
    return formulas.filter((formula) => {
      const matchesSubject =
        selectedSubject === "All" ||
        formula.subject === selectedSubject;

      const matchesTopic =
        selectedTopic === "All" ||
        formula.topic === selectedTopic;

      return matchesSubject && matchesTopic && (collection === "all" || (collection === "booklet" ? Boolean(formula.booklet) : Boolean(formula.examKnowledge)));
    });
  }, [selectedSubject, selectedTopic, collection]);

  // Fuzzy search only within filtered formulas
  const fuse = useMemo(
    () =>
      new Fuse(filteredFormulas, {
        keys: [
          {
            name: "name",
            weight: 0.4,
          },
          {
            name: "aliases",
            weight: 0.3,
          },
          {
            name: "variables.name",
            weight: 0.18,
          },
          {
            name: "topic",
            weight: 0.15,
          },
          {
            name: "variables.unit",
            weight: 0.12,
          },
          {
            name: "subject",
            weight: 0.1,
          },
          {
            name: "variables.symbol",
            weight: 0.1,
          },
          {
            name: "formula",
            weight: 0.05,
          },
          {
            name: "notes",
            weight: 0.05,
          },
        ],
        threshold: 0.4,
        ignoreLocation: true,
      }),
    [filteredFormulas]
  );

  const isSearching = query.trim().length > 0;
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const sections = useMemo(() => {
    if (isSearching) {
      return [{ label: "", items: fuse.search(query.trim()).map((result) => result.item) }];
    }
    const byId = new Map(filteredFormulas.map((item) => [item.id, item]));
    const resolve = (ids: string[]) => ids.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
    const savedIds = new Set([...favoriteIds, ...recentIds]);
    return [
      { label: "Favorites", items: resolve(favoriteIds) },
      // Favorites already appear above; retain them in stored history.
      { label: "Recents", items: resolve(recentIds.filter((id) => !favoriteSet.has(id))) },
      { label: collection !== "all" ? collectionLabel : selectedTopic === "All" ? "All formulae" : selectedTopic, items: isDesktop && selectedTopic === "All" && collection === "all" ? [] : filteredFormulas.filter((item) => !savedIds.has(item.id)).sort((a, b) => collection !== "all" ? compareExamFormulae(a, b) : 0) },
    ].filter((section) => section.items.length > 0);
  }, [isSearching, query, fuse, filteredFormulas, favoriteIds, recentIds, favoriteSet, selectedTopic, collection, collectionLabel]);
  const sectionLabels = useMemo(() => new Map(sections.map(section =>
    [section.items[0]?.id, section.label]
  )), [sections]);
  const matchingResults = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const visibleResults = useMemo(() => isDesktop ? matchingResults : matchingResults.slice(0, browserLimit), [matchingResults, browserLimit]);

  const copyFormula = useCallback(async (item: (typeof formulas)[number], hide = false) => {
    try {
      await navigator.clipboard.writeText(item.formula);
    } catch (error) {
      console.error("Could not copy formula:", error);
      setCopyError("Could not copy. Please try again.");
      return false;
    }
    setCopyError("");
    setRecentIds((current) => [item.id, ...current.filter((id) => id !== item.id)].slice(0, RECENTS_LIMIT));
    if (hide) await appWindow?.hide();
    return true;
  }, [appWindow]);

  useEffect(() => {
    if (expandedId && !visibleResults.some((item) => item.id === expandedId)) {
      setExpandedId(null);
    }
  }, [visibleResults, expandedId]);

  // Reset selected result when search/filter changes
  useEffect(() => {
    scrollSelection.current = isDesktop;
    setSelectedIndex(0);
    setBrowserLimit(24);
    setExpandedId(null);
  }, [
    query,
    selectedSubject,
    selectedTopic,
    collection,
  ]);

  // Keep selected index valid
  useEffect(() => {
    setSelectedIndex((current) =>
      Math.min(
        current,
        Math.max(
          visibleResults.length - 1,
          0
        )
      )
    );
  }, [visibleResults.length]);

  // Follow keyboard selection after React updates the selected card.
  // Hovering changes the highlight without moving the list.
  useEffect(() => {
    if (showSettings || !scrollSelection.current) {
      return;
    }

    resultsRef.current
      ?.querySelector<HTMLElement>(".formula-card.selected")
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
  }, [selectedIndex, visibleResults, showSettings, navigationRequest]);

  // Keyboard controls
  useEffect(() => {
    function handleKeyDown(
      event: KeyboardEvent
    ) {
      if (!isDesktop && event.target instanceof HTMLElement && !event.target.closest(".browser-app")) return;
      if (event.key !== "Escape" && event.target instanceof HTMLElement && event.target.closest("[data-topic-picker]")) return;
      if (event.key === "Escape") {
        event.preventDefault();

        if (filtersOpen) { closeFilters(); return; }
        if (showSettings) {
          setShowSettings(false);

          setTimeout(() => {
            searchRef.current?.focus();
          }, 50);

          return;
        }

        appWindow?.hide();
        return;
      }

      if (showSettings || filtersOpen) return;

      if (
        event.code === "Space" &&
        !event.isComposing &&
        !event.altKey && !event.ctrlKey && !event.metaKey
      ) {
        const target = event.target;
        if (!isDesktop && target instanceof HTMLInputElement) return;
        // Preserve native Space activation for buttons and settings controls.
        if (target instanceof HTMLElement &&
            target.closest("button, a, select, textarea, [contenteditable='true']")) {
          return;
        }
        const selected = visibleResults[selectedIndex];
        if (selected) {
          event.preventDefault();
          if (!event.repeat) {
            setExpandedId((current) => current === selected.id ? null : selected.id);
          }
        }
        return;
      }

      // Let focused controls retain native keyboard activation.
      if (event.target instanceof HTMLElement &&
          event.target.closest("button, a, select, textarea, [contenteditable='true']")) {
        return;
      }
      if (event.isComposing) return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        scrollSelection.current = true;
        // Also reveal the selection when already at the first/last result.
        setNavigationRequest((current) => current + 1);

        setSelectedIndex((current) =>
          Math.min(
            current + 1,
            Math.max(
              visibleResults.length - 1,
              0
            )
          )
        );

        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        scrollSelection.current = true;
        // Also reveal the selection when already at the first/last result.
        setNavigationRequest((current) => current + 1);

        setSelectedIndex((current) =>
          Math.max(current - 1, 0)
        );

        return;
      }

      if (
        event.key === "Enter" &&
        visibleResults[selectedIndex]
      ) {
        event.preventDefault();

        void copyFormula(visibleResults[selectedIndex], true);
      }
    }

    window.addEventListener(
      "keydown",
      handleKeyDown
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [
    visibleResults,
    selectedIndex,
    showSettings,
    filtersOpen,
    appWindow,
    copyFormula,
  ]);

  const subjectField = (
    <select aria-label="Subject" className="setting-select" value={selectedSubject}
      autoFocus={filtersOpen} onChange={event => {
        setSelectedSubject(event.target.value as SubjectFilter);
        setSelectedTopic("All");
      }}>
      {subjects.map(subject => <option key={subject} value={subject}>
        {subject === "All" ? "All subjects" : subject}
      </option>)}
    </select>
  );
  const moduleField = <TopicPicker label={isDesktop ? "Module" : "Topic"}
    value={selectedTopic} topics={availableTopics} onChange={setSelectedTopic} />;

  return (
    <main className={isDesktop ? "app" : "app browser-app"}>
      <div className={`panel${mode === "solid" ? " reduce-transparency" : ""}`} data-material={mode}
        data-inactive={inactive || undefined}
        data-glass={mode === "glass" ? (clearGlass ? "clear" : "regular") : undefined}
        style={material && { "--window-radius": `${material.radius}px` } as CSSProperties}>
        <div className={`heading-row ${isWindows ? "windows" : "mac"}`} data-tauri-drag-region>
          {isDesktop ? <h1 data-tauri-drag-region>FormulaSnap</h1> : <div>
            <h2 id="library-heading">Formula library</h2>
            <p className="subtitle">Search, explore, and make the useful ones yours.</p>
          </div>}
          {!showSettings && <div className="heading-actions">
            {isDesktop && <div ref={filtersRef}>
              <button title={filtered ? `Filters · ${selectedSubject} · ${selectedTopic}` : "Filters"}
                aria-label="Filters" aria-haspopup="dialog" aria-expanded={filtersOpen}
                aria-controls={filtersOpen ? "filter-card" : undefined}
                onClick={() => setFiltersOpen(open => !open)}>
                <FunnelSimpleIcon size={19} weight={filtered ? "fill" : "regular"} aria-hidden />
              </button>
              {filtersOpen && <div className="filter-card" id="filter-card" role="dialog" aria-label="Filters">
                <div className="filter-title">
                  <strong>Filters</strong>
                  <button disabled={!filtered} onClick={() => { setSelectedSubject("All"); setSelectedTopic("All"); }}>Reset</button>
                </div>
                <label>Subject<span className="subject-field">{subjectField}<CaretDownIcon aria-hidden /></span></label>
                <div>Module{moduleField}</div>
                <button className="filter-done" onClick={closeFilters}>Done</button>
              </div>}
            </div>}
            <button className="settings-button" onClick={() => { setFiltersOpen(false); setShowSettings(true); }}
              title="Open Settings" aria-label="Open Settings">
              <GearSixIcon aria-hidden size={20} />
            </button>
          </div>}
          {isDesktop && isWindows && <div className="window-buttons">
            <button title="Minimize" aria-label="Minimize" onClick={() => appWindow?.minimize()}>
              <MinusIcon aria-hidden />
            </button>
            <button className="close" title="Close" aria-label="Close" onClick={() => appWindow?.close()}>
              <XIcon aria-hidden />
            </button>
          </div>}
        </div>

        {isDesktop && <AppUpdates showControls={showSettings} />}

        {!showSettings ? (
          <>
            {/* Search */}
            <div className="search-row">
              <MagnifyingGlassIcon size={20} aria-hidden />
              <input
                role="combobox" aria-label="Search formulas" aria-autocomplete="list"
                aria-controls="formula-results" aria-expanded={visibleResults.length > 0}
                aria-activedescendant={visibleResults[selectedIndex] && `result-${visibleResults[selectedIndex].id}`}
                ref={searchRef}
                className="search"
                type="text"
                placeholder="Search formulas…"
                value={query}
                onChange={(event) =>
                  setQuery(
                    event.target.value
                  )
                }
                autoFocus={isDesktop}
              />

              {isDesktop && <span role="status">{matchingResults.length} {matchingResults.length === 1 ? "result" : "results"}</span>}
            </div>

            <div className="library-scope" aria-label="Formula collection">
              <CollectionTabs value={collection} onChange={value => {
                setCollection(value);
                if (value !== "all" && selectedSubject === "Physics") {
                  setSelectedSubject("All");
                  setSelectedTopic("All");
                }
              }} />
              {collection !== "all" && <span>{collection === "booklet" ? "Provided in the IAL formula sheets" : "Beyond the printed formulae"}</span>}
            </div>

            {!isDesktop && <div className="browser-filters">
              <label>Subject{subjectField}</label>
              <div className="browser-topic-filter"><span>Topic</span>{moduleField}</div>
              <span className="browser-result-count" role="status">{matchingResults.length} formulae{isSearching ? " found" : " to explore"}</span>
            </div>}

            {/* Results */}
            {/* Own the selectable summaries only. Card buttons remain accessible outside options. */}
            <div role="listbox" aria-label="Formula results" id="formula-results"
              aria-owns={visibleResults.map(item => `result-${item.id}`).join(" ") || undefined} />
            <div ref={resultsRef} className="results">
              {visibleResults.map(
                (item, index) => (
                  <Fragment key={item.id}>
                  {!isSearching && sectionLabels.has(item.id) && (
                    <h3 className="results-section-label">{sectionLabels.get(item.id)}</h3>
                  )}
                  <div
                    className={`formula-card ${
                      index ===
                      selectedIndex
                        ? "selected"
                        : ""
                    }`}
                    key={item.id}
                    role="group"
                    tabIndex={0}
                    aria-label={item.name}
                    onFocus={() => setSelectedIndex(index)}
                    onClick={() => {
                      scrollSelection.current = false;
                      setSelectedIndex(index);
                      setExpandedId((current) => current === item.id ? null : item.id);
                    }}
                    onMouseMove={() => {
                      scrollSelection.current = false;
                      setSelectedIndex(index);
                    }}
                  >
                    <div className="formula-summary">
                    <div className="formula-main" id={`result-${item.id}`} role="option"
                      aria-selected={index === selectedIndex} aria-label={`${item.name}, ${item.topic}, ${item.formula}`}>
                      <span className="metadata">
                        {item.subject} ·{" "}
                        {item.topic}
                      </span>

                      <h2>
                        {item.name}
                      </h2>
                    </div>

                    <div className="formula-actions">
                      <button
                        type="button"
                        className="favorite-toggle"
                        aria-pressed={favoriteSet.has(item.id)}
                        aria-label={`${favoriteSet.has(item.id) ? "Remove" : "Add"} ${item.name} ${favoriteSet.has(item.id) ? "from" : "to"} favorites`}
                        title={favoriteSet.has(item.id) ? "Remove from Favorites" : "Add to Favorites"}
                        onClick={(event) => {
                          event.stopPropagation();
                          scrollSelection.current = false;
                          toggleFavorite(item.id);
                        }}
                      >
                        <StarIcon aria-hidden size={19} weight={favoriteSet.has(item.id) ? "fill" : "regular"} />
                      </button>
                      <button
                        className="details-toggle"
                        title={expandedId === item.id ? "Collapse details" : "Expand details"}
                        aria-expanded={expandedId === item.id}
                        aria-controls={`details-${item.id}`}
                        aria-label={`${expandedId === item.id ? "Collapse" : "Expand"} ${item.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedIndex(index);
                          setExpandedId((current) => current === item.id ? null : item.id);
                        }}
                      >
                        {expandedId === item.id ? <CaretUpIcon aria-hidden /> : <CaretDownIcon aria-hidden />}
                      </button>
                      <CopyConfirm onCopy={() => copyFormula(item)} />
                    </div>
                    <FormulaEquation math={item.latex} />
                    </div>
                    <div id={`details-${item.id}`} hidden={expandedId !== item.id} className="formula-details">
                      {!!item.variables?.length && (
                        <>
                          <h3>Variables</h3>
                          <dl className="variable-list">
                            {item.variables.map((variable, variableIndex) => (
                              <div className="variable-row" key={`${variable.symbol}-${variableIndex}`}>
                                <dt>{variable.symbol}</dt>
                                <dd>
                                  <span>{variable.name}</span>
                                  {variable.unit && <span className="variable-unit">{variable.unit}</span>}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </>
                      )}
                      {item.notes && (
                        <div className="formula-notes">
                          <h3>Notes</h3>
                          <p>{item.notes}</p>
                        </div>
                      )}
                      {item.booklet && <div className="formula-provenance">
                        <h3>Formula booklet · page {item.booklet.page}</h3>
                        <p>{item.subject === "Physics"
                          ? item.booklet.url
                            ? "Supplied in Pearson’s IAL Physics Unit 1 exam paper."
                            : "Listed in Appendix 7 of Pearson’s IAL Physics specification."
                          : "Printed in Pearson’s IAL Mathematics Formula Book (Issue 2, 2021)."}</p>
                        <a href={bookletUrl(item)} target="_blank" rel="noreferrer" onClick={event => {
                          event.stopPropagation();
                          if (isDesktop) {
                            event.preventDefault();
                            void openUrl(bookletUrl(item)).catch(error => {
                              console.error("Could not open formula booklet:", error);
                              setCopyError("Could not open the source. Please try again.");
                            });
                          }
                        }}>Open the official formula booklet</a>
                      </div>}
                      {item.examKnowledge && <div className="formula-provenance">
                        <h3>Exam extra · {item.examKnowledge.section}</h3>
                        <p>{item.examKnowledge.status === "derived-not-printed"
                          ? "Working relationship for a syllabus skill; not printed as an equation in the IAL booklet or specification."
                          : "Derived aid built from an equation printed in the specification."}</p>
                        <a href={IAL_SPECIFICATION} target="_blank" rel="noreferrer" onClick={event => {
                          event.stopPropagation();
                          if (isDesktop) {
                            event.preventDefault();
                            void openUrl(IAL_SPECIFICATION).catch(error => {
                              console.error("Could not open specification:", error);
                              setCopyError("Could not open the source. Please try again.");
                            });
                          }
                        }}>Pearson IAL specification (2018 course)</a>
                      </div>}
                      {!item.variables?.length && !item.notes && (
                        <p className="details-empty">No additional details available.</p>
                      )}
                    </div>
                  </div>
                  </Fragment>
                )
              )}

              {visibleResults.length ===
                0 && (
                <p className="empty">
                  {collection === "booklet" && selectedTopic === "Mechanics 1"
                    ? "No dedicated M1 formulae are printed in the booklet. M1 can also use the supplied Pure 1 and Pure 2 formulae."
                    : selectedSubject === "Further Mathematics" && selectedTopic === "Decision 1"
                    ? "Pearson’s formula booklet lists no required formulae for Decision Mathematics D1."
                    : collection !== "all"
                    ? `No ${collectionLabel.toLowerCase()} formulae match. Change your search or filters.`
                    : isSearching
                    ? "No formulas found. Try a shorter term or change your filters."
                    : favoriteIds.length || recentIds.length
                      ? "No favorites or recents match these filters. Search for a formula or change your filters."
                      : "Search for a formula to get started. Star favorites or copy formulas to find them here."}
                </p>
              )}
            </div>

            {!isDesktop && matchingResults.length > visibleResults.length && <button className="browser-show-more" onClick={() => { scrollSelection.current = false; setBrowserLimit(limit => limit + 24); }}>Show more formulae ({matchingResults.length - visibleResults.length} remaining)</button>}
            {copyError && <p className="copy-error" role="alert">{copyError}</p>}
            <div className="footer">
              <span><kbd aria-label="Up and down arrows"><ArrowUpIcon aria-hidden /><ArrowDownIcon aria-hidden /></kbd> Move</span>
              {isDesktop && <span><kbd>Space</kbd> Details</span>}
              <span><kbd>{/Mac/.test(navigator.platform) ? "Return" : "Enter"}</kbd> Copy</span>
              {isDesktop && <span><kbd>Esc</kbd> Hide</span>}
            </div>
          </>
        ) : (
          <div className="settings-panel">
            <div className="settings-header">
              <h2>Settings</h2>

              <button
                autoFocus className="settings-close"
                onClick={() => {
                  setShowSettings(false);

                  setTimeout(() => {
                    searchRef.current?.focus();
                  }, 50);
                }}
              >
                Done
              </button>
            </div>

            <div className="settings-section-label">
              Appearance
            </div>

            {mode === "glass" && <div className="setting-row">
              <label htmlFor="glass-style"><strong>Glass</strong></label>
              <select id="glass-style" className="setting-select" value={clearGlass ? "clear" : "regular"}
                onChange={event => setClearGlass(event.target.value === "clear")}>
                <option value="regular">Regular</option>
                <option value="clear">Clear</option>
              </select>
            </div>}

            <div className="setting-row">
              <div><strong>Reduce transparency</strong><p>A more solid surface for easier reading</p></div>
              <label className="switch">
                <input type="checkbox" aria-label="Reduce transparency" checked={reduceTransparency}
                  onChange={event => setReduceTransparency(event.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            {!isDesktop && <>
              <div className="settings-section-label">Search Scope</div>
              <div className="setting-row"><strong>Subject</strong>{subjectField}</div>
              <div className="setting-row topic-setting-row"><strong>Topic</strong>{moduleField}</div>
            </>}

            {/* Window */}
            {isDesktop && <>
            <ShortcutSettings />
            <div className="settings-section-label">
              Window
            </div>

            {/* Always on Top */}
            <div className="setting-row">
              <div>
                <strong>
                  Always on Top
                </strong>

                <p>
                  Keep FormulaSnap above
                  other windows
                </p>
              </div>

              <label className="switch">
                <input
                  type="checkbox"
                  aria-label="Always on Top"
                  checked={
                    alwaysOnTop
                  }
                  onChange={(event) =>
                    setAlwaysOnTop(
                      event.target
                        .checked
                    )
                  }
                />

                <span className="slider" />
              </label>
            </div>

            </>}

            <div className="settings-footer">
              Settings are saved
              automatically
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default App;
