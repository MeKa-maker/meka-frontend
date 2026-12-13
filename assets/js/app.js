/* =====================================================
   MEKA RTG & STS
   FRONTEND V1.1
   Navigation par écrans et composants techniques
   ===================================================== */

const API_BASE =
  "https://meka-rtg-sts.kauljeancharles.workers.dev";

const contentArea = document.getElementById("contentArea");
const breadcrumb = document.getElementById("breadcrumb");

const adminBtn = document.getElementById("adminBtn");
const adminModal = document.getElementById("adminModal");
const closeAdminBtn = document.getElementById("closeAdminBtn");

let currentEngine = null;
let currentFunction = null;

/* =====================================================
   UTILITAIRES
   ===================================================== */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

async function apiGet(path) {
  const response = await fetch(API_BASE + path);

  if (!response.ok) {
    throw new Error("Erreur API : " + response.status);
  }

  return response.json();
}

function showLoading() {
  contentArea.innerHTML = `
    <div class="welcome-card">
      <p>Chargement des données MEKA...</p>
    </div>
  `;
}

function showError(error) {
  console.error(error);

  contentArea.innerHTML = `
    <div class="welcome-card">
      <h2>Une erreur est survenue</h2>
      <p>${escapeHTML(error.message)}</p>
    </div>
  `;
}

function emptyMessage() {
  return `<p>Aucune donnée enregistrée.</p>`;
}

function updateBreadcrumb(items) {
  breadcrumb.innerHTML = items
    .map(item => escapeHTML(item))
    .join(" &gt; ");
}

/* =====================================================
   ACCUEIL
   ===================================================== */

function showWelcome() {
  currentEngine = null;
  currentFunction = null;

  breadcrumb.innerHTML = "";

  document.getElementById("homeSection").style.display = "flex";

  contentArea.innerHTML = `
    <div class="welcome-card">
      <h2>Bienvenue dans MEKA</h2>
      <p>
        Sélectionnez RTG ou STS pour consulter
        les connaissances techniques.
      </p>
    </div>
  `;
}

/* =====================================================
   CATÉGORIES RTG / STS
   ===================================================== */

async function loadCategory(category) {
  showLoading();

  try {
    const engines = await apiGet("/engines");

    const filtered = engines.filter(
      engine => engine.category === category
    );

    document.getElementById("homeSection").style.display = "none";

    updateBreadcrumb(["Accueil", category]);

    let html = `
      <div class="welcome-card">
        <h2>Types d'engins ${category}</h2>
        <div class="list-container">
    `;

    if (!filtered.length) {
      html += emptyMessage();
    }

    filtered.forEach(engine => {
      html += `
        <button
          class="list-item"
          type="button"
          data-action="engine"
          data-id="${engine.id}"
        >
          <strong>${escapeHTML(engine.name)}</strong>
          <br>
          ${escapeHTML(engine.manufacturer || "")}
        </button>
      `;
    });

    html += `</div></div>`;

    contentArea.innerHTML = html;

  } catch (error) {
    showError(error);
  }
}

function loadRTG() {
  return loadCategory("RTG");
}

function loadSTS() {
  return loadCategory("STS");
}

/* =====================================================
   TYPE D'ENGIN
   ===================================================== */

