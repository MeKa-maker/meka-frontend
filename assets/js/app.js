/* ============================================================
   MEKA RTG & STS
   FRONTEND V1.7.7

   Cloudflare Pages + Cloudflare Worker + D1

   FONCTIONNALITÉS

   CONSULTATION PUBLIQUE
   - Types d'engins RTG / STS
   - Fonctions principales et support
   - Moteurs
   - Codeurs
   - Capteurs
   - Limit switch
   - Compartiments moteur
   - Équipements support
   - Photos
   - Documents
   - Outillages

   ADMINISTRATION
   - Authentification sécurisée
   - Sessions administrateur
   - CREATE / UPDATE / DELETE des engins
   - CREATE / UPDATE / DELETE des fonctions
   - Journal d'activité
   - Déconnexion

   ============================================================ */

"use strict";

/* ============================================================
   1. CONFIGURATION
   ============================================================ */

const API_BASE =
    "https://meka-rtg-sts.kauljeancharles.workers.dev";

const contentArea =
    document.getElementById("contentArea");

const breadcrumb =
    document.getElementById("breadcrumb");

const adminModal =
    document.getElementById("adminModal");

const photoModal =
    document.getElementById("photoModal");

const adminBtn =
    document.getElementById("adminBtn");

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

    const text = String(value ?? "");

    if (!/^[1-9]\d*$/.test(text)) {
        return null;
    }

    const id = Number(text);

    return Number.isSafeInteger(id)
        ? id
        : null;

}

