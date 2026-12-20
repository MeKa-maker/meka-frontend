/* ============================================================
   MEKA RTG & STS
   FRONTEND CONSOLIDÉ
   Cloudflare Pages + Cloudflare Worker + D1

   FONCTIONNALITÉS
   - Consultation RTG / STS
   - Fonctions principales et support
   - Moteurs, codeurs, capteurs et limit switch
   - Compartiments, photos, documents et outillages
   - Administration sécurisée
   - Sessions administrateur
   - CREATE / UPDATE / DELETE
   - Journal d'activité
   - Bouton Admin / Se déconnecter
   ============================================================ */

"use strict";

/* ============================================================
   1. CONFIGURATION
   ============================================================ */

const API_BASE =
    "https://meka-rtg-sts.kauljeancharles.workers.dev";

const SESSION_DURATION = 3600;

const contentArea = document.getElementById("contentArea");
const breadcrumb = document.getElementById("breadcrumb");
const adminModal = document.getElementById("adminModal");
const photoModal = document.getElementById("photoModal");
const adminBtn = document.getElementById("adminBtn");

let adminSessionToken = null;
let adminSessionExpiresAt = null;
let adminExpirationTimer = null;

let editingEngineId = null;
let activityRecords = [];

/* ============================================================
   2. UTILITAIRES
   ============================================================ */

function escapeHTML(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]
    );
}

function positiveId(value) {
    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;
}

function formatDate(value) {
    if (!value) {
        return "Non renseignée";
    }

    const text = String(value);

    const normalized = text.includes("T")
        ? text
        : text.replace(" ", "T") + "Z";

    const date = new Date(normalized);

    if (Number.isNaN(date.getTime())) {
        return text;
    }

    return date.toLocaleString("fr-FR", {
        dateStyle: "short",
        timeStyle: "medium",
        timeZone: "Africa/Abidjan"
    });
}

function showMessage(message, type = "info") {
    const container = document.getElementById("adminMessage");

    if (!container) {
        console.log(message);
        return;
    }

    container.textContent = message;
    container.className = `admin-message ${type}`;
}

function emptyMessage(message = "Aucune donnée disponible.") {
    return `
        <div class="empty-state">
            <p>${escapeHTML(message)}</p>
        </div>
    `;
}

function createPanel(title, content) {
    return `
        <section class="panel">
            <h2>${escapeHTML(title)}</h2>
            ${content}
        </section>
    `;
}

function createLink(href, title, description = "") {
    return `
        <a class="tile" href="${escapeHTML(href)}">
            <strong>${escapeHTML(title)}</strong>
            ${
                description
                    ? `<span>${escapeHTML(description)}</span>`
                    : ""
            }
        </a>
    `;
}

function updateBreadcrumb(items) {
    if (!breadcrumb) {
        return;
    }

    breadcrumb.innerHTML = items.map(item => {
        const [label, href] = item;

        if (href) {
            return `
                <a href="${escapeHTML(href)}">
                    ${escapeHTML(label)}
                </a>
            `;
        }

        return `<span>${escapeHTML(label)}</span>`;
    }).join(" / ");
}

function renderError(error) {
    console.error("MEKA :", error);

    contentArea.innerHTML = `
        <section class="panel">
            <h2>Erreur</h2>
            <p class="error">
                ${escapeHTML(error.message)}
            </p>
            <a href="#/">Retour à l'accueil</a>
        </section>
    `;
}

/* ============================================================
   3. API PUBLIQUE
   ============================================================ */

