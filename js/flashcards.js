(function () {
  "use strict";

  var SRS_STORAGE_KEY = "flashcards_srs_v1";
  var LADDER = [1, 2, 4, 7, 15, 30, 60];

  var allQuestions = [];
  var subjectsMap = {};
  var srsData = {};

  var fcMode = "card"; // "card" | "qcm"
  var currentQuestion = null;
  var lastUid = "";
  var questionCounter = 0;
  var qcmAnswered = false;

  function $(id) {
    return document.getElementById(id);
  }

  function todayStr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function addDays(dateStr, days) {
    var parts = dateStr.split("-").map(Number);
    var d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + days);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function loadSrs() {
    try {
      var raw = localStorage.getItem(SRS_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") srsData = parsed;
      }
    } catch (e) {
      srsData = {};
    }
  }

  function saveSrs() {
    try {
      localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(srsData));
    } catch (e) {}
  }

  /* ---------- Algorithme SRS indulgent ----------
     - Faux : programmé pour demain (J+1), sans repartir de zéro :
       le palier recule au maximum d'1 cran (Math.max(0, level - 1)).
     - Juste : avance d'1 cran sur l'échelle [1, 2, 4, 7, 15, 30, 60] jours
       (une nouvelle question réussie passe directement à J+2 pour sauter le lendemain). */
  function previewNextOutcome(uid, isOk) {
    var cur = srsData[uid];
    var curLevel = cur ? (Number(cur.level) || 0) : -1;
    if (isOk) {
      var nextLevel = curLevel < 0 ? 1 : Math.min(LADDER.length - 1, curLevel + 1);
      return { level: nextLevel, days: LADDER[nextLevel] };
    }
    var koLevel = curLevel <= 0 ? 0 : curLevel - 1;
    return { level: koLevel, days: 1 };
  }

  function recordAnswer(uid, isOk) {
    var today = todayStr();
    var cur = srsData[uid] || { level: 0, okCount: 0, koCount: 0 };
    var outcome = previewNextOutcome(uid, isOk);

    srsData[uid] = {
      level: outcome.level,
      dueDate: addDays(today, outcome.days),
      okCount: (cur.okCount || 0) + (isOk ? 1 : 0),
      koCount: (cur.koCount || 0) + (isOk ? 0 : 1),
      lastSeen: today,
      lastResult: isOk ? "ok" : "ko"
    };
    saveSrs();
    return outcome;
  }

  function isDueToday(rec, today) {
    return !!(rec && rec.dueDate && rec.dueDate <= today);
  }

  function isWeak(rec) {
    if (!rec) return false;
    if (rec.lastResult === "ko") return true;
    var total = (rec.okCount || 0) + (rec.koCount || 0);
    return total > 0 && (rec.koCount || 0) / total >= 0.35;
  }

  function isMastered(rec) {
    return !!(rec && (rec.level || 0) >= 3 && rec.lastResult === "ok");
  }

  function updateMemoryStats() {
    var today = todayStr();
    var dueCount = 0;
    var weakCount = 0;
    var masteredCount = 0;

    allQuestions.forEach(function (q) {
      var rec = srsData[q.uid];
      if (isDueToday(rec, today)) dueCount++;
      if (isWeak(rec)) weakCount++;
      if (isMastered(rec)) masteredCount++;
    });

    var el = $("fc-memory-stats");
    if (el) {
      el.textContent =
        allQuestions.length + " questions · " +
        dueCount + " dues · " +
        weakCount + " à revoir · " +
        masteredCount + " maîtrisées";
    }
  }

  /* ---------- Chargement de tous les cours ---------- */
  function loadAllQuestions() {
    return fetch("data/config.json")
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        (cfg.subjects || []).forEach(function (s) {
          subjectsMap[s.key] = s.label || s.key;
        });

        var quizzes = cfg.quizzes || [];
        return Promise.all(
          quizzes.map(function (meta) {
            return fetch(meta.file)
              .then(function (r) { return r.json(); })
              .then(function (data) {
                if (!window.QUIZ_CORE || !window.QUIZ_CORE.normalizeQuiz) return;
                var cats = window.QUIZ_CORE.normalizeQuiz(data, meta.title);
                var subjectLabel = subjectsMap[meta.subject] || meta.subject || "Général";
                cats.forEach(function (cat) {
                  (cat.questions || []).forEach(function (q) {
                    var qText = q && (q.text || q.question || q.q);
                    if (!qText) return;
                    var opts = Array.isArray(q.options) ? q.options : [];
                    var correctIdx = typeof q.correctIndex === "number" ? q.correctIndex : (typeof q.correct === "number" ? q.correct : -1);
                    var correctList = Array.isArray(q.correctIndices) ? q.correctIndices : [];
                    var answerText = "";

                    if (q.isMultiple && correctList.length && opts.length) {
                      answerText = correctList
                        .map(function (i) { return opts[i]; })
                        .filter(function (v) { return v !== undefined; })
                        .join(" • ");
                    } else if (opts.length && correctIdx >= 0 && opts[correctIdx] !== undefined) {
                      answerText = String(opts[correctIdx]);
                    } else if (Array.isArray(q.accepted) && q.accepted.length) {
                      answerText = q.accepted.join(" / ");
                    } else if (q.answer !== undefined) {
                      answerText = String(q.answer);
                    } else if (q.solution) {
                      answerText = String(q.solution);
                    }
                    if (!answerText) return;

                    allQuestions.push({
                      uid: meta.id + "::" + hashString(qText + "|" + answerText),
                      subjectLabel: subjectLabel,
                      quizTitle: meta.title,
                      question: qText,
                      image: q.image || "",
                      options: opts,
                      correct: correctIdx,
                      isMultiple: !!q.isMultiple,
                      answerText: answerText,
                      explanation: q.solution || q.explanation || ""
                    });
                  });
                });
              })
              .catch(function () {});
          })
        );
      });
  }

  function pickRandom(arr) {
    if (!arr.length) return null;
    if (arr.length === 1) return arr[0];
    var filtered = arr.filter(function (q) { return q.uid !== lastUid; });
    var source = filtered.length ? filtered : arr;
    return source[Math.floor(Math.random() * source.length)];
  }

  function pickNextQuestion() {
    var pool = fcMode === "qcm"
      ? allQuestions.filter(function (q) { return !q.isMultiple && q.options && q.options.length >= 2 && typeof q.correct === "number" && q.correct >= 0; })
      : allQuestions;

    if (!pool.length) return null;

    var today = todayStr();
    // 1. Questions dues aujourd'hui
    var due = pool.filter(function (q) { return isDueToday(srsData[q.uid], today) && q.uid !== lastUid; });
    if (due.length) return pickRandom(due);

    // 2. Nouvelles questions jamais vues
    var fresh = pool.filter(function (q) { return !srsData[q.uid] && q.uid !== lastUid; });
    if (fresh.length) return pickRandom(fresh);

    // 3. Mode infini : privilégie les moins bien réussies, sinon tout le pool
    var weak = pool.filter(function (q) { return isWeak(srsData[q.uid]) && q.uid !== lastUid; });
    if (weak.length) return pickRandom(weak);

    return pickRandom(pool);
  }

  function formatSrsBadge(rec) {
    if (!rec) return "Nouvelle";
    var total = (rec.okCount || 0) + (rec.koCount || 0);
    return "Palier " + (rec.level + 1) + " · " + (rec.okCount || 0) + "/" + total + " réussies";
  }

  function renderQuestion(q) {
    if (!q) {
      $("fc-question-text").textContent = "Aucune question disponible.";
      return;
    }

    currentQuestion = q;
    lastUid = q.uid;
    questionCounter++;

    $("fc-counter").textContent = "Question #" + questionCounter;
    $("fc-badge-subject").textContent = q.subjectLabel;
    $("fc-badge-quiz").textContent = q.quizTitle;
    $("fc-badge-srs").textContent = formatSrsBadge(srsData[q.uid]);
    $("fc-question-text").textContent = q.question;
    var imgEl = $("fc-question-image");
    if (imgEl) {
      if (q.image) {
        imgEl.src = q.image;
        imgEl.classList.remove("hidden");
      } else {
        imgEl.classList.add("hidden");
        imgEl.removeAttribute("src");
      }
    }

    renderModeView();
  }

  function renderModeView() {
    var q = currentQuestion;
    if (!q) return;

    if (fcMode === "qcm" && (q.isMultiple || !(q.options && q.options.length >= 2 && typeof q.correct === "number" && q.correct >= 0))) {
      q = pickNextQuestion();
      if (!q) return;
      currentQuestion = q;
      lastUid = q.uid;
      $("fc-badge-subject").textContent = q.subjectLabel;
      $("fc-badge-quiz").textContent = q.quizTitle;
      $("fc-badge-srs").textContent = formatSrsBadge(srsData[q.uid]);
      $("fc-question-text").textContent = q.question;
    }

    if (fcMode === "card") {
      $("fc-flashcard-area").classList.remove("hidden");
      $("fc-qcm-area").classList.add("hidden");
      $("fc-answer-reveal").classList.add("hidden");
      $("btn-reveal-answer").classList.remove("hidden");
      $("btn-reveal-answer").disabled = false;

      $("fc-answer-pill").textContent = q.answerText;
      $("fc-card-explanation").textContent = q.explanation || "Pas d'explication supplémentaire.";

      var nextOk = previewNextOutcome(q.uid, true);
      var nextKo = previewNextOutcome(q.uid, false);
      $("fc-ok-hint").textContent = "Prochaine révision dans " + nextOk.days + " j (J+" + nextOk.days + ")";
      $("fc-ko-hint").textContent = nextKo.level > 0
        ? "Reviendra demain (J+1) · palier " + (nextKo.level + 1) + " conservé"
        : "Reviendra demain (J+1)";
    } else {
      $("fc-flashcard-area").classList.add("hidden");
      $("fc-qcm-area").classList.remove("hidden");
      $("fc-qcm-feedback").classList.add("hidden");
      qcmAnswered = false;

      var optsEl = $("fc-qcm-options");
      optsEl.innerHTML = "";
      q.options.forEach(function (optText, idx) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fc-qcm-opt";
        btn.textContent = optText;
        btn.addEventListener("click", function () {
          handleQcmChoice(idx);
        });
        optsEl.appendChild(btn);
      });
    }
  }

  function revealCardAnswer() {
    if (!currentQuestion) return;
    $("btn-reveal-answer").classList.add("hidden");
    $("fc-answer-reveal").classList.remove("hidden");
  }

  function rateFlashcard(isOk) {
    if (!currentQuestion) return;
    recordAnswer(currentQuestion.uid, isOk);
    updateMemoryStats();
    renderQuestion(pickNextQuestion());
  }

  function handleQcmChoice(chosenIdx) {
    if (qcmAnswered || !currentQuestion) return;
    qcmAnswered = true;
    var q = currentQuestion;
    var isOk = chosenIdx === q.correct;
    var outcome = recordAnswer(q.uid, isOk);
    updateMemoryStats();

    var btns = $("fc-qcm-options").querySelectorAll(".fc-qcm-opt");
    btns.forEach(function (b, idx) {
      b.disabled = true;
      if (idx === q.correct) b.classList.add("is-correct");
      else if (idx === chosenIdx && !isOk) b.classList.add("is-wrong");
    });

    var statusEl = $("fc-qcm-status");
    if (isOk) {
      statusEl.style.color = "var(--success, #10b981)";
      statusEl.textContent = "Juste ! Prochaine révision dans " + outcome.days + " jour" + (outcome.days > 1 ? "s" : "") + " (J+" + outcome.days + ").";
    } else {
      statusEl.style.color = "var(--danger, #ef4444)";
      statusEl.textContent = "À revoir : la question reviendra demain (J+1), sans repartir de zéro.";
    }
    $("fc-qcm-explanation").textContent = q.explanation || "";
    $("fc-qcm-feedback").classList.remove("hidden");
  }

  function setStatus(msg, cls) {
    var el = $("fc-status");
    if (!el) return;
    el.textContent = msg || "";
    el.className = "fc-status" + (cls ? " " + cls : "");
    if (msg) {
      setTimeout(function () {
        if (el.textContent === msg) el.textContent = "";
      }, 3500);
    }
  }

  /* ---------- Menu Mémoire ---------- */
  function closeMemoryMenu() {
    var menu = $("fc-memory-menu");
    var btn = $("btn-memory-toggle");
    if (menu) menu.classList.add("hidden");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function toggleMemoryMenu(e) {
    if (e) e.stopPropagation();
    var menu = $("fc-memory-menu");
    var btn = $("btn-memory-toggle");
    if (!menu || !btn) return;
    var isHidden = menu.classList.toggle("hidden");
    btn.setAttribute("aria-expanded", isHidden ? "false" : "true");
  }

  function exportMemory() {
    var payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), srs: srsData }, null, 2);
    var blob = new Blob([payload], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "flashquestions-memoire-" + todayStr() + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    closeMemoryMenu();
    setStatus("Mémoire exportée en JSON !", "is-ok");
  }

  function importMemory(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var parsed = JSON.parse(String(e.target.result || ""));
        var incoming = (parsed && parsed.srs && typeof parsed.srs === "object") ? parsed.srs : parsed;
        if (!incoming || typeof incoming !== "object") throw new Error("Format invalide.");
        Object.keys(incoming).forEach(function (k) {
          if (incoming[k] && typeof incoming[k] === "object") {
            srsData[k] = incoming[k];
          }
        });
        saveSrs();
        updateMemoryStats();
        closeMemoryMenu();
        setStatus("Mémoire importée avec succès !", "is-ok");
      } catch (err) {
        setStatus("Impossible d'importer ce fichier JSON : " + err.message, "is-error");
      }
    };
    reader.readAsText(file);
  }

  function resetMemory() {
    if (!window.confirm("Supprimer toute ta mémoire FlashQuestions ?")) return;
    srsData = {};
    saveSrs();
    updateMemoryStats();
    closeMemoryMenu();
    setStatus("Mémoire supprimée.", "is-ok");
    if (currentQuestion) {
      $("fc-badge-srs").textContent = formatSrsBadge(null);
      renderModeView();
    }
  }

  /* ---------- Init ---------- */
  function init() {
    loadSrs();

    document.querySelectorAll(".fc-mode-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        fcMode = btn.getAttribute("data-fc-mode") || "card";
        document.querySelectorAll(".fc-mode-tab").forEach(function (b) {
          var active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        renderModeView();
      });
    });

    $("btn-memory-toggle").addEventListener("click", toggleMemoryMenu);
    document.addEventListener("click", function (e) {
      var wrap = document.querySelector(".fc-memory-wrap");
      if (wrap && !wrap.contains(e.target)) closeMemoryMenu();
    });

    $("btn-reveal-answer").addEventListener("click", revealCardAnswer);
    $("btn-rate-ko").addEventListener("click", function () { rateFlashcard(false); });
    $("btn-rate-ok").addEventListener("click", function () { rateFlashcard(true); });
    $("btn-qcm-next").addEventListener("click", function () {
      renderQuestion(pickNextQuestion());
    });

    $("btn-export-srs").addEventListener("click", exportMemory);
    $("input-import-srs").addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      importMemory(file);
      e.target.value = "";
    });
    $("btn-reset-srs").addEventListener("click", resetMemory);

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeMemoryMenu();
      if (fcMode !== "card" || !currentQuestion) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
      var revealHidden = $("fc-answer-reveal").classList.contains("hidden");
      if ((e.code === "Space" || e.key === " ") && revealHidden) {
        e.preventDefault();
        revealCardAnswer();
      } else if (!revealHidden) {
        if (e.key === "1" || e.key === "ArrowLeft") {
          e.preventDefault();
          rateFlashcard(false);
        } else if (e.key === "2" || e.key === "ArrowRight") {
          e.preventDefault();
          rateFlashcard(true);
        }
      }
    });

    loadAllQuestions()
      .then(function () {
        updateMemoryStats();
        renderQuestion(pickNextQuestion());
      })
      .catch(function () {
        $("fc-question-text").textContent = "Impossible de charger les questionnaires.";
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