function emptyMessage(
    message = "Aucune donnée disponible."
) {

    return `
        <div class="empty">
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

function createLink(
    href,
    title,
    description = ""
) {

    return `
        <a
            class="tile"
            href="${escapeHTML(href)}"
        >

            <strong>
                ${escapeHTML(title)}
            </strong>

            ${
                description
                    ? `<small>${escapeHTML(description)}</small>`
                    : ""
            }

        </a>
    `;

}

function updateBreadcrumb(items) {

    if (!breadcrumb) {
        return;
    }

    breadcrumb.innerHTML = items.map(
        ([label, href]) => {

            if (href) {

                return `
                    <a href="${escapeHTML(href)}">
                        ${escapeHTML(label)}
                    </a>
                `;

            }

            return `
                <span>
                    ${escapeHTML(label)}
                </span>
            `;

        }
    ).join(" / ");

}

function showMessage(
    message,
    type = "info",
    elementId = "adminMessage"
) {

    const element =
        document.getElementById(elementId);

    if (!element) {
        console.log(message);
        return;
    }

    element.textContent = message;

    element.className =
        `admin-message ${type}`;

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

function renderError(error) {

    console.error("MEKA ERROR :", error);

    if (!contentArea) {
        return;
    }

    contentArea.innerHTML = `
        <section class="panel">

            <h2>Erreur</h2>

            <p class="error">
                ${escapeHTML(error.message)}
            </p>

            <a href="#/">
                Retour à l'accueil
            </a>

        </section>
    `;

}

/* ============================================================
   3. API PUBLIQUE
   ============================================================ */

async function apiGet(
    path,
    optional = false
) {

    try {

        const response = await fetch(
            API_BASE + path,
            {
                method: "GET",

                headers: {
                    Accept: "application/json"
                },

                cache: "no-store"
            }
        );

        if (!response.ok) {

            throw new Error(
                `Erreur API : ${response.status}`
            );

        }

        const result = await response.json();

        if (!Array.isArray(result)) {

            throw new Error(
                "Réponse API inattendue"
            );

        }

        return result;

    } catch (error) {

        if (optional) {

            console.warn(
                "MEKA OPTIONAL API :",
                path,
                error
            );

            return [];

        }

        throw error;

    }

}

/* ============================================================
   4. API ADMINISTRATEUR
   ============================================================ */

async function adminRequest(
    path,
    method = "GET",
    body = null
) {

    if (!adminSessionToken) {

        throw new Error(
            "Session administrateur requise"
        );

    }

    const headers = {

        Accept: "application/json",

        Authorization:
            `Bearer ${adminSessionToken}`

    };

    if (body !== null) {

        headers["Content-Type"] =
            "application/json";

    }

    const options = {

        method,

        headers,

        cache: "no-store"

    };

    if (body !== null) {

        options.body = JSON.stringify(body);

    }

    const response = await fetch(
        API_BASE + path,
        options
    );

    let result;

    try {

        result = await response.json();

    } catch {

        throw new Error(
            "Réponse du serveur invalide"
        );

    }

    if (!response.ok) {

        if (response.status === 401) {

            clearAdminSession();

        }

        throw new Error(

            result.error ||
            result.message ||
            `Erreur HTTP ${response.status}`

        );

    }

    return result;

}

/* ============================================================
   5. SESSIONS ADMINISTRATEUR
   ============================================================ */

function adminSessionIsExpired() {

    if (
        !adminSessionToken ||
        !adminSessionExpiresAt
    ) {
        return true;
    }

    const expiration =
        Date.parse(adminSessionExpiresAt);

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
        Date.parse(adminSessionExpiresAt) -
        Date.now();

    adminExpirationTimer = setTimeout(() => {

        clearAdminSession();

        if (
            location.hash.startsWith("#/admin")
        ) {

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
            "/admin/session"
        );

        if (!result.authenticated) {

            clearAdminSession();

            return false;

        }

        adminSessionExpiresAt =
            result.expires_at;

        updateAdminHeaderButton();

        scheduleAdminExpiration();

        return true;

    } catch {

        clearAdminSession();

        return false;

    }

}

/* ============================================================
   6. CONNEXION ADMINISTRATEUR
   ============================================================ */

function openAdminLogin() {

    if (!adminModal) {

        alert(
            "Fenêtre administrateur introuvable."
        );

        return;

    }

    adminModal.innerHTML = `
        <form
            id="adminLoginForm"
            class="admin-login"
        >

            <h2>
                Espace administrateur
            </h2>

            <p>
                Connectez-vous pour accéder
                à l'administration MEKA.
            </p>

            <label for="adminPassword">
                Mot de passe
            </label>

            <input
                type="password"
                id="adminPassword"
                required
                autocomplete="current-password"
            >

            <p
                id="adminLoginError"
                role="alert"
            ></p>

            <div class="admin-login-actions">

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

    document.getElementById(
        "cancelAdminLogin"
    ).addEventListener("click", () => {

        adminModal.close();

    });

    document.getElementById(
        "adminLoginForm"
    ).addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            const password =
                document.getElementById(
                    "adminPassword"
                ).value;

            const errorBox =
                document.getElementById(
                    "adminLoginError"
                );

            errorBox.textContent = "";

            try {

                const response = await fetch(
                    API_BASE + "/admin/login",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type":
                                "application/json"
                        },

                        body: JSON.stringify({
                            password
                        })
                    }
                );

                const result =
                    await response.json();

                if (
                    !response.ok ||
                    !result.success
                ) {

                    throw new Error(
                        result.error ||
                        "Connexion refusée"
                    );

                }

                adminSessionToken =
                    result.token;

                adminSessionExpiresAt =
                    result.expires_at;

                scheduleAdminExpiration();

                updateAdminHeaderButton();

                adminModal.close();

                location.hash = "#/admin";

                await renderRoute();

            } catch (error) {

                errorBox.textContent =
                    error.message;

            }

        }
    );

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
                "Déconnexion serveur :",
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

            <h1>
                MEKA RTG & STS
            </h1>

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

                <span>
                    Rubber Tyred Gantry
                </span>

            </a>

            <a
                href="#/category/STS"
                class="hero-card sts"
            >

                <strong>STS</strong>

                <span>
                    Ship To Shore
                </span>

            </a>

        </section>
    `;

}

/* ============================================================
   9. CATÉGORIES
   ============================================================ */

async function loadCategory(category) {

    if (
        !["RTG", "STS"].includes(category)
    ) {

        throw new Error(
            "Catégorie inconnue"
        );

    }

    const engines =
        await apiGet("/engines");

    const filtered = engines.filter(
        engine =>
            engine.category === category
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [category]
    ]);

    contentArea.innerHTML = createPanel(

        `Types d'engins ${category}`,

        filtered.length

            ? `
                <div class="grid">

                    ${filtered.map(
                        engine => createLink(
                            `#/engine/${engine.id}`,
                            engine.name,
                            engine.manufacturer || ""
                        )
                    ).join("")}

                </div>
            `

            : emptyMessage()

    );

}

/* ============================================================
   10. TYPES D'ENGINS
   ============================================================ */

async function loadEngine(engineId) {

    const [
        engines,
        functions
    ] = await Promise.all([

        apiGet("/engines"),

        apiGet("/functions")

    ]);

    const engine = engines.find(
        item =>
            Number(item.id) === engineId
    );

    if (!engine) {

        throw new Error(
            "Type d'engin introuvable"
        );

    }

    const related = functions.filter(
        item =>
            Number(item.engine_type_id) ===
            engineId
    );

    const primary = related.filter(
        item =>
            item.function_type === "PRIMARY"
    );

    const support = related.filter(
        item =>
            item.function_type === "SUPPORT"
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

                ${items.map(
                    item => createLink(
                        `#/function/${item.id}`,
                        item.name,
                        item.description || ""
                    )
                ).join("")}

            </div>
        `;

    }

    contentArea.innerHTML = `
        <h1>
            ${escapeHTML(engine.name)}
        </h1>

        <p>
            Fabricant :
            ${escapeHTML(
                engine.manufacturer ||
                "Non renseigné"
            )}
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

    const functions =
        await apiGet("/functions");

    const current = functions.find(
        item =>
            Number(item.id) === functionId
    );

    if (!current) {

        throw new Error(
            "Fonction introuvable"
        );

    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            current.engine_name || "Engin",
            `#/engine/${current.engine_type_id}`
        ],
        [current.name]
    ]);

    if (
        current.function_type === "SUPPORT"
    ) {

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

        apiGet(
            `/motors?function_id=${id}`,
            true
        ),

        apiGet(
            `/function-sensors?function_id=${id}`,
            true
        ),

        apiGet(
            `/function-limit-switches?function_id=${id}`,
            true
        ),

        apiGet(
            `/documents?function_id=${id}`,
            true
        )

    ]);

    function cards(items, type) {

        if (!items.length) {

            return emptyMessage();

        }

        return `
            <div class="grid">

                ${items.map(
                    item => createLink(

                        type === "motor"
                            ? `#/motor/${item.id}`
                            : `#/component/${type}/${item.id}`,

                        item.name,

                        item.description || ""

                    )
                ).join("")}

            </div>
        `;

    }

    contentArea.innerHTML = `
        <h1>
            ${escapeHTML(current.name)}
        </h1>

        <p>
            ${escapeHTML(
                current.description || ""
            )}
        </p>

        ${createPanel(
            "Moteurs",
            cards(motors, "motor")
        )}

        ${createPanel(
            "Capteurs",
            cards(
                sensors,
                "FUNCTION_SENSOR"
            )
        )}

        ${createPanel(
            "Limit switch",
            cards(
                limitSwitches,
                "FUNCTION_LIMIT_SWITCH"
            )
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

    contentArea.innerHTML = `
        <h1>
            ${escapeHTML(current.name)}
        </h1>

        <p>
            ${escapeHTML(
                current.description || ""
            )}
        </p>

        ${createPanel(

            "Équipements support",

            equipments.length

                ? `
                    <div class="grid">

                        ${equipments.map(
                            item => createLink(
                                `#/support-equipment/${item.id}`,
                                item.name,
                                item.description || ""
                            )
                        ).join("")}

                    </div>
                `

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

        apiGet(
            `/encoders?motor_id=${motorId}`,
            true
        ),

        apiGet(
            `/motor-sensors?motor_id=${motorId}`,
            true
        ),

        apiGet(
            `/motor-limit-switches?motor_id=${motorId}`,
            true
        ),

        apiGet(
            `/motor-compartments?motor_id=${motorId}`,
            true
        ),

        loadComponentPhotos(
            "MOTOR",
            motorId
        ),

        loadComponentTools(
            "MOTOR",
            motorId
        )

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

                ${items.map(
                    item => createLink(
                        `#/component/${type}/${item.id}`,
                        item.name,
                        item.description || ""
                    )
                ).join("")}

            </div>
        `;

    }

    contentArea.innerHTML = `
        <h1>Fiche moteur</h1>

        ${createPanel(
            "Codeurs",
            renderComponents(
                encoders,
                "ENCODER"
            )
        )}

        ${createPanel(
            "Capteurs moteur",
            renderComponents(
                sensors,
                "MOTOR_SENSOR"
            )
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
   14. COMPOSANTS
   ============================================================ */

async function loadComponent(
    type,
    componentId
) {

    const [
        photos,
        tools
    ] = await Promise.all([

        loadComponentPhotos(
            type,
            componentId
        ),

        loadComponentTools(
            type,
            componentId
        )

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

async function loadSupportEquipment(
    equipmentId
) {

    const [
        photos,
        tools,
        documents
    ] = await Promise.all([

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

async function loadComponentPhotos(
    type,
    id
) {

    return apiGet(

        `/photos?component_type=${encodeURIComponent(type)}` +
        `&component_id=${id}`,

        true

    );

}

function renderPhotos(photos) {

    if (!photos.length) {

        return emptyMessage(
            "Aucune photo disponible."
        );

    }

    return `
        <div class="photos">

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

        return emptyMessage(
            "Aucun document disponible."
        );

    }

    return `
        <div class="grid">

            ${documents.map(item => `
                <a
                    class="tile"
                    href="${escapeHTML(
                        item.file_path || ""
                    )}"
                    target="_blank"
                    rel="noopener noreferrer"
                >

                    <strong>
                        ${escapeHTML(item.title)}
                    </strong>

                    <small>
                        ${escapeHTML(
                            item.document_type || ""
                        )}
                    </small>

                </a>
            `).join("")}

        </div>
    `;

}

/* ============================================================
   18. OUTILLAGES
   ============================================================ */

async function loadComponentTools(
    type,
    id
) {

    return apiGet(

        `/tools?component_type=${encodeURIComponent(type)}` +
        `&component_id=${id}`,

        true

    );

}

function renderTools(tools) {

    if (!tools.length) {

        return emptyMessage(
            "Aucun outillage renseigné."
        );

    }

    return `
        <div class="grid">

            ${tools.map(tool => `
                <article class="tile">

                    <strong>
                        ${escapeHTML(
                            tool.name || "Outillage"
                        )}
                    </strong>

                    <p>
                        ${escapeHTML(
                            tool.description || ""
                        )}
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
        <h1>
            Espace administrateur
        </h1>

        <p>
            Gestion des données techniques MEKA.
        </p>

        <div class="grid">

            ${createLink(
                "#/admin/engines",
                "Types d'engins",
                "Ajouter, modifier et supprimer les types d'engins."
            )}

            ${createLink(
                "#/admin/activity",
                "Journal d'activité",
                "Consulter les opérations administrateur."
            )}

        </div>

        <div class="admin-login-actions">

            <button
                type="button"
                id="dashboardLogout"
                class="admin-button"
            >
                Se déconnecter
            </button>

        </div>
    `;

    document.getElementById(
        "dashboardLogout"
    ).addEventListener(
        "click",
        logoutAdmin
    );

}

/* ============================================================
   20. ADMINISTRATION DES TYPES D'ENGINS
   ============================================================ */

async function showAdminEngines() {

    if (!await verifyAdminSession()) {

        location.hash = "#/";

        openAdminLogin();

        return;

    }

    const engines =
        await apiGet("/engines");

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Types d'engins"]
    ]);

    contentArea.innerHTML = `
        <h1>
            Administration des types d'engins
        </h1>

        <div class="admin-login-actions">

            <button
                type="button"
                id="addEngineBtn"
                class="admin-button"
            >
                Ajouter un type d'engin
            </button>

        </div>

        <div
            id="adminMessage"
            role="status"
        ></div>

        <div class="list-container">

            ${engines.map(engine => `
                <article class="component">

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

                    <div class="engine-actions">

                        <button
                            type="button"
                            class="admin-button"
                            data-edit-engine="${engine.id}"
                        >
                            Modifier
                        </button>

                        <a
                            class="admin-button"
                            href="#/admin/engines/${engine.id}/functions"
                        >
                            Gérer les fonctions
                        </a>

                        <button
                            type="button"
                            class="delete-engine-button"
                            data-delete-engine="${engine.id}"
                        >
                            Supprimer
                        </button>

                    </div>

                </article>
            `).join("")}

        </div>

        <div id="engineFormContainer"></div>
    `;

    document.getElementById(
        "addEngineBtn"
    ).addEventListener("click", () => {

        showEngineForm();

    });

    contentArea.querySelectorAll(
        "[data-edit-engine]"
    ).forEach(button => {

        button.addEventListener(
            "click",
            () => {

                const engine = engines.find(
                    item =>
                        Number(item.id) ===
                        Number(
                            button.dataset.editEngine
                        )
                );

                if (engine) {

                    showEngineForm(engine);

                }

            }
        );

    });

    contentArea.querySelectorAll(
        "[data-delete-engine]"
    ).forEach(button => {

        button.addEventListener(
            "click",
            async () => {

                const engine = engines.find(
                    item =>
                        Number(item.id) ===
                        Number(
                            button.dataset.deleteEngine
                        )
                );

                if (engine) {

                    await deleteEngine(engine);

                }

            }
        );

    });

}

/* ============================================================
   21. FORMULAIRE TYPES D'ENGINS
   ============================================================ */

function showEngineForm(engine = null) {

    editingEngineId = engine
        ? Number(engine.id)
        : null;

    const container =
        document.getElementById(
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

            <form id="adminEngineForm">

                <label for="engineCategory">
                    Catégorie
                </label>

                <select
                    id="engineCategory"
                    required
                >

                    <option value="RTG">
                        RTG
                    </option>

                    <option value="STS">
                        STS
                    </option>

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

                <div class="admin-login-actions">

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

    const fields = {

        engineCategory:
            engine?.category || "RTG",

        engineName:
            engine?.name || "",

        engineManufacturer:
            engine?.manufacturer || "",

        engineArrivalYear:
            engine?.arrival_year || "",

        engineDescription:
            engine?.description || ""

    };

    for (
        const [id, value]
        of Object.entries(fields)
    ) {

        document.getElementById(id).value =
            value;

    }

    document.getElementById(
        "cancelEngineForm"
    ).addEventListener("click", () => {

        container.innerHTML = "";

        editingEngineId = null;

    });

    document.getElementById(
        "adminEngineForm"
    ).addEventListener(
        "submit",
        saveEngine
    );

}

/* ============================================================
   22. CREATE / UPDATE TYPES D'ENGINS
   ============================================================ */

async function saveEngine(event) {

    event.preventDefault();

    const body = {

        category:
            document.getElementById(
                "engineCategory"
            ).value,

        name:
            document.getElementById(
                "engineName"
            ).value.trim(),

        manufacturer:
            document.getElementById(
                "engineManufacturer"
            ).value.trim(),

        arrival_year:
            document.getElementById(
                "engineArrivalYear"
            ).value || null,

        description:
            document.getElementById(
                "engineDescription"
            ).value.trim()

    };

    const isUpdate =
        editingEngineId !== null;

    const path = isUpdate

        ? `/admin/engines/${editingEngineId}`

        : "/admin/engines";

    try {

        const result = await adminRequest(

            path,

            isUpdate ? "PUT" : "POST",

            body

        );

        if (!result.success) {

            throw new Error(
                result.error ||
                "Enregistrement impossible"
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

        showMessage(
            error.message,
            "error"
        );

    }

}

/* ============================================================
   23. DELETE TYPES D'ENGINS
   ============================================================ */

async function deleteEngine(engine) {

    const id =
        positiveId(engine.id);

    if (!id) {
        return;
    }

    const confirmed = window.confirm(

        "SUPPRESSION D'UN TYPE D'ENGIN\n\n" +

        "Engin : " +
        engine.name + "\n\n" +

        "Cette opération supprimera définitivement " +
        "le type d'engin si aucune donnée technique " +
        "protégée n'y est associée.\n\n" +

        "Confirmer la suppression ?"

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
                result.error ||
                "Suppression impossible"
            );

        }

        await showAdminEngines();

        showMessage(

            `Le type d'engin "${engine.name}" ` +
            `a été supprimé avec succès.`,

            "success"

        );

    } catch (error) {

        showMessage(
            error.message,
            "error"
        );

    }

}

/* ============================================================
   24. ADMINISTRATION DES FONCTIONS
   ============================================================ */

async function showAdminFunctions(engineId) {

    if (!await verifyAdminSession()) {

        location.hash = "#/";

        openAdminLogin();

        return;

    }

    const result = await adminRequest(

        `/admin/engines/${engineId}/functions`

    );

    if (
        !result.success ||
        !Array.isArray(result.functions)
    ) {

        throw new Error(
            "Impossible de charger les fonctions"
        );

    }

    const engine = result.engine;

    const functions = result.functions;

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Types d'engins", "#/admin/engines"],
        [`Fonctions de ${engine.name}`]
    ]);

    function renderSection(
        type,
        title
    ) {

        const items = functions.filter(
            item =>
                item.function_type === type
        );

        if (!items.length) {

            return createPanel(
                title,
                emptyMessage()
            );

        }

        return createPanel(

            title,

            `
                <div class="list-container">

                    ${items.map(item => `
                        <article
                            class="component admin-function-card"
                        >

                            <div>

                                <h3>
                                    ${escapeHTML(item.name)}
                                </h3>

                                <p>
                                    ${escapeHTML(
                                        item.description ||
                                        "Aucune description"
                                    )}
                                </p>

                                <small>
                                    Ordre :
                                    ${escapeHTML(
                                        item.display_order
                                    )}
                                </small>

                            </div>

                            <div class="engine-actions">

                                <button
                                    type="button"
                                    class="admin-button"
                                    data-edit-function="${item.id}"
                                >
                                    Modifier
                                </button>

                                <button
                                    type="button"
                                    class="delete-engine-button"
                                    data-delete-function="${item.id}"
                                >
                                    Supprimer
                                </button>

                            </div>

                        </article>
                    `).join("")}

                </div>
            `

        );

    }

    contentArea.innerHTML = `
        <h1>
            Gérer les fonctions
        </h1>

        <p>
            <strong>
                ${escapeHTML(engine.name)}
            </strong>

            (${escapeHTML(engine.category)})
        </p>

        <div class="admin-functions-toolbar">

            <button
                type="button"
                id="addFunctionBtn"
                class="admin-button"
            >
                Ajouter une fonction
            </button>

            <a
                href="#/admin/engines"
                class="tile"
            >
                Retour aux types d'engins
            </a>

        </div>

        <p
            id="functionMessage"
            role="status"
            aria-live="polite"
        ></p>

        <div id="functionFormContainer"></div>

        ${renderSection(
            "PRIMARY",
            "Fonctions principales"
        )}

        ${renderSection(
            "SUPPORT",
            "Fonctions support"
        )}
    `;

    /* =====================================
       AJOUTER UNE FONCTION
       ===================================== */

    document.getElementById(
        "addFunctionBtn"
    ).addEventListener("click", () => {

        showFunctionForm(engineId);

    });

    /* =====================================
       MODIFIER UNE FONCTION
       ===================================== */

    contentArea.querySelectorAll(
        "[data-edit-function]"
    ).forEach(button => {

        button.addEventListener(
            "click",
            () => {

                const functionId = positiveId(
                    button.dataset.editFunction
                );

                const selectedFunction =
                    functions.find(
                        item =>
                            Number(item.id) ===
                            functionId
                    );

                if (selectedFunction) {

                    showFunctionForm(
                        engineId,
                        selectedFunction
                    );

                }

            }
        );

    });

    /* =====================================
       SUPPRIMER UNE FONCTION
       NOUVEAUTÉ V1.7.7
       ===================================== */

    contentArea.querySelectorAll(
        "[data-delete-function]"
    ).forEach(button => {

        button.addEventListener(
            "click",
            async () => {

                const functionId = positiveId(
                    button.dataset.deleteFunction
                );

                if (!functionId) {
                    return;
                }

                const selectedFunction =
                    functions.find(
                        item =>
                            Number(item.id) ===
                            functionId
                    );

                if (!selectedFunction) {
                    return;
                }

                await deleteAdminFunction(
                    engineId,
                    selectedFunction
                );

            }
        );

    });

}

/* ============================================================
   25. FORMULAIRE CREATE / UPDATE FONCTION
   ============================================================ */

function showFunctionForm(
    engineId,
    existing = null
) {

    const container =
        document.getElementById(
            "functionFormContainer"
        );

    if (!container) {
        return;
    }

    container.innerHTML = `
        <section class="panel">

            <h2>
                ${
                    existing
                        ? "Modifier la fonction"
                        : "Ajouter une fonction"
                }
            </h2>

            <form
                id="adminFunctionForm"
                class="admin-function-form"
            >

                <label for="functionName">
                    Nom de la fonction
                </label>

                <input
                    id="functionName"
                    type="text"
                    maxlength="120"
                    required
                >

                <label for="functionType">
                    Type de fonction
                </label>

                <select
                    id="functionType"
                    required
                >

                    <option value="PRIMARY">
                        Fonction principale
                    </option>

                    <option value="SUPPORT">
                        Fonction support
                    </option>

                </select>

                <label for="functionOrder">
                    Ordre d'affichage
                </label>

                <input
                    id="functionOrder"
                    type="number"
                    min="0"
                    max="100000"
                    required
                >

                <label for="functionDescription">
                    Description
                </label>

                <textarea
                    id="functionDescription"
                    maxlength="5000"
                ></textarea>

                <div class="admin-functions-toolbar">

                    <button
                        type="submit"
                        class="admin-button"
                    >
                        Enregistrer
                    </button>

                    <button
                        type="button"
                        id="cancelFunctionForm"
                    >
                        Annuler
                    </button>

                </div>

                <p
                    id="functionFormError"
                    class="error"
                    role="alert"
                    hidden
                ></p>

            </form>

        </section>
    `;

    const nameInput =
        document.getElementById(
            "functionName"
        );

    const typeInput =
        document.getElementById(
            "functionType"
        );

    const orderInput =
        document.getElementById(
            "functionOrder"
        );

    const descriptionInput =
        document.getElementById(
            "functionDescription"
        );

    nameInput.value =
        existing?.name || "";

    typeInput.value =
        existing?.function_type ||
        "PRIMARY";

    orderInput.value =
        existing?.display_order ?? 0;

    descriptionInput.value =
        existing?.description || "";

    document.getElementById(
        "cancelFunctionForm"
    ).addEventListener("click", () => {

        container.innerHTML = "";

    });

    document.getElementById(
        "adminFunctionForm"
    ).addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            const submitButton =
                event.currentTarget.querySelector(
                    'button[type="submit"]'
                );

            const errorBox =
                document.getElementById(
                    "functionFormError"
                );

            errorBox.hidden = true;

            errorBox.textContent = "";

            const name =
                nameInput.value.trim();

            const orderText =
                orderInput.value;

            const displayOrder =
                Number(orderText);

            if (
                !name ||
                orderText === "" ||
                !Number.isSafeInteger(displayOrder) ||
                displayOrder < 0 ||
                displayOrder > 100000
            ) {

                errorBox.textContent =
                    "Vérifie le nom et l'ordre d'affichage.";

                errorBox.hidden = false;

                return;

            }

            const body = {

                name,

                function_type:
                    typeInput.value,

                display_order:
                    displayOrder,

                description:
                    descriptionInput.value.trim()

            };

            const isUpdate =
                Boolean(existing);

            const path = isUpdate

                ? `/admin/functions/${existing.id}`

                : `/admin/engines/${engineId}/functions`;

            submitButton.disabled = true;

            try {

                const result = await adminRequest(

                    path,

                    isUpdate ? "PUT" : "POST",

                    body

                );

                if (!result.success) {

                    throw new Error(
                        result.error ||
                        "Enregistrement non confirmé"
                    );

                }

                await showAdminFunctions(
                    engineId
                );

                showMessage(

                    isUpdate
                        ? "Fonction modifiée avec succès."
                        : "Fonction ajoutée avec succès.",

                    "success",

                    "functionMessage"

                );

            } catch (error) {

                errorBox.textContent =
                    error.message;

                errorBox.hidden = false;

                submitButton.disabled = false;

            }

        }
    );

    container.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });

}

/* ============================================================
   26. DELETE INDIVIDUEL DES FONCTIONS
   MEKA V1.7.7

   - Confirmation
   - Contrôle des dépendances par le Worker
   - Suppression
   - Journalisation
   - Actualisation
   ============================================================ */

async function deleteAdminFunction(
    engineId,
    selectedFunction
) {

    const functionId =
        positiveId(selectedFunction.id);

    if (!functionId) {
        return;
    }

    /* =====================================
       CONFIRMATION
       ===================================== */

    const confirmed = window.confirm(

        "SUPPRESSION D'UNE FONCTION\n\n" +

        "Fonction : " +
        selectedFunction.name + "\n\n" +

        "Cette opération supprimera définitivement " +
        "la fonction si elle ne possède aucune " +
        "donnée technique associée.\n\n" +

        "L'opération sera enregistrée dans " +
        "le journal d'activité.\n\n" +

        "Confirmer la suppression ?"

    );

    if (!confirmed) {
        return;
    }

    /* =====================================
       REQUÊTE DELETE
       ===================================== */

    try {

        const result = await adminRequest(

            `/admin/functions/${functionId}`,

            "DELETE"

        );

        if (!result.success) {

            throw new Error(
                result.error ||
                "Suppression non confirmée"
            );

        }

        /* =====================================
           ACTUALISER LES FONCTIONS
           ===================================== */

        await showAdminFunctions(
            engineId
        );

        /* =====================================
           CONFIRMATION
           ===================================== */

        showMessage(

            `La fonction "${selectedFunction.name}" ` +
            `a été supprimée avec succès.`,

            "success",

            "functionMessage"

        );

    } catch (error) {

        console.error(
            "MEKA FUNCTION DELETE ERROR :",
            error
        );

        showMessage(

            error.message,

            "error",

            "functionMessage"

        );

    }

}

/* ============================================================
   27. JOURNAL D'ACTIVITÉ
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
        <h1>
            Journal d'activité
        </h1>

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

            <div id="activityResults"></div>

            <section
                id="activityDetails"
                class="activity-details"
                hidden
            ></section>

        </section>

        <a
            href="#/admin"
            class="tile"
        >
            Retour à l'administration
        </a>
    `;

    document.getElementById(
        "activityScope"
    ).addEventListener(
        "change",
        loadActivityRecords
    );

    document.getElementById(
        "activityAction"
    ).addEventListener(
        "change",
        renderActivityRows
    );

    document.getElementById(
        "activityRefresh"
    ).addEventListener(
        "click",
        loadActivityRecords
    );

    await loadActivityRecords();

}

async function loadActivityRecords() {

    const container =
        document.getElementById(
            "activityResults"
        );

    if (!container) {
        return;
    }

    container.textContent =
        "Chargement du journal...";

    const scope =
        document.getElementById(
            "activityScope"
        ).value;

    const path = scope === "current"

        ? "/admin/audit-logs?session=current&limit=50"

        : "/admin/audit-logs?limit=50";

    try {

        const result = await adminRequest(
            path
        );

        if (!Array.isArray(result)) {

            throw new Error(
                "Format du journal inattendu"
            );

        }

        activityRecords = result;

        const details =
            document.getElementById(
                "activityDetails"
            );

        details.hidden = true;

        details.innerHTML = "";

        renderActivityRows();

    } catch (error) {

        activityRecords = [];

        container.innerHTML = `
            <p class="error">
                ${escapeHTML(error.message)}
            </p>
        `;

        document.getElementById(
            "activityCount"
        ).textContent =
            "Journal indisponible";

    }

}

function renderActivityRows() {

    const container =
        document.getElementById(
            "activityResults"
        );

    if (!container) {
        return;
    }

    const action =
        document.getElementById(
            "activityAction"
        ).value;

    const records =
        activityRecords.filter(
            item =>
                !action ||
                item.action === action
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
                        <th>Date</th>
                        <th>Action</th>
                        <th>Élément</th>
                        <th>Type</th>
                        <th>Session</th>
                        <th>Détails</th>
                    </tr>

                </thead>

                <tbody>

                    ${records.map(
                        (item, index) => `
                            <tr>

                                <td>
                                    ${escapeHTML(
                                        formatDate(
                                            item.created_at
                                        )
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        item.action
                                    )}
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
                                        item.session_id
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
                        `
                    ).join("")}

                </tbody>

            </table>

        </div>
    `;

    container.querySelectorAll(
        "[data-activity-detail]"
    ).forEach(button => {

        button.addEventListener(
            "click",
            () => {

                const index = Number(
                    button.dataset.activityDetail
                );

                showActivityDetails(
                    records[index]
                );

            }
        );

    });

}

function formatSnapshot(value) {

    if (
        value === null ||
        value === undefined
    ) {

        return "Non renseigné";

    }

    try {

        const parsed =
            typeof value === "string"
                ? JSON.parse(value)
                : value;

        return JSON.stringify(
            parsed,
            null,
            2
        );

    } catch {

        return String(value);

    }

}

function showActivityDetails(item) {

    if (!item) {
        return;
    }

    const container =
        document.getElementById(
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
            ${escapeHTML(
                item.entity_name || ""
            )}
        </p>

        <p>
            <strong>Identifiant :</strong>
            ${escapeHTML(
                item.entity_id
            )}
        </p>

        <p>
            <strong>Session :</strong>
            ${escapeHTML(
                item.session_id
            )}
        </p>

        <h4>
            Anciennes valeurs
        </h4>

        <pre>${escapeHTML(
            formatSnapshot(
                item.old_data
            )
        )}</pre>

        <h4>
            Nouvelles valeurs
        </h4>

        <pre>${escapeHTML(
            formatSnapshot(
                item.new_data
            )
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

    const text =
        query.toLowerCase();

    const [
        engines,
        functions
    ] = await Promise.all([

        apiGet(
            "/engines",
            true
        ),

        apiGet(
            "/functions",
            true
        )

    ]);

    const engineResults =
        engines.filter(
            item =>
                String(item.name || "")
                    .toLowerCase()
                    .includes(text)
        );

    const functionResults =
        functions.filter(
            item =>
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

                ? `
                    <div class="grid">

                        ${engineResults.map(
                            item => createLink(
                                `#/engine/${item.id}`,
                                item.name
                            )
                        ).join("")}

                    </div>
                `

                : emptyMessage()

        )}

        ${createPanel(

            "Fonctions",

            functionResults.length

                ? `
                    <div class="grid">

                        ${functionResults.map(
                            item => createLink(
                                `#/function/${item.id}`,
                                item.name
                            )
                        ).join("")}

                    </div>
                `

                : emptyMessage()

        )}
    `;

}

/* ============================================================
   29. DOCUMENTS
   ============================================================ */

function showDocuments() {

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Documents"]
    ]);

    contentArea.innerHTML = `
        <h1>
            Documents techniques
        </h1>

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

/* ============================================================
   30. FORMATIONS
   ============================================================ */

function showTrainings() {

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Formations"]
    ]);

    contentArea.innerHTML = `
        <h1>
            Formations techniques
        </h1>

        <p>
            Espace consacré aux formations
            RTG et STS.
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
   31. À PROPOS
   ============================================================ */

function showAbout() {

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["À propos"]
    ]);

    contentArea.innerHTML = `
        <section class="panel">

            <h1>
                À propos de MEKA
            </h1>

            <p>
                MEKA RTG & STS est une plateforme
                de connaissances techniques destinée
                aux techniciens intervenant sur
                les engins portuaires RTG et STS.
            </p>

        </section>
    `;

}