async function apiGet(path, optional = false) {
    try {
        const response = await fetch(API_BASE + path, {
            method: "GET",
            headers: {
                Accept: "application/json"
            },
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(
                `Erreur API : ${response.status}`
            );
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error("Réponse API inattendue");
        }

        return data;

    } catch (error) {
        if (optional) {
            console.warn(path, error);
            return [];
        }

        throw error;
    }
}

/* ============================================================
   4. API ADMINISTRATEUR
   ============================================================ */

async function adminRequest(path, method = "GET", body = null) {
    if (!adminSessionToken) {
        throw new Error("Session administrateur requise");
    }

    const headers = {
        Accept: "application/json",
        Authorization: `Bearer ${adminSessionToken}`
    };

    if (body !== null) {
        headers["Content-Type"] = "application/json";
    }

    const options = {
        method,
        headers,
        cache: "no-store"
    };

    if (body !== null) {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(API_BASE + path, options);

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error("Réponse du serveur invalide");
    }

    if (!response.ok) {
        if (response.status === 401) {
            clearAdminSession();
        }

        const message =
            result?.error ||
            result?.message ||
            `Erreur HTTP ${response.status}`;

        throw new Error(message);
    }

    return result;
}

/* ============================================================
   5. GESTION DES SESSIONS
   ============================================================ */

function adminSessionIsExpired() {
    if (!adminSessionToken || !adminSessionExpiresAt) {
        return true;
    }

    const expiration = Date.parse(adminSessionExpiresAt);

    return (
        !Number.isFinite(expiration) ||
        expiration <= Date.now()
    );
}

function updateAdminHeaderButton() {
    if (!adminBtn) {
        return;
    }

    const connected =
        Boolean(adminSessionToken) &&
        !adminSessionIsExpired();

    adminBtn.textContent = connected
        ? "Se déconnecter"
        : "Admin";

    adminBtn.setAttribute(
        "aria-label",
        connected
            ? "Se déconnecter de MEKA"
            : "Connexion administrateur"
    );
}

function clearAdminSession() {
    adminSessionToken = null;
    adminSessionExpiresAt = null;

    if (adminExpirationTimer) {
        clearTimeout(adminExpirationTimer);
        adminExpirationTimer = null;
    }

    updateAdminHeaderButton();
}

function scheduleAdminExpiration() {
    if (adminExpirationTimer) {
        clearTimeout(adminExpirationTimer);
    }

    if (adminSessionIsExpired()) {
        clearAdminSession();
        return;
    }

    const remaining =
        Date.parse(adminSessionExpiresAt) - Date.now();

    adminExpirationTimer = setTimeout(() => {
        clearAdminSession();

        if (location.hash.startsWith("#/admin")) {
            location.hash = "#/";
        }
    }, remaining);
}

async function verifyAdminSession() {
    if (adminSessionIsExpired()) {
        clearAdminSession();
        return false;
    }

    try {
        const result = await adminRequest(
            "/admin/session",
            "GET"
        );

        if (!result.authenticated) {
            clearAdminSession();
            return false;
        }

        adminSessionExpiresAt = result.expires_at;

        updateAdminHeaderButton();
        scheduleAdminExpiration();

        return true;

    } catch {
        clearAdminSession();
        return false;
    }
}

/* ============================================================
   6. FENÊTRE DE CONNEXION ADMINISTRATEUR
   ============================================================ */

function openAdminLogin() {
    if (!adminModal) {
        alert("Fenêtre administrateur introuvable.");
        return;
    }

    adminModal.innerHTML = `
        <form id="adminLoginForm" class="admin-login">
            <h2>Espace administrateur</h2>

            <p>
                Connectez-vous pour accéder à
                l'administration MEKA.
            </p>

            <label for="adminPassword">
                Mot de passe
            </label>

            <input
                type="password"
                id="adminPassword"
                name="password"
                required
                autocomplete="current-password"
            >

            <p
                id="adminLoginError"
                class="error"
                role="alert"
            ></p>

            <div class="admin-actions">
                <button
                    type="submit"
                    class="admin-button"
                >
                    Se connecter
                </button>

                <button
                    type="button"
                    id="cancelAdminLogin"
                >
                    Annuler
                </button>
            </div>
        </form>
    `;

    if (!adminModal.open) {
        adminModal.showModal();
    }

    document.getElementById("cancelAdminLogin")
        .addEventListener("click", () => {
            adminModal.close();
        });

    document.getElementById("adminLoginForm")
        .addEventListener("submit", async event => {
            event.preventDefault();

            const password = document
                .getElementById("adminPassword")
                .value;

            const errorBox = document
                .getElementById("adminLoginError");

            errorBox.textContent = "";

            try {
                const response = await fetch(
                    API_BASE + "/admin/login",
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({ password })
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.error || "Connexion refusée"
                    );
                }

                adminSessionToken = result.token;
                adminSessionExpiresAt = result.expires_at;

                scheduleAdminExpiration();
                updateAdminHeaderButton();

                adminModal.close();

                location.hash = "#/admin";

                await renderRoute();

            } catch (error) {
                errorBox.textContent = error.message;
            }
        });
}

/* ============================================================
   7. DÉCONNEXION
   ============================================================ */

async function logoutAdmin() {
    if (adminSessionToken) {
        try {
            await adminRequest(
                "/admin/logout",
                "POST"
            );
        } catch (error) {
            console.warn(
                "Déconnexion côté serveur :",
                error
            );
        }
    }

    clearAdminSession();

    location.hash = "#/";

    await renderRoute();
}

/* ============================================================
   8. ACCUEIL
   ============================================================ */

function showHome() {
    updateBreadcrumb([
        ["Accueil"]
    ]);

    contentArea.innerHTML = `
        <section class="hero">
            <h1>MEKA RTG & STS</h1>

            <p class="muted">
                Base de connaissances techniques
            </p>
        </section>

        <section class="home-grid">
            <a
                href="#/category/RTG"
                class="hero-card rtg"
            >
                <strong>RTG</strong>
                <span>Rubber Tyred Gantry</span>
            </a>

            <a
                href="#/category/STS"
                class="hero-card sts"
            >
                <strong>STS</strong>
                <span>Ship To Shore</span>
            </a>
        </section>
    `;
}

/* ============================================================
   9. CATÉGORIES RTG / STS
   ============================================================ */