async function loadEngine(engineId) {
  showLoading();

  try {
    const [engines, functions] = await Promise.all([
      apiGet("/engines"),
      apiGet("/functions")
    ]);

    const engine = engines.find(
      item => Number(item.id) === Number(engineId)
    );

    if (!engine) {
      throw new Error("Type d'engin introuvable");
    }

    currentEngine = engine;

    const engineFunctions = functions.filter(
      item => item.engine_name === engine.name
    );

    const primary = engineFunctions.filter(
      item => item.function_type === "PRIMARY"
    );

    const support = engineFunctions.filter(
      item => item.function_type === "SUPPORT"
    );

    updateBreadcrumb([
      "Accueil",
      engine.category,
      engine.name
    ]);

    function renderFunctions(items) {
      if (!items.length) return emptyMessage();

      return items.map(item => `
        <button
          class="list-item"
          type="button"
          data-action="function"
          data-id="${item.id}"
        >
          ${escapeHTML(item.name)}
        </button>
      `).join("");
    }

    contentArea.innerHTML = `
      <div class="welcome-card">

        <h2>${escapeHTML(engine.name)}</h2>

        <p>
          ${escapeHTML(engine.description || "")}
        </p>

        <h3>Fonctions principales</h3>

        <div class="list-container">
          ${renderFunctions(primary)}
        </div>

        <br>

        <h3>Fonctions support</h3>

        <div class="list-container">
          ${renderFunctions(support)}
        </div>

      </div>
    `;

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   PHOTOS
   ===================================================== */

async function loadPhotos(componentType, componentId) {
  try {
    return await apiGet(
      "/photos?component_type=" +
      encodeURIComponent(componentType) +
      "&component_id=" +
      encodeURIComponent(componentId)
    );
  } catch (error) {
    console.warn("Photos indisponibles :", error);
    return [];
  }
}

function renderPhotos(photos) {
  if (!photos.length) {
    return "";
  }

  return `
    <div class="photos">
      ${photos.map(photo => {

        const path = String(photo.file_path || "");

        if (
          !path ||
          path.startsWith("//") ||
          /^[a-z]+:/i.test(path)
        ) {
          return "";
        }

        const src = "/" + path.replace(/^\/+/, "");

        return `
          <button
            class="photo-button"
            type="button"
            data-action="photo"
            data-src="${escapeHTML(src)}"
            data-title="${escapeHTML(photo.title || "Photo")}"
          >
            <img
              src="${escapeHTML(src)}"
              alt="${escapeHTML(photo.title || "Photo du composant")}"
              loading="lazy"
            >
            <span>
              ${escapeHTML(
                photo.photo_type === "NAMEPLATE"
                  ? "Plaque signalétique"
                  : photo.title || "Photo"
              )}
            </span>
          </button>
        `;
      }).join("")}
    </div>
  `;
}

/* =====================================================
   OUTILLAGE
   ===================================================== */

async function loadTools(componentType, componentId) {
  try {
    return await apiGet(
      "/tools?component_type=" +
      encodeURIComponent(componentType) +
      "&component_id=" +
      encodeURIComponent(componentId)
    );
  } catch (error) {
    console.warn("Outillage indisponible :", error);
    return [];
  }
}

function renderTools(tools) {
  if (!tools.length) return "";

  return `
    <div class="tool-list">
      <h4>Outillage</h4>

      ${tools.map(tool => `
        <div class="list-item">
          <strong>${escapeHTML(tool.name)}</strong>
          <br>
          ${tool.tool_type === "DISASSEMBLY"
            ? "Démontage"
            : "Réglage"}
          <br>
          ${escapeHTML(tool.description || "")}
        </div>
      `).join("")}

    </div>
  `;
}

/* =====================================================
   COMPOSANTS
   ===================================================== */

async function renderComponent(item, componentType) {
  const [photos, tools] = await Promise.all([
    loadPhotos(componentType, item.id),
    loadTools(componentType, item.id)
  ]);

  return `
    <article class="component-card">

      <h4>${escapeHTML(item.name)}</h4>

      <p>${escapeHTML(item.description || "")}</p>

      ${renderPhotos(photos)}

      ${renderTools(tools)}

    </article>
  `;
}

async function renderComponentList(items, componentType) {
  if (!items || !items.length) {
    return emptyMessage();
  }

  const cards = await Promise.all(
    items.map(item => renderComponent(item, componentType))
  );

  return cards.join("");
}

/* =====================================================
   ÉCRAN FONCTION
   ===================================================== */

async function loadFunction(functionId) {
  showLoading();

  try {
    const functions = await apiGet("/functions");

    const selectedFunction = functions.find(
      item => Number(item.id) === Number(functionId)
    );

    if (!selectedFunction) {
      throw new Error("Fonction introuvable");
    }

    currentFunction = selectedFunction;

    updateBreadcrumb([
      "Accueil",
      currentEngine?.category || "",
      currentEngine?.name || "",
      selectedFunction.name
    ]);

    const motors = await apiGet(
      "/motors?function_id=" + functionId
    );

    const motorDetails = await Promise.all(
      motors.map(async motor => {

        const [encoders, sensors, limits] = await Promise.all([
          apiGet("/encoders?motor_id=" + motor.id),
          apiGet("/motor-sensors?motor_id=" + motor.id),
          apiGet("/motor-limit-switches?motor_id=" + motor.id)
        ]);

        return {
          motor,
          encoders,
          sensors,
          limits
        };
      })
    );

    const motorCards = await Promise.all(
      motorDetails.map(async detail => {

        const motorHTML = await renderComponent(
          detail.motor,
          "MOTOR"
        );

        const encodersHTML = await renderComponentList(
          detail.encoders,
          "ENCODER"
        );

        const sensorsHTML = await renderComponentList(
          detail.sensors,
          "MOTOR_SENSOR"
        );

        const limitsHTML = await renderComponentList(
          detail.limits,
          "MOTOR_LIMIT_SWITCH"
        );

        return `
          <details class="detail-group">

            <summary>
              ${escapeHTML(detail.motor.name)}
            </summary>

            <div class="group-body">

              ${motorHTML}

              <h3>Codeurs</h3>
              ${encodersHTML}

              <h3>Capteurs moteur</h3>
              ${sensorsHTML}

              <h3>Limit switch moteur</h3>
              ${limitsHTML}

            </div>

          </details>
        `;
      })
    );

    contentArea.innerHTML = `
      <div class="welcome-card">

        <h2>
          Fonction : ${escapeHTML(selectedFunction.name)}
        </h2>

        <p>
          ${escapeHTML(currentEngine?.name || "")}
        </p>

        <h3>Moteurs et composants associés</h3>

        ${motorCards.join("") || emptyMessage()}

        <p class="module-note">
          Les capteurs et limit switch directement
          rattachés à la fonction seront affichés
          lorsque leurs routes API seront activées.
        </p>

      </div>
    `;

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   NAVIGATION
   ===================================================== */

contentArea.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");

  if (!button) return;

  const action = button.dataset.action;

  if (action === "engine") {
    loadEngine(Number(button.dataset.id));
  }

  if (action === "function") {
    loadFunction(Number(button.dataset.id));
  }

  if (action === "photo") {
    const src = button.dataset.src;
    const title = button.dataset.title;

    const modal = document.getElementById("photoModal");

    if (modal) {
      document.getElementById("largePhoto").src = src;
      document.getElementById("photoCaption").textContent = title;
      modal.showModal();
    } else {
      window.open(src, "_blank", "noopener");
    }
  }
});

/* =====================================================
   ADMINISTRATION
   ===================================================== */

adminBtn?.addEventListener("click", () => {
  adminModal?.showModal();
});

closeAdminBtn?.addEventListener("click", () => {
  adminModal?.close();
});

/* =====================================================
   MENU LATÉRAL
   ===================================================== */

function showModule(title, message) {
  document.getElementById("homeSection").style.display = "none";

  updateBreadcrumb([title]);

  contentArea.innerHTML = `
    <div class="welcome-card">
      <h2>${escapeHTML(title)}</h2>
      <p>${escapeHTML(message)}</p>
    </div>
  `;
}

document.getElementById("documentsBtn")
  ?.addEventListener("click", () => {
    showModule(
      "Documents",
      "Les documents seront filtrés par type d'engin."
    );
  });

document.getElementById("trainingsBtn")
  ?.addEventListener("click", () => {
    showModule(
      "Formations",
      "Module de formation en cours de développement."
    );
  });

document.getElementById("photosBtn")
  ?.addEventListener("click", () => {
    showModule(
      "Photos",
      "Les photos sont accessibles depuis les composants."
    );
  });

document.getElementById("aboutBtn")
  ?.addEventListener("click", () => {
    showModule(
      "À propos",
      "MEKA : plateforme de connaissances techniques RTG et STS."
    );
  });

/* =====================================================
   DÉMARRAGE
   ===================================================== */

function initializeMEKA() {

    const homeSection =
        document.getElementById("homeSection");

    if (homeSection) {
        homeSection.style.display = "flex";
    }

    const content =
        document.getElementById("contentArea");

    if (!content) {
        console.error("MEKA : contentArea introuvable");
        return;
    }

    content.innerHTML = `
        <div class="home-grid">

            <button
                type="button"
                class="hero-card rtg"
                onclick="loadRTG()">

                <strong>RTG</strong>
                <span>Rubber Tyred Gantry</span>

            </button>

            <button
                type="button"
                class="hero-card sts"
                onclick="loadSTS()">

                <strong>STS</strong>
                <span>Ship To Shore</span>

            </button>

        </div>
    `;
}

initializeMEKA();