/* ============================================================
   32. ROUTEUR PRINCIPAL
   ============================================================ */

async function renderRoute() {

    if (!contentArea) {
        return;
    }

    const hash =
        location.hash || "#/";

    const route = hash.startsWith("#/")
        ? hash.slice(2)
        : "";

    const parts =
        route.split("/").filter(Boolean);

    try {

        /* =====================================
           ACCUEIL
           ===================================== */

        if (!parts.length) {

            showHome();

            return;

        }

        /* =====================================
           CATÉGORIES
           ===================================== */

        if (parts[0] === "category") {

            await loadCategory(
                parts[1]
            );

            return;

        }

        /* =====================================
           TYPE D'ENGIN
           ===================================== */

        if (parts[0] === "engine") {

            const id =
                positiveId(parts[1]);

            if (!id) {

                throw new Error(
                    "Identifiant invalide"
                );

            }

            await loadEngine(id);

            return;

        }

        /* =====================================
           FONCTION
           ===================================== */

        if (parts[0] === "function") {

            const id =
                positiveId(parts[1]);

            if (!id) {

                throw new Error(
                    "Identifiant invalide"
                );

            }

            await loadFunction(id);

            return;

        }

        /* =====================================
           MOTEUR
           ===================================== */

        if (parts[0] === "motor") {

            const id =
                positiveId(parts[1]);

            if (!id) {

                throw new Error(
                    "Identifiant invalide"
                );

            }

            await loadMotor(id);

            return;

        }

        /* =====================================
           COMPOSANT
           ===================================== */

        if (parts[0] === "component") {

            const type =
                parts[1];

            const id =
                positiveId(parts[2]);

            if (!id) {

                throw new Error(
                    "Composant invalide"
                );

            }

            await loadComponent(
                type,
                id
            );

            return;

        }

        /* =====================================
           ÉQUIPEMENT SUPPORT
           ===================================== */

        if (
            parts[0] ===
            "support-equipment"
        ) {

            const id =
                positiveId(parts[1]);

            if (!id) {

                throw new Error(
                    "Équipement support invalide"
                );

            }

            await loadSupportEquipment(id);

            return;

        }

        /* =====================================
           ADMINISTRATION
           ===================================== */

        if (parts[0] === "admin") {

            /* GESTION DES FONCTIONS */

            if (
                parts[1] === "engines" &&
                parts[3] === "functions" &&
                parts.length === 4
            ) {

                const engineId =
                    positiveId(parts[2]);

                if (!engineId) {

                    throw new Error(
                        "Identifiant d'engin invalide"
                    );

                }

                await showAdminFunctions(
                    engineId
                );

                return;

            }

            /* GESTION DES ENGINS */

            if (
                parts[1] === "engines"
            ) {

                await showAdminEngines();

                return;

            }

            /* JOURNAL */

            if (
                parts[1] === "activity"
            ) {

                await showAdminActivity();

                return;

            }

            /* TABLEAU DE BORD */

            await showAdminDashboard();

            return;

        }

        /* =====================================
           RECHERCHE
           ===================================== */

        if (parts[0] === "search") {

            const query =
                decodeURIComponent(
                    parts.slice(1).join("/")
                );

            await showSearch(query);

            return;

        }

        /* =====================================
           DOCUMENTS
           ===================================== */

        if (parts[0] === "documents") {

            showDocuments();

            return;

        }

        /* =====================================
           FORMATIONS
           ===================================== */

        if (parts[0] === "formations") {

            showTrainings();

            return;

        }

        /* =====================================
           À PROPOS
           ===================================== */

        if (parts[0] === "apropos") {

            showAbout();

            return;

        }

        throw new Error(
            "Écran introuvable"
        );

    } catch (error) {

        renderError(error);

    }

}