async function loadCategory(category) {
    if (!["RTG", "STS"].includes(category)) {
        throw new Error("Catégorie inconnue");
    }

    const engines = await apiGet("/engines");

    const filtered = engines.filter(
        engine => engine.category === category
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [category]
    ]);

    const cards = filtered.map(engine => {
        return createLink(
            `#/engine/${engine.id}`,
            engine.name,
            engine.manufacturer || ""
        );
    }).join("");

    contentArea.innerHTML = createPanel(
        `Types d'engins ${category}`,
        filtered.length
            ? `<div class="grid">${cards}</div>`
            : emptyMessage(
                `Aucun type d'engin ${category}.`
            )
    );
}

/* ============================================================
   10. TYPES D'ENGINS
   ============================================================ */

async function loadEngine(engineId) {
    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    if (!engine) {
        throw new Error("Type d'engin introuvable");
    }

    const related = functions.filter(
        item => Number(item.engine_type_id) === engineId
    );

    const primary = related.filter(
        item => item.function_type === "PRIMARY"
    );

    const support = related.filter(
        item => item.function_type === "SUPPORT"
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            engine.category,
            `#/category/${engine.category}`
        ],
        [engine.name]
    ]);

    function renderFunctions(items) {
        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(item => createLink(
                    `#/function/${item.id}`,
                    item.name,
                    item.description || ""
                )).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `
        <h1>${escapeHTML(engine.name)}</h1>

        <p>
            Fabricant :
            ${escapeHTML(engine.manufacturer || "Non renseigné")}
        </p>

        ${createPanel(
            "Fonctions principales",
            renderFunctions(primary)
        )}

        ${createPanel(
            "Fonctions support",
            renderFunctions(support)
        )}
    `;
}

/* ============================================================
   11. FONCTIONS TECHNIQUES
   ============================================================ */

async function loadFunction(functionId) {
    const functions = await apiGet("/functions");

    const current = functions.find(
        item => Number(item.id) === functionId
    );

    if (!current) {
        throw new Error("Fonction introuvable");
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            current.engine_name || "Engin",
            `#/engine/${current.engine_type_id}`
        ],
        [current.name]
    ]);

    if (current.function_type === "SUPPORT") {
        await loadSupportFunction(current);
        return;
    }

    await loadPrimaryFunction(current);
}

async function loadPrimaryFunction(current) {
    const id = current.id;

    const [
        motors,
        sensors,
        limitSwitches,
        documents
    ] = await Promise.all([
        apiGet(`/motors?function_id=${id}`, true),
        apiGet(`/function-sensors?function_id=${id}`, true),
        apiGet(
            `/function-limit-switches?function_id=${id}`,
            true
        ),
        apiGet(`/documents?function_id=${id}`, true)
    ]);

    function cards(items, type) {
        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(item => createLink(
                    type === "motor"
                        ? `#/motor/${item.id}`
                        : `#/component/${type}/${item.id}`,
                    item.name,
                    item.description || ""
                )).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `
        <h1>${escapeHTML(current.name)}</h1>

        <p>${escapeHTML(current.description || "")}</p>

        ${createPanel(
            "Moteurs",
            cards(motors, "motor")
        )}

        ${createPanel(
            "Capteurs",
            cards(sensors, "FUNCTION_SENSOR")
        )}

        ${createPanel(
            "Limit switch",
            cards(limitSwitches, "FUNCTION_LIMIT_SWITCH")
        )}

        ${createPanel(
            "Documents",
            renderDocuments(documents)
        )}
    `;
}

/* ============================================================
   12. FONCTIONS SUPPORT
   ============================================================ */

async function loadSupportFunction(current) {
    const equipments = await apiGet(
        `/support-equipments?function_id=${current.id}`,
        true
    );

    const cards = equipments.map(item => createLink(
        `#/support-equipment/${item.id}`,
        item.name,
        item.description || ""
    )).join("");

    contentArea.innerHTML = `
        <h1>${escapeHTML(current.name)}</h1>

        <p>${escapeHTML(current.description || "")}</p>

        ${createPanel(
            "Équipements support",
            cards
                ? `<div class="grid">${cards}</div>`
                : emptyMessage()
        )}
    `;
}

/* ============================================================
   13. MOTEURS
   ============================================================ */

async function loadMotor(motorId) {
    const [
        encoders,
        sensors,
        limitSwitches,
        compartments,
        photos,
        tools
    ] = await Promise.all([
        apiGet(`/encoders?motor_id=${motorId}`, true),
        apiGet(`/motor-sensors?motor_id=${motorId}`, true),
        apiGet(
            `/motor-limit-switches?motor_id=${motorId}`,
            true
        ),
        apiGet(
            `/motor-compartments?motor_id=${motorId}`,
            true
        ),
        loadComponentPhotos("MOTOR", motorId),
        loadComponentTools("MOTOR", motorId)
    ]);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Moteur"]
    ]);

    function renderComponents(items, type) {
        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(item => createLink(
                    `#/component/${type}/${item.id}`,
                    item.name,
                    item.description || ""
                )).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `
        <h1>Fiche moteur</h1>

        ${createPanel(
            "Codeurs",
            renderComponents(encoders, "ENCODER")
        )}

        ${createPanel(
            "Capteurs moteur",
            renderComponents(sensors, "MOTOR_SENSOR")
        )}

        ${createPanel(
            "Limit switch moteur",
            renderComponents(
                limitSwitches,
                "MOTOR_LIMIT_SWITCH"
            )
        )}

        ${createPanel(
            "Compartiments moteur",
            renderComponents(
                compartments,
                "MOTOR_COMPARTMENT"
            )
        )}

        ${createPanel(
            "Photos",
            renderPhotos(photos)
        )}

        ${createPanel(
            "Outillages",
            renderTools(tools)
        )}
    `;
}

