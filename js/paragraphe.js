(function () {
  "use strict";

  var STORAGE_KEY = "pa_draft_v1";
  var lastTranscribedText = "";

  function $(id) {
    return document.getElementById(id);
  }

  var STEP_FIELD_IDS = [
    "step-sujet",
    "step-these"
  ];

  var DEMO_DATA = {
    texte_transcrit:
      "Depuis toujours, la poésie permet d'exprimer des sentiments profonds mais elle sert aussi a dénoncer les injustices. En effet, le poète utilise des images fortes pour toucher le lecteur. Ainsi, Victor Hugo dans Les Contemplations parle de son deuil pour émouvoir tout le monde. De plus, les poèmes peuvent résister contre une dictature comme Paul Éluard qui a écrit Liberté pendant la guerre. Ainsi, la poésie est utile pour les émotions et pour la société.",
    note_globale: 74,
    appreciation_generale:
      "Bon paragraphe argumenté : la structure en deux arguments appuyés sur des exemples précis est bien respectée. Il reste quelques maladresses d'expression à reformuler, deux erreurs de syntaxe/construction et une faute d'orthographe grammaticale.",
    criteres: [
      {
        nom: "Compréhension du sujet & Problématique",
        note: 13,
        bareme: 15,
        commentaire: "Sujet bien compris, thèse claire dès l'ouverture."
      },
      {
        nom: "Structure du paragraphe argumenté",
        note: 17,
        bareme: 20,
        commentaire: "Connecteurs logiques bien placés (En effet, Ainsi, De plus) et bilan final présent."
      },
      {
        nom: "Qualité de l'argumentation & Exemples",
        note: 22,
        bareme: 30,
        commentaire: "Exemples pertinents (Hugo, Éluard), mais l'analyse des textes pourrait être un peu plus développée."
      },
      {
        nom: "Qualité de la langue & Style",
        note: 12,
        bareme: 20,
        commentaire: "Quelques tournures un peu orales (« tout le monde », « est utile ») à enrichir."
      },
      {
        nom: "Orthographe, Grammaire & Ponctuation",
        note: 10,
        bareme: 15,
        commentaire: "Attention à l'homophone « a / à » et aux prépositions après le verbe « résister »."
      }
    ],
    points_forts: [
      "Progression logique claire avec des connecteurs adaptés.",
      "Deux références littéraires pertinentes et bien situées."
    ],
    axes_amelioration: [
      "Remplacer les tournures familères ou vagues par un vocabulaire plus littéraire.",
      "Relire attentivement les homophones grammaticaux (a/à)."
    ],
    annotations: [
      {
        type: "conseil",
        cible: "Depuis toujours, la poésie permet d'exprimer des sentiments profonds",
        correction: "Depuis l'Antiquité, la poésie lyrique permet d'exprimer des sentiments intimes tels que l'amour, la mélancolie ou le deuil",
        explication: "Conseil : précise le registre (« poésie lyrique ») et donne 2 exemples de sentiments pour ancrer ton introduction dès la première phrase."
      },
      {
        type: "orthographe",
        cible: "sert aussi a dénoncer",
        correction: "sert aussi à dénoncer",
        explication: "Il s'agit de la préposition « à » (avec accent grave) et non du verbe « avoir » (on ne peut pas dire « sert aussi avait dénoncer »)."
      },
      {
        type: "conseil",
        cible: "En effet, le poète utilise des images fortes pour toucher le lecteur.",
        correction: "En effet, le poète mobilise des figures de style (métaphores, comparaisons) et la musicalité des vers pour émouvoir le lecteur.",
        explication: "Conseil : nomme les procédés littéraires précis (« figures de style », « métaphores », « musicalité ») au lieu de « images fortes » — c'est très valorisé en Seconde !"
      },
      {
        type: "reformulation",
        cible: "parle de son deuil pour émouvoir tout le monde.",
        correction: "évoque son deuil intime afin de susciter une émotion universelle chez le lecteur.",
        explication: "Style plus soutenu et précis que « parle de » et « tout le monde »."
      },
      {
        type: "erreur",
        cible: "résister contre une dictature comme Paul Éluard qui a écrit Liberté",
        correction: "résister à l'oppression, comme l'illustre Paul Éluard dans son poème « Liberté » (1942)",
        explication: "On dit « résister à » quelque chose (et non « résister contre »), et la comparaison avec l'auteur doit être introduite rigoureusement."
      },
      {
        type: "reformulation",
        cible: "la poésie est utile pour les émotions et pour la société.",
        correction: "la poésie parvient ainsi à unir l'expression lyrique intime et l'engagement citoyen.",
        explication: "Conclusion plus synthétique et élégante qui évite la répétition de « pour »."
      }
    ]
  };

  /* ---------- Persistance ---------- */
  function saveDraft() {
    try {
      var data = { essay: $("essay-editor").value, steps: {} };
      STEP_FIELD_IDS.forEach(function (id) {
        var el = $(id);
        if (el) data.steps[id] = el.value;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && typeof data === "object") {
        if (typeof data.essay === "string" && $("essay-editor")) {
          $("essay-editor").value = data.essay;
        }
        if (data.steps && typeof data.steps === "object") {
          STEP_FIELD_IDS.forEach(function (id) {
            var el = $(id);
            if (el && typeof data.steps[id] === "string") {
              el.value = data.steps[id];
            }
          });
        }
      }
    } catch (e) {}
  }

  /* ---------- Éditeur & Statistiques ---------- */
  function updateStats() {
    var text = ($("essay-editor").value || "").trim();
    var words = text ? text.split(/\s+/).length : 0;
    var sentences = text ? text.split(/[.!?]+/).filter(function (s) { return s.trim().length > 0; }).length : 0;
    var chars = ($("essay-editor").value || "").length;
    $("essay-stats").textContent =
      words + (words > 1 ? " mots" : " mot") + " · " +
      sentences + (sentences > 1 ? " phrases" : " phrase") + " · " +
      chars + (chars > 1 ? " caractères" : " caractère");
  }

  function switchWriteMode(mode) {
    var isWrite = mode === "write";
    $("tab-mode-write").classList.toggle("active", isWrite);
    $("tab-mode-write").setAttribute("aria-selected", isWrite ? "true" : "false");
    $("tab-mode-ocr").classList.toggle("active", !isWrite);
    $("tab-mode-ocr").setAttribute("aria-selected", !isWrite ? "true" : "false");
    $("panel-write").classList.toggle("hidden", !isWrite);
    $("panel-ocr").classList.toggle("hidden", isWrite);
  }

  /* ---------- Génération du prompt (/100) ---------- */
  function setStatus(el, msg, cls) {
    if (!el) return;
    el.textContent = msg || "";
    el.className = "pa-status" + (cls ? " " + cls : "");
  }

  function buildSubjectOcrPrompt() {
    return [
      "Tu es un assistant de transcription OCR haute précision pour des sujets et consignes scolaires en français.",
      "",
      "MISSION :",
      "1. Lis attentivement l'image jointe (énoncé du sujet, consigne, ou question posée).",
      "2. Transcris fidèlement tout le texte du sujet mot pour mot sans rien résumer ni modifier.",
      "3. Ne rédige pas de réponse et ne fais aucun commentaire.",
      "",
      "FORMAT DE RÉPONSE OBLIGATOIRE :",
      "Réponds UNIQUEMENT avec un objet JSON valide (aucun texte avant ou après) :",
      "{",
      '  "sujet_transcrit": "transcription exacte du sujet et de la consigne"',
      "}"
    ].join("\n");
  }

  function buildOcrOnlyPrompt() {
    return [
      "Tu es un assistant de transcription OCR haute précision pour des copies d'élèves en français.",
      "",
      "MISSION :",
      "1. Lis attentivement l'image jointe (texte manuscrit ou imprimé).",
      "2. Transcris fidèlement le texte mot pour mot, en conservant EXACTEMENT l'orthographe, la ponctuation, les majuscules et les éventuelles fautes de l'élève (NE CORRIGE RIEN).",
      "3. Ne fais aucune correction, aucun commentaire et aucune note pour l'instant.",
      "",
      "FORMAT DE RÉPONSE OBLIGATOIRE :",
      "Réponds UNIQUEMENT avec un objet JSON valide (aucun texte avant ou après) :",
      "{",
      '  "texte_transcrit": "transcription exacte mot pour mot du texte sur l\'image"',
      "}"
    ].join("\n");
  }

  function buildCorrectionPrompt() {
    var sujet = ($("step-sujet").value || "").trim();
    var these = ($("step-these").value || "").trim();
    var essay = ($("essay-editor").value || "").trim();

    if (!essay) {
      setStatus($("prompt-status"), "Écris d'abord ton paragraphe (ou importe ta transcription OCR dans l'éditeur).", "is-error");
      return "";
    }

    var lines = [];
    lines.push("Tu es un professeur de français bienveillant et encourageant pour des élèves de Seconde (15-16 ans, lycée français).");
    lines.push("");
    lines.push("MISSION : Évalue et corrige le paragraphe argumenté de l'élève ci-dessous selon le barème sur 100 points adapté au niveau Seconde.");

    if (sujet || these) {
      lines.push("");
      lines.push("CONTEXTE DU TRAVAIL :");
      if (sujet) lines.push("- Sujet / Consigne : " + sujet);
      if (these) lines.push("- Thème : " + these);
    }

    lines.push("");
    lines.push("TEXTE DE L'ÉLÈVE À CORRIGER :");
    lines.push('"""');
    lines.push(essay);
    lines.push('"""');

    lines.push("");
    lines.push("CONSIGNES DE NOTATION BIENVEILLANTE ET DE CORRECTION TRÈS DÉTAILLÉE (NIVEAU SECONDE) :");
    lines.push("- Adapte tes attentes à un élève de Seconde en apprentissage de l'argumentation (ne note pas comme en Terminale ou en classe préparatoire).");
    lines.push("- Valorise d'abord la compréhension du sujet, les idées, l'effort d'organisation et la présence d'exemples, même s'ils restent simples.");
    lines.push("- Ne pénalise pas excessivement les fautes isolées d'orthographe ou les maladresses de style : un paragraphe sérieux avec une structure claire et des exemples pertinents mérite entre 68 et 82/100 ; une bonne copie de Seconde obtient 82 à 94/100.");
    lines.push("- SOIS TRÈS GÉNÉREUX EN COMMENTAIRES ET EXPLICATIONS : chaque critère, chaque point fort, chaque axe d'amélioration et chaque annotation doit contenir de vrais commentaires pédagogiques détaillés (2 à 3 phrases minimum), en citant des éléments précis du texte de l'élève.");

    lines.push("");
    lines.push("BARÈME SUR 100 POINTS (la somme des 5 critères vaut exactement 100) :");
    lines.push("1. Compréhension du sujet & Problématique (/15 points) : respect de la consigne, absence de hors-sujet, thèse claire.");
    lines.push("2. Structure du paragraphe argumenté (/20 points) : accroche / idée directrice (5 pts), connecteurs logiques et progression cohérente (10 pts), conclusion partielle / bilan (5 pts).");
    lines.push("3. Qualité de l'argumentation & Exemples (/30 points) : pertinence et profondeur des arguments (15 pts), précision des exemples littéraires, historiques ou culturels (15 pts).");
    lines.push("4. Qualité de la langue & Style (/20 points) : syntaxe, clarté, richesse du vocabulaire, registre de langue courant/soutenu adapté.");
    lines.push("5. Orthographe, Grammaire & Ponctuation (/15 points) : accords, conjugaison, homophones, accents, ponctuation.");

    lines.push("");
    lines.push("SYSTÈME D'ANNOTATIONS VISUELLES ATTENDU :");
    lines.push("Classe chaque remarque dans \"annotations\" avec exactement l'un de ces 4 types :");
    lines.push('- "reformulation" (affiché souligné en bleu) : phrase ou passage correct mais maladroit, répétitif ou trop familier à améliorer.');
    lines.push('- "erreur" (affiché souligné en rouge) : erreur de syntaxe, contresens, impropriété, hors-sujet partiel ou problème de logique.');
    lines.push('- "orthographe" (affiché surligné en jaune) : faute d\'orthographe, d\'accord, de conjugaison, d\'homophone ou de ponctuation.');
    lines.push('- "conseil" (affiché souligné en vert, activable par l\'élève) : conseil pédagogique, méthodologique ou littéraire réparti sur tout le texte pour aider l\'élève à enrichir ses idées, préciser ses procédés littéraires, approfondir ses exemples ou renforcer ses transitions.');
    lines.push("QUANTITÉ ATTENDUE : commente abondamment tout le texte ! Génère un maximum d'annotations utiles (vise au moins 6 à 12 annotations au total selon la longueur du texte), dont 4 à 6 \"conseil\" bienveillants répartis du début à la fin du paragraphe.");
    lines.push("RÈGLES CRUCIALE : chaque champ \"cible\" doit être une sous-chaîne EXACTE (caractère pour caractère) présente dans \"texte_transcrit\", et deux annotations ne doivent PAS se chevaucher sur les mêmes mots.");

    lines.push("");
    lines.push("FORMAT DE RÉPONSE OBLIGATOIRE :");
    lines.push("Réponds UNIQUEMENT avec un objet JSON valide (aucun texte avant ou après), respectant exactement ce schéma :");
    lines.push("{");
    lines.push('  "texte_transcrit": "texte exact de l\'élève (ou transcription OCR exacte)",');
    lines.push('  "note_globale": 0,');
    lines.push('  "appreciation_generale": "bilan complet, constructif et encourageant en 4 à 6 phrases détaillées (forces, méthode, conseils de progression)",');
    lines.push('  "criteres": [');
    lines.push('    { "nom": "Compréhension du sujet & Problématique", "note": 0, "bareme": 15, "commentaire": "commentaire détaillé en 2-3 phrases citant le texte" },');
    lines.push('    { "nom": "Structure du paragraphe argumenté", "note": 0, "bareme": 20, "commentaire": "commentaire détaillé en 2-3 phrases sur l\'organisation et les connecteurs" },');
    lines.push('    { "nom": "Qualité de l\'argumentation & Exemples", "note": 0, "bareme": 30, "commentaire": "commentaire détaillé en 2-3 phrases sur les idées et exemples" },');
    lines.push('    { "nom": "Qualité de la langue & Style", "note": 0, "bareme": 20, "commentaire": "commentaire détaillé en 2-3 phrases sur le vocabulaire et la syntaxe" },');
    lines.push('    { "nom": "Orthographe, Grammaire & Ponctuation", "note": 0, "bareme": 15, "commentaire": "commentaire détaillé en 2-3 phrases sur les points réussis et à surveiller" }');
    lines.push("  ],");
    lines.push('  "points_forts": ["point fort détaillé 1", "point fort détaillé 2", "point fort détaillé 3"],');
    lines.push('  "axes_amelioration": ["axe concret avec piste de progrès 1", "axe concret 2", "axe concret 3"],');
    lines.push('  "annotations": [');
    lines.push("    {");
    lines.push('      "type": "reformulation | erreur | orthographe | conseil",');
    lines.push('      "cible": "extrait exact présent dans texte_transcrit (sans chevauchement)",');
    lines.push('      "correction": "proposition corrigée, reformulée ou enrichie",');
    lines.push('      "explication": "explication pédagogique riche et claire en 2 à 3 phrases (pourquoi et comment s\'améliorer)"');
    lines.push("    }");
    lines.push("  ]");
    lines.push("}");

    return lines.join("\n");
  }

  function showGeneratedPrompt(mode) {
    var prompt =
      mode === "ocr"
        ? buildOcrOnlyPrompt()
        : mode === "subject-ocr"
          ? buildSubjectOcrPrompt()
          : buildCorrectionPrompt();
    if (!prompt) return;
    $("prompt-output").value = prompt;
    $("btn-copy-prompt").disabled = false;
    var msg =
      mode === "ocr"
        ? "Prompt OCR de la copie généré ! Copie-le et colle-le avec ton image dans ton IA, puis importe le JSON obtenu."
        : mode === "subject-ocr"
          ? "Prompt OCR du sujet généré ! Copie-le et colle-le avec la photo du sujet dans ton IA, puis importe le JSON obtenu."
          : "Prompt de correction (/100) généré ! Copie-le et colle-le dans ton IA préférée.";
    setStatus($("prompt-status"), msg, "is-ok");
    $("prompt-output").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function importSubjectOcrJson() {
    try {
      var data = extractJson($("subject-ocr-json-input").value);
      var text = String((data && (data.sujet_transcrit || data.texte_transcrit || data.sujet || data.texte || data.text)) || "").trim();
      if (!text) {
        throw new Error('Le champ "sujet_transcrit" est vide ou absent.');
      }
      $("step-sujet").value = text;
      saveDraft();
      setStatus($("subject-ocr-status"), "Sujet transcrit importé !", "is-ok");
      $("step-sujet").focus();
    } catch (err) {
      setStatus($("subject-ocr-status"), "JSON OCR invalide : " + err.message, "is-error");
    }
  }

  function importOcrJson() {
    try {
      var data = extractJson($("ocr-json-input").value);
      var text = String((data && (data.texte_transcrit || data.texte || data.text)) || "").trim();
      if (!text) {
        throw new Error('Le champ "texte_transcrit" est vide ou absent.');
      }
      $("essay-editor").value = text;
      updateStats();
      saveDraft();
      setStatus($("ocr-status"), "Texte transcrit importé ! Vérifie-le puis génère le prompt de correction (/100) à l'étape 3.", "is-ok");
      switchWriteMode("write");
      $("essay-editor").focus();
    } catch (err) {
      setStatus($("ocr-status"), "JSON OCR invalide : " + err.message, "is-error");
    }
  }

  function copyPrompt() {
    var text = $("prompt-output").value;
    if (!text) return;
    var done = function () {
      setStatus($("prompt-status"), "Prompt copié dans le presse-papiers !", "is-ok");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        $("prompt-output").select();
        document.execCommand("copy");
        done();
      });
    } else {
      $("prompt-output").select();
      document.execCommand("copy");
      done();
    }
  }

  /* ---------- Parsing JSON & Rendu visuel ---------- */
  function extractJson(raw) {
    var s = (raw || "").trim();
    if (!s) throw new Error("La zone JSON est vide.");
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
    var first = s.indexOf("{");
    var last = s.lastIndexOf("}");
    if (first !== -1 && last > first) {
      s = s.slice(first, last + 1);
    }
    return JSON.parse(s);
  }

  function normalizeType(type) {
    var t = String(type || "").toLowerCase().trim();
    if (t === "reformulation" || t === "bleu" || t === "style") return "reformulation";
    if (t === "orthographe" || t === "jaune" || t === "ortho") return "orthographe";
    if (t === "conseil" || t === "conseils" || t === "vert" || t === "tip") return "conseil";
    return "erreur";
  }

  function typeLabel(type) {
    if (type === "reformulation") return "Reformulation";
    if (type === "orthographe") return "Correction orthographique";
    if (type === "conseil") return "Conseil";
    return "Correction (erreur)";
  }

  var currentAnnotations = [];
  var activeAnnoIdx = -1;
  var currentFilter = "all";
  var conseilsEnabled = true;

  function typeColor(type) {
    if (type === "reformulation") return "#3b82f6";
    if (type === "orthographe") return "#eab308";
    if (type === "conseil") return "#10b981";
    return "#ef4444";
  }

  function scoreMention(score) {
    if (score >= 85) return "Très bien";
    if (score >= 70) return "Bien";
    if (score >= 55) return "Assez bien";
    if (score >= 45) return "Passable";
    return "À consolider";
  }

  function visibleAnnotationIndices() {
    var list = [];
    currentAnnotations.forEach(function (anno, idx) {
      var type = normalizeType(anno.type);
      if (type === "conseil" && !conseilsEnabled) return;
      if (currentFilter !== "all" && type !== currentFilter) return;
      list.push(idx);
    });
    return list;
  }

  function renderActiveCallout(idx) {
    var box = $("pa-active-callout");
    if (!box) return;
    box.innerHTML = "";
    if (idx < 0 || !currentAnnotations[idx]) {
      box.className = "pa-active-callout";
      var empty = document.createElement("div");
      empty.className = "pa-callout-empty";
      empty.textContent = "Survole un passage souligné ou surligné dans le texte pour afficher ici la correction ou le conseil détaillé.";
      box.appendChild(empty);
      return;
    }

    var anno = currentAnnotations[idx];
    var type = normalizeType(anno.type);
    box.className = "pa-active-callout type-" + type;

    var head = document.createElement("div");
    head.className = "pa-anno-card-head";
    var pill = document.createElement("span");
    pill.className = "pa-anno-pill type-" + type;
    pill.textContent = typeLabel(type);
    head.appendChild(pill);

    var visible = visibleAnnotationIndices();
    var posInVisible = visible.indexOf(idx);
    var nav = document.createElement("div");
    nav.className = "pa-callout-nav";
    var counter = document.createElement("span");
    counter.className = "pa-callout-counter";
    counter.textContent = (posInVisible !== -1 ? posInVisible + 1 : 1) + " / " + Math.max(1, visible.length);
    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "pa-callout-nav-btn";
    prevBtn.setAttribute("aria-label", "Remarque précédente");
    prevBtn.textContent = "←";
    prevBtn.disabled = visible.length <= 1 || posInVisible <= 0;
    prevBtn.addEventListener("click", function () {
      if (posInVisible > 0) selectAnnotation(visible[posInVisible - 1]);
    });
    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "pa-callout-nav-btn";
    nextBtn.setAttribute("aria-label", "Remarque suivante");
    nextBtn.textContent = "→";
    nextBtn.disabled = visible.length <= 1 || posInVisible === -1 || posInVisible >= visible.length - 1;
    nextBtn.addEventListener("click", function () {
      if (posInVisible !== -1 && posInVisible < visible.length - 1) selectAnnotation(visible[posInVisible + 1]);
    });
    nav.appendChild(counter);
    nav.appendChild(prevBtn);
    nav.appendChild(nextBtn);
    head.appendChild(nav);

    var diff = document.createElement("div");
    diff.className = "pa-anno-diff";
    var oldEl = document.createElement("span");
    oldEl.className = "pa-anno-old";
    oldEl.textContent = String(anno.cible || "");
    var arrow = document.createElement("span");
    arrow.className = "pa-anno-arrow";
    arrow.textContent = "→";
    var newEl = document.createElement("span");
    newEl.className = "pa-anno-new";
    newEl.textContent = String(anno.correction || "");
    diff.appendChild(oldEl);
    diff.appendChild(arrow);
    diff.appendChild(newEl);

    var exp = document.createElement("p");
    exp.className = "pa-anno-exp";
    exp.textContent = String(anno.explication || "");

    box.appendChild(head);
    box.appendChild(diff);
    box.appendChild(exp);
  }

  function drawConnectorLine(idx) {
    var svg = $("pa-connector-svg");
    var stage = $("correction-stage");
    var callout = $("pa-active-callout");
    if (!svg || !stage || !callout) return;
    svg.innerHTML = "";

    if (idx < 0 || window.innerWidth <= 840) return;
    var span = document.querySelector('#annotated-text .pa-anno[data-anno-idx="' + idx + '"]');
    if (!span || span.classList.contains("is-dimmed") || span.classList.contains("is-conseil-hidden")) return;

    var stageRect = stage.getBoundingClientRect();
    var rects = span.getClientRects();
    var spanRect = rects.length ? rects[rects.length - 1] : span.getBoundingClientRect();
    var calloutRect = callout.getBoundingClientRect();

    var x1 = spanRect.right - stageRect.left + 2;
    var y1 = spanRect.top - stageRect.top + spanRect.height / 2;
    var x2 = calloutRect.left - stageRect.left - 2;
    var y2 = calloutRect.top - stageRect.top + Math.min(28, calloutRect.height / 2);

    if (x2 <= x1) return;

    var color = typeColor(normalizeType(currentAnnotations[idx].type));
    var midX = x1 + (x2 - x1) * 0.5;
    var d = "M " + x1 + " " + y1 + " C " + midX + " " + y1 + ", " + midX + " " + y2 + ", " + x2 + " " + y2;

    var ns = "http://www.w3.org/2000/svg";
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", "2.2");
    path.setAttribute("stroke-linecap", "round");

    var dotStart = document.createElementNS(ns, "circle");
    dotStart.setAttribute("cx", String(x1));
    dotStart.setAttribute("cy", String(y1));
    dotStart.setAttribute("r", "4");
    dotStart.setAttribute("fill", color);

    var dotEnd = document.createElementNS(ns, "circle");
    dotEnd.setAttribute("cx", String(x2));
    dotEnd.setAttribute("cy", String(y2));
    dotEnd.setAttribute("r", "4");
    dotEnd.setAttribute("fill", color);

    svg.appendChild(path);
    svg.appendChild(dotStart);
    svg.appendChild(dotEnd);
  }

  function alignCalloutToSpan(idx) {
    var callout = $("pa-active-callout");
    var stage = $("correction-stage");
    var textBox = $("annotated-text");
    if (!callout || !stage || !textBox) return;
    if (idx < 0 || window.innerWidth <= 840) {
      callout.style.marginTop = "0px";
      return;
    }
    var span = document.querySelector('#annotated-text .pa-anno[data-anno-idx="' + idx + '"]');
    if (!span || span.classList.contains("is-dimmed") || span.classList.contains("is-conseil-hidden")) {
      callout.style.marginTop = "0px";
      return;
    }

    var stageRect = stage.getBoundingClientRect();
    var rects = span.getClientRects();
    var spanRect = rects.length ? rects[0] : span.getBoundingClientRect();
    var textRect = textBox.getBoundingClientRect();
    var calloutHeight = callout.offsetHeight || 120;

    var spanCenterY = (spanRect.top - stageRect.top) + (spanRect.height / 2);
    var desiredTop = spanCenterY - Math.min(28, calloutHeight / 2);
    var maxTop = Math.max(0, textRect.height - calloutHeight);
    var clampedTop = Math.max(0, Math.min(desiredTop, maxTop));

    callout.style.marginTop = Math.round(clampedTop) + "px";
  }

  function selectAnnotation(idx) {
    if (idx >= 0 && currentAnnotations[idx]) {
      var t = normalizeType(currentAnnotations[idx].type);
      if (t === "conseil" && !conseilsEnabled) return;
    }
    activeAnnoIdx = idx;
    document.querySelectorAll(".pa-anno").forEach(function (el) {
      var match = Number(el.getAttribute("data-anno-idx")) === idx;
      el.classList.toggle("is-selected", match);
    });
    renderActiveCallout(idx);
    alignCalloutToSpan(idx);
    drawConnectorLine(idx);
  }

  function syncAnnotationVisibility() {
    document.querySelectorAll("#annotated-text .pa-anno").forEach(function (span) {
      var idx = Number(span.getAttribute("data-anno-idx"));
      var anno = currentAnnotations[idx];
      var type = anno ? normalizeType(anno.type) : "";
      var hideConseil = type === "conseil" && !conseilsEnabled;
      span.classList.toggle("is-conseil-hidden", hideConseil);
      span.classList.toggle("is-dimmed", !hideConseil && currentFilter !== "all" && type !== currentFilter);
    });
    var visible = visibleAnnotationIndices();
    if (activeAnnoIdx >= 0 && visible.indexOf(activeAnnoIdx) === -1) {
      activeAnnoIdx = visible.length ? visible[0] : -1;
    }
    if (activeAnnoIdx >= 0) {
      selectAnnotation(activeAnnoIdx);
    } else {
      renderActiveCallout(-1);
      drawConnectorLine(-1);
    }
  }

  function applyFilter(filter) {
    currentFilter = filter;
    document.querySelectorAll(".pa-filter-pill").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-filter") === filter);
    });
    syncAnnotationVisibility();
  }

  function toggleConseils() {
    conseilsEnabled = !conseilsEnabled;
    var btn = $("toggle-conseils");
    if (btn) {
      btn.classList.toggle("active", conseilsEnabled);
      btn.setAttribute("aria-pressed", conseilsEnabled ? "true" : "false");
      btn.lastChild.textContent = conseilsEnabled ? " Conseils : activés" : " Conseils : désactivés";
    }
    if (!conseilsEnabled && currentFilter === "conseil") {
      applyFilter("all");
    } else {
      syncAnnotationVisibility();
    }
  }

  function renderAnnotatedText(text, annotations) {
    var container = $("annotated-text");
    container.innerHTML = "";
    if (!text) {
      container.textContent = "(Aucun texte transcrit fourni.)";
      return;
    }

    var ranges = [];
    annotations.forEach(function (anno, idx) {
      var cible = String(anno.cible || "");
      if (!cible) return;
      var pos = text.indexOf(cible);
      if (pos === -1) {
        pos = text.toLowerCase().indexOf(cible.toLowerCase());
      }
      if (pos === -1) return;
      var end = pos + cible.length;
      var overlaps = ranges.some(function (r) {
        return !(end <= r.start || pos >= r.end);
      });
      if (!overlaps) {
        ranges.push({
          start: pos,
          end: end,
          idx: idx,
          type: normalizeType(anno.type),
          anno: anno
        });
      }
    });

    ranges.sort(function (a, b) { return a.start - b.start; });

    var cursor = 0;
    ranges.forEach(function (r) {
      if (r.start > cursor) {
        container.appendChild(document.createTextNode(text.slice(cursor, r.start)));
      }
      var span = document.createElement("span");
      span.className = "pa-anno pa-anno-" + r.type;
      span.setAttribute("data-anno-idx", String(r.idx));
      span.setAttribute("tabindex", "0");
      span.setAttribute("role", "button");
      span.title = typeLabel(r.type) + " : " + (r.anno.correction || "");
      span.textContent = text.slice(r.start, r.end);
      span.addEventListener("mouseenter", function () { selectAnnotation(r.idx); });
      span.addEventListener("focus", function () { selectAnnotation(r.idx); });
      span.addEventListener("click", function () { selectAnnotation(r.idx); });
      span.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectAnnotation(r.idx);
        }
      });
      container.appendChild(span);
      cursor = r.end;
    });

    if (cursor < text.length) {
      container.appendChild(document.createTextNode(text.slice(cursor)));
    }
  }

  function renderCorrection(data) {
    if (!data || typeof data !== "object") {
      throw new Error("Format JSON invalide.");
    }

    var text = String(data.texte_transcrit || $("essay-editor").value || "").trim();
    lastTranscribedText = text;

    var note = Number(data.note_globale);
    if (isNaN(note)) note = 0;
    var clampedNote = Math.max(0, Math.min(100, Math.round(note)));
    $("res-score").textContent = String(clampedNote);
    if ($("res-mention")) $("res-mention").textContent = scoreMention(clampedNote);
    $("res-appreciation").textContent = String(data.appreciation_generale || "");

    // Critères
    var critGrid = $("res-criteria");
    critGrid.innerHTML = "";
    var criteres = Array.isArray(data.criteres) ? data.criteres : [];
    criteres.forEach(function (c) {
      var cNote = Number(c.note) || 0;
      var cBar = Number(c.bareme) || 20;
      var pct = Math.max(0, Math.min(100, (cNote / cBar) * 100));

      var card = document.createElement("div");
      card.className = "pa-criterion-card";

      var top = document.createElement("div");
      top.className = "pa-criterion-top";
      var nameEl = document.createElement("span");
      nameEl.className = "pa-criterion-name";
      nameEl.textContent = String(c.nom || "Critère");
      var noteEl = document.createElement("span");
      noteEl.className = "pa-criterion-note";
      noteEl.textContent = cNote + " / " + cBar;
      top.appendChild(nameEl);
      top.appendChild(noteEl);

      var bar = document.createElement("div");
      bar.className = "pa-criterion-bar";
      var fill = document.createElement("div");
      fill.className = "pa-criterion-fill";
      fill.style.width = pct + "%";
      bar.appendChild(fill);

      var com = document.createElement("p");
      com.className = "pa-criterion-comment";
      com.textContent = String(c.commentaire || "");

      card.appendChild(top);
      card.appendChild(bar);
      card.appendChild(com);
      critGrid.appendChild(card);
    });

    // Points forts & axes d'amélioration
    function fillList(ulId, items) {
      var ul = $(ulId);
      ul.innerHTML = "";
      var arr = Array.isArray(items) && items.length ? items : ["Aucun élément précisé."];
      arr.forEach(function (item) {
        var li = document.createElement("li");
        li.textContent = String(item);
        ul.appendChild(li);
      });
    }
    fillList("res-strengths", data.points_forts);
    fillList("res-improvements", data.axes_amelioration);

    // Annotations
    var annotations = Array.isArray(data.annotations) ? data.annotations : [];
    currentAnnotations = annotations;
    activeAnnoIdx = -1;
    renderAnnotatedText(text, annotations);

    var counts = { all: annotations.length, reformulation: 0, erreur: 0, orthographe: 0, conseil: 0 };
    annotations.forEach(function (a) {
      counts[normalizeType(a.type)] += 1;
    });
    if ($("count-all")) $("count-all").textContent = String(counts.all);
    if ($("count-reformulation")) $("count-reformulation").textContent = String(counts.reformulation);
    if ($("count-erreur")) $("count-erreur").textContent = String(counts.erreur);
    if ($("count-orthographe")) $("count-orthographe").textContent = String(counts.orthographe);
    if ($("count-conseil")) $("count-conseil").textContent = String(counts.conseil);

    $("correction-results").classList.remove("hidden");
    applyFilter("all");
    var firstVisible = visibleAnnotationIndices();
    if (firstVisible.length > 0) {
      selectAnnotation(firstVisible[0]);
    } else {
      renderActiveCallout(-1);
      drawConnectorLine(-1);
    }
    $("correction-results").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /* ---------- Init ---------- */
  function init() {
    loadDraft();
    updateStats();

    STEP_FIELD_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", saveDraft);
    });

    $("essay-editor").addEventListener("input", function () {
      updateStats();
      saveDraft();
    });

    $("btn-clear-all").addEventListener("click", function () {
      $("essay-editor").value = "";
      STEP_FIELD_IDS.forEach(function (id) {
        var el = $(id);
        if (!el) return;
        if (el.tagName === "SELECT") el.selectedIndex = 0;
        else el.value = "";
      });
      updateStats();
      saveDraft();
    });

    $("tab-mode-write").addEventListener("click", function () { switchWriteMode("write"); });
    $("tab-mode-ocr").addEventListener("click", function () { switchWriteMode("ocr"); });

    function bindImagePreview(inputId, imgId) {
      var inp = $(inputId);
      var preview = $(imgId);
      if (!inp || !preview) return;
      inp.addEventListener("change", function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) {
          preview.classList.add("hidden");
          preview.removeAttribute("src");
          return;
        }
        var reader = new FileReader();
        reader.onload = function (ev) {
          preview.src = ev.target.result;
          preview.classList.remove("hidden");
        };
        reader.readAsDataURL(file);
      });
    }

    bindImagePreview("ocr-image-input", "ocr-preview-img");
    bindImagePreview("subject-ocr-image-input", "subject-ocr-preview-img");

    $("btn-generate-prompt").addEventListener("click", function () { showGeneratedPrompt("correction"); });
    $("btn-generate-ocr-prompt").addEventListener("click", function () { showGeneratedPrompt("ocr"); });
    $("btn-generate-subject-ocr-prompt").addEventListener("click", function () { showGeneratedPrompt("subject-ocr"); });
    $("btn-import-ocr-json").addEventListener("click", importOcrJson);
    $("btn-import-subject-ocr-json").addEventListener("click", importSubjectOcrJson);
    $("btn-copy-prompt").addEventListener("click", copyPrompt);

    $("btn-render-correction").addEventListener("click", function () {
      try {
        var data = extractJson($("json-input").value);
        renderCorrection(data);
        setStatus($("json-status"), "Correction visuelle affichée !", "is-ok");
      } catch (err) {
        setStatus($("json-status"), "JSON invalide : " + err.message, "is-error");
      }
    });

    $("btn-demo-correction").addEventListener("click", function () {
      $("json-input").value = JSON.stringify(DEMO_DATA, null, 2);
      renderCorrection(DEMO_DATA);
      setStatus($("json-status"), "Exemple de démonstration chargé !", "is-ok");
    });

    $("btn-send-to-editor").addEventListener("click", function () {
      if (!lastTranscribedText) return;
      $("essay-editor").value = lastTranscribedText;
      updateStats();
      saveDraft();
      switchWriteMode("write");
      $("essay-editor").focus();
      $("essay-editor").scrollIntoView({ behavior: "smooth", block: "center" });
    });

    if ($("btn-copy-corrected")) {
      $("btn-copy-corrected").addEventListener("click", function () {
        if (!lastTranscribedText) return;
        var out = lastTranscribedText;
        currentAnnotations.forEach(function (anno) {
          if (normalizeType(anno.type) === "conseil") return;
          var cible = String(anno.cible || "");
          var corr = String(anno.correction || "");
          if (cible && corr && out.indexOf(cible) !== -1) {
            out = out.replace(cible, corr);
          }
        });
        var done = function () {
          setStatus($("copy-corrected-status"), "Version corrigée copiée dans le presse-papiers !", "is-ok");
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(out).then(done).catch(function () {});
        }
      });
    }

    if ($("toggle-conseils")) {
      $("toggle-conseils").addEventListener("click", toggleConseils);
    }

    document.querySelectorAll(".pa-filter-pill").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyFilter(btn.getAttribute("data-filter") || "all");
      });
    });

    window.addEventListener("scroll", function () {
      if (activeAnnoIdx >= 0) drawConnectorLine(activeAnnoIdx);
    }, { passive: true });
    window.addEventListener("resize", function () {
      if (activeAnnoIdx >= 0) {
        alignCalloutToSpan(activeAnnoIdx);
        drawConnectorLine(activeAnnoIdx);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
