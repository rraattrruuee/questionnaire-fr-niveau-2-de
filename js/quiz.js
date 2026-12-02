(function () {
  "use strict";

  /* ---------------------------------------------------------
     State
     --------------------------------------------------------- */
  var currentQuiz = null;
  var categories = [];        // [{ name, questions: [normQ] }]
  var currentCategoryIndex = 0;
  var questionsShuffled = [];
  var currentQuestionIndex = 0;
  var score = 0;
  var answeredCount = 0;
  var userSelection = null;   // { isCorrect } for mcq | string for text
  var quizInProgress = false;
  var subjectName = "";
  var notepadEnabled = false;
  var pendingAdvance = null;
  var advancing = false;

  var DISPLAY_SETTINGS_KEY = "quiz-display-settings";
  var DEFAULT_DISPLAY_SETTINGS = { correctDelay: 1100, wrongDelay: 3200 };

  /* ---------------------------------------------------------
     Gestion du Stockage & Reprise :
     • Progression non terminee : persiste dans localStorage
     • Detail des reponses de la partie : cache non-persistant sessionStorage
     • Nettoyage proactif de tout stockage excessif dans localStorage
     --------------------------------------------------------- */
  var ACTIVE_SESSION_PREFIX = "quiz-active-session-";
  var SESSION_PERFORMED_PREFIX = "quiz-session-performed-";

  // Nettoyage immediat des anciennes cles volumineuses dans localStorage
  (function cleanupExcessiveStorage() {
    try {
      var toRemove = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && (k.startsWith("quiz-persistent-data-") || k.startsWith("quiz-performed-questions-"))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
  })();

  function getActiveSessionKey(qId, catIdx) {
    return ACTIVE_SESSION_PREFIX + (qId || "embed") + "_" + (catIdx != null ? catIdx : 0);
  }

  function getSessionPerformedKey(qId, catIdx) {
    return SESSION_PERFORMED_PREFIX + (qId || "embed") + "_" + (catIdx != null ? catIdx : 0);
  }

  function showOfflineBadge() {
    var b = $("offline-badge");
    if (b) b.classList.remove("hidden");
  }

  /* Sauvegarde de la progression non terminée dans localStorage */
  function saveActiveSession() {
    var qId = getQuizId();
    if (!qId || window.__EMBED_QUIZ__) return;
    if (!questionsShuffled || questionsShuffled.length === 0) return;
    if (currentQuestionIndex >= questionsShuffled.length) {
      clearActiveSession();
      return;
    }
    var session = {
      quizId: qId,
      subjectName: subjectName,
      categoryIndex: currentCategoryIndex,
      categoryName: categories[currentCategoryIndex] ? categories[currentCategoryIndex].name : "",
      currentQuestionIndex: currentQuestionIndex,
      score: score,
      answeredCount: answeredCount,
      questionsShuffled: questionsShuffled,
      updatedAt: Date.now()
    };
    try {
      localStorage.setItem(getActiveSessionKey(qId, currentCategoryIndex), JSON.stringify(session));
    } catch (e) {
      console.warn("Erreur sauvegarde session active:", e);
    }
  }

  function loadActiveSession(qId, catIdx) {
    if (!qId) return null;
    try {
      var raw = localStorage.getItem(getActiveSessionKey(qId, catIdx));
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (
        data &&
        Array.isArray(data.questionsShuffled) &&
        data.questionsShuffled.length > 0 &&
        typeof data.currentQuestionIndex === "number" &&
        data.currentQuestionIndex > 0 &&
        data.currentQuestionIndex < data.questionsShuffled.length
      ) {
        return data;
      }
    } catch (e) {}
    return null;
  }

  function clearActiveSession() {
    var qId = getQuizId();
    if (!qId) return;
    try {
      localStorage.removeItem(getActiveSessionKey(qId, currentCategoryIndex));
    } catch (e) {}
  }

  /* Enregistrement du détail des réponses dans un cache NON-PERSISTANT (sessionStorage) */
  function recordPerformedQuestion(q, userAnswerText, correctAnswerText, isCorrect) {
    var qId = getQuizId();
    if (!qId || window.__EMBED_QUIZ__) return;
    var item = {
      questionNumber: currentQuestionIndex + 1,
      totalQuestions: questionsShuffled.length,
      questionText: q.text,
      questionType: q.type,
      userAnswer: userAnswerText,
      correctAnswer: correctAnswerText,
      isCorrect: isCorrect,
      solution: q.solution || "",
      category: categories[currentCategoryIndex] ? categories[currentCategoryIndex].name : "",
      answeredAt: new Date().toISOString()
    };
    var key = getSessionPerformedKey(qId, currentCategoryIndex);
    try {
      var list = JSON.parse(sessionStorage.getItem(key) || "[]");
      var existing = list.findIndex(function (it) {
        return it.questionNumber === item.questionNumber;
      });
      if (existing >= 0) {
        list[existing] = item;
      } else {
        list.push(item);
      }
      sessionStorage.setItem(key, JSON.stringify(list));
    } catch (e) {
      console.warn("Erreur enregistrement sessionStorage:", e);
    }
  }

  function resetPerformedQuestions() {
    var qId = getQuizId();
    if (!qId) return;
    try {
      sessionStorage.removeItem(getSessionPerformedKey(qId, currentCategoryIndex));
    } catch (e) {}
  }

  function loadDisplaySettings() {
    try {
      var raw = JSON.parse(localStorage.getItem(DISPLAY_SETTINGS_KEY) || "null");
      if (!raw || typeof raw !== "object") return { ...DEFAULT_DISPLAY_SETTINGS };
      var correct = Number(raw.correctDelay);
      var wrong = Number(raw.wrongDelay);
      return {
        correctDelay:
          Number.isFinite(correct) && correct >= 0 && correct <= 15100
            ? correct
            : DEFAULT_DISPLAY_SETTINGS.correctDelay,
        wrongDelay:
          Number.isFinite(wrong) && wrong >= 0 && wrong <= 15100
            ? wrong
            : DEFAULT_DISPLAY_SETTINGS.wrongDelay
      };
    } catch (e) {
      return { ...DEFAULT_DISPLAY_SETTINGS };
    }
  }

  function cancelPendingAdvance() {
    if (pendingAdvance) {
      clearTimeout(pendingAdvance);
      pendingAdvance = null;
    }
  }

  var $ = function (id) { return document.getElementById(id); };

  /* ---------------------------------------------------------
     Data normalisation — supports:
       • Simple:  { q, answers:[...], correct:"..." [, solution] }
       • Rich:    { text, type:"mcq"|"text", options:[...],
                    correct:<index>, accepted:[...], solution, image }
       • Wrapped: { questions:[...] }  or  { categories:[{category,questions}] }
                    or an array of categories / questions
     --------------------------------------------------------- */
  function normalizeQuestions(list, categoryName) {
    if (!Array.isArray(list)) return [];
    return list.map(function (raw) {
      raw = raw || {};

      if (typeof raw.q === "string" && !raw.type) {
        var answers = Array.isArray(raw.answers) ? raw.answers.slice() : [];
        var idx = answers.indexOf(raw.correct);
        return {
          text: raw.q,
          type: "mcq",
          options: answers,
          correctIndex: idx,
          accepted: idx === -1 && raw.correct ? [String(raw.correct)] : [],
          solution: raw.solution || raw.explanation || "",
          image: raw.image || "",
          category: categoryName
        };
      }

      var type = raw.type === "text" ? "text" : "mcq";
      var options = Array.isArray(raw.options)
        ? raw.options.slice()
        : Array.isArray(raw.answers)
          ? raw.answers.slice()
          : [];
      var correctIndices = [];
      if (Array.isArray(raw.correct)) {
        correctIndices = raw.correct
          .filter(function (n) { return typeof n === "number" && Number.isInteger(n); });
      } else if (typeof raw.correct === "number") {
        correctIndices = [raw.correct];
      }
      var isMultiple = raw.type === "multi" || raw.multiple === true || Array.isArray(raw.correct);
      var correctIndex = correctIndices.length ? correctIndices[0] : -1;
      var accepted = Array.isArray(raw.accepted)
        ? raw.accepted.map(String)
        : typeof raw.correct === "string"
          ? [raw.correct]
          : [];

      return {
        text: raw.text || raw.q || "",
        type: type,
        isMultiple: isMultiple && type !== "text",
        options: options,
        correctIndex: correctIndex,
        correctIndices: correctIndices,
        accepted: accepted,
        solution: raw.solution || raw.explanation || "",
        image: raw.image || "",
        category: categoryName
      };
    });
  }

  function normalizeQuiz(data, fallbackName) {
    var cats = [];

    if (data && Array.isArray(data.categories)) {
      data.categories.forEach(function (c) {
        cats.push({
          name: c.category || c.name || fallbackName,
          questions: normalizeQuestions(c.questions, c.category || c.name || fallbackName)
        });
      });
    } else if (
      Array.isArray(data) &&
      data.length > 0 &&
      data[0] &&
      (data[0].category || data[0].name) &&
      Array.isArray(data[0].questions)
    ) {
      data.forEach(function (c) {
        cats.push({
          name: c.category || c.name || fallbackName,
          questions: normalizeQuestions(c.questions, c.category || c.name || fallbackName)
        });
      });
    } else {
      var qs = Array.isArray(data) ? data : (data && data.questions) || [];
      cats.push({ name: fallbackName, questions: normalizeQuestions(qs, fallbackName) });
    }

    return cats.filter(function (c) { return c.questions.length > 0; });
  }

  /* ---------------------------------------------------------
     Helpers
     --------------------------------------------------------- */
  function shuffle(array) {
    for (var i = array.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = array[i];
      array[i] = array[j];
      array[j] = t;
    }
    return array;
  }

  function getQuizIdFromURL() {
    return new URLSearchParams(window.location.search).get("id");
  }

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/,/g, ".");
  }

  /* ---------------------------------------------------------
     Progression globale (localStorage)
     --------------------------------------------------------- */
  var PROGRESS_KEY = "quiz-progress";

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}"); }
    catch (e) { return {}; }
  }

  function getQuizId() {
    if (window.__EMBED_QUIZ__) return null;
    return getQuizIdFromURL();
  }

  function saveProgress(quizId, catIdx, score, total) {
    if (!quizId) return;
    var all = loadProgress();
    if (!all[quizId]) all[quizId] = {};
    var pct = total ? Math.round((score / total) * 100) : 0;
    var prev = all[quizId][catIdx];
    if (!prev || pct > prev.pct) {
      all[quizId][catIdx] = { score: score, total: total, pct: pct };
      try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(all)); } catch (e) {}
    }
  }

  function setBack(handler) {
    $("back-btn").onclick = handler;
  }

  function buildQuestionLocation(q) {
    var parts = [];
    if (subjectName) parts.push(subjectName);
    if (currentQuiz && currentQuiz.title) parts.push(currentQuiz.title);
    if (categories[currentCategoryIndex]) parts.push(categories[currentCategoryIndex].name);
    if (q && q.text) parts.push(q.text);
    return parts.join(" > ");
  }

  function showOnly(id, onShown) {
    if (id !== "quiz-area") cancelPendingAdvance();

    var views = ["category-area", "quiz-area", "results", "resume-area", "offline-error-area"];
    var nextView = $(id);

    // Identifier la vue actuellement active
    var currentView = null;
    views.forEach(function (vId) {
      var el = $(vId);
      if (el && !el.classList.contains("hidden")) {
        currentView = el;
      }
    });

    if (currentView && currentView.id === id) {
      if (typeof onShown === "function") onShown();
      return;
    }

    if (currentView) {
      currentView.classList.remove("view-enter");
      currentView.classList.add("view-exit");

      setTimeout(function () {
        views.forEach(function (x) {
          var el = $(x);
          if (el) {
            el.classList.remove("view-exit", "view-enter");
            el.classList.toggle("hidden", x !== id);
          }
        });

        if (nextView) {
          nextView.classList.remove("hidden");
          void nextView.offsetWidth;
          nextView.classList.add("view-enter");
        }
        if (typeof onShown === "function") onShown();
      }, 140);
    } else {
      views.forEach(function (x) {
        var el = $(x);
        if (el) {
          el.classList.remove("view-exit", "view-enter");
          el.classList.toggle("hidden", x !== id);
        }
      });

      if (nextView) {
        nextView.classList.remove("hidden");
        void nextView.offsetWidth;
        nextView.classList.add("view-enter");
      }
      if (typeof onShown === "function") onShown();
    }
  }

  function goToPortal() {
    if (window.__EMBED_QUIZ__) {
      startQuiz({
        title: window.__EMBED_QUIZ__.title || "Quiz",
        _data: window.__EMBED_QUIZ__
      });
      return;
    }
    window.location.href = "index.html";
  }

  /* ---------------------------------------------------------
     Ecran de choix de categorie
     --------------------------------------------------------- */
  function renderCategoryMenu() {
    showOnly("category-area");
    setBack(goToPortal);
    if (window.__analytics) window.__analytics.setPage("quiz-menu");

    $("category-title").innerHTML =
      'Quiz <span class="couleur-qui-change">' + currentQuiz.title + "</span>";

    var list = $("category-list");
    list.innerHTML = "";

    var quizId = getQuizId();
    var allProgress = loadProgress();
    var quizProgress = quizId && allProgress[quizId] ? allProgress[quizId] : {};

    categories.forEach(function (cat, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "selector-item category-item";
      btn.style.setProperty("--i", idx);

      var prog = quizProgress[idx];
      var progHtml = "";
      if (prog) {
        progHtml =
          '<div class="category-progress">' +
            '<div class="category-progress-fill" style="width:' + prog.pct + '%"></div>' +
          "</div>" +
          '<span class="category-progress-text">' +
            prog.score + " / " + prog.total + " (" + prog.pct + "%)" +
          "</span>";
      }

      btn.innerHTML =
        '<span class="selector-title">' + cat.name + "</span>" +
        '<span class="selector-desc">' + cat.questions.length + " question" +
        (cat.questions.length > 1 ? "s" : "") + "</span>" +
        progHtml;
      btn.onclick = function () {
        if (window.__analytics) {
          window.__analytics.track("quiz_category_click", {
            quiz_id: getQuizIdFromURL(),
            quiz_title: currentQuiz ? currentQuiz.title : "",
            quiz_name: currentQuiz ? currentQuiz.title : "",
            category_index: idx,
            category_name: cat.name,
            questions_count: cat.questions.length
          });
        }
        startCategory(idx);
      };
      list.appendChild(btn);
    });
    var firstCatBtn = list.querySelector("button");
    if (firstCatBtn) {
      setTimeout(function () { firstCatBtn.focus({ preventScroll: true }); }, 100);
    }
  }

  /* ---------------------------------------------------------
     Quiz flow
     --------------------------------------------------------- */
  function applyQuizCss(data) {
    var existing = document.getElementById("quiz-custom-css");
    if (existing) existing.remove();
    if (data && typeof data.css === "string" && data.css.trim()) {
      var style = document.createElement("style");
      style.id = "quiz-custom-css";
      style.textContent = data.css;
      document.head.appendChild(style);
    }
  }

  function updateQuizSeoMeta(quiz, subject) {
    if (!quiz || window.__EMBED_QUIZ__) return;
    var fullTitle = (quiz.title || "Questionnaire") + (subject ? " — " + subject : "") + " | Questionnaires 2nde";
    document.title = fullTitle;
    var desc = (quiz._data && quiz._data.description) || quiz.description || "";
    if (desc) {
      var metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) metaDesc.setAttribute("content", desc);
      var ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) ogDesc.setAttribute("content", desc);
    }
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", fullTitle);
    var qId = getQuizIdFromURL();
    var canonical = document.getElementById("canonical-link");
    if (canonical && qId) {
      canonical.setAttribute("href", "https://rraattrruuee.github.io/questionnaire-fr-niveau-2-de/quiz.html?id=" + encodeURIComponent(qId));
    }
  }

  function startQuiz(quiz, subject) {
    currentQuiz = quiz;
    subjectName = subject || "";
    updateQuizSeoMeta(quiz, subjectName);
    applyQuizCss(quiz._data);
    categories = normalizeQuiz(quiz._data, quiz.title || "Questions");

    if (window.__analytics) {
      window.__analytics.track("quiz_page_view", {
        quiz_id: getQuizIdFromURL(),
        quiz_title: quiz.title,
        categories_count: categories.length,
        total_questions: categories.reduce(function (sum, c) { return sum + c.questions.length; }, 0)
      });
    }

    if (categories.length === 0) {
      if (!window.__EMBED_QUIZ__) window.location.replace("index.html");
      return;
    }

    if (categories.length > 1) {
      renderCategoryMenu();
    } else {
      startCategory(0);
    }
  }

  function setupNotepad(idx) {
    var rawCats = (currentQuiz && currentQuiz._data && currentQuiz._data.categories) || [];
    var rawCat = rawCats[idx] || {};
    notepadEnabled = rawCat.notepad === true;
    var npContainer = $("notepad-container");
    if (npContainer) {
      npContainer.classList.toggle("hidden", !notepadEnabled);
      if (notepadEnabled) {
        var npTa = $("notepad-textarea");
        if (npTa) npTa.value = "";
        var npClear = $("notepad-clear");
        if (npClear) {
          npClear.onclick = function () {
            var ta = $("notepad-textarea");
            if (ta) ta.value = "";
          };
        }
      }
    }
  }

  function setupQuizUI() {
    $("quiz-title").innerHTML =
      'Quiz <span class="couleur-qui-change">' + currentQuiz.title + "</span>";
    $("cat-label").textContent = categories[currentCategoryIndex].name;

    setBack(function () {
      saveActiveSession();
      if (window.__analytics) {
        window.__analytics.track("quiz_menu_back", {
          quiz_id: getQuizIdFromURL(),
          quiz_title: currentQuiz ? currentQuiz.title : "",
          quiz_name: currentQuiz ? currentQuiz.title : "",
          category_name: categories[currentCategoryIndex].name,
          category_index: currentCategoryIndex,
          from: "quiz"
        });
        window.__analytics.setQuizState(null);
      }
      if (categories.length > 1) renderCategoryMenu();
      else goToPortal();
    });

    $("main-btn").onclick = checkAnswerAndProceed;
    $("restart-btn").onclick = function () {
      clearActiveSession();
      resetPerformedQuestions();
      if (window.__analytics) {
        window.__analytics.track("quiz_restart", {
          quiz_id: getQuizIdFromURL(),
          quiz_title: currentQuiz ? currentQuiz.title : "",
          quiz_name: currentQuiz ? currentQuiz.title : "",
          category_name: categories[currentCategoryIndex].name,
          category_index: currentCategoryIndex,
          previous_score: score,
          previous_answered: answeredCount,
          total_questions: questionsShuffled.length
        });
      }
      launchCategory(currentCategoryIndex);
    };
    $("back-btn-results").onclick = function () {
      if (window.__analytics) {
        window.__analytics.track("quiz_portal_back", {
          quiz_id: getQuizIdFromURL(),
          quiz_title: currentQuiz ? currentQuiz.title : "",
          quiz_name: currentQuiz ? currentQuiz.title : "",
          from: "results"
        });
        window.__analytics.setQuizState(null);
      }
      goToPortal();
    };

    var menuBtn = $("menu-btn");
    if (menuBtn) {
      menuBtn.classList.toggle("hidden", categories.length <= 1);
      menuBtn.onclick = function () {
        if (window.__analytics) {
          window.__analytics.track("quiz_menu_back", {
            quiz_id: getQuizIdFromURL(),
            quiz_title: currentQuiz ? currentQuiz.title : "",
            quiz_name: currentQuiz ? currentQuiz.title : "",
            category_name: categories[currentCategoryIndex].name,
            category_index: currentCategoryIndex,
            from: "quiz_menu_btn"
          });
          window.__analytics.setQuizState(null);
        }
        if (categories.length > 1) renderCategoryMenu();
        else goToPortal();
      };
    }
  }

  function startCategory(idx) {
    cancelPendingAdvance();
    currentCategoryIndex = idx;

    // Detection d'une session non terminee pour reprendre
    var saved = loadActiveSession(getQuizId(), idx);
    if (saved) {
      showResumePrompt(saved);
      return;
    }

    launchCategory(idx);
  }

  function showResumePrompt(saved) {
    showOnly("resume-area");
    setBack(function () {
      if (categories.length > 1) renderCategoryMenu();
      else goToPortal();
    });

    var desc = $("resume-description");
    if (desc) {
      desc.innerHTML =
        "Partie interrompue à la <strong>Question " +
        (saved.currentQuestionIndex + 1) +
        " sur " +
        saved.questionsShuffled.length +
        "</strong>.<br>" +
        "Score actuel : <strong>" +
        saved.score +
        " / " +
        saved.answeredCount +
        "</strong>.";
    }

    $("resume-continue-btn").onclick = function () {
      questionsShuffled = saved.questionsShuffled;
      currentQuestionIndex = saved.currentQuestionIndex;
      score = saved.score;
      answeredCount = saved.answeredCount;
      setupNotepad(currentCategoryIndex);
      setupQuizUI();
      showOnly("quiz-area");
      updateProgress();
      renderQuestion();
    };

    $("resume-restart-btn").onclick = function () {
      clearActiveSession();
      resetPerformedQuestions();
      launchCategory(currentCategoryIndex);
    };
  }

  function launchCategory(idx) {
    questionsShuffled = shuffle(categories[idx].questions.slice());
    currentQuestionIndex = 0;
    score = 0;
    answeredCount = 0;
    resetPerformedQuestions();
    setupNotepad(idx);
    setupQuizUI();

    if (window.__analytics) {
      window.__analytics.track("quiz_category_start", {
        quiz_id: getQuizIdFromURL(),
        quiz_title: currentQuiz ? currentQuiz.title : "",
        quiz_name: currentQuiz ? currentQuiz.title : "",
        category_index: idx,
        category_name: categories[idx].name,
        questions_count: questionsShuffled.length
      });
      window.__analytics.setQuizState({
        inProgress: true,
        quizId: getQuizIdFromURL(),
        quizTitle: currentQuiz ? currentQuiz.title : "",
        categoryName: categories[idx].name,
        categoryIndex: idx,
        questionIndex: 0,
        questionType: "",
        score: 0,
        answeredCount: 0,
        totalQuestions: questionsShuffled.length
      });
    }

    showOnly("quiz-area");
    updateProgress();
    renderQuestion();
  }

  function updateProgress() {
    var total = questionsShuffled.length;
    var pct = total ? Math.round((answeredCount / total) * 100) : 0;
    $("progress-fill").style.width = pct + "%";

    var counterEl = $("counter-label");
    if (counterEl) {
      counterEl.textContent =
        "Question " + Math.min(currentQuestionIndex + 1, total) + " / " + total;
      counterEl.classList.remove("pop");
      void counterEl.offsetWidth;
      counterEl.classList.add("pop");
    }
  }

  function renderQuestion() {
    if (currentQuestionIndex >= questionsShuffled.length) {
      showResults();
      return;
    }
    if (window.__analytics) window.__analytics.setPage("quiz-question");

    var q = questionsShuffled[currentQuestionIndex];
    var block = $("question-block");
    var card = $("current-question-card");

    var feedback = $("feedback-area");
    feedback.classList.add("hidden");
    feedback.classList.remove("feedback-correct", "feedback-incorrect");
    feedback.innerHTML = "";

    userSelection = null;
    quizInProgress = true;

    if (notepadEnabled) {
      var npTa = $("notepad-textarea");
      if (npTa) npTa.value = "";
    }

    var btn = $("main-btn");
    btn.textContent = "Valider la Réponse";
    btn.disabled = true;
    btn.onclick = checkAnswerAndProceed;

    var html = '<p class="question-text">' + q.text + "</p>";

    if (q.image) {
      html += '<div class="image-area"><img src="' + q.image + '" alt="Illustration" loading="lazy"></div>';
    }

    if (q.type === "text") {
      html +=
        '<div class="input-area"><input type="text" id="text-answer" class="text-answer" ' +
        'placeholder="Ta réponse..." autocomplete="off" spellcheck="false"></div>';
    } else {
      if (q.isMultiple) {
        html += '<p id="multi-choice-hint" class="multi-choice-hint">Question à choix multiples — sélectionnez au moins 2 réponses</p>';
      }
      html += '<div id="options-container" class="options-container"></div>';
    }

    card.innerHTML = html;

    if (q.type === "text") {
      var input = $("text-answer");
      input.addEventListener("input", function () {
        btn.disabled = input.value.trim() === "";
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !btn.disabled) {
          e.preventDefault();
          checkAnswerAndProceed();
        }
      });
      setTimeout(function () { input.focus(); }, 120);
    } else {
      var optionsContainer = card.querySelector("#options-container");
      var correctSet = q.correctIndices && q.correctIndices.length ? q.correctIndices : [q.correctIndex];
      var opts = q.options.map(function (text, i) {
        return { text: text, isCorrect: correctSet.indexOf(i) !== -1 };
      });
      opts = shuffle(opts);
      opts.forEach(function (opt, i) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "answer-btn";
        button.style.setProperty("--i", i);
        button.innerHTML = opt.text;
        button.dataset.correct = opt.isCorrect ? "1" : "0";
        button.onclick = function () { selectAnswer(button, q.isMultiple); };
        optionsContainer.appendChild(button);
      });
      var firstOptBtn = optionsContainer.querySelector(".answer-btn");
      if (firstOptBtn) {
        setTimeout(function () { firstOptBtn.focus({ preventScroll: true }); }, 120);
      }
    }

    // Declenchement fiable de l'animation d'entree scale
    block.classList.remove("anim-scale-out", "anim-scale-in", "is-correct", "is-wrong");
    void block.offsetWidth; // Forcer reflow
    block.classList.add("anim-scale-in");

    updateProgress();
    saveActiveSession();

    if (window.__analytics) {
      var qloc = buildQuestionLocation(q);
      window.__analytics.track("quiz_question_view", {
        quiz_id: getQuizIdFromURL(),
        quiz_title: currentQuiz ? currentQuiz.title : "",
        quiz_name: currentQuiz ? currentQuiz.title : "",
        subject_name: subjectName,
        category_name: categories[currentCategoryIndex].name,
        category_index: currentCategoryIndex,
        question_index: currentQuestionIndex,
        question_type: q.type,
        question_location: qloc,
        total_questions: questionsShuffled.length
      });
      window.__analytics.setQuizState({
        inProgress: true,
        quizId: getQuizIdFromURL(),
        quizTitle: currentQuiz ? currentQuiz.title : "",
        subjectName: subjectName,
        categoryName: categories[currentCategoryIndex].name,
        categoryIndex: currentCategoryIndex,
        questionIndex: currentQuestionIndex,
        questionType: q.type,
        questionLocation: qloc,
        score: score,
        answeredCount: answeredCount,
        totalQuestions: questionsShuffled.length
      });
    }
  }

  function selectAnswer(clickedButton, isMultiple) {
    if (!quizInProgress) return;
    var card = $("current-question-card");
    var optionsContainer = card ? card.querySelector("#options-container") : $("options-container");
    if (!optionsContainer) return;

    if (isMultiple) {
      clickedButton.classList.toggle("selected");
      var selectedBtns = optionsContainer.querySelectorAll(".answer-btn.selected");
      var hint = $("multi-choice-hint");
      if (selectedBtns.length < 2) {
        if (hint) {
          hint.classList.remove("ready-multi", "anim-multi-ready");
          if (selectedBtns.length === 1) {
            userSelection = { isCorrect: false, needsMore: true };
            $("main-btn").disabled = false;
            hint.textContent = "Question à choix multiples : sélectionnez encore au moins 1 autre réponse (minimum 2)";
            hint.classList.add("needs-more");
            hint.classList.remove("anim-multi-pulse");
            void hint.offsetWidth;
            hint.classList.add("anim-multi-pulse");
          } else {
            userSelection = null;
            $("main-btn").disabled = true;
            hint.textContent = "Question à choix multiples — sélectionnez au moins 2 réponses";
            hint.classList.remove("needs-more", "anim-multi-pulse");
          }
        }
        return;
      }
      if (hint) {
        var wasReady = hint.classList.contains("ready-multi");
        hint.textContent = "Question à choix multiples (" + selectedBtns.length + " choix sélectionnés)";
        hint.classList.remove("needs-more", "anim-multi-pulse");
        hint.classList.add("ready-multi");
        if (!wasReady) {
          hint.classList.remove("anim-multi-ready");
          void hint.offsetWidth;
          hint.classList.add("anim-multi-ready");
        }
      }
      var allButtons = optionsContainer.querySelectorAll(".answer-btn");
      var allCorrect = true;
      allButtons.forEach(function (b) {
        var shouldBe = b.dataset.correct === "1";
        var isSel = b.classList.contains("selected");
        if (shouldBe !== isSel) allCorrect = false;
      });
      userSelection = { isCorrect: allCorrect };
      $("main-btn").disabled = false;
    } else {
      optionsContainer.querySelectorAll(".answer-btn").forEach(function (b) {
        b.classList.remove("selected");
      });
      clickedButton.classList.add("selected");
      userSelection = { isCorrect: clickedButton.dataset.correct === "1" };
      $("main-btn").disabled = false;
    }
  }

  function checkAnswerAndProceed() {
    if (!quizInProgress) return;
    var q = questionsShuffled[currentQuestionIndex];
    var isCorrect = false;
    var correctAnswerHTML = "";
    var userAnswerText = "";

    if (q.type === "text") {
      var input = $("text-answer");
      if (!input || !input.value.trim()) return;
      userAnswerText = input.value.trim();
      var value = normalizeText(userAnswerText);
      isCorrect = q.accepted.some(function (a) {
        return normalizeText(a) === value;
      });
      if (!isCorrect && q.accepted.length) correctAnswerHTML = q.accepted[0];
      else if (isCorrect) correctAnswerHTML = userAnswerText;
      if (input) {
        input.classList.add(isCorrect ? "correct" : "incorrect");
        input.disabled = true;
      }
    } else {
      if (!userSelection) return;
      var card = $("current-question-card");
      var optionsContainer = card ? card.querySelector("#options-container") : $("options-container");
      var selectedBtnsNow = optionsContainer ? optionsContainer.querySelectorAll(".answer-btn.selected") : [];
      if (q.isMultiple && selectedBtnsNow.length < 2) {
        var hint = $("multi-choice-hint");
        if (hint) {
          hint.textContent = "Question à choix multiples : sélectionnez encore au moins 1 autre réponse (minimum 2)";
          hint.classList.add("needs-more");
          hint.classList.remove("ready-multi", "anim-multi-ready", "anim-multi-pulse");
          void hint.offsetWidth;
          hint.classList.add("anim-multi-pulse");
        }
        return;
      }
      var selectedParts = [];
      var correctParts = [];
      var computedAllCorrect = true;
      if (optionsContainer) {
        optionsContainer.querySelectorAll(".answer-btn").forEach(function (b) {
          var correct = b.dataset.correct === "1";
          var wasSelected = b.classList.contains("selected");
          if (correct !== wasSelected) computedAllCorrect = false;
          if (wasSelected) selectedParts.push(b.innerHTML);
          b.classList.remove("selected");
          if (correct) {
            if (q.isMultiple && !wasSelected) {
              b.classList.add("correct-missed");
            } else {
              b.classList.add("correct");
            }
            correctParts.push(b.innerHTML);
          } else if (wasSelected) {
            b.classList.add("incorrect");
          } else {
            b.classList.add("answer-neutral-done");
          }
        });
      }
      isCorrect = q.isMultiple ? computedAllCorrect : userSelection.isCorrect;
      userAnswerText = selectedParts.join(" ; ");
      correctAnswerHTML = correctParts.join(" ; ");
    }

    quizInProgress = false;
    $("main-btn").disabled = true;
    answeredCount++;
    if (isCorrect) score++;
    updateProgress();

    // Enregistrer le detail dans le cache NON PERSISTANT (sessionStorage)
    recordPerformedQuestion(q, userAnswerText, correctAnswerHTML, isCorrect);
    // Sauvegarder la session active dans localStorage
    saveActiveSession();

    if (window.__analytics) {
      var qloc2 = buildQuestionLocation(q);
      window.__analytics.track("quiz_question_answer", {
        quiz_id: getQuizIdFromURL(),
        quiz_title: currentQuiz ? currentQuiz.title : "",
        quiz_name: currentQuiz ? currentQuiz.title : "",
        subject_name: subjectName,
        category_name: categories[currentCategoryIndex].name,
        category_index: currentCategoryIndex,
        question_index: currentQuestionIndex,
        question_type: q.type,
        question_location: qloc2,
        is_correct: isCorrect,
        score: score,
        answered_count: answeredCount,
        total_questions: questionsShuffled.length
      });
      window.__analytics.setQuizState({
        inProgress: true,
        quizId: getQuizIdFromURL(),
        quizTitle: currentQuiz ? currentQuiz.title : "",
        subjectName: subjectName,
        categoryName: categories[currentCategoryIndex].name,
        categoryIndex: currentCategoryIndex,
        questionIndex: currentQuestionIndex,
        questionType: q.type,
        questionLocation: qloc2,
        score: score,
        answeredCount: answeredCount,
        totalQuestions: questionsShuffled.length
      });
    }

    var feedback = $("feedback-area");
    var block = $("question-block");
    feedback.classList.remove("hidden");

    var solutionHTML = q.solution
      ? '<div class="solution">' + q.solution + "</div>"
      : "";

    if (isCorrect) {
      feedback.innerHTML = '<div class="feedback-title"><img src="assets/papicons/check.svg" class="papicon" alt="" /> Bravo !</div>' + solutionHTML;
      feedback.classList.add("feedback-correct");
      block.classList.add("is-correct");
    } else {
      var correction = q.type === "text" && correctAnswerHTML
        ? "Réponse attendue : " + correctAnswerHTML
        : q.type === "mcq" && correctAnswerHTML
          ? (q.isMultiple ? "Bonnes réponses attendues : " : "Bonne réponse : ") + correctAnswerHTML
          : "";
      feedback.innerHTML =
        '<div class="feedback-title"><img src="assets/papicons/cross.svg" class="papicon" alt="" /> Faux.</div>' +
        (correction ? '<div class="feedback-answer">' + correction + "</div>" : "") +
        solutionHTML;
      feedback.classList.add("feedback-incorrect");
      block.classList.add("is-wrong");
    }

    var settings = loadDisplaySettings();
    var readingDelay = isCorrect ? settings.correctDelay : settings.wrongDelay;
    var nextBtn = $("main-btn");
    nextBtn.textContent = "Question Suivante";
    nextBtn.disabled = false;
    nextBtn.onclick = function () {
      cancelPendingAdvance();
      exitAndAdvance();
    };
    setTimeout(function () { nextBtn.focus({ preventScroll: true }); }, 80);

    if (readingDelay > 0 && readingDelay < 15100) {
      pendingAdvance = setTimeout(function () {
        pendingAdvance = null;
        exitAndAdvance();
      }, readingDelay);
    }
  }

  /* Animation fluide et fiable de passage a la question suivante (< 1.5s) */
  function exitAndAdvance() {
    if (advancing) return;
    advancing = true;
    cancelPendingAdvance();

    var nextBtn = $("main-btn");
    if (nextBtn) nextBtn.disabled = true;

    var block = $("question-block");
    block.classList.remove("anim-scale-in", "is-correct", "is-wrong");
    void block.offsetWidth;
    block.classList.add("anim-scale-out");

    setTimeout(function () {
      block.classList.remove("anim-scale-out");
      currentQuestionIndex++;
      saveActiveSession();
      advancing = false;

      if (currentQuestionIndex >= questionsShuffled.length) {
        showResults();
      } else {
        renderQuestion();
        var qArea = $("quiz-area");
        if (qArea && typeof qArea.scrollIntoView === "function") {
          qArea.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    }, 200);
  }

  function renderPerformedQuestionsSummary() {
    var summaryBox = $("performed-summary-box");
    var listEl = $("performed-list");
    var toggleBtn = $("toggle-performed-btn");
    if (!summaryBox || !listEl || !toggleBtn) return;

    var qId = getQuizId();
    var performedList = [];
    try {
      performedList = JSON.parse(
        sessionStorage.getItem(getSessionPerformedKey(qId, currentCategoryIndex)) || "[]"
      );
    } catch (e) {}

    if (!Array.isArray(performedList) || performedList.length === 0) {
      summaryBox.classList.add("hidden");
      return;
    }

    summaryBox.classList.remove("hidden");
    listEl.innerHTML = "";

    performedList.forEach(function (item, idx) {
      var card = document.createElement("div");
      card.className = "performed-card " + (item.isCorrect ? "correct" : "incorrect");
      card.style.animationDelay = Math.min(idx * 0.035, 0.45) + "s";

      var statusBadge = item.isCorrect
        ? '<span class="badge-status is-correct"><img src="assets/papicons/check.svg" class="papicon" alt="" /> Bonne réponse</span>'
        : '<span class="badge-status is-incorrect"><img src="assets/papicons/cross.svg" class="papicon" alt="" /> Mauvaise réponse</span>';
      var userAns = item.userAnswer ? item.userAnswer : "(Aucune réponse)";
      var expectedAns = item.correctAnswer ? item.correctAnswer : "";

      var answersHtml = "";
      if (item.isCorrect) {
        answersHtml =
          '<div class="performed-ans-row is-user-correct">' +
            '<span class="ans-label">Votre réponse :</span>' +
            '<div class="ans-pill is-correct">' +
              '<img src="assets/papicons/check.svg" class="papicon" alt="" />' +
              '<span class="ans-text">' + userAns + '</span>' +
            '</div>' +
          '</div>';
      } else {
        answersHtml =
          '<div class="performed-ans-row is-user-wrong">' +
            '<span class="ans-label">Votre réponse :</span>' +
            '<div class="ans-pill is-wrong">' +
              '<img src="assets/papicons/cross.svg" class="papicon" alt="" />' +
              '<span class="ans-text">' + userAns + '</span>' +
            '</div>' +
          '</div>';

        if (expectedAns) {
          answersHtml +=
            '<div class="performed-ans-row is-expected">' +
              '<span class="ans-label">Bonne réponse :</span>' +
              '<div class="ans-pill is-correct">' +
                '<img src="assets/papicons/check.svg" class="papicon" alt="" />' +
                '<span class="ans-text">' + expectedAns + '</span>' +
              '</div>' +
            '</div>';
        }
      }

      var solutionHtml = "";
      if (item.solution) {
        solutionHtml =
          '<div class="performed-solution">' +
            '<div class="performed-solution-title">' +
              '<img src="assets/papicons/info.svg" class="papicon" alt="" />' +
              '<span>Explication</span>' +
            '</div>' +
            '<div class="performed-solution-body">' + item.solution + '</div>' +
          '</div>';
      }

      var html =
        '<div class="performed-card-header">' +
          '<span class="performed-card-num">Question ' + item.questionNumber + '</span>' +
          statusBadge +
        '</div>' +
        '<div class="performed-q-text">' + item.questionText + '</div>' +
        '<div class="performed-answers-area">' + answersHtml + '</div>' +
        solutionHtml;

      card.innerHTML = html;
      listEl.appendChild(card);
    });

    toggleBtn.onclick = function () {
      var isHidden = listEl.classList.toggle("hidden");
      var isOpen = !isHidden;
      toggleBtn.classList.toggle("is-open", isOpen);
      toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      var textEl = toggleBtn.querySelector(".performed-btn-text");
      if (textEl) {
        textEl.textContent = isOpen
          ? "Masquer les questions de cette partie"
          : "Voir les questions de cette partie";
      }
      toggleBtn.classList.remove("is-clicked");
      void toggleBtn.offsetWidth;
      toggleBtn.classList.add("is-clicked");
    };
  }

  function showResults() {
    showOnly("results");
    setBack(goToPortal);
    if (window.__analytics) window.__analytics.setPage("quiz-results");

    var total = questionsShuffled.length;
    var percentage = total ? Math.round((score / total) * 100) : 0;

    // La session active est terminee, on la supprime de localStorage
    clearActiveSession();

    if (window.__analytics) {
      window.__analytics.track("quiz_complete", {
        quiz_id: getQuizIdFromURL(),
        quiz_title: currentQuiz ? currentQuiz.title : "",
        quiz_name: currentQuiz ? currentQuiz.title : "",
        category_name: categories[currentCategoryIndex].name,
        category_index: currentCategoryIndex,
        score: score,
        total: total,
        percentage: percentage,
        questions_count: questionsShuffled.length
      });
      window.__analytics.setQuizState(null);
    }

    var quizId = getQuizId();
    if (quizId && categories.length > 1) {
      saveProgress(quizId, currentCategoryIndex, score, total);
    }

    var menuBtn = $("menu-btn");
    if (menuBtn) {
      menuBtn.classList.toggle("hidden", categories.length <= 1);
      menuBtn.onclick = function () {
        if (window.__analytics) {
          window.__analytics.track("quiz_menu_back", {
            quiz_id: getQuizIdFromURL(),
            quiz_title: currentQuiz ? currentQuiz.title : "",
            quiz_name: currentQuiz ? currentQuiz.title : "",
            category_name: categories[currentCategoryIndex].name,
            category_index: currentCategoryIndex,
            from: "results_menu_btn"
          });
          window.__analytics.setQuizState(null);
        }
        if (categories.length > 1) renderCategoryMenu();
        else goToPortal();
      };
    }

    $("score-display").textContent =
      "Votre score : " + score + " / " + total + " (" + percentage + "%)";

    var resultsDiv = $("results");
    resultsDiv.classList.remove("high-score-glow");

    var msg;
    if (percentage === 100) {
      msg = "Félicitations ! Maîtrise parfaite.";
      resultsDiv.classList.add("high-score-glow");
    } else if (percentage >= 80) {
      msg = "Excellent travail ! Très bonne compréhension des notions.";
      resultsDiv.classList.add("high-score-glow");
    } else if (percentage >= 60) {
      msg = "Bon effort ! Revoyez les thèmes où vous avez eu le plus d'erreurs.";
    } else {
      msg = "N'abandonnez pas. Reprenez les sections difficiles pour consolider les bases.";
    }
    $("feedback-message").textContent = msg;

    // Detail des questions effectuees issu de sessionStorage
    renderPerformedQuestionsSummary();

    var actionBtns = resultsDiv.querySelectorAll(".results-actions button:not(.hidden)");
    actionBtns.forEach(function (btn, i) {
      btn.style.setProperty("--i", i);
    });

    resultsDiv.classList.remove("entering");
    void resultsDiv.offsetWidth;
    resultsDiv.classList.add("entering");
    setTimeout(function () {
      resultsDiv.scrollIntoView({ behavior: "smooth", block: "center" });
      var restartBtn = $("restart-btn");
      if (restartBtn) restartBtn.focus({ preventScroll: true });
    }, 100);
  }

  /* ---------------------------------------------------------
     Init & Offline Fallback (via Service Worker / Network)
     --------------------------------------------------------- */
  window.QUIZ_CORE = {
    normalizeQuiz: normalizeQuiz,
    normalizeQuestions: normalizeQuestions,
    normalizeText: normalizeText,
    shuffle: shuffle
  };

  if (window.__QUIZ_NO_AUTOINIT__) return;

  function showOfflineError() {
    showOnly("offline-error-area");
    setBack(goToPortal);
    var backBtn = $("offline-back-btn");
    if (backBtn) backBtn.onclick = goToPortal;
  }

  function init() {
    window.addEventListener("beforeunload", saveActiveSession);
    window.addEventListener("pagehide", saveActiveSession);

    if (window.__EMBED_QUIZ__) {
      startQuiz({
        title: window.__EMBED_QUIZ__.title || "Quiz",
        _data: window.__EMBED_QUIZ__
      });
      return;
    }

    var quizId = getQuizIdFromURL();
    if (!quizId) {
      window.location.replace("index.html");
      return;
    }

    function processConfig(config) {
      var quiz = (config.quizzes || []).find(function (q) {
        return q.id === quizId;
      });

      if (!quiz) {
        window.location.replace("index.html");
        return;
      }

      var subjectObj = (config.subjects || []).find(function (s) {
        return s.id === quiz.subject;
      });

      fetch(quiz.file)
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (data) {
          quiz._data = data;
          startQuiz(quiz, subjectObj ? subjectObj.name : "");
        })
        .catch(function (err) {
          console.warn("Échec chargement quiz:", err);
          showOfflineError();
        });
    }

    fetch("data/config.json")
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (config) {
        processConfig(config);
      })
      .catch(function (err) {
        console.warn("Échec chargement config:", err);
        showOfflineError();
      });
  }

  init();
})();