/* ============================================================
   14. COMPOSANTS TECHNIQUES
   ============================================================ */

async function loadComponent(type, componentId) {
    const [photos, tools] = await Promise.all([
        loadComponentPhotos(type, componentId),
        loadComponentTools(type, componentId)
    ]);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Composant technique"]
    ]);

    contentArea.innerHTML = `
        <h1>Composant technique</h1>

        <p>
            Type :
            ${escapeHTML(type)}
        </p>

        <p>
            Identifiant :
            ${escapeHTML(componentId)}
        </p>

        ${createPanel(
            "Photos",
            renderPhotos(photos)
        )}

        ${createPanel(
            "Outillages",
            renderTools(tools)
        )}
    `;
}

/* ============================================================
   15. ÉQUIPEMENTS SUPPORT
   ============================================================ */

async function loadSupportEquipment(equipmentId) {
    const [photos, tools, documents] = await Promise.all([
        loadComponentPhotos(
            "SUPPORT_EQUIPMENT",
            equipmentId
        ),
        loadComponentTools(
            "SUPPORT_EQUIPMENT",
            equipmentId
        ),
        apiGet(
            `/support-equipment-documents?equipment_id=${equipmentId}`,
            true
        )
    ]);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Équipement support"]
    ]);

    contentArea.innerHTML = `
        <h1>Équipement support</h1>

        ${createPanel(
            "Photos",
            renderPhotos(photos)
        )}

        ${createPanel(
            "Documents",
            renderDocuments(documents)
        )}

        ${createPanel(
            "Outillages",
            renderTools(tools)
        )}
    `;
}

/* ============================================================
   16. PHOTOS
   ============================================================ */

async function loadComponentPhotos(type, id) {
    return apiGet(
        `/photos?component_type=${encodeURIComponent(type)}` +
        `&component_id=${id}`,
        true
    );
}

function renderPhotos(photos) {
    if (!photos.length) {
        return emptyMessage("Aucune photo disponible.");
    }

    return `
        <div class="photo-grid">
            ${photos.map(photo => {
                const path =
                    photo.file_path ||
                    photo.url ||
                    photo.photo_path ||
                    "";

                const title =
                    photo.title ||
                    photo.caption ||
                    photo.name ||
                    "Photo technique";

                return `
                    <button
                        type="button"
                        class="photo-button"
                        data-photo="${escapeHTML(path)}"
                        data-caption="${escapeHTML(title)}"
                    >
                        <img
                            src="${escapeHTML(path)}"
                            alt="${escapeHTML(title)}"
                            loading="lazy"
                        >
                    </button>
                `;
            }).join("")}
        </div>
    `;
}

/* ============================================================
   17. DOCUMENTS
   ============================================================ */

function renderDocuments(documents) {
    if (!documents.length) {
        return emptyMessage("Aucun document disponible.");
    }

    return `
        <div class="document-list">
            ${documents.map(documentItem => {
                const path = documentItem.file_path || "";

                return `
                    <a
                        href="${escapeHTML(path)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="tile"
                    >
                        <strong>
                            ${escapeHTML(documentItem.title)}
                        </strong>

                        <span>
                            ${escapeHTML(
                                documentItem.document_type || ""
                            )}
                        </span>
                    </a>
                `;
            }).join("")}
        </div>
    `;
}

/* ============================================================
   18. OUTILLAGES
   ============================================================ */

async function loadComponentTools(type, id) {
    return apiGet(
        `/tools?component_type=${encodeURIComponent(type)}` +
        `&component_id=${id}`,
        true
    );
}

function renderTools(tools) {
    if (!tools.length) {
        return emptyMessage("Aucun outillage renseigné.");
    }

    return `
        <div class="grid">
            ${tools.map(tool => `
                <article class="tile">
                    <strong>
                        ${escapeHTML(tool.name || "Outillage")}
                    </strong>

                    <p>
                        ${escapeHTML(tool.description || "")}
                    </p>
                </article>
            `).join("")}
        </div>
    `;
}

/* ============================================================
   19. TABLEAU DE BORD ADMINISTRATEUR
   ============================================================ */