/* ============================================================
   33. BOUTON ADMIN / SE DÉCONNECTER
   ============================================================ */

if (adminBtn) {

    adminBtn.addEventListener(
        "click",
        async () => {

            if (
                adminSessionToken &&
                !adminSessionIsExpired()
            ) {

                await logoutAdmin();

            } else {

                updateAdminHeaderButton();

                openAdminLogin();

            }

        }
    );

}

/* ============================================================
   34. BARRE DE RECHERCHE
   ============================================================ */

document.getElementById(
    "searchForm"
)?.addEventListener(
    "submit",
    event => {

        event.preventDefault();

        const input =
            document.getElementById(
                "searchInput"
            );

        if (!input) {
            return;
        }

        const query =
            input.value.trim();

        if (query) {

            location.hash =
                "#/search/" +
                encodeURIComponent(query);

        }

    }
);

/* ============================================================
   35. AGRANDISSEMENT DES PHOTOS
   ============================================================ */

document.addEventListener(
    "click",
    event => {

        const button =
            event.target.closest(
                "[data-photo]"
            );

        if (
            !button ||
            !photoModal
        ) {
            return;
        }

        const image =
            document.getElementById(
                "largePhoto"
            );

        const caption =
            document.getElementById(
                "photoCaption"
            );

        if (
            !image ||
            !caption
        ) {
            return;
        }

        image.src =
            button.dataset.photo;

        image.alt =
            button.dataset.caption ||
            "Photo technique";

        caption.textContent =
            button.dataset.caption || "";

        photoModal.showModal();

    }
);

/* ============================================================
   36. INITIALISATION
   ============================================================ */

window.addEventListener(
    "hashchange",
    renderRoute
);

updateAdminHeaderButton();

renderRoute();

/* ============================================================
   FIN DU FICHIER APP.JS
   MEKA RTG & STS V1.7.7
   ============================================================ */