async function showAdminDashboard() {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Espace administrateur"]
    ]);

    contentArea.innerHTML = `
        <h1>Espace administrateur</h1>

        <p>
            Gestion des données techniques MEKA.
        </p>

        <div class="grid">
            ${createLink(
                "#/admin/engines",
                "Types d'engins",
                "Ajouter, modifier ou supprimer un type d'engin."
            )}

            ${createLink(
                "#/admin/activity",
                "Journal d'activité",
                "Consulter les opérations administrateur."
            )}
        </div>

        <div class="admin-actions">
            <button
                type="button"
                id="dashboardLogout"
                class="admin-button"
            >
                Se déconnecter
            </button>
        </div>
    `;

    document.getElementById("dashboardLogout")
        .addEventListener("click", logoutAdmin);
}

/* ============================================================
   20. LISTE ADMINISTRATEUR DES TYPES D'ENGINS
   ============================================================ */

async function showAdminEngines() {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    const engines = await apiGet("/engines");

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Types d'engins"]
    ]);

    contentArea.innerHTML = `
        <h1>Administration des types d'engins</h1>

        <div class="admin-actions">
            <button
                type="button"
                id="addEngineBtn"
                class="admin-button"
            >
                Ajouter un type d'engin
            </button>
        </div>

        <div id="adminMessage"></div>

        <div class="admin-engine-list">
            ${
                engines.length
                    ? engines.map(engine => `
                        <article class="panel">
                            <h3>
                                ${escapeHTML(engine.name)}
                            </h3>

                            <p>
                                Catégorie :
                                ${escapeHTML(engine.category)}
                            </p>

                            <p>
                                Fabricant :
                                ${escapeHTML(
                                    engine.manufacturer || ""
                                )}
                            </p>

                            <div class="admin-actions">
                                <button
                                    type="button"
                                    data-edit-engine="${engine.id}"
                                >
                                    Modifier
                                </button>

                                <button
                                    type="button"
                                    data-delete-engine="${engine.id}"
                                >
                                    Supprimer
                                </button>
                            </div>
                        </article>
                    `).join("")
                    : emptyMessage()
            }
        </div>

        <div id="engineFormContainer"></div>
    `;

    document.getElementById("addEngineBtn")
        .addEventListener("click", () => {
            showEngineForm();
        });

    document.querySelectorAll("[data-edit-engine]")
        .forEach(button => {
            button.addEventListener("click", () => {
                const id = positiveId(
                    button.dataset.editEngine
                );

                const engine = engines.find(
                    item => Number(item.id) === id
                );

                if (engine) {
                    showEngineForm(engine);
                }
            });
        });

    document.querySelectorAll("[data-delete-engine]")
        .forEach(button => {
            button.addEventListener("click", async () => {
                const id = positiveId(
                    button.dataset.deleteEngine
                );

                const engine = engines.find(
                    item => Number(item.id) === id
                );

                if (engine) {
                    await deleteEngine(engine);
                }
            });
        });
}

/* ============================================================
   21. FORMULAIRE CREATE / UPDATE
   ============================================================ */

function showEngineForm(engine = null) {
    editingEngineId = engine ? Number(engine.id) : null;

    const container = document.getElementById(
        "engineFormContainer"
    );

    if (!container) {
        return;
    }

    container.innerHTML = `
        <section class="panel">
            <h2>
                ${
                    engine
                        ? "Modifier un type d'engin"
                        : "Ajouter un type d'engin"
                }
            </h2>

            <form id="engineForm">
                <label for="engineCategory">
                    Catégorie
                </label>

                <select id="engineCategory" required>
                    <option value="RTG">RTG</option>
                    <option value="STS">STS</option>
                </select>

                <label for="engineName">
                    Nom
                </label>

                <input
                    id="engineName"
                    type="text"
                    maxlength="120"
                    required
                >

                <label for="engineManufacturer">
                    Fabricant
                </label>

                <input
                    id="engineManufacturer"
                    type="text"
                    maxlength="150"
                >

                <label for="engineArrivalYear">
                    Année d'arrivée
                </label>

                <input
                    id="engineArrivalYear"
                    type="number"
                    min="1900"
                    max="2200"
                >

                <label for="engineDescription">
                    Description
                </label>

                <textarea
                    id="engineDescription"
                    maxlength="5000"
                ></textarea>

                <div class="admin-actions">
                    <button
                        type="submit"
                        class="admin-button"
                    >
                        Enregistrer
                    </button>

                    <button
                        type="button"
                        id="cancelEngineForm"
                    >
                        Annuler
                    </button>
                </div>
            </form>
        </section>
    `;

    document.getElementById("engineCategory").value =
        engine?.category || "RTG";

    document.getElementById("engineName").value =
        engine?.name || "";

    document.getElementById("engineManufacturer").value =
        engine?.manufacturer || "";

    document.getElementById("engineArrivalYear").value =
        engine?.arrival_year || "";

    document.getElementById("engineDescription").value =
        engine?.description || "";

    document.getElementById("cancelEngineForm")
        .addEventListener("click", () => {
            container.innerHTML = "";
            editingEngineId = null;
        });

    document.getElementById("engineForm")
        .addEventListener("submit", saveEngine);
}

/* ============================================================
   22. ENREGISTREMENT CREATE / UPDATE
   ============================================================ */

async function saveEngine(event) {
    event.preventDefault();

    const body = {
        category:
            document.getElementById("engineCategory").value,

        name:
            document.getElementById("engineName")
                .value.trim(),

        manufacturer:
            document.getElementById("engineManufacturer")
                .value.trim(),

        arrival_year:
            document.getElementById("engineArrivalYear")
                .value || null,

        description:
            document.getElementById("engineDescription")
                .value.trim()
    };

    const isUpdate = editingEngineId !== null;

    const path = isUpdate
        ? `/admin/engines/${editingEngineId}`
        : "/admin/engines";

    const method = isUpdate ? "PUT" : "POST";

    try {
        const result = await adminRequest(
            path,
            method,
            body
        );

        if (!result.success) {
            throw new Error(
                result.error || "Enregistrement impossible"
            );
        }

        editingEngineId = null;

        await showAdminEngines();

        showMessage(
            isUpdate
                ? "Type d'engin modifié avec succès."
                : "Type d'engin ajouté avec succès.",
            "success"
        );

    } catch (error) {
        showMessage(error.message, "error");
    }
}

/* ============================================================
   23. SUPPRESSION DELETE
   ============================================================ */

async function deleteEngine(engine) {
    const id = positiveId(engine.id);

    if (!id) {
        return;
    }

    const confirmed = confirm(
        `Supprimer définitivement le type d'engin :\n\n` +
        `${engine.name}\n\n` +
        `Cette opération sera enregistrée dans le journal.`
    );

    if (!confirmed) {
        return;
    }

    try {
        const result = await adminRequest(
            `/admin/engines/${id}`,
            "DELETE"
        );

        if (!result.success) {
            throw new Error(
                result.error || "Suppression impossible"
            );
        }

        await showAdminEngines();

        showMessage(
            `Le type d'engin "${engine.name}" a été supprimé.`,
            "success"
        );

    } catch (error) {
        showMessage(error.message, "error");
    }
}

/* ============================================================
   24. JOURNAL D'ACTIVITÉ
   ============================================================ */

async function showAdminActivity() {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Journal d'activité"]
    ]);

    contentArea.innerHTML = `
        <h1>Journal d'activité</h1>

        <p>
            Historique des opérations administrateur.
        </p>

        <section class="panel">
            <div class="activity-controls">
                <label for="activityScope">
                    Périmètre
                </label>

                <select id="activityScope">
                    <option value="all">
                        Toutes les sessions
                    </option>

                    <option value="current">
                        Session actuelle
                    </option>
                </select>

                <label for="activityAction">
                    Action
                </label>

                <select id="activityAction">
                    <option value="">
                        Toutes
                    </option>

                    <option value="CREATE">
                        CREATE
                    </option>

                    <option value="UPDATE">
                        UPDATE
                    </option>

                    <option value="DELETE">
                        DELETE
                    </option>
                </select>

                <button
                    type="button"
                    id="activityRefresh"
                    class="admin-button"
                >
                    Actualiser
                </button>
            </div>

            <p
                id="activityCount"
                aria-live="polite"
            ></p>

            <div
                id="activityResults"
                aria-live="polite"
            ></div>

            <section
                id="activityDetails"
                class="activity-details"
                hidden
            ></section>
        </section>

        <a href="#/admin" class="tile">
            Retour à l'administration
        </a>
    `;

    document.getElementById("activityScope")
        .addEventListener(
            "change",
            loadActivityRecords
        );

    document.getElementById("activityAction")
        .addEventListener(
            "change",
            renderActivityRows
        );

    document.getElementById("activityRefresh")
        .addEventListener(
            "click",
            loadActivityRecords
        );

    await loadActivityRecords();
}

/* ============================================================
   25. CHARGEMENT DU JOURNAL
   ============================================================ */

async function loadActivityRecords() {
    const container = document.getElementById(
        "activityResults"
    );

    if (!container) {
        return;
    }

    container.textContent = "Chargement du journal...";

    const scope = document.getElementById(
        "activityScope"
    ).value;

    const path = scope === "current"
        ? "/admin/audit-logs?session=current&limit=50"
        : "/admin/audit-logs?limit=50";

    try {
        const result = await adminRequest(
            path,
            "GET"
        );

        if (!Array.isArray(result)) {
            throw new Error(
                "Format du journal inattendu"
            );
        }

        activityRecords = result;

        const details = document.getElementById(
            "activityDetails"
        );

        details.hidden = true;
        details.innerHTML = "";

        renderActivityRows();

    } catch (error) {
        activityRecords = [];

        container.innerHTML = `
            <p class="error" role="alert">
                ${escapeHTML(error.message)}
            </p>
        `;

        document.getElementById(
            "activityCount"
        ).textContent = "Journal indisponible";
    }
}

/* ============================================================
   26. AFFICHAGE DU JOURNAL
   ============================================================ */

function renderActivityRows() {
    const container = document.getElementById(
        "activityResults"
    );

    if (!container) {
        return;
    }

    const action = document.getElementById(
        "activityAction"
    ).value;

    const records = activityRecords.filter(
        item => !action || item.action === action
    );

    document.getElementById(
        "activityCount"
    ).textContent =
        `${records.length} opération(s) affichée(s)`;

    if (!records.length) {
        container.innerHTML = emptyMessage(
            "Aucune opération pour ce filtre."
        );
        return;
    }

    container.innerHTML = `
        <div class="activity-table-wrap">
            <table class="activity-table">
                <thead>
                    <tr>
                        <th>Date et heure</th>
                        <th>Action</th>
                        <th>Élément</th>
                        <th>Type</th>
                        <th>Session</th>
                        <th>Détails</th>
                    </tr>
                </thead>

                <tbody>
                    ${records.map((item, index) => `
                        <tr>
                            <td>
                                ${escapeHTML(
                                    formatDate(item.created_at)
                                )}
                            </td>

                            <td>
                                <span class="activity-badge">
                                    ${escapeHTML(item.action)}
                                </span>
                            </td>

                            <td>
                                ${escapeHTML(
                                    item.entity_name || ""
                                )}
                            </td>

                            <td>
                                ${escapeHTML(
                                    item.entity_type || ""
                                )}
                            </td>

                            <td>
                                ${escapeHTML(
                                    item.session_id ?? ""
                                )}
                            </td>

                            <td>
                                <button
                                    type="button"
                                    data-activity-detail="${index}"
                                >
                                    Voir
                                </button>
                            </td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;

    container.querySelectorAll(
        "[data-activity-detail]"
    ).forEach(button => {
        button.addEventListener("click", () => {
            const index = Number(
                button.dataset.activityDetail
            );

            showActivityDetails(records[index]);
        });
    });
}

/* ============================================================
   27. DÉTAILS DU JOURNAL
   ============================================================ */

function formatSnapshot(value) {
    if (value === null || value === undefined) {
        return "Non renseigné";
    }

    try {
        const parsed = typeof value === "string"
            ? JSON.parse(value)
            : value;

        return JSON.stringify(parsed, null, 2);

    } catch {
        return String(value);
    }
}

function showActivityDetails(item) {
    if (!item) {
        return;
    }

    const container = document.getElementById(
        "activityDetails"
    );

    if (!container) {
        return;
    }

    container.hidden = false;

    container.innerHTML = `
        <h3>
            Détails de l'opération
            ${escapeHTML(item.action)}
        </h3>

        <p>
            <strong>Élément :</strong>
            ${escapeHTML(item.entity_name || "")}
        </p>

        <p>
            <strong>Identifiant :</strong>
            ${escapeHTML(item.entity_id)}
        </p>

        <p>
            <strong>Session :</strong>
            ${escapeHTML(item.session_id)}
        </p>

        <h4>Anciennes valeurs</h4>

        <pre>${escapeHTML(
            formatSnapshot(item.old_data)
        )}</pre>

        <h4>Nouvelles valeurs</h4>

        <pre>${escapeHTML(
            formatSnapshot(item.new_data)
        )}</pre>
    `;

    container.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });
}

/* ============================================================
   28. RECHERCHE
   ============================================================ */

async function showSearch(query) {
    const text = query.toLowerCase();

    const [engines, functions] = await Promise.all([
        apiGet("/engines", true),
        apiGet("/functions", true)
    ]);

    const engineResults = engines.filter(item =>
        String(item.name || "")
            .toLowerCase()
            .includes(text)
    );

    const functionResults = functions.filter(item =>
        String(item.name || "")
            .toLowerCase()
            .includes(text)
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Recherche"]
    ]);

    contentArea.innerHTML = `
        <h1>
            Résultats de recherche
        </h1>

        <p>
            Recherche :
            ${escapeHTML(query)}
        </p>

        ${createPanel(
            "Types d'engins",
            engineResults.length
                ? `<div class="grid">
                    ${engineResults.map(item => createLink(
                        `#/engine/${item.id}`,
                        item.name
                    )).join("")}
                   </div>`
                : emptyMessage()
        )}

        ${createPanel(
            "Fonctions",
            functionResults.length
                ? `<div class="grid">
                    ${functionResults.map(item => createLink(
                        `#/function/${item.id}`,
                        item.name
                    )).join("")}
                   </div>`
                : emptyMessage()
        )}
    `;
}

/* ============================================================
   29. DOCUMENTS ET FORMATIONS
   ============================================================ */

async function showDocuments() {
    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Documents"]
    ]);

    contentArea.innerHTML = `
        <h1>Documents techniques</h1>

        <p>
            Les documents sont accessibles depuis
            les fonctions et les équipements concernés.
        </p>

        <div class="grid">
            ${createLink(
                "#/category/RTG",
                "Documents RTG"
            )}

            ${createLink(
                "#/category/STS",
                "Documents STS"
            )}
        </div>
    `;
}

async function showTrainings() {
    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Formations"]
    ]);

    contentArea.innerHTML = `
        <h1>Formations techniques</h1>

        <p>
            Espace consacré aux formations RTG et STS.
        </p>

        <div class="grid">
            ${createLink(
                "#/category/RTG",
                "Formations RTG"
            )}

            ${createLink(
                "#/category/STS",
                "Formations STS"
            )}
        </div>
    `;
}

/* ============================================================
   30. À PROPOS
   ============================================================ */

function showAbout() {
    updateBreadcrumb([
        ["Accueil", "#/"],
        ["À propos"]
    ]);

    contentArea.innerHTML = `
        <section class="panel">
            <h1>À propos de MEKA</h1>

            <p>
                MEKA RTG & STS est une plateforme
                de connaissances techniques destinée
                à faciliter la consultation des
                informations relatives aux engins
                portuaires RTG et STS.
            </p>

            <p>
                La plateforme regroupe les fonctions,
                moteurs, codeurs, capteurs,
                limit switch, équipements support,
                photographies et documents techniques.
            </p>
        </section>
    `;
}

/* ============================================================
   31. ROUTEUR PRINCIPAL
   ============================================================ */

async function renderRoute() {
    if (!contentArea) {
        return;
    }

    const hash = location.hash || "#/";

    const route = hash.startsWith("#/")
        ? hash.slice(2)
        : "";

    const parts = route.split("/").filter(Boolean);

    try {
        if (!parts.length) {
            showHome();
            return;
        }

        if (parts[0] === "category") {
            await loadCategory(parts[1]);
            return;
        }

        if (parts[0] === "engine") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error("Identifiant invalide");
            }

            await loadEngine(id);
            return;
        }

        if (parts[0] === "function") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error("Identifiant invalide");
            }

            await loadFunction(id);
            return;
        }

        if (parts[0] === "motor") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error("Identifiant invalide");
            }

            await loadMotor(id);
            return;
        }

        if (parts[0] === "component") {
            const type = parts[1];
            const id = positiveId(parts[2]);

            if (!id) {
                throw new Error("Composant invalide");
            }

            await loadComponent(type, id);
            return;
        }

        if (parts[0] === "support-equipment") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error(
                    "Équipement support invalide"
                );
            }

            await loadSupportEquipment(id);
            return;
        }

        if (parts[0] === "admin") {
            if (parts[1] === "engines") {
                await showAdminEngines();
                return;
            }

            if (parts[1] === "activity") {
                await showAdminActivity();
                return;
            }

            await showAdminDashboard();
            return;
        }

        if (parts[0] === "search") {
            const query = decodeURIComponent(
                parts.slice(1).join("/")
            );

            await showSearch(query);
            return;
        }

        if (parts[0] === "documents") {
            await showDocuments();
            return;
        }

        if (parts[0] === "formations") {
            await showTrainings();
            return;
        }

        if (parts[0] === "apropos") {
            showAbout();
            return;
        }

        throw new Error("Écran introuvable");

    } catch (error) {
        renderError(error);
    }
}

/* ============================================================
   32. BOUTON ADMIN / SE DÉCONNECTER
   ============================================================ */

if (adminBtn) {
    adminBtn.addEventListener("click", async () => {
        if (
            adminSessionToken &&
            !adminSessionIsExpired()
        ) {
            await logoutAdmin();
        } else {
            updateAdminHeaderButton();
            openAdminLogin();
        }
    });
}

/* ============================================================
   33. BARRE DE RECHERCHE
   ============================================================ */

document.getElementById("searchForm")
    ?.addEventListener("submit", event => {
        event.preventDefault();

        const input = document.getElementById(
            "searchInput"
        );

        if (!input) {
            return;
        }

        const query = input.value.trim();

        if (query) {
            location.hash =
                "#/search/" + encodeURIComponent(query);
        }
    });

/* ============================================================
   34. AGRANDISSEMENT DES PHOTOS
   ============================================================ */

document.addEventListener("click", event => {
    const button = event.target.closest(
        "[data-photo]"
    );

    if (!button || !photoModal) {
        return;
    }

    const image = document.getElementById(
        "largePhoto"
    );

    const caption = document.getElementById(
        "photoCaption"
    );

    if (!image || !caption) {
        return;
    }

    image.src = button.dataset.photo;

    image.alt =
        button.dataset.caption ||
        "Photo technique";

    caption.textContent =
        button.dataset.caption || "";

    photoModal.showModal();
});

/* ============================================================
   35. INITIALISATION
   ============================================================ */

window.addEventListener(
    "hashchange",
    renderRoute
);

updateAdminHeaderButton();

renderRoute();

/* ============================================================
   FIN DU FICHIER APP.JS
   MEKA RTG & STS
   ============================================================ */
